"""Export Deezer Spleeter v1.4.0 5stems checkpoint to independent ONNX logits.

Usage: python tools/export_stems.py .tmp/stems23/model
Requires tensorflow-cpu, numpy and onnx. No audio or training data needed.
"""

import sys
from pathlib import Path
import numpy as np
import tensorflow as tf
import onnx
from onnx import helper as h, numpy_helper, TensorProto

checkpoint = tf.train.load_checkpoint(sys.argv[1])


def layer(name, index):
    return f"{name}_{index}" if index else name


def export(part, name):
    nodes, tensors = [], []

    def tensor(key, array):
        tensors.append(numpy_helper.from_array(array, key))
        return key

    def op(kind, *args, **attrs):
        result = f"{kind}{len(nodes)}"
        nodes.append(h.make_node(kind, list(args), [result], **attrs))
        return result

    def norm(x, index):
        key = layer("batch_normalization", 12 * part + index)
        params = []
        for p in ("gamma", "beta", "moving_mean", "moving_variance"):
            source = f"{key}/{p}"
            params.append(tensor(source, checkpoint.get_tensor(source)))
        return op("BatchNormalization", x, *params, epsilon=0.001)

    def conv(x, index, up=False):
        key = layer(
            "conv2d_transpose" if up else "conv2d", (6 if up else 7) * part + index
        )
        w = checkpoint.get_tensor(key + "/kernel").transpose(3, 2, 0, 1)
        bias = tensor(key + "/bias", checkpoint.get_tensor(key + "/bias"))
        if index == 6:
            return op("Conv", x, tensor(key, w), bias, pads=[3] * 4, dilations=[2, 2])
        kernel = op("Cast", tensor(key, w.astype(np.float16)), to=TensorProto.FLOAT)
        return op(
            "ConvTranspose" if up else "Conv",
            x,
            kernel,
            bias,
            strides=[2, 2],
            pads=[1, 1, 2, 2],
        )

    # The published 5-stem graph uses the raw encoder outputs on the
    # skip connections AND at the bottleneck. Its decoders use ELU before BN.
    skips, x = [], "x"
    for i in range(6):
        x = conv(x, i)
        if i < 5:
            skips.append(x)
            x = op("Elu", norm(x, i))
    for i in range(6):
        x = norm(op("Elu", conv(x, i, True)), i + 6)
        if skips:
            x = op("Concat", skips.pop(), x, axis=1)
    x = conv(x, 6)
    nodes.append(h.make_node("Identity", [x], ["y"]))

    def io(label):
        return h.make_tensor_value_info(
            label, TensorProto.FLOAT, [1, 2, "frames", 1024]
        )

    graph = h.make_graph(nodes, name, [io("x")], [io("y")], tensors)
    model = h.make_model(graph, opset_imports=[h.make_opsetid("", 17)], ir_version=9)
    onnx.checker.check_model(model)
    onnx.save(model, Path("docs/separation") / f"five-{name}.onnx")


for idx, instrument in enumerate(("vocals", "piano", "drums", "bass", "other")):
    export(idx, instrument)

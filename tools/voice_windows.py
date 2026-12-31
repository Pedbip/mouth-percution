"""Adapt the vendored Spleeter 2-stem FP16 graphs to a shorter inference window.
Run with Python + onnx, passing the unpacked sherpa-onnx-spleeter-2stems-fp16 folder.
The U-Net is fully convolutional with 6 stride-2 stages. Leave weights untouched.
"""
import sys
from pathlib import Path
import onnx

target = Path(__file__).resolve().parents[1] / 'docs' / 'separation'
for part in ('vocals', 'accompaniment'):
    model = onnx.load(Path(sys.argv[1]) / f'{part}.fp16.onnx')
    graph = model.graph
    for edge in (graph.input[0], graph.output[0]):
        dims = edge.type.tensor_type.shape.dim
        assert dims[2].dim_value == 512 and dims[3].dim_value == 1024
        dims[2].dim_value = 128
    # Intermediate shapes in the original graph describe 512-frame windows.
    del graph.value_info[:]
    # The FP16 converter appends the input cast after its consumers.
    cast = next(i for i, node in enumerate(graph.node) if list(node.input) == ["x"])
    graph.node.insert(0, graph.node.pop(cast))
    onnx.checker.check_model(model, full_check=True)
    onnx.save(model, target / f'{part}.128.onnx')

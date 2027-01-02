"""Split the Apache-2.0 Kokoro v1 ONNX export at its duration/pitch boundary.
Run from the repository root with Python 3 and onnx installed.
"""
import hashlib
import json
from pathlib import Path
from urllib.request import urlretrieve
import onnx

revision = "1939ad2a8e416c0acfeecc08a694d14ef25f2231"
base = f"https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/{revision}/"
target = Path("docs/singing")
cache = Path(".tmp/lyric")
target.mkdir(parents=True, exist_ok=True)
cache.mkdir(parents=True, exist_ok=True)


def get(name):
    path = cache / Path(name).name
    if not path.exists():
        urlretrieve(base + name, path)
    return path


source = get("onnx/model_quantized.onnx")
assert hashlib.sha256(source.read_bytes()).hexdigest() == "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"
model = onnx.shape_inference.infer_shapes(onnx.load(source))
names = {
    "/encoder/Gather_output_0": "lengths",
    "/encoder/MatMul_1_output_0": "articulation",
    "/encoder/Reshape_output_0": "pitch",
    "/encoder/Reshape_1_output_0": "energy",
}
for node in model.graph.node:
    for edges in (node.input, node.output):
        for i, edge in enumerate(edges):
            if edge in names:
                edges[i] = names[edge]
for meta in model.graph.value_info:
    if meta.name in names:
        meta.name = names[meta.name]
for file, inputs, outputs in [
    ("pronounce", ["input_ids", "style", "speed"], list(names.values())),
    ("sing", ["articulation", "pitch", "energy", "style"], ["waveform"]),
]:
    graph = onnx.utils.Extractor(model).extract_model(inputs, outputs)
    if file == "pronounce":
        # Broadcast per-symbol speed across the predicted durations before
        # quantization, so the prosody network sees the actual vowel spans.
        for value in graph.graph.input:
            if value.name == "speed":
                value.type.tensor_type.shape.dim[0].dim_param = "sequence_length"
    # Inferred intermediate shapes describe the unmodified graph only.
    del graph.graph.value_info[:]
    graph.doc_string = f"Kokoro-82M v1.0, ONNX Community {revision}. Split for musical control by Mouth Percution."
    onnx.checker.check_model(graph)
    onnx.save(graph, target / (file + ".onnx"))

vocab = json.loads(get("tokenizer.json").read_text(encoding="utf8"))["model"]["vocab"]
(target / "vocab.json").write_text(json.dumps(vocab, ensure_ascii=False), encoding="utf8")
for name in ("pf_dora pm_alex af_heart am_michael bf_emma bm_george ef_dora em_alex "
             "ff_siwis if_sara im_nicola hf_alpha hm_omega jf_alpha jm_kumo zf_xiaobei zm_yunxi").split():
    weights = get("voices/" + name + ".bin").read_bytes()
    assert len(weights) == 510 * 1024
    # Up to 158 IPA symbols per line in the lyric editor.
    (target / (name + ".bin")).write_bytes(weights[:160 * 1024])

# Preserve Chiaki.C's complete Apache license and notice alongside the unmodified model.
vocoder = target/'chiaki'
vocoder.mkdir(exist_ok=True)
vocoder_source = 'https://huggingface.co/chiakic/chiaki-vocoder/resolve/ee82b4159d071aa2a584ba82228c3f0f6ccd865e/'
for name, digest in {
    'chiaki_vocoder_2026.12.2.onnx': '9f322589d0cd2c7094764098702a0b948276bc7b6fc7eab6c5b3abea8c09d0d4',
    'LICENSE': 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
    'NOTICE.txt': '45ed635796bba3574e77f9873e1c82b52dadf5e7c1f1abe1d96d47ae5303a891',
    'vocoder.yaml': '4a39087852e64ded76b0d115d5b6f96208d7de16208a3c7856a214d79751e8b5',
}.items():
    local = cache/('chiaki-'+name)
    if not local.exists():
        urlretrieve(vocoder_source+name, local)
    content = local.read_bytes()
    if hashlib.sha256(content).hexdigest()!=digest:
        raise ValueError('Unexpected Chiaki asset: '+name)
    (vocoder/name).write_bytes(content)

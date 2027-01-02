# Neural singing assets

[Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad and contributors, [ONNX Community export](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231), distributed under the [Apache License 2.0](LICENSE.txt).

Pedbip modified these assets for Mouth Percution in 2027. The quantized ONNX graph was split into pronounce.onnx and sing.onnx to expose articulation, pitch and energy. The pronunciation graph accepts timing per symbol. The voice tensors in the .bin files are limited to the first 160 length profiles. The vocabulary is extracted from tokenizer.json. See [the build script](../../tools/prepare_singer.py). The original is a speech model. The musical controls are specific to this application.

The browser loads [eSpeak NG](https://github.com/espeak-ng/espeak-ng) through [Echogarden's Emscripten port](https://github.com/echogarden-project/espeak-ng-emscripten) version 0.3.5, GPL-3.0, from a third-party CDN on demand. The language list describes pronunciation options. It is not a list of native Kokoro voices. Inference uses [ONNX Runtime Web](../separation/ort-LICENSE.txt) and the associated [third-party notices](../separation/ort-notices.txt).

From version 2.9.1, the application adds a separate statistical timing model based on syllable annotations in the existing [OpenScore Lieder](https://github.com/OpenScore/Lieder/tree/38c5db510224d9facdc4b08d741fc788cfb58ea8) selection (CC0). The singer uses aggregated phrasing statistics, score-guided pitch and pitch-synchronous overlap-add. The neural speech weights are unchanged.

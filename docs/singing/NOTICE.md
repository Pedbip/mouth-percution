# Neural singing assets

[Kokoro-82M v1.0](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad and contributors, [ONNX Community export](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231), distributed under the [Apache License 2.0](LICENSE.txt).

Pedbip modified these assets for Mouth Percution in 2027. The quantized ONNX graph was split into pronounce.onnx and sing.onnx to expose articulation, pitch and energy. The pronunciation graph accepts timing per symbol. The voice tensors in the .bin files are limited to the first 160 length profiles. The vocabulary is extracted from tokenizer.json. See [the build script](../../tools/prepare_singer.py). The original is a speech model. The musical controls are specific to this application.

The browser loads [eSpeak NG](https://github.com/espeak-ng/espeak-ng) through [Echogarden's Emscripten port](https://github.com/echogarden-project/espeak-ng-emscripten) version 0.3.5, GPL-3.0, from a third-party CDN on demand. The language list describes pronunciation options. It is not a list of native Kokoro voices. Inference uses [ONNX Runtime Web](../separation/ort-LICENSE.txt) and the associated [third-party notices](../separation/ort-notices.txt).

From version 2.9.1, the application adds a separate statistical timing model based on syllable annotations in the existing [OpenScore Lieder](https://github.com/OpenScore/Lieder/tree/38c5db510224d9facdc4b08d741fc788cfb58ea8) selection (CC0). The singer uses aggregated phrasing statistics, score-guided pitch and pitch-synchronous overlap-add. The neural speech weights are unchanged.

## Singing synthesis in 2.10.0

[Chiaki-Vocoder 2026.12.2 by Chiaki.C](https://huggingface.co/chiakic/chiaki-vocoder/tree/ee82b4159d071aa2a584ba82228c3f0f6ccd865e) is distributed unmodified under [Apache-2.0](chiaki/LICENSE) with the [original NOTICE](chiaki/NOTICE.txt) and [input specification](chiaki/vocoder.yaml). The [upstream release](https://github.com/chiakich/chiaki-vocoder) credits VocalSet, NIT SONG070 F001 and recordings by Chiaki.C. The separate CHiAKi voicebank is not included. The SHA-256 of the ONNX file is `9f322589d0cd2c7094764098702a0b948276bc7b6fc7eab6c5b3abea8c09d0d4`.

Mouth Percution uses Kokoro as a guide for pronunciation and vocal timbre. The default singer supplies the new vocoder with a retimed Slaney log-mel spectrogram and a continuous pitch contour. The fast preview uses the earlier overlap-add renderer. The lyric and timing networks, the expressive statistics and the underlying third-party pretrained weights are separate. See [training and assessment](../../CALIBRACAO.md#canto-das-criações).

## DiffSinger acoustic synthesis in 2.12.0

**Vocal: CHiAKi (DiffSinger) 1.8.3**, voice by Suzukaze Chiaki. See the [official site and download](https://chiaki.ch/en/character/chiaki) and the [terms included with this version](voice-183/terms.txt), dated 2026-12-07. The voicebank has its own terms, separate from the Apache-2.0 vocoder. Credit CHiAKi when publishing its vocals, including in a description or credits if necessary. The editor displays this credit and writes it to the artist field of the exported WAV when that voice is audible.

This app embeds the pitch, variance and acoustic inference stages from revision `f4d69e5f1640d11328973c00a609455350479ed4`. For browser inference the graphs use half-precision storage with casts, grouped with their speaker data into per-stage app assets. The models were not retrained. The app uses a subset of the supplied language and phoneme tables. The official download includes additional languages. For the voicebank itself please use the official site above. These components are excluded from the composer skill and instrument downloads.

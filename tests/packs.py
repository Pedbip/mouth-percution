"""Run the distributed skill in fresh installations with no repository access required."""
import json
import os
import subprocess
import tempfile
import wave
from pathlib import Path
from zipfile import ZipFile

folder = "mouth-percution-composer"
out = Path(__file__).resolve().parents[1] / "docs/downloads"
ids = "pan omni sea sty air chip live xy ota body kal nes".split()
env = dict(os.environ, NODE_NO_WARNINGS="1")
env.pop("MOUTH_INSTRUMENTS", None)


def install(name, directory):
    with ZipFile(out / f"{name}.zip") as z:
        assert not z.testzip()
        for entry in z.namelist():
            assert entry.startswith(folder + "/") and ".." not in entry
            assert not entry.endswith((".html", ".onnx", ".bin", ".wasm", ".js", ".css"))
            assert "weights" not in entry and "aprendiz" not in entry.lower()
            if name == folder:
                assert entry.split("/", 1)[1] in ("SKILL.md", "LICENSE", "scripts/play.mjs",
                    "agents/openai.yaml", "references/score.md", "references/instruments.md")
            else:
                assert entry.startswith(folder + "/instruments/")
                if name in ids:
                    assert entry.split("/")[2] == name
                if entry.endswith(".mjs"):
                    assert entry.split("/")[-1] in ("nes-stream.mjs", "nes-apu.mjs")
        z.extractall(directory)
        return {e.filename: e.CRC for e in z.infolist()}


def cli(*args, success=True):
    p = subprocess.run(["node", "scripts/play.mjs", *args], cwd=work, env=env,
                       text=True, encoding="utf8", capture_output=True)
    assert (p.returncode == 0) == success, (args, p.stdout, p.stderr)
    return p.stdout


def verify():
    cli("check", "song.json")
    stats = json.loads(cli("render", "song.json", "song.wav"))
    assert 0.0001 < stats["rms"] < stats["peak"] <= .926
    with wave.open(str(work / "song.wav")) as f:
        assert f.getnchannels() == 2 and f.getframerate() == 44100 and f.getsampwidth() == 2
        assert f.getnframes() > 1000 and any(f.readframes(f.getnframes()))
    cli("render", "song.json", "song.wav", success=False)
    print("OK", name, round(stats["rms"], 3), flush=True)


combined = {}
for name in ids:
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / folder
        install(folder, tmp)
        combined.update(install(name, tmp))
        assert len(cli("list").splitlines()) == 2
        assert cli("list", name).strip()
        cli("example", name, "song.json")
        verify()
        cli("example", "omni" if name == "kal" else "kal", success=False)

with tempfile.TemporaryDirectory() as tmp:
    name = "instrumentos"
    work = Path(tmp) / folder
    assert install(name, tmp) == combined
    install(folder, tmp)
    assert len(cli("list").splitlines()) == 13
    assert len(json.loads(cli("models"))) == 57
    assert len(list(work.rglob("*.mp3"))) == 1531
    song = json.loads((work / "references/score.md").read_text(encoding="utf8").split("```json")[1].split("```")[0])
    song["tracks"].extend([
        {"instrument": "nes", "notes": [[0, 2, [52, 55, 60]], [1, 1, 60, .4, 4]]},
        {"instrument": "omni", "patch": "omni-bass", "notes": [[0, 1, 40], [1, .6, 60, .62, "omni-om84-kick"]]},
    ])
    (work / "song.json").write_text(json.dumps(song), encoding="utf8")
    verify()

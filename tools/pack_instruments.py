"""Build the portable MIT skill and banks. No website or ML assets. Python 3.10+."""
import json
import re
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
OUT = DOCS / "downloads"
SKILL = ROOT / "mouth-percution-composer"
FILES = ("SKILL.md", "LICENSE", "agents/openai.yaml", "scripts/play.mjs",
         "references/score.md", "references/instruments.md")
BANKS = {
    "pan": ("Handpan", 0), "omni": ("Omnichord", 4), "sea": ("Seaboard", 8),
    "sty": ("Stylophone", 1), "air": ("Theremin", 5), "chip": ("Chiptune", 454),
    "live": ("LIVEN Ø", 0), "xy": ("Kaossilator", 6), "ota": ("Otamatone", 0),
    "body": ("HandMusic", 0), "kal": ("Kalimba", 0), "nes": ("NES", 0),
}
CORRECTIONS = {"xy41": 36, "xy43": 36, "xy47": 36, "chip469": 72}
EXTRAS = {
    "body-chest": 40, "body-clap": 60, "body-snap": 64, "body-tap": 60,
    "omni-bass": 40, "omni-electric": 40, "omni-organ": 60, "omni-pulse": 64,
    "omni-trem": 64, "pan-gu": None, "pan-slap": None, "pan-chick": None,
    **{f"omni-{kit}-{drum}": None for kit in ("om84", "om108")
       for drum in ("kick", "snare", "hat")},
}
NOTES = {
    "air": "air0 a air3 (campo, pedal-1, pedal-2 e pedal-3) são ressínteses harmônicas de "
           "Theremin Sample Pack, Kirkoid, 2007, https://ccmixter.org/files/Kirkoid/10782 "
           "(CC BY 3.0, https://creativecommons.org/licenses/by/3.0/). "
           "Conserve o crédito, os links e indique as alterações ao compartilhar derivados.",
    "kal": "Notas sintetizadas com perfis de medições CC0 de FreePats "
           "https://freepats.zenvoid.org/Ethnic/kalimba.html e VCSL https://github.com/sgossner/VCSL.",
    "body": "Gravações CC0 editadas, sons sintetizados e ressonâncias afinadas. "
            "Consulte recordings.md para as fontes dos sons corporais. Neste banco o formato é MP3.",
    "chip": "Notas dos motores de Chiptune Composer, incluindo BeepBox, JummBox, "
            "Magical 8bit Plug 2, jsfxr e ZzFX. Consulte os avisos incluídos.",
    "nes": "Síntese da APU base. Tabelas e equações em https://www.nesdev.org/wiki/APU. "
           "Sem ROM ou conteúdo de jogos.",
}
NOTICES = {"body": ["recordings.md"], "chip": ["beepbox-LICENSE.md", "jummbox-LICENSE.md",
                                             "jsfxr-UNLICENSE.txt", "zzfx-LICENSE.txt"]}


def read(path):
    return path.read_text(encoding="utf8")


def write(name, files):
    with ZipFile(OUT / f"{name}.zip", "w") as z:
        for key, data in sorted(files.items()):
            entry = ZipInfo(f"{SKILL.name}/{key}", date_time=(2027, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, data, compress_type=ZIP_DEFLATED)


def build():
    OUT.mkdir(exist_ok=True)
    write(SKILL.name, {file: read(SKILL / file) for file in FILES})
    catalog = json.loads(read(DOCS / "catalog.json"))
    catalog["nes"] = [["Pulso 1", 60, False], ["Pulso 2", 60, False],
                      ["Triângulo", 48, False], ["Ruído de caixa", 60, True],
                      ["DPCM", 48, True], ["Ruído de chimbal", 60, True]]
    assert set(catalog) == set(BANKS)
    all_files = {}
    bank = {p.stem: p for p in (DOCS / "bank").glob("*.mp3")}
    for code, (name, default) in BANKS.items():
        files = {"LICENSE": read(SKILL / "LICENSE"),
                 "CREDITS.txt": f"{name} · Mouth Percution\nMaterial original de Pedbip sob MIT. "
                 "Os materiais de terceiros mantêm seus próprios termos.\n" + NOTES.get(code, "") + "\n"}
        for notice in NOTICES.get(code, []):
            files[notice] = read(DOCS / notice)
        patches = {}
        meta = dict(id=code, name=name, defaultPatch=f"{code}{default}", patches=patches)
        for i, (label, root, hit) in enumerate(catalog[code]):
            key = f"{code}{i}"
            patches[key] = dict(name=label, root=CORRECTIONS.get(key, root), hit=hit)
        for key, root in EXTRAS.items():
            if key.startswith(code + "-"):
                patches[key] = dict(name=key.split("-", 1)[1], root=root or 60, hit=root is None)
        if code == "kal":
            raw = read(DOCS / "kalimba-maps.js").split("export default ", 1)[1]
            meta["models"] = json.loads(raw.strip().rstrip(";"))
            for i in range(len(catalog[code])):
                for stroke in ("open", "mute", "nail", "soft", "wah", "buzz"):
                    for midi in (48, 60, 72, 84):
                        if stroke == "open" and midi == 60:
                            continue
                        key = f"kal{i}-{stroke}-{midi}"
                        label = f"{catalog[code][i][0]} · {stroke}"
                        patches[key] = dict(name=label, root=midi, hit=False)
        if code == "nes":
            files["nes-apu.mjs"] = read(DOCS / "nes-apu.js")
            stream = read(DOCS / "nes-stream.js").split("if (typeof registerProcessor", 1)[0]
            files["nes-stream.mjs"] = re.sub(r"nes-apu\.js(?:\?v=\d+)?'", "nes-apu.mjs'", stream)
        else:
            for key in patches:
                files[f"bank/{key}.mp3"] = bank.pop(key).read_bytes()
        files["instrument.json"] = json.dumps(meta, indent=2, ensure_ascii=False) + "\n"
        packed = {f"instruments/{code}/{p}": data for p, data in files.items()}
        write(code, packed)
        all_files.update(packed)
        print(code, len(patches))
    assert not bank, f"Unclassified files: {list(bank)}"
    write("instrumentos", all_files)


if __name__ == "__main__":
    build()

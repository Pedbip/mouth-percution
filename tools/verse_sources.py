"""Collect public-domain lyrics as text only. No audio, score or text is shipped."""

import csv
import hashlib
import html
import json
import re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

import requests

BASE = Path(__file__).resolve().parents[1] / ".tmp" / "verse"
BASE.mkdir(exist_ok=True, parents=True)
EBIBLE = "https://ebible.org/Scriptures/"
EDITIONS = dict(
    zip(
        [
            "ar",
            "cs",
            "cmn",
            "de",
            "en",
            "eo",
            "fr",
            "grc",
            "ht",
            "haw",
            "he",
            "hr",
            "it",
            "ja",
            "ko",
            "la",
            "my",
            "nl",
            "fa",
            "pt",
            "ro",
            "ru",
            "es",
            "sr",
            "th",
            "uk",
            "vi",
        ],
        [
            "arb-vd",
            "ces1613",
            "cmn-cu89s",
            "deu1912",
            "eng-asv",
            "epo",
            "fraLSG",
            "grcbrent",
            "hat",
            "haw1868",
            "hebwlc",
            "hrv",
            "ita1885",
            "jpnm",
            "kor",
            "latVUC",
            "myajvb",
            "nld",
            "pesOPV",
            "porbrbsl",
            "ron1924",
            "russyn",
            "spaRV1909",
            "srp1868",
            "thafb",
            "ukr1871",
            "vie1934",
        ],
        strict=True,
    )
)
WIKI = {
    "pt": ["Ciranda_cirandinha"],
    "tr": ["Yârelendi_Penc-âb_Cevriyle_Dâmânım", "Bir_Türkü_Diyeceğim"],
    "hi": [
        "पृष्ठ:कबीर_ग्रंथावली.djvu/" + str(n).translate(str.maketrans("0123456789", "०१२३४५६७८९"))
        for n in [181, 184, 187, 191, 195, 199, 203, 211, 217, 221, 227]
    ],
}
# Original words of traditional and historic works, from the public domain songbook.
# Keep the named allowlist. Exclude doubtful attributions, adaptations and translations.
FOLK = {
    "en": "oh-shenandoah camptown-races beautiful-dreamer aura-lee hard-times-come-again-no-more oh-susanna battle-hymn-of-the-republic home-on-the-range when-johnny-comes-marching-home clementine drunken-sailor deep-river go-down-moses swing-low-sweet-chariot amazing-grace greensleeves early-one-morning molly-malone the-minstrel-boy the-last-rose-of-summer the-parting-glass auld-lang-syne loch-lomond a-red-red-rose",
    "fr": "au-clair-de-la-lune aux-marches-du-palais alouette a-la-claire-fontaine la-marseillaise plaisir-d-amour il-pleut-bergere le-temps-des-cerises cadet-rousselle frere-jacques sur-le-pont-d-avignon le-roi-dagobert",
    "de": "du-du-liegst-mir-im-herzen es-war-ein-konig-in-thule stille-nacht die-lorelei o-tannenbaum hanschen-klein alle-vogel-sind-schon-da der-mond-ist-aufgegangen",
    "es": "cielito-lindo las-mananitas la-paloma",
    "it": "va-pensiero la-donna-e-mobile quel-mazzolin-di-fiori",
    "ko": "arirang doraji",
    "cmn": "mo-li-hua",
    "ja": "itsuki-no-komoriuta soran-bushi toryanse zui-zui-zukkorobashi",
    "ru": "kalinka dark-eyes volga-boatmen ah-vy-seni-moi-seni",
    "ms": "rasa-sayang",
    "id": "burung-kakak-tua soleram",
    "cy": "calon-lan sospan-fach",
    "hu": "esik-eso-karikara",
    "haw": "aloha-oe hawaii-ponoi kaulana-na-pua",
    "nl": "sinterklaas-kapoentje het-wilhelmus",
    "pl": "mazurek-dabrowskiego bogurodzica",
    "uk": "nese-halya-vodu misyats-na-nebi reve-ta-stohne-dnipr-shyrokyi",
    "sv": "vem-kan-segla nu-ar-det-jul-igen",
    "da": "i-skovens-dybe-stille-ro marken-er-mejet",
    "fi": "maamme suomen-laulu",
    "cs": "holka-modrooka",
    "vi": "qua-cau-gio-bay trong-com",
    "sk": "tancuj-tancuj",
}


def fetch(site, file):
    path = BASE / file
    if not path.exists():
        r = requests.get(
            site,
            timeout=35,
            headers={
                "User-Agent": "MouthPercution/2.10 (https://github.com/Pedbip/mouth-percution)"
            },
        )
        r.raise_for_status()
        path.write_bytes(r.content)
    return path


def ancient():
    with fetch(EBIBLE + "translations.csv", "translations.csv").open(encoding="utf-8-sig") as f:
        editions = {row["translationId"]: row for row in csv.DictReader(f)}
    for lang, uid in EDITIONS.items():
        assert editions[uid]["license"] == "Public Domain"
        try:
            with ZipFile(fetch(EBIBLE + uid + "_usfm.zip", uid + ".zip")) as z:
                for name in z.namelist():
                    m = re.search(r"-(PSA|SNG).*\.usfm$", name)
                    if not m:
                        continue
                    book = m[1]
                    chunks = re.split(r"\\c\s+(\d+)", z.read(name).decode("utf8"))
                    for number, body in zip(chunks[1::2], chunks[2::2]):
                        lines = []
                        body = re.sub(r"\\([fx])\s.*?\\\1\*", "", body, flags=re.DOTALL)
                        body = re.sub(r"\\w ([^|\\]+)\|[^\\]*\\w\*", r"\1", body)
                        for line in re.findall(
                            r"^\\(?:q\d*|v\s+\d+(?:-\d+)?)[ \t]+(.+)$", body, flags=re.MULTILINE
                        ):
                            text = re.sub(r"\\\+?[a-zA-Z]+\d*\*?", "", line).strip()
                            if "|" not in text:
                                lines.append(text)
                        yield lang, book + number, uid, lines
        except requests.RequestException as error:
            print(error)


def wiki():
    for lang, titles in WIKI.items():
        for i, title in enumerate(titles):
            url = f"https://{lang}.wikisource.org/wiki/{title}"
            try:
                raw = fetch(url, f"{lang}{i}.html").read_text(encoding="utf8")
            except requests.RequestException as error:
                print(error)
                continue
            poems = re.findall(r'<div class="poem"[^>]*>(.*?)</div>', raw, re.DOTALL)
            words = html.unescape(re.sub("<[^>]+>", "", "\n".join(poems)))
            yield lang, title, url, [x for x in words.splitlines() if ":" not in x]


def folk():
    url = "https://globalfolksongbook.com/assets/index-CYRnC1Gh.js"
    path = fetch(url, "public.js")
    if (
        hashlib.sha256(path.read_bytes()).hexdigest()
        != "e6a224dc5cade4308d9a59f45c7807c74dd0a4d86163a5b10a5db7ecb68e3b18"
    ):
        raise ValueError("Check version and rights of the songbook")
    # Parse the public text fields only. Never execute downloaded JavaScript.
    raw = path.read_text(encoding="utf8")
    table = raw.split("TC={")[-1].split("},jC=")[0]
    for lang, titles in FOLK.items():
        for key in titles.split():
            obj = re.search(r'(?:^|,)"?' + key + r'"?:(\w+|\{[^}]*\})', table)
            if not obj:
                continue
            row = obj[1]
            if not row.startswith("{"):
                row = re.search(r"\b" + row + r"=(\{[^}]*\})", raw)[1]
            content = re.search("lyrics:(['\"\x60])(.*?)\\1", row, re.DOTALL)
            if content and "uncertain:!1" in row and "is_instrumental:!1" in row:
                yield lang, key, "songbook", content[2].replace("\\n", "\n").splitlines()


if __name__ == "__main__":
    rows = []
    for source in (wiki, folk, ancient):
        works = [
            (lang, key, ref, [x.strip() for x in lines if len(x.strip()) >= 3])
            for lang, key, ref, lines in source()
        ]
        works = [w for w in works if len(w[3]) >= 3]
        print(source.__name__, Counter(w[0] for w in works), flush=True)
        rows.extend(works)
    (BASE / "lines.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf8")

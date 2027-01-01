"""Reproducible inputs for the ensemble models. Only historical public-domain
recordings from the Library of Congress and non-pitched MedleyDB activity data.
Run from the repository root. Downloaded material stays in .tmp.
"""

import collections
import concurrent.futures
import hashlib
import json
import random
import re
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / ".tmp/real"
D.mkdir(exist_ok=True, parents=True)
LOC = "https://data.labs.loc.gov/jukebox/"
REV = "537bb7bad0601fc58e4fff8404f71658b86ef60e"
BASE = f"https://raw.githubusercontent.com/marl/medleydb/{REV}/medleydb/data/"
ACT = "Annotations/Activation_Confidence/original/"
INDEX = ROOT / "tools/ensembles.json"


def get(url, name, check=None):
    p = D / name
    if p.exists() and (not check or hashlib.md5(p.read_bytes()).hexdigest() == check):
        return p
    for i in range(3):
        try:
            res = requests.get(url, timeout=45)
            res.raise_for_status()
            if check and hashlib.md5(res.content).hexdigest() != check:
                raise ValueError(name + " did not match the collection manifest")
            p.write_bytes(res.content)
            return p
        except (requests.RequestException, ValueError):
            if i == 2:
                raise
            time.sleep(1 + i)


def catalogue():
    items = json.loads(get(LOC + "manifest.json", "manifest.json").read_text())["rows"]
    mp3 = {
        item: (name, md5) for name, item, md5, _, _ in items if name.endswith("_1.mp3")
    }
    data = get(LOC + "metadata.jsonl", "metadata.jsonl").read_text(encoding="utf8")
    rows = {}
    for line in data.splitlines():
        r = json.loads(line)
        year = r["Date"][:4]
        if not year.isdigit() or not 1900 <= int(year) <= 1919 or r["Id"] not in mp3:
            continue
        name, md5 = mp3[r["Id"]]
        if not re.fullmatch(r"jukebox-\d+_1.mp3", name):
            continue
        key = name[8:-6]
        desc = r["Description"][-1].lower().strip()
        g = r["Genre"]
        if (
            not g
            or "Ethnic characterizations" in g
            or "matrix" in desc
            or "speech" in desc
        ):
            continue
        if r["Audio_type"] == "Vocal":
            if re.fullmatch(r".*vocal solo(, unaccompanied)?", desc):
                role = "singer"
            elif re.fullmatch(
                r".*vocal (double )?(quartet|quintet|trio|duet)(, unaccompanied)?", desc
            ):
                role = "choir"
            elif re.search(r"with (orchestra|band|piano)", desc):
                if re.search(
                    "duet|trio|quartet|quintet|sextet|chorus|choir|octet", desc
                ):
                    role = "voices+band"
                elif "vocal solo" in desc:
                    role = "singer+band"
                else:
                    continue
            else:
                continue
        elif r["Audio_type"] == "Instrumental":
            if re.fullmatch(r"[a-z -]+ solo", desc):
                role = "instrument"
            elif re.search(r"orchestra|band|trio|quartet|sextet", desc):
                role = "band"
            else:
                continue
        else:
            continue
        genre = next(
            (
                n
                for n in [
                    "Blues",
                    "Traditional/Country",
                    "Ragtime, jazz, and more",
                    "Religious",
                    "Musical theater",
                    "Opera",
                    "Classical music",
                    "Classical",
                    "Popular music",
                ]
                if n in g
            ),
            g[0],
        )
        title = re.sub(r"[^a-z0-9]", "", r["Title"].lower())
        rows[key] = (role, year, genre, title, name, md5, desc)
    return rows


def select(rows):
    rng = random.Random(140)
    index = []
    seen = set()
    for kind, n in [
        ("singer", 20),
        ("choir", 36),
        ("instrument", 32),
        ("voices+band", 48),
        ("singer+band", 32),
        ("band", 48),
    ]:
        pool = [k for k, r in rows.items() if r[0] == kind]
        rng.shuffle(pool)
        bag = []
        while len(bag) < n:
            hist = collections.Counter(rows[k][2] for k in bag)
            choices = [k for k in pool if rows[k][3] not in seen]
            k = min(
                choices,
                key=lambda k: (
                    hist[rows[k][2]]
                    + (0.2 if "unaccompanied" not in rows[k][-1] else 0)
                ),
            )
            seen.add(rows[k][3])
            bag.append(k)
        rng.shuffle(bag)
        for j, k in enumerate(bag):
            split = (
                "test"
                if j < n // 5
                else "validation"
                if j < n // 5 + n // 6
                else "train"
            )
            index.append([split, k, *rows[k][:3]])
    return index


def retrieve(row):
    split, k, role, year, genre = row
    name, md5 = rows[k][4:6]
    if [role, year, genre] != list(rows[k][:3]):
        raise ValueError(k)
    get(LOC + "audio/" + name, name, md5)


def activity(row):
    name = row + "_ACTIVATION_CONF.lab"
    get(BASE + ACT + name, name)
    name = row + "_METADATA.yaml"
    get(BASE + "Metadata/" + name, name)


if __name__ == "__main__":
    rows = catalogue()
    if not INDEX.exists():
        names = requests.get(
            "https://api.github.com/repos/marl/medleydb/contents/medleydb/data/"
            + ACT.rstrip("/"),
            timeout=25,
        ).json()
        tracks = sorted(
            r["name"].removesuffix("_ACTIVATION_CONF.lab")
            for r in names
            if r["name"].endswith("_ACTIVATION_CONF.lab")
        )
        assert len(tracks) == 122
        INDEX.write_text(
            json.dumps(
                dict(jukebox=select(rows), activity=tracks),
                ensure_ascii=False,
                indent=1,
            )
            + "\n",
            encoding="utf8",
        )
    index = json.loads(INDEX.read_text(encoding="utf8"))
    for fn, batch in [(retrieve, index["jukebox"]), (activity, index["activity"])]:
        print(fn.__name__, len(batch), flush=True)
        errors = []
        with concurrent.futures.ThreadPoolExecutor(5) as pool:
            futures = {pool.submit(fn, r): r for r in batch}
            for j, f in enumerate(concurrent.futures.as_completed(futures)):
                if f.exception():
                    errors.append((futures[f], str(f.exception())[:160]))
                if j % 30 == 29:
                    print("done", j + 1, flush=True)
        if errors:
            raise RuntimeError(errors[:6])

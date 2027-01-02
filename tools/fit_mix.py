"""Fit eight mix controls against aggregate profiles with held-out scores."""

import argparse
import json
import subprocess
from pathlib import Path

from reference_profiles import features, measure, np, sf

folder = Path(".tmp/chip25")
public = Path("docs")


def read(name, base=public):
    return json.loads(
        (base / name).read_text(encoding="utf8").split("export default ")[-1]
    )


def record(process, scene, seed, preset, settings):
    process.stdin.write(
        json.dumps(
            {
                "scene": scene,
                "seed": seed,
                "preset": preset,
                "settings": settings.tolist(),
            }
        )
        + "\n"
    )
    process.stdin.flush()
    if process.stdout.readline().strip() != "done":
        raise RuntimeError("Browser render failed")
    x, sr = sf.read(folder / "check.wav", dtype="float32", always_2d=True)
    x = x[: sr * 12]
    return measure(x, sr, "pan" if scene == "handpan" else "chip")


def deviation(x, target):
    # Relative low-frequency power, sparkle, spectral centre, dynamic
    # floor, transient contrast, decay, stereo spread and high flux.
    columns = [2, 3, 4, 5, 6, 7, 8, 11]
    scales = np.array([0.19, 0.027, 215, 0.29, 4.1, 0.25, 0.15, 0.16])
    diff = (x[columns] - target[columns]) / scales
    return float(np.mean(np.log1p(diff**2)))


def train(process, scene, cfg, target, rng, count, start=None):
    pan = scene == "handpan"
    base = np.array(cfg, float)
    mean = base.copy() if start is None else np.array(start, float)
    lower = [0.65, 0.55, 0.82, 0.66, 0.49, 0.47, 1280, 0.73]
    upper = [0.98, 1.28, 1.32, 1.13, 0.91, 1.11, 4650, 1.46]
    if pan:
        lower = [0.64, 0.47, 0.81, 0.7, 0.61, 0.18, 0, 0.83]
        upper = [1.08, 1.28, 1.51, 0.7, 0.61, 0.64, 0, 1.83]
    scale = np.array([0.11, 0.18, 0.16, 0.14, 0.12, 0.22, 760, 0.22])
    if start is not None:
        scale *= 0.72
    presets = ["pan"] if pan else ["chip", 1, 2, 3]
    for epoch in range(4):
        candidates = np.clip(
            mean + rng.normal(size=(10, len(mean))) * scale, lower, upper
        )
        candidates[0] = mean
        losses = []
        for i in range(count):
            seed = int(rng.integers(2**31))
            trials = []
            for mix in candidates:
                x = record(process, scene, seed, presets[i % len(presets)], mix)
                trials.append(deviation(x, target))
            losses.append(trials)
        prior = np.mean(
            ((candidates - base) / np.maximum(np.array(upper) - lower, 1)) ** 2, axis=1
        )
        objective = np.mean(losses, axis=0) + 0.27 * prior
        elite = candidates[objective.argsort()[:3]]
        mean = elite.mean(axis=0)
        scale *= 0.65
        print("fit", scene, epoch, objective.min(), mean, flush=True)
    options = np.array(
        [np.ones(8), base, mean] if start is None else [np.ones(8), base, start, mean]
    )
    options[0, 6] = 0 if pan else 5800
    rows = []
    for i in range(12):
        seed = int(rng.integers(2**31))
        rows.append(
            [
                deviation(
                    record(process, scene, seed, presets[i % len(presets)], mix), target
                )
                for mix in options
            ]
        )
    valid = np.mean(rows, axis=0)
    # Retain the hand-balanced option if optimization fails to transfer.
    choice = 1 + int(valid[1:].argmin())
    scores = {
        "flat": round(float(valid[0]), 6),
        "before": round(float(valid[1]), 6),
        "after": round(float(valid[choice]), 6),
        "renders": count * 40 + 12 * len(options),
        "validation_scores": 12,
    }
    if start is not None:
        scores["previous"] = round(float(valid[2]), 6)
    print(scene, scores, flush=True)
    return options[choice].round(4).tolist(), scores


def audit(process, scene, config, target, seed):
    """Assess the shipped settings on new seeds, never used for selection."""
    presets = ["pan"] if scene == "handpan" else ["chip", 1, 2, 3]
    rng = np.random.default_rng(seed)
    neutral = np.ones(8)
    neutral[6] = 0 if scene == "handpan" else 5800
    results = []
    attacks = []
    for i in range(20):
        n = int(rng.integers(2**31))
        preset = presets[i % len(presets)]
        first = record(process, scene, n, preset, neutral)
        second = record(process, scene, n, preset, np.array(config))
        results.append([deviation(first, target), deviation(second, target)])
        attacks.append(second[1])
    x = np.array(results)
    return {
        "scores": len(x),
        "flat": round(float(x[:, 0].mean()), 6),
        "fitted": round(float(x[:, 1].mean()), 6),
        "closer": int((x[:, 1] < x[:, 0]).sum()),
        "median_attacks": round(float(np.median(attacks)), 3),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--examples", type=int, default=12)
    parser.add_argument("--scenes", nargs="+")
    parser.add_argument(
        "--audit", action="store_true", help="Check published settings without fitting"
    )
    parser.add_argument(
        "--refine",
        action="store_true",
        help="Compare an earlier pass with new candidates on fresh scores",
    )
    args = parser.parse_args()
    folder.mkdir(parents=True, exist_ok=True)
    initial = json.loads(Path("tools/mix-start.json").read_text())
    controls = initial.copy()
    profiles = read("reference-weights.js")
    scores = {}
    if args.audit and args.refine:
        parser.error("Choose fitting or audit")
    if args.audit:
        controls = read("style-mix.js")
    elif args.refine or args.scenes and (folder / "mix-metrics.json").exists():
        controls = read("style-mix.js", folder)
        scores = json.loads((folder / "mix-metrics.json").read_text())
    if args.scenes and not set(args.scenes).issubset(initial):
        parser.error("Unknown scene")
    process = subprocess.Popen(
        ["node", "tools/render_study.js"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        for idx, (scene, cfg) in enumerate(initial.items()):
            if args.scenes and scene not in args.scenes:
                continue
            kind = "pan" if scene == "handpan" else "chip"
            weights = np.array([p["weight"] for p in profiles[kind]])
            centers = np.array([[p[name] for name in features] for p in profiles[kind]])
            fit = {
                "rush": 3,
                "platform": 3,
                "boss": 2,
                "quest": 1,
                "orbit": 0,
                "soft": 0,
                "neon": 2,
            }
            target = np.average(centers, axis=0, weights=weights)
            if kind == "chip":
                target = 0.52 * target + 0.48 * centers[fit[scene]]
            if args.audit:
                scores[scene] = audit(
                    process, scene, controls[scene], target, 531712 + idx
                )
                print(scene, scores[scene], flush=True)
                (folder / "mix-audit.json").write_text(
                    json.dumps(scores, indent=2) + "\n"
                )
                continue
            controls[scene], scores[scene] = train(
                process,
                scene,
                cfg,
                target,
                np.random.default_rng((327114 if args.refine else 88993) + idx),
                args.examples,
                controls[scene] if args.refine else None,
            )
            (folder / "style-mix.js").write_text(
                "// Selected by tools/fit_mix.py\nexport default "
                + json.dumps(controls, separators=(",", ":"))
                + "\n"
            )
            (folder / "mix-metrics.json").write_text(
                json.dumps(scores, indent=2) + "\n"
            )
    finally:
        process.stdin.close()
        process.wait()


if __name__ == "__main__":
    main()

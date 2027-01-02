"""Evaluate the rounded, exported networks without updating their parameters."""

import json

from learn_verses import ROOT, forward, loss, np, pack, sources

cache = ROOT / ".tmp/verse"


def predict(name, x):
    code = (ROOT / "docs" / f"verse-{name}.js").read_text(encoding="utf8")
    ensemble = json.loads(code.split("export default ")[1])
    predictions = []
    for flat in ensemble:
        w, b, u, c = map(np.array, flat)
        weights = [w.reshape(x.shape[1], -1), b, u.reshape(len(b), len(c)), c]
        predictions.append(forward(x, weights)[1])
    return np.mean(predictions, axis=0)


def rhythm():
    data = sources()

    def tags(x):
        return np.select(
            [x[:, 0] > 0, x[:, 1] > 0, x[:, 14] == 0, x[:, 4] > 0], [0, 1, 2, 3], default=4
        )

    # A new frequency table using the older five context tags on the same
    # phrase-level target. Earlier releases used a different reference pulse.
    train, y = pack(data["train"])
    counts = np.ones((5, 6))
    np.add.at(counts, (tags(train), y), 1)
    test, y = pack(data["test"])
    baseline = (counts / counts.sum(1, keepdims=True))[tags(test)]
    p = predict("prosody", test)
    print("Held-out syllables", len(y), "five tags / neural")
    for prob in baseline, p:
        print(round(loss(prob, y), 5), int((prob.argmax(1) == y).sum()))


def lyrics():
    tags = json.loads((cache / "test-sources.json").read_text())
    chapters = json.loads((cache / "pair-examples.json").read_text())["test"]
    assert len(tags) == len(chapters)
    for corpus in ("songs", "ancient", "total"):
        x, y = pack(
            [
                rows
                for tag, rows in zip(tags, chapters, strict=True)
                if tag == corpus or corpus == "total"
            ]
        )
        p = predict("pairs", x)
        real, other = p[::2, 1], p[1::2, 1]
        assert np.all(y[::2] == 1) and np.all(y[1::2] == 0)
        print(
            corpus,
            "nll",
            round(loss(p, y), 5),
            "classified",
            int((p.argmax(1) == y).sum()),
            "/",
            len(y),
            "ranked above",
            int((real > other).sum()),
            "ties",
            int((real == other).sum()),
            "/",
            len(real),
        )


if __name__ == "__main__":
    rhythm()
    lyrics()

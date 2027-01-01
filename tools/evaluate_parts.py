"""Report agreement with the teaching rubric, averaged equally over recordings."""

from train_parts import ROOT, DOCS, TMP, FAMILIES, ROLES, teach, json, np

patches = json.loads((DOCS / "part-tones.js").read_text().split("export default ")[1])
rows = json.loads((TMP / "comparisons.json").read_text())
ids, versions, keys, styles, contexts, families, sounds, weights = zip(*rows)
samples = np.array([patches[k] for k in sounds])
r = np.array([ROLES.index(k) for k in keys])
f = np.array([FAMILIES.index(k) for k in families])
score = teach(r, f, np.array(styles), np.array(contexts), samples)[:, 0]
ids = np.array(ids)
versions = np.array(versions)
weights = np.array(weights)


def by_song(mask):
    means = []
    for id in np.unique(ids[mask]):
        estimates = []
        for version in (0, 1):
            use = mask & (ids == id) & (versions == version)
            estimates.append(np.average(score[use], weights=weights[use]))
        means.append(estimates)
    old, new = np.array(means).T
    return dict(
        n=len(old),
        classic=round(old.mean(), 4),
        neural=round(new.mean(), 4),
        higher=int(np.sum(new > old)),
    )


results = {"overall": by_song(r >= 0)}
for i, role in enumerate(ROLES):
    if np.any(r == i):
        results[role] = by_song(r == i)
print(results)
(ROOT / "tools/part-comparison.json").write_text(json.dumps(results, indent=2) + "\n")

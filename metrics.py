import runpy
from collections import Counter
from importlib.metadata import version
from pathlib import Path

import lab
import numpy as np
import pandas as pd
from lab.core.scoring import evaluate_spans, flatten, safe_f1, score_entity_characters

VERSION = "99dfbd576e194be1d2a6ee91791a87d122c88196 / nervaluate " + version(
    "nervaluate"
)
# Avoid analysis.__init__ which also imports the training stack.
folder = Path(lab.__file__).parent / "ner" / "analysis"
events = runpy.run_path(str(folder / "events.py"))
pair_errors = runpy.run_path(str(folder / "pairing.py"))["pair_errors"]


def frame(items):
    return pd.DataFrame(
        [(m["doc_id"], m["label"], m["start"], m["end"], m["text"]) for m in items],
        columns=["filename", "label", "start_span", "end_span", "text"],
    )


def summary(r):
    s = r.get("strict")
    if not s:
        return dict(**safe_f1(0, 0, 0), support=0)
    return dict(
        **safe_f1(s.correct, s.actual - s.correct, s.possible - s.correct),
        support=int(s.possible),
    )


def attribute(gold, pred, pairs, key, conditional):
    tp = fp = fn = excluded = excluded_pred = abstain = evaluated = eligible = 0
    for i, j in pairs:
        if conditional and (i is None or j is None):
            continue
        g = gold[i]["attrs"].get(key) if i is not None else None
        p = pred[j]["attrs"].get(key) if j is not None else None
        if i is not None and g not in ("yes", "no"):
            excluded += 1
            excluded_pred += j is not None
            continue
        eligible += i is not None
        if j is not None:
            if p in ("yes", "no"):
                evaluated += 1
            else:
                abstain += 1
        tp += g == p == "yes"
        fp += p == "yes" and g != "yes"
        fn += g == "yes" and p != "yes"
    return dict(
        **safe_f1(tp, fp, fn),
        support=tp + fn,
        eligible_gold=eligible,
        evaluated=evaluated,
        abstentions=abstain,
        excluded_gold=excluded,
        excluded_predictions=excluded_pred,
        coverage=round(evaluated / (evaluated + abstain), 4)
        if evaluated + abstain
        else None,
        outside_pairs=len(gold)
        + len(pred)
        - 2 * sum(i is not None and j is not None for i, j in pairs)
        if conditional
        else 0,
    )


def concordance(gold, pred, matches, c):
    out = {}
    for k in c["attrs"]:
        valid = c.get("applies", {}).get(k, c["labels"])
        pairs = [
            (gold[i]["attrs"][k], pred[j]["attrs"][k])
            for i, j in matches
            if gold[i]["label"] in valid
        ]
        observed = [
            (a, b) for a, b in pairs if a not in (None, "ND") and b not in (None, "ND")
        ]
        n = len(observed)
        left = Counter(a for a, b in observed)
        right = Counter(b for a, b in observed)
        same = sum(a == b for a, b in observed)
        expected = sum(v * right[a] for a, v in left.items())
        out[k] = dict(
            n=n,
            excluded=len(pairs) - n,
            same=same,
            agreement=round(same / n, 5) if n else None,
            kappa=round((same * n - expected) / (n * n - expected), 5)
            if n * n > expected
            else None,
        )
    return out


def score(gold, pred, labels, agreement_config=None):
    g, p = frame(gold), frame(pred)
    r = evaluate_spans(g, p, labels)
    matches = events["strict_matches"](g, p, r) if gold or pred else []
    gi = {i for i, j in matches}
    pj = {j for i, j in matches}
    pairs = (
        matches
        + [(i, None) for i in range(len(gold)) if i not in gi]
        + [(None, j) for j in range(len(pred)) if j not in pj]
    )
    diagnostics = Counter()
    # Keep label boundaries even for identical offsets with different types.
    for table in (g, p):
        table["filename"] = table["filename"] + "|" + table["label"]
    if pairs:
        for row in pair_errors(events["_event_rows"](g, p, matches)).itertuples():
            diagnostics[
                row.boundary_kind if pd.notna(row.boundary_kind) else row.error_type
            ] += 1
    return dict(
        concordance=concordance(gold, pred, matches, agreement_config)
        if agreement_config
        else None,
        strict=summary(r["overall"]),
        labels={k: summary(r["entities"].get(k, {})) for k in labels},
        diagnostics=dict(
            global_scores=flatten(r["overall"]),
            by_label={k: flatten(v) for k, v in r["entities"].items()},
            units=dict(diagnostics),
            **score_entity_characters(frame(gold), frame(pred)),
        ),
        attributes={
            k + " " + mode: attribute(gold, pred, pairs, k, mode == "strict")
            for k in ("negation", "uncertainty")
            for mode in ("strict", "E2E")
        },
    )


def band(v, cuts):
    try:
        n = float(v)
    except (TypeError, ValueError):
        return "sin puntuación comparable"
    return (
        ["baja", "media", "alta", "muy alta"][sum(n >= x for x in cuts)]
        if 0 <= n <= 1
        else "sin puntuación comparable"
    )


def changes(before, after):
    old = {m["id"]: m for m in before}
    new = {m["id"]: m for m in after}
    counts = Counter(
        added=len(new.keys() - old.keys()),
        removed=len(old.keys() - new.keys()),
        modified=0,
    )
    for k in old.keys() & new.keys():
        a, b = old[k], new[k]
        fields = [x for x in a["attrs"] if a["attrs"][x] != b["attrs"][x]]
        if (a["start"], a["end"]) != (b["start"], b["end"]):
            fields.append("bounds")
        if a["label"] != b["label"]:
            fields.append("label")
        counts.update(fields)
        counts["modified"] += bool(fields)
    return counts


def percentiles(values):
    return dict(
        n=len(values),
        **(
            {
                f"p{q}": round(float(np.percentile(values, q)), 2)
                for q in (25, 50, 75, 90)
            }
            if values
            else {}
        ),
    )

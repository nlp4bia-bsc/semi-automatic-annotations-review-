"""Descriptive study endpoints. Only schema names and aggregates leave this module."""

from collections import Counter, defaultdict
import numpy as np
from metrics import band, percentiles


def ratio(a, b):
    return round(a / b, 5) if b else None


def distribution(values):
    return dict(
        **percentiles(values),
        total=round(sum(values), 3),
        mean=ratio(sum(values), len(values)),
        sd=round(float(np.std(values, ddof=1)), 4) if len(values) > 1 else None,
    )


def interval(samples):
    # One row per document. Keep repeated observations on the same note together.
    n = len(samples)
    if n < 2:
        return None
    rng = np.random.default_rng(42)
    values = np.asarray(samples, dtype=float)
    estimates = []
    for _ in range(1000):
        a, b = values[rng.integers(0, n, n)].sum(axis=0)
        if b:
            estimates.append(a / b)
    if len(estimates) < 950:
        return None
    return dict(
        low=round(float(np.percentile(estimates, 2.5)), 5),
        high=round(float(np.percentile(estimates, 97.5)), 5),
        documents=n,
        valid=len(estimates),
    )


def difference(a, b):
    fields = []
    if a["label"] != b["label"]:
        fields.append("label")
    if (a["start"], a["end"]) != (b["start"], b["end"]):
        fields.append("bounds")
    fields.extend(k for k in a["attrs"] if a["attrs"][k] != b["attrs"][k])
    return fields


def empty_counts():
    return Counter(
        initial=0,
        final=0,
        added=0,
        removed=0,
        modified=0,
        unchanged=0,
        field_changes=0,
        bounds=0,
        label=0,
    )


class Cohort:
    def __init__(self, c):
        self.c = c
        self.totals = empty_counts()
        self.labels = {k: empty_counts() for k in c["labels"]}
        self.fields = defaultdict(Counter)
        self.transitions = Counter()
        self.actions = Counter()
        self.sessions = Counter()
        self.times = []
        self.elapsed = []
        self.per_word = []
        self.per_entity = []
        self.delay = []
        self.reviewers = set()
        self.documents = defaultdict(lambda: [0, 0, 0, 0])
        self.words = 0
        self.decisions = 0
        self.keys = 0
        self.deltas = []
        self.empty = 0
        self.clean = 0
        self.review_count = 0

    def observe(self, d, user, w, initial, logs, sessions):
        self.review_count += 1
        self.reviewers.add(user)
        self.empty += not w["items"]
        words = len(d["text"].split())
        self.words += words
        old = {a["id"]: a for a in initial}
        new = {a["id"]: a for a in w["items"]}
        row = self.documents[d["id"]]
        row[1] += len(old)
        self.totals.update(initial=len(old), final=len(new))
        self.clean += (
            initial == w["items"]
            if not initial
            else (
                old.keys() == new.keys()
                and all(not difference(a, new[i]) for i, a in old.items())
            )
        )
        for m in new.values():
            self.labels[m["label"]]["final"] += 1
            if m["id"] not in old:
                self.totals["added"] += 1
                self.labels[m["label"]]["added"] += 1
        for i, a in old.items():
            dest = new.get(i)
            group = self.labels[a["label"]]
            group["initial"] += 1
            fields = difference(a, dest) if dest else []
            status = "removed" if not dest else "modified" if fields else "unchanged"
            row[0] += status != "unchanged"
            for counts in (group, self.totals):
                counts[status] += 1
                counts["field_changes"] += len(fields)
                counts.update(fields)
            if not dest:
                continue
            if "bounds" in fields:
                self.deltas.append(
                    abs(a["start"] - dest["start"]) + abs(a["end"] - dest["end"])
                )
            if "label" in fields:
                self.transitions[a["label"], dest["label"]] += 1
            for k in self.c["attrs"]:
                allowed = self.c.get("applies", {}).get(k, self.c["labels"])
                if a["label"] not in allowed or dest["label"] not in allowed:
                    continue
                level = band(a["scores"].get(k), self.c["cuts"])
                count = self.fields[a["label"], k, level]
                count["eligible"] += 1
                count["changed"] += k in fields
                count["initial_missing"] += a["attrs"][k] is None
                count["filled"] += (
                    a["attrs"][k] is None and dest["attrs"][k] is not None
                )
                count["undetermined"] += dest["attrs"][k] == "ND"
                count["doubt"] += dest["state"].get(k) == "doubt"
        for e in logs:
            if e["kind"] == "comment":
                self.actions["comment"] += 1
                continue
            self.decisions += 1
            self.keys += e["source"] == "keyboard"
            self.actions[e["kind"]] += 1
            if e["kind"] in ("change", "reject") and e["mid"]:
                a = next((m for m in e["before"] if m["id"] == e["mid"]), None)
                b = next((m for m in e["after"] if m["id"] == e["mid"]), None)
                if a and b:
                    for field in difference(a, b):
                        self.actions["value_changes"] += 1
                        self.actions["value_changes/" + field] += 1
                        self.labels[a["label"]]["edits/" + field] += 1
        if sessions:
            active = sum(s["active"] for s in sessions)
            elapsed = max(s["last"] for s in sessions) - min(
                s["start"] for s in sessions
            )
            self.times.append(active)
            self.elapsed.append(elapsed)
            self.sessions.update(
                segments=len(sessions),
                resumes=len(sessions) - 1,
                live=sum(s["live"] for s in sessions),
            )
            row[2] += active
            row[3] += 1
            if words:
                self.per_word.append(100 * active / words)
            if old or new:
                self.per_entity.append(active / len(old.keys() | new.keys()))
            if logs:
                first = logs[0]["at"]
                self.delay.append(
                    sum(max(0, min(s["last"], first) - s["start"]) for s in sessions)
                )

    def result(self):
        def enrich(counts):
            return dict(
                **counts,
                changed_or_removed_rate=ratio(
                    counts["modified"] + counts["removed"], counts["initial"]
                ),
                modified_rate=ratio(counts["modified"], counts["initial"]),
            )

        rows = list(self.documents.values())
        return dict(
            documents=len(rows),
            reviewers=len(self.reviewers),
            reviews=self.review_count,
            empty=self.empty,
            without_net_edits=self.clean,
            words=self.words,
            totals=enrich(self.totals),
            labels={k: enrich(v) for k, v in self.labels.items()},
            transitions=[
                dict(origin=k[0], destination=k[1], n=v)
                for k, v in sorted(self.transitions.items())
            ],
            fields=[
                dict(
                    label=k,
                    attribute=a,
                    band=b,
                    **v,
                    rate=ratio(v["changed"], v["eligible"]),
                )
                for (k, a, b), v in sorted(self.fields.items())
            ],
            actions=dict(self.actions),
            keyboard=self.keys,
            operations=self.decisions,
            shortcut_rate=ratio(self.keys, self.decisions),
            sessions=dict(self.sessions),
            active=distribution(self.times),
            elapsed=distribution(self.elapsed),
            seconds_per_100_words=distribution(self.per_word),
            seconds_per_mention=distribution(self.per_entity),
            active_until_first_action=distribution(self.delay),
            boundary_distance=distribution(self.deltas),
            active_fraction=ratio(sum(self.times), sum(self.elapsed)),
            words_per_active_hour=ratio(self.words * 3600, sum(self.times)),
            changed_or_removed_ci95=interval([r[:2] for r in rows])
            if self.totals["initial"]
            else None,
            mean_active_ci95=interval([r[2:] for r in rows]) if self.times else None,
        )


class Study:
    def __init__(self, c):
        self.c = c
        self.groups = {
            k: Cohort(c)
            for k in ("submitted", "draft", "adjudicated", "adjudication_draft")
        }
        self.coverage = Counter()

    def add(self, d, initial):
        completed = [w for w in d["reviews"].values() if w["done"]]
        self.coverage[
            "unopened"
            if not d["reviews"]
            else "started"
            if not completed
            else "single"
            if len(completed) == 1
            else "multiple"
        ] += 1
        self.coverage["characters"] += len(d["text"])
        self.coverage["words"] += len(d["text"].split())
        self.coverage["source_mentions"] += len(d["items"])
        for u, w in d["reviews"].items():
            logs = [e for e in d["audit"] if not e["judge"] and e["actor"] == u]
            sessions = [
                s
                for s in d["sessions"]
                if s["measured"] and not s["judge"] and s["user"] == u
            ]
            self.groups["submitted" if w["done"] else "draft"].observe(
                d, u, w, initial, logs, sessions
            )
        if "gold" in d:
            w = d["gold"]
            logs = [e for e in d["audit"] if e["judge"]]
            sessions = [s for s in d["sessions"] if s["measured"] and s["judge"]]
            self.groups["adjudicated" if w["done"] else "adjudication_draft"].observe(
                d,
                sessions[0]["user"] if sessions else None,
                w,
                w.get("baseline", completed[0]["items"]),
                logs,
                sessions,
            )

    def result(self):
        return dict(
            version=1,
            coverage=dict(self.coverage),
            **{k: v.result() for k, v in self.groups.items()},
        )

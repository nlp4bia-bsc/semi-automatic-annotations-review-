"""Local annotation downloads and a separate coded aggregate projection."""

import io, json, re, unicodedata, zipfile
from imports import check


def aliases(names):
    used = set()
    out = {}
    for name in names:
        stem = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
        stem = re.sub(r"[^A-Za-z0-9_]+", "_", stem).strip("_") or "Type"
        if not stem[0].isalpha():
            stem = "V_" + stem
        candidate = stem
        i = 1
        while candidate in used:
            i += 1
            candidate = f"{stem}_{i}"
        out[name] = candidate
        used.add(candidate)
    return out


def brat(project):
    c = project["config"]
    labels = aliases(c["labels"])
    attrs = aliases(c["attrs"])
    values = {k: aliases(dict.fromkeys([*v, "ND"])) for k, v in c["attrs"].items()}
    conf = [
        "[entities]",
        *labels.values(),
        "",
        "[relations]",
        "",
        "[events]",
        "",
        "[attributes]",
    ]
    for k, key in attrs.items():
        conf.append(f"{key} Arg:<ENTITY>, Value:{'|'.join(values[k].values())}")
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("annotation.conf", "\n".join(conf) + "\n")
        z.writestr(
            "schema.json",
            json.dumps(
                dict(labels=labels, attributes=attrs, values=values),
                ensure_ascii=False,
                indent=2,
            ),
        )
        for i, d in enumerate(project["docs"], 1):
            check(d.get("gold", {}).get("done"), "Falta adjudicar alguna nota")
            base = f"note_{i:06}"
            z.writestr(base + ".txt", d["text"])
            lines = []
            a = 0
            for t, m in enumerate(d["gold"]["items"], 1):
                fragment = re.sub(r"[\r\n\t]", " ", d["text"][m["start"] : m["end"]])
                lines.append(
                    f"T{t}\t{labels[m['label']]} {m['start']} {m['end']}\t{fragment}\n"
                )
                for k, v in m["attrs"].items():
                    if v is None or m["label"] not in c.get("applies", {}).get(
                        k, c["labels"]
                    ):
                        continue
                    a += 1
                    lines.append(f"A{a}\t{attrs[k]} T{t} {values[k][v]}\n")
            z.writestr(base + ".ann", "".join(lines))
    return stream.getvalue()


def codes(c):
    return dict(
        labels={v: f"L{i:02}" for i, v in enumerate(c["labels"], 1)},
        attributes={
            v: v if v in ("negation", "uncertainty") else f"F{i:02}"
            for i, v in enumerate(c["attrs"], 1)
        },
    )


def publication(project):
    # Recode the transient snapshot before aggregation, including composite keys.
    c = project["config"]
    book = codes(c)
    labels = book["labels"]
    attrs = book["attributes"]

    def fields(mapping):
        return {attrs.get(k, k): v for k, v in mapping.items()}

    def recode(items):
        for m in items:
            m["label"] = labels[m["label"]]
            for k in ("attrs", "scores", "state"):
                m[k] = fields(m[k])

    def docs():
        for d in project["docs"]:
            recode(d["items"])
            for w in d["reviews"].values():
                recode(w["items"])
            if "gold" in d:
                recode(d["gold"]["items"])
                recode(d["gold"].get("baseline", []))
            for log in d["audit"]:
                log["field"] = attrs.get(log["field"], log["field"])
                recode(log["before"])
                recode(log["after"])
            yield d

    return dict(
        config=dict(
            mode=c["mode"],
            role=c["role"],
            cuts=c["cuts"],
            labels=list(labels.values()),
            attrs=fields(c["attrs"]),
            applies={
                attrs[k]: [labels[l] for l in ls]
                for k, ls in c.get("applies", {}).items()
            },
            model=None,
            schema=None,
        ),
        docs=docs(),
    )

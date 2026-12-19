import csv
import hashlib
import io
import json
import re
import uuid
from pathlib import Path

import pyarrow.parquet as pq


def uid():
    return uuid.uuid4().hex


def check(ok, msg):
    if not ok:
        raise ValueError(msg)


def validate(m, t, c):
    a, b = m["start"], m["end"]
    check(
        type(a) == type(b) == int and 0 <= a < b <= len(t),
        "Intervalo continuo incompatible",
    )
    check(t[a:b] == m["text"], "Fragmento distinto de text[inicio:fin]")
    check(m["label"] in c["labels"], "Etiqueta desconocida " + str(m["label"]))
    for k, v in m["attrs"].items():
        check(
            k in c["attrs"] and (v is None or v in c["attrs"][k] + ["ND"]),
            f"Atributo no válido {k}",
        )


def val(x):
    if x in (None, ""):
        return None
    return {
        "true": "yes",
        "false": "no",
        "sí": "yes",
        "yes": "yes",
        "no": "no",
        "1": "yes",
        "0": "no",
    }.get(str(x).lower(), str(x))


def add_label(labels, value):
    check(
        isinstance(value, str)
        and 0 < len(value) <= 96
        and value.strip() == value
        and value.isprintable(),
        "Etiqueta inválida",
    )
    if value not in labels:
        check(len(labels) < 128, "Máximo de 128 etiquetas")
        labels.append(value)


def parse(files, c):
    infer = "labels" not in c
    labels = c.setdefault("labels", [])
    check(
        isinstance(labels, list)
        and len(labels) <= 128
        and len(c["attrs"]) <= 48
        and all(
            isinstance(c[k], str) and len(c[k]) <= 160
            for k in ("model", "schema", "name")
        ),
        "Esquema excesivo o versión no válida",
    )
    check(
        all(isinstance(x, str) and len(x) <= 96 for x in labels)
        and type(c["idle"]) is int,
        "Etiqueta o inactividad inválida",
    )
    check(
        c["name"].strip()
        and (infer or labels)
        and all(isinstance(x, str) and x.strip() for x in labels)
        and len(set(labels)) == len(labels),
        "Nombre y etiquetas únicas obligatorios",
    )
    check(
        c["role"] in ["prediction", "draft", "reference", "scratch"]
        and c["mode"] in ["blind", "assisted"],
        "Flujo inválido",
    )
    check(
        5 <= c["idle"] <= 3600
        and len(c["cuts"]) == 3
        and 0 <= c["cuts"][0] < c["cuts"][1] < c["cuts"][2] <= 1,
        "Inactividad o cortes inválidos",
    )
    for k, options in c["attrs"].items():
        check(
            re.fullmatch(r"[\w -]+", k)
            and k
            not in (
                "mention",
                "__proto__",
                "constructor",
                "label",
                "text",
                "start",
                "end",
                "score",
                "source_rows",
                "review_state",
                "initial",
                "final",
                "modified",
                "added",
                "removed",
                "bounds",
                "unchanged",
                "field_changes",
                "modified_rate",
                "changed_or_removed_rate",
                "toString",
                "valueOf",
                "hasOwnProperty",
            )
            and not k.endswith(("_cue", "_score"))
            and len(k) <= 96
            and isinstance(options, list)
            and len(options) <= 128
            and options
            and all(isinstance(x, str) and 0 < len(x) <= 128 for x in options),
            "Definición de atributo inválida",
        )
    for k in ("negation", "uncertainty"):
        check(
            c["attrs"][k] == ["yes", "no"],
            "Se requieren negación e incertidumbre binarias",
        )
    check(
        not {"concept_confidence", "nel_score"} & c["map"].keys(),
        "La confianza NEL se conserva exclusivamente como enlace",
    )
    for k in c["map"].values():
        check(
            k in c["attrs"]
            or k in [x + s for x in c["attrs"] for s in ("_cue", "_score")],
            "Mapa desconocido " + k,
        )
    docs = {}
    rows = []
    warnings = []
    errors = []
    formats = []
    names = set()

    stems = {}

    def doc(n, t):
        check(
            len(docs) < 50000 and isinstance(t, str) and len(t) <= 500000,
            "Límite de documentos o de texto excedido",
        )
        check(n and isinstance(t, str), "Falta identificador o texto")
        check(n not in docs, "Documento duplicado o texto discrepante " + n)
        docs[n] = dict(id=uid(), text=t, items=[])
        stems.setdefault(Path(n).stem, []).append(n)

    def resolve(n):
        if n in docs:
            return docs[n]
        stem = Path(n).stem
        matches = set(stems.get(stem, [])) | set(stems.get(n, []))
        if stem in docs:
            matches.add(stem)
        check(len(matches) == 1, "Asociación ambigua o texto ausente " + n)
        return docs[matches.pop()]

    remaining = 64 * 1024**2
    data = [(f.filename, f.read()) for f in files]
    digest = hashlib.sha256(json.dumps(c, sort_keys=True).encode())
    for name, b in sorted(data, key=lambda x: not x[0].lower().endswith(".txt")):
        at = name
        try:
            check(name not in names, "Nombre duplicado")
            check(len(name) <= 255, "Nombre demasiado largo")
            names.add(name)
            digest.update(json.dumps([name, len(b)]).encode() + b)
            if name.lower().endswith(".txt") and not b.startswith(b"PAR1"):
                doc(name, b.decode())
                formats.append("TXT")
                continue
            if name.lower().endswith(".json") and not b.startswith(b"PAR1"):
                obj = json.loads(b)
                formats.append("CDM v2")
                for i, rec in enumerate(obj if isinstance(obj, list) else [obj], 1):
                    at = f"{name}:{i}"
                    o = rec["nlp_output"]
                    check(
                        o.get("processing_success", True) is True,
                        "processing_success=false · "
                        + str(o.get("error", "fallo de procesamiento")),
                    )
                    meta = o["record_metadata"]
                    t = meta.get("text")
                    n = c.get("links", {}).get(at)
                    if n:
                        check(
                            n in docs
                            and n.lower().endswith(".txt")
                            and (t is None or t == docs[n]["text"]),
                            "TXT asociado ausente o discrepante",
                        )
                    else:
                        n = str(meta.get("record_id") or at)
                        doc(n, t)
                    for j, r in enumerate(o.get("annotations", []), 1):
                        rows.append((f"{at}/{j}", n, r, "CDM"))
                continue
            if b.startswith(b"PAR1"):
                source = pq.ParquetFile(
                    io.BytesIO(b),
                    thrift_string_size_limit=2**20,
                    thrift_container_size_limit=100000,
                    arrow_extensions_enabled=False,
                )
                meta = source.metadata
                remaining -= sum(
                    meta.row_group(i).total_byte_size
                    for i in range(meta.num_row_groups)
                )
                check(
                    remaining >= 0
                    and meta.num_rows <= 150000
                    and meta.num_columns <= 128
                    and meta.num_rows * meta.num_columns <= 2000000,
                    "Parquet demasiado grande",
                )
                check(
                    all(not field.type.num_fields for field in source.schema_arrow),
                    "Se requieren columnas escalares",
                )
                tab = source.read(use_threads=False)
                check(tab.nbytes <= 64 * 1024**2, "Parquet expandido demasiado grande")
                cols = tab.column_names
                records = tab.to_pylist()
                fmt = "Parquet"
            else:
                tab = csv.DictReader(
                    io.StringIO(b.decode("utf-8-sig"), newline=""),
                    delimiter="\t",
                    strict=True,
                )
                cols = tab.fieldnames or []
                records = []
                for record in tab:
                    check(
                        len(records) < 150000
                        and len(record) <= 128
                        and len(records) * len(record) < 2000000,
                        "TSV demasiado grande",
                    )
                    records.append(record)
                fmt = "TSV"
            check(
                len(rows) + len(records) <= 150000 and len(cols) <= 128,
                "Tabla demasiado grande",
            )
            check(len(set(cols)) == len(cols), "Columnas duplicadas")
            fields = set(cols)
            if {"filename", "label", "start_span", "end_span", "text"} <= fields:
                kind = "ner_lab"
            elif {"filename", "label", "start", "end", "span", "ner_score"} <= fields:
                kind = "DT4H"
            else:
                idcol, txtcol = (
                    ("doc_id", "text")
                    if "entities_json" in fields
                    else c.get("columns") or ("", "")
                )
                check(
                    fmt == "Parquet" and {idcol, txtcol} <= fields and idcol != txtcol,
                    "Indique columnas de identificador y texto o esquema de spans. Detectadas "
                    + str(cols),
                )
                formats.append("Corpus Parquet")
                for j, r in enumerate(records, 1):
                    at = f"{name}:{j}"
                    check(r[idcol] is not None, "Falta ID")
                    n = str(r[idcol])
                    doc(n, r[txtcol])
                    ents = json.loads(r.get("entities_json", "[]"))
                    check(
                        isinstance(ents, list)
                        and r.get("n_entities", len(ents)) == len(ents),
                        "n_entities incompatible",
                    )
                    for z, e in enumerate(ents, 1):
                        rows.append((f"{at}/{z}", n, e, "corpus"))
                continue
            formats.append(fmt + " " + kind)
            for j, r in enumerate(records, 2):
                at = f"{name}:{j}"
                check(None not in r and r["filename"] is not None, "Fila inválida")
                rows.append((at, str(r["filename"]), r, kind))
        except Exception as e:
            errors.append(f"{at} · {e}")
    check(len(rows) <= 150000, "Límite de menciones excedido")
    seen = {}
    for at, n, r, kind in rows:
        try:
            check(c["role"] != "scratch", "Desde cero requiere texto sin anotaciones")
            d = resolve(n)
            t = d["text"]
            keys = {
                "CDM": (
                    "start_offset",
                    "end_offset",
                    "concept_class",
                    "concept_mention_string",
                ),
                "ner_lab": ("start_span", "end_span", "label", "text"),
                "DT4H": ("start", "end", "label", "span"),
                "corpus": ("start", "end", "label", "text"),
            }[kind]
            x, y, l, f = keys
            check(
                not {"segments", "fragments", "locations", "spans"} & r.keys()
                and all(re.fullmatch("[0-9]+", str(r[k])) for k in [x, y]),
                "Offsets inválidos o discontinuos no admitidos",
            )
            a, b = int(r[x]), int(r[y])
            if any(
                re.search("patient|episode|path|visit|encounter", k, re.I) for k in r
            ):
                warnings.append(at + " · se omiten identificadores y rutas")
            raw = {
                k: v
                for k, v in r.items()
                if k not in ("filename", "doc_id", "record_id")
                and not re.search(
                    "patient|episode|path|visit|encounter", k, re.IGNORECASE
                )
            }
            json.dumps(raw, allow_nan=False)
            mapped = {c["map"].get(k, k): v for k, v in raw.items()}
            attrs = {
                k: mapped.get(k) if mapped.get(k) in options else val(mapped.get(k))
                for k, options in c["attrs"].items()
            }
            check(
                all(
                    isinstance(
                        mapped.get(k + "_cue", mapped.get("qualifier_" + k)),
                        (str, type(None)),
                    )
                    for k in attrs
                ),
                "Señal inválida",
            )

            def extra(k, s, alt):
                return mapped.get(k + s, mapped.get(alt))

            scores = {k: extra(k, "_score", k + "_confidence") for k in attrs}
            cues = {k: extra(k, "_cue", "qualifier_" + k) for k in attrs}
            m = dict(
                id=uid(),
                doc_id=d["id"],
                start=a,
                end=b,
                label=r[l],
                text=r.get(f, t[a:b]) if kind == "corpus" else r[f],
                attrs=attrs,
                scores=scores,
                cues=cues,
                score=r.get("ner_score", r.get("score")),
                raw=[raw],
                state=raw.get("review_state", {})
                if kind == "corpus" and c["role"] == "draft"
                else {},
            )
            check(
                isinstance(m["state"], dict)
                and all(
                    k in ["mention", *attrs]
                    and v in ["pending", "corrected", "confirmed", "doubt"]
                    for k, v in m["state"].items()
                ),
                "Estado inválido",
            )
            check(
                all(
                    type(v) in (str, int, float, type(None))
                    for v in [*scores.values(), m["score"]]
                ),
                "Puntuación inválida",
            )
            if infer:
                add_label(labels, m["label"])
            validate(m, t, c)
            key = (d["id"], a, b, r[l])
            if key in seen:
                old = seen[key]
                check(
                    all(old[k] == m[k] for k in ["attrs", "scores", "cues", "score"]),
                    "Conflicto de atributos",
                )
                old["raw"].append(raw)
                warnings.append(at + " · duplicado agrupado")
                continue
            seen[key] = m
            d["items"].append(m)
        except Exception as e:
            errors.append(f"{at} · {e}")
    if any(f.endswith((" ner_lab", " DT4H")) for f in formats) and not any(
        f in ("TXT", "Corpus Parquet") for f in formats
    ):
        errors.append("La tabla de spans necesita TXT o corpus asociado")
    if not docs:
        errors.append("Faltan documentos con texto")
    if infer and not rows:
        c["role"] = "scratch"
    if rows and c["role"] == "prediction" and not infer:
        warnings.append(
            "Se conservarán las predicciones. Compruebe la versión del modelo antes de confirmar."
        )
    return list(docs.values()), dict(
        formats=sorted(set(formats)),
        documents=len(docs),
        empty=sum(not d["items"] for d in docs.values()),
        valid=len(seen),
        warnings=warnings,
        errors=errors,
        digest=digest.hexdigest(),
    )


def corpus(project, layer):
    import pyarrow as pa

    check(layer in ("original", "gold"), "Capa inválida")
    rows = []
    for d in project["docs"]:
        original = {m["id"]: m for m in d["items"]}
        if layer == "gold" and not d.get("gold", {}).get("done"):
            continue
        mentions = d["items"] if layer == "original" else d["gold"]["items"]
        ents = []
        for m in mentions:
            e = {k: m[k] for k in ("start", "end", "label", "text")}
            e.update(m["attrs"])
            e.update({k + "_score": v for k, v in m["scores"].items()})
            e.update({k + "_cue": v for k, v in m["cues"].items()})
            e.update(
                score=m.get("score"),
                review_state=m["state"],
                source_rows=original.get(m["id"], {}).get("raw", []),
            )
            ents.append(e)
        rows.append(
            dict(
                doc_id=d["id"],
                text=d["text"],
                entities_json=json.dumps(ents, ensure_ascii=False),
                n_entities=len(ents),
            )
        )
    check(rows, "No hay referencias congeladas")
    b = io.BytesIO()
    pq.write_table(pa.Table.from_pylist(rows), b)
    return b.getvalue()

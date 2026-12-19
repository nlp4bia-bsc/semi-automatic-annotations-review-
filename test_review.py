import json, io
import pytest
import pyarrow as pa
import pyarrow.parquet as pq
from werkzeug.datastructures import FileStorage
from app import create_app
from imports import parse
from metrics import frame, score
from lab.core.scoring import evaluate_spans, flatten

C = dict(
    name="Demo",
    labels=["X", "Y", "Z"],
    role="prediction",
    mode="assisted",
    attrs=dict(negation=["yes", "no"], uncertainty=["yes", "no"]),
    map={},
    model="synthetic",
    schema="1",
    cuts=[0.5, 0.75, 0.9],
    idle=5,
)
T = "á🙂\r\ntos tos"
TSV = "filename\tlabel\tstart_span\tend_span\ttext\nabc\tX\t4\t7\ttos\n"


def batch(**kw):
    return [
        (io.BytesIO(v.encode() if isinstance(v, str) else v), k) for k, v in kw.items()
    ]


def read(c=C, **kw):
    docs, r = parse([FileStorage(f, n) for f, n in batch(**kw)], c)
    assert not r["errors"], r
    return docs


def parquet(rows):
    b = io.BytesIO()
    pq.write_table(pa.Table.from_pylist(rows), b)
    return b.getvalue()


def test_import():
    assert not read(dict(C, role="scratch"), **{"abc.txt": T})[0]["items"]
    docs = read(**{"abc.txt": T, "b.txt": "", "a.tsv": TSV})
    assert docs[0]["items"][0]["start"] == 4 and not docs[1]["items"]
    entity = dict(start=8, end=11, label="X", text="tos", flag=True)
    c = dict(C, map={"flag": "negation"})
    corpus = parquet(
        [dict(doc_id="abc", text=T, n_entities=1, entities_json=json.dumps([entity]))]
    )
    table = parquet(
        [
            dict(
                filename="abc",
                start_span=4,
                end_span=7,
                text="tos",
                label="X",
                flag=False,
            )
        ]
    )
    items = read(c, doc=corpus, rows=table)[0]["items"]
    assert [a["attrs"]["negation"] for a in items] == ["yes", "no"] and items[0]["raw"][
        0
    ]["flag"] is True
    assert (
        read(dict(C, columns=["id", "full"]), doc=parquet([dict(id="abc", full=T)]))[0][
            "text"
        ]
        == T
    )
    dt = "filename\tlabel\tstart\tend\tspan\tner_score\tnegation\tcode\nabc\tX\t4\t7\ttos\t.4\tyes\t1\nabc\tX\t4\t7\ttos\t.4\tyes\t2\n"
    assert len(read(**{"abc.txt": T, "dt.tsv": dt})[0]["items"][0]["raw"]) == 2
    for files in [
        {
            "abc.txt": T,
            "abc.xyz": parquet([dict(doc_id="abc.xyz", text=T, entities_json="[]")]),
            "a.tsv": TSV.replace("abc", "abc.csv"),
        },
        {"abc.txt": T, "a.tsv": dt.replace("yes\t2", "no\t2")},
        {"abc.txt": T, "a.tsv": TSV.replace("4", "5")},
        {"abc.txt": T, "a.tsv": dt.replace("yes", "unknown")},
    ]:
        with pytest.raises(AssertionError):
            read(**files)


def test_cdm():
    a = dict(
        start_offset=4,
        end_offset=7,
        concept_class="X",
        concept_mention_string="tos",
        negation="yes",
        negation_confidence=0.7,
        concept_confidence=0.9,
        qualifier_negation="Sin",
    )
    o = dict(
        record_metadata=dict(text=T),
        annotations=[a, dict(a, controlled_vocabulary_namespace="ICD")],
    )
    obj = dict(nlp_output=o)
    m = read(**{"a.json": json.dumps([obj])})[0]["items"][0]
    assert m["score"] is None and m["scores"]["negation"] == 0.7 and len(m["raw"]) == 2
    del o["annotations"]
    assert not read(**{"a.json": json.dumps(obj)})[0]["items"]
    o["record_metadata"] = {}
    assert read(
        dict(C, links={"a.json:1": "a.txt"}), **{"a.txt": T, "a.json": json.dumps(obj)}
    )
    o["processing_success"] = False
    with pytest.raises(AssertionError):
        read(**{"a.json": json.dumps(obj)})


def m(i, end=None, label="X", neg="yes", unc="no", doc="d"):
    return dict(
        start=i,
        end=end or i + 1,
        doc_id=doc,
        label=label,
        text="x" * (end - i if end else 1),
        attrs=dict(negation=neg, uncertainty=unc),
    )


@pytest.mark.parametrize(
    "g,p",
    [
        ([m(0, 8)], [m(0, 4), m(0, 8)]),
        ([m(0, 8)], [m(0, 8), m(0, 4)]),
        ([m(0, 8)], [m(0, 5)]),
        ([m(0)], [m(0, label="Y")]),
        ([], [m(0)]),
        ([m(1)], []),
        ([], []),
        ([m(0), m(2), m(4)], [m(0), m(2), m(6, doc="empty")]),
    ],
)
def test_parity(g, p):
    r = score(g, p, C["labels"])
    json.dumps(r, sort_keys=True, allow_nan=False)
    ref = evaluate_spans(frame(g), frame(p), C["labels"])
    assert r["diagnostics"]["global_scores"] == flatten(ref["overall"])
    for k in C["labels"]:
        s = ref["entities"].get(k, {})
        assert r["diagnostics"]["by_label"].get(k, {}) == flatten(s)
        assert r["labels"][k]["f1"] == flatten(s).get("span_strict_f1", 0)
    if len(p) == 2:
        assert r["diagnostics"]["units"].get("UNCREDITED_EXACT", 0) == int(
            p[0]["end"] == 4
        )
    if len(p) == 3:
        assert r["strict"] == dict(
            tp=2, fp=1, fn=1, support=3, precision=0.6667, recall=0.6667, f1=0.6667
        )


def test_attrs():
    a = score([m(0), m(2), m(4)], [m(0), m(2, neg="no")], ["X"])["attributes"]
    assert (
        a["negation strict"]["recall"] == 0.5 and a["negation E2E"]["recall"] == 0.3333
    )
    a = score(
        [m(0, neg="ND"), m(2, unc="yes"), m(4, neg="no"), m(6, 9)],
        [m(0), m(2, neg=None, unc="yes"), m(4), m(6, 8)],
        ["X"],
    )["attributes"]
    assert a["uncertainty strict"]["tp"] == 1
    v = a["negation E2E"]
    assert (
        v["fp"] == v["fn"] == 2
        and v["abstentions"] == v["excluded_gold"] == v["excluded_predictions"] == 1
    )


def test_accounts(tmp_path):
    with pytest.raises(RuntimeError):
        create_app()
    app = create_app(tmp_path / "a", True)
    app.testing = True

    def client():
        cl = app.test_client()

        def send(op, code=200, **x):
            r = cl.post("/api/" + op, headers={"X-Review": "local"}, json=x)
            assert r.status_code == code, (op, r.data)
            return r.get_json(silent=True)

        return cl, send

    cl, a = client()
    _, b = client()
    assert cl.post("/api/home").status_code == 403
    a("login", name="admin", password="admin")
    login = dict(name="other", password="password")
    b("register", **login)
    b("login", 403, **login)
    b("home", 403)
    user = a("home")["users"][0]["id"]
    a("account", user=user, status="denied")
    b("login", 403, **login)
    a("account", user=user, status="active")
    b("login", **login)

    def project():
        data = {"config": json.dumps({k: v for k, v in C.items() if k != "mode"})}

        def send(op):
            r = cl.post(
                "/api/" + op,
                headers={"X-Review": "local"},
                data=dict(data, files=batch(**{"abc.txt": T, "a.tsv": TSV})),
            )
            assert r.status_code == 200, r.data
            return r.json

        data["confirm"] = send("preview")["digest"]
        return send("create")

    assert (
        cl.post(
            "/api/preview",
            headers={"X-Review": "local"},
            data={"config": json.dumps(dict(C, mode="blind"))},
        ).status_code
        == 400
    )
    p, other = project(), project()
    assert b("home")["projects"] == []
    b("queue", 403, **p)
    a("assign", 400, **p, username="missing", allow=True)
    a("assign", **p, username="other", allow=True)
    assert b("home")["projects"] == [
        dict(id=p["pid"], name="Demo", owner=False, users=[], total=1, submitted=0)
    ]
    b("queue", 403, **other)
    b("assign", 403, **p, username="other", allow=True)
    for op in ("export", "report", "audit", "publication", "brat", "corpus", "final"):
        b(op, 403, **p)
    doc = dict(**p, tab="a", doc=b("queue", **p)["docs"][0]["id"])
    ow = a("open", **doc)
    oid = ow["items"][0]["id"]
    a(
        "edit",
        **doc,
        sid=ow["sid"],
        v=0,
        id=oid,
        action="comment",
        field="mention",
        comment="private-owner",
    )
    guest = b("open", **doc)
    assert "private-owner" not in json.dumps(guest)
    args = dict(doc, sid=guest["sid"], id=guest["items"][0]["id"])
    b("edit", **args, v=0, action="comment", field="negation", comment="guest-secret")
    b("edit", **args, v=1, action="change", start=4, end=7, text="tos", label="Y")
    for v, field in enumerate(C["attrs"], 2):
        b("edit", **args, v=v, action="change", field=field, value="yes")
    b("edit", **args, v=4, action="submit")
    for send in (a, b):
        send("open", 403, **doc, judge=True)
    assert not a("queue", **p)["docs"][0]["ready"]
    a("edit", **doc, sid=ow["sid"], v=1, id=oid, action="reject")
    a("edit", **doc, sid=ow["sid"], v=2, action="submit")
    j = a("open", **doc, judge=True)
    assert j["others"] == [[]] and j["items"] == []
    a("edit", **doc, judge=True, sid=j["sid"], v=0, action="submit")
    assert a("report", **p)["evaluation"]["strict"]["fp"] == 1
    for op in ("audit", "export", "report", "publication"):
        payload = json.dumps(a(op, **p))
        assert user not in payload and "guest-secret" not in payload
    assert not b("queue", **p)["docs"][0]["frozen"]
    a("assign", **p, username="other", allow=False)
    b("queue", 403, **p)
    b("open", 403, **doc)
    a("assign", **p, username="other", allow=True)
    assert b("open", **doc)["items"][0]["comments"]["negation"] == "guest-secret"
    doc = dict(**other, tab="1", doc=a("queue", **other)["docs"][0]["id"])
    first = a("open", **doc)
    second = a("open", **dict(doc, tab="2"))
    assert not a("beat", **doc, sid=first["sid"])["live"]
    x = dict(doc, tab="2", sid=second["sid"], id=second["items"][0]["id"])
    a("edit", **x, v=0, action="change", start=8, end=11, text="tos", label="X")
    a("edit", 400, **x, v=0, action="reject")
    a("edit", **x, v=1, action="change", field="negation", value="yes")
    result = a("report", **other)
    assert (
        result["net"]["modified"]
        == result["net"]["bounds"]
        == result["net"]["negation"]
        == 1
    )
    assert all(v not in json.dumps(result) for v in [user, doc["doc"], x["id"], "tos"])
    for i in [2, 3]:
        a("edit", **x, v=i, action="undo")
    assert (
        a("report", **other)["net"]["modified"] == 0
        and a("report", **other)["actions"]["undo"] == 2
    )
    assert a("export", **other)["documents"][0]["original"][0]["start"] == 4
    assert not a("pause", **x)["live"]
    a("account", user=user, status="inactive")
    b("home", 403)
    a("password", 400, current="bad", password="newpassword")
    a("password", current="admin", password="newpassword")
    a("logout")
    a("login", 403, name="admin", password="admin")
    a("login", name="admin", password="newpassword")


def test_round_trip():
    from imports import corpus

    c = dict(
        C,
        role="draft",
        attrs={**C["attrs"], "course": ["acute", "chronic"]},
        map={"status": "course"},
    )
    txt = TSV.replace("text\n", "text\tstatus\tnegation\tnegation_score\n").replace(
        "tos\n", "tos\tacute\tyes\t0.80\n"
    )
    docs = read(c, **{"abc.txt": T, "a.tsv": txt})
    m = docs[0]["items"][0]
    m["state"] = {"negation": "confirmed", "mention": "corrected"}
    restored = read(c, table=corpus({"docs": docs}, "original"))[0]["items"][0]
    for key in ["start", "end", "label", "attrs", "scores", "state", "text"]:
        assert m[key] == restored[key]
    assert restored["raw"][0]["source_rows"][0]["status"] == "acute"


def test_fixture():
    from pathlib import Path

    def load(name):
        d = read(
            dict(C, labels=["Síntoma"]),
            **{f: Path("fixtures", f).read_text() for f in ["nota.txt", name]},
        )[0]
        return [dict(m, doc_id="nota") for m in d["items"]]

    assert (
        score(load("referencia.tsv"), load("modelo.tsv"), ["Síntoma"])["strict"]["f1"]
        == 0.6667
    )


def test_overlaps():
    ts = "filename\tlabel\tstart_span\tend_span\ttext\nabc\tX\t0\t5\tabcde\nabc\tY\t0\t5\tabcde\nabc\tZ\t1\t3\tbc\n"
    assert len(read(**{"abc.txt": "abcde", "a.tsv": ts})[0]["items"]) == 3
    with pytest.raises(AssertionError):
        read(**{"abc.txt": "abcde", "a.tsv": ts.replace("0\t5", "0;2\t5")})

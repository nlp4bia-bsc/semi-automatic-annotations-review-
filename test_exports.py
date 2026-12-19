import io
import json
import zipfile

import pyarrow.parquet as pq
from lab.core.spans import spans_from_corpus

from test_hardening import H, preview
from test_review import C


def test_local_exports_and_publication(local, tmp_path):
    client, post, _ = local
    c = dict(
        C,
        name="private-title",
        schema="private-schema",
        model="private-model",
        labels=["X", "PrivateCondition"],
        attrs={**C["attrs"], "private_field": ["private_value"]},
    )
    data = preview(client, c)
    p = client.post("/api/create", headers=H, data=data).json
    for op in ("final", "brat"):
        post(op, 400, **p)
    x = dict(p, doc=post("queue", **p)["docs"][0]["id"], tab="test")
    w = post("open", **x)
    m = w["items"][0]
    sid = w["sid"]
    w = post(
        "edit",
        **x,
        sid=sid,
        v=0,
        id=m["id"],
        field="negation",
        action="comment",
        comment="private-reviewer",
    )
    for k, v in [
        ("mention", None),
        ("negation", "yes"),
        ("uncertainty", "no"),
        ("private_field", "private_value"),
    ]:
        w = post(
            "edit",
            **x,
            sid=sid,
            v=w["v"],
            id=m["id"],
            field=k,
            value=v,
            action="confirm" if v is None else "change",
            reason="private_reason",
        )
    post("edit", **x, sid=sid, v=w["v"], action="submit")
    w = post("open", **x, judge=True)
    assert w["others"][0][0]["comments"]["negation"] == "private-reviewer"
    assert "comments" not in w["items"][0]
    post(
        "edit",
        **x,
        sid=w["sid"],
        judge=True,
        v=0,
        id=m["id"],
        field="mention",
        action="comment",
        comment="private-judge",
    )
    post("edit", **x, sid=w["sid"], judge=True, action="submit", v=1)
    z = zipfile.ZipFile(io.BytesIO(client.post("/api/brat", headers=H, json=p).data))
    assert all(
        b"private-judge" not in z.read(n) and b"private-reviewer" not in z.read(n)
        for n in z.namelist()
    )
    assert z.read("note_000001.txt").decode() == "á🙂\r\ntos tos"
    assert "T1\tX 4 7\ttos" in z.read("note_000001.ann").decode()
    assert "private_field T1 private_value" in z.read("note_000001.ann").decode()
    path = tmp_path / "test.parquet"
    path.write_bytes(client.post("/api/final", headers=H, json=p).data)
    assert "private-judge" not in str(pq.read_table(path).to_pylist())
    assert "private-reviewer" not in str(pq.read_table(path).to_pylist())
    assert spans_from_corpus(path).iloc[0].start_span == 4
    assert (
        json.loads(pq.read_table(path)["entities_json"][0].as_py())[0]["private_field"]
        == "private_value"
    )
    r = post("publication", **p)
    payload = json.dumps(r).lower()
    for secret in [
        "private",
        "tos",
        "admin",
        x["doc"],
        m["id"],
        p["pid"],
        "local_legend",
    ]:
        assert secret not in payload
    assert r["evaluation"]["strict"]["tp"] == 1
    assert r["study"]["submitted"]["labels"]["L01"]["F03"] == 1
    assert (
        post("report", **p)["study"]["submitted"]["labels"]["X"]["private_field"] == 1
    )

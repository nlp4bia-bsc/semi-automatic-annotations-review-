"""Defensive checks and deterministic synthetic study fixtures."""

import ast
import io
import json
import sqlite3
from pathlib import Path
import storage
from app import create_app
from metrics import score
from study import interval
from test_review import C, TSV, T, m

H = {"X-Review": "local"}


def preview(client, config=C):
    form = {
        "files": [
            (io.BytesIO(T.encode()), "abc.txt"),
            (io.BytesIO(TSV.encode()), "a.tsv"),
        ],
        "config": json.dumps(config),
    }
    r = client.post("/api/preview", headers=H, data=form)
    assert r.status_code == 200 and not r.json["errors"]
    return dict(confirm=r.json["digest"], config=form["config"])


def work(local):
    client, post, _ = local
    form = preview(client)
    p = client.post("/api/create", headers=H, data=form).json
    doc = post("queue", **p)["docs"][0]["id"]
    x = dict(p, doc=doc, tab="test")
    w = post("open", **x)
    return p, dict(x, id=w["items"][0]["id"], sid=w["sid"])


def test_static_queries():
    for name in ["app.py", "storage.py"]:
        for node in ast.walk(ast.parse(Path(name).read_text())):
            if not isinstance(node, ast.Call):
                continue
            f = node.func
            if (
                isinstance(f, ast.Attribute)
                and f.attr in ("execute", "executemany", "executescript")
            ) or (isinstance(f, ast.Name) and f.id == "q"):
                assert isinstance(node.args[0], ast.Constant), (name, node.lineno)


def test_auth_headers_and_confirmation(local):
    client, post, path = local
    assert path.stat().st_mode & 0o077 == 0
    for h in [
        {},
        dict(H, Origin="https://example.org"),
        {**H, "Sec-Fetch-Site": "cross-site"},
    ]:
        assert client.post("/api/home", headers=h, json={}).status_code == 403
    assert (
        client.post(
            "/api/home",
            headers=H,
            json={},
            environ_overrides={"REMOTE_ADDR": "192.0.2.10"},
        ).status_code
        == 403
    )
    assert client.post("/api/home", headers=H, json=[]).status_code == 400
    assert (
        client.post("/api/home", headers=H, json={"data": "a" * 1048576}).status_code
        == 413
    )
    assert client.get("/").headers["X-Frame-Options"] == "DENY"
    post("login", 400, name=["name"], password="x")
    config = dict(C, name="L'étude · O'Neill; 2026")
    form = preview(client, config)
    assert not post("home")["projects"]
    assert (
        client.post(
            "/api/create", headers=H, data=dict(form, config=json.dumps(C))
        ).status_code
        == 400
    )
    form = preview(client, config)
    assert client.post("/api/create", headers=H, data=form).status_code == 200
    assert client.post("/api/create", headers=H, data=form).status_code == 400
    assert post("home")["projects"][0]["name"] == config["name"]
    post("queue", 403, pid=config["name"])
    for _ in range(8):
        post("login", 403, name="unknown", password="ignored")
    post("login", 429, name="unknown", password="ignored")


def test_tick_isolation_and_idle(local, monkeypatch):
    client, post, path = local
    p, x = work(local)
    with sqlite3.connect(path) as db:
        db.executescript("""
  CREATE TRIGGER immutable_notes BEFORE UPDATE ON notes BEGIN SELECT RAISE(ABORT,'note write'); END;
  CREATE TRIGGER immutable_projects BEFORE UPDATE ON projects BEGIN SELECT RAISE(ABORT,'project write'); END;
  """)
        start = db.execute("SELECT start FROM clocks").fetchone()[0]
    monkeypatch.setattr("app.time.time", lambda: start + 2)
    assert post("beat", age=2, **x)["active"] == 2
    monkeypatch.setattr("app.time.time", lambda: start + 6)
    assert post("beat", age=6, **x) == dict(live=False, active=5)
    assert not post("beat", age=0, **x)["live"]
    assert post("report", **p)["actions"]["idle"] == 1
    y = dict(p, doc=x["doc"], tab="second")
    s = post("open", **y)
    monkeypatch.setattr("app.time.time", lambda: start + 30)
    assert post("beat", **y, sid=s["sid"]) == dict(live=False, active=0)
    assert post("report", **p)["actions"]["interrupted"] == 1


def test_net_and_actions(local):
    _, post, _ = local
    p, x = work(local)

    def change(v, **kw):
        post("edit", **x, v=v, action="change", **kw)

    change(0, label="Y", text="tos", start=8, end=11)
    change(1, field="negation", value="yes")
    change(2, field="uncertainty", value="yes")
    post("edit", **x, v=3, action="undo")
    change(4, field="uncertainty", value="no")
    post("edit", **x, v=5, action="submit")
    r = post("report", **p)["study"]
    a = r["submitted"]
    assert a["reviews"] == 1 and r["draft"]["reviews"] == 0
    assert a["totals"]["modified"] == 1 and a["totals"]["field_changes"] == 4
    assert a["actions"]["value_changes"] == 5 and a["actions"]["undo"] == 1
    assert a["labels"]["X"]["negation"] == a["labels"]["X"]["bounds"] == 1
    assert a["labels"]["Y"]["final"] == 1
    assert a["transitions"] == [dict(origin="X", destination="Y", n=1)]
    assert a["mean_active_ci95"] is None
    assert all(f["filled"] == f["changed"] == f["eligible"] == 1 for f in a["fields"])
    assert not any(v in json.dumps(r) for v in [x["id"], x["doc"], x["sid"], "tos"])
    judge = post("open", **p, doc=x["doc"], tab="j", judge=True)
    post(
        "edit",
        **p,
        doc=x["doc"],
        tab="j",
        judge=True,
        sid=judge["sid"],
        v=0,
        action="submit",
    )
    assert post("report", **p)["study"]["adjudicated"]["totals"]["modified"] == 0


def test_migration(tmp_path):
    path = tmp_path / "legacy.sqlite"
    old = dict(
        id="note",
        text=T,
        items=[],
        reviews={"r": dict(items=[], v=1, undo=[], done=True)},
        events=[],
        audit=[],
        sessions=[
            dict(
                id="s",
                tab="t",
                start=1,
                last=4,
                active=3,
                user="r",
                judge=False,
                live=False,
                measured=True,
            )
        ],
    )
    with sqlite3.connect(path) as db:
        db.execute("create table projects(id text primary key,body text)")
        db.execute(
            "insert into projects values(?,?)",
            (
                "p",
                json.dumps(
                    dict(config=C, evaluator="legacy", docs=[old], runs=[{"v": 1}])
                ),
            ),
        )
    for _ in range(2):
        create_app(path, True)
    with sqlite3.connect(path) as db:
        db.row_factory = sqlite3.Row
        assert "docs" not in json.loads(
            db.execute("select body from projects").fetchone()[0]
        )
        docs = list(storage.project_docs(db, "p", True))
        assert (
            len(docs) == 1
            and docs[0]["text"] == T
            and docs[0]["sessions"][0]["active"] == 3
        )
        assert storage.queue(db, "p", "r", True)[0]["status"] == "Enviado"
        assert db.execute("select count(*) from evaluations").fetchone()[0] == 1
        assert not db.execute("pragma foreign_key_check").fetchall()


def test_agreement_interval():
    a = [m(1), m(3, neg="no"), m(6, neg="ND")]
    r = score(a, a, ["X"], C)["concordance"]
    assert r["negation"] == dict(n=2, excluded=1, same=2, agreement=1, kappa=1)
    assert r["uncertainty"]["kappa"] is None
    assert interval([(2, 4), (1, 2)]) == dict(
        low=0.5, high=0.5, documents=2, valid=1000
    )


def test_comment_fields_and_undo(local):
    client, post, _ = local
    p, x = work(local)
    for path in ("/DT4H-Guide.pdf", "/docs/DT4H-Guide.pdf", "/public/DT4H-Guide.pdf"):
        assert client.get(path).status_code == 404

    def write(v, field, value, status=200):
        return post(
            "edit", status, **x, action="comment", field=field, comment=value, v=v
        )

    original = post("export", **p)["documents"][0]["original"]
    write(0, "mention", "First")
    write(0, "negation", "Stale", 400)
    write(1, "negation", "Too long" * 300, 400)
    write(1, "unknown", "test", 400)
    write(1, "negation", "Second")
    w = write(2, "mention", "Edited")
    assert w["items"][0]["comments"] == {"mention": "Edited", "negation": "Second"}
    assert w["items"][0]["state"] == {}
    w = write(3, "negation", "")
    assert w["items"][0]["comments"] == {"mention": "Edited"}
    w = post("edit", **x, v=4, action="undo")
    assert w["items"][0]["comments"]["negation"] == "Second"
    doc = post("export", **p)["documents"][0]
    assert doc["original"] == original
    assert post("report", **p)["net"]["modified"] == 0


def test_simple_import_and_project_labels(local):
    client, post, _ = local
    config = dict(name="Synthetic")
    files = [
        (io.BytesIO(T.encode()), "abc.txt"),
        (io.BytesIO(T.encode()), "second.txt"),
    ]
    data = {"config": json.dumps(config)}
    result = client.post("/api/preview", headers=H, data=dict(data, files=files)).json
    assert result["empty"] == 2 and not post("home")["projects"]
    p = client.post(
        "/api/create", headers=H, data=dict(data, confirm=result["digest"])
    ).json
    queue = post("queue", **p)
    assert queue["config"]["labels"] == []
    assert post("export", **p)["config"]["role"] == "scratch"
    doc = dict(p, doc=queue["docs"][0]["id"], tab="test")
    w = post("open", **doc)
    x = dict(doc, sid=w["sid"], action="add", start=4, end=7, v=0)
    for invalid in ("", " ", "a\tb", "b" * 97):
        post("edit", 400, **x, label=invalid, text="tos")
    post("edit", 400, **x, label="Bad", text="xxx")
    assert post("queue", **p)["config"]["labels"] == []
    edited = post("edit", **x, label="Hallazgo", text="tos")
    assert edited["labels"] == ["Hallazgo"]
    post("edit", 400, **x, label="Stale", text="tos")
    again = post("open", **doc)
    assert again["items"][0]["label"] == "Hallazgo"
    post(
        "edit",
        **dict(x, sid=again["sid"], action="change", v=1),
        id=again["items"][0]["id"],
        label="Síntoma",
        text="tos",
    )
    assert post("queue", **p)["config"]["labels"] == ["Hallazgo", "Síntoma"]
    assert post("export", **p)["documents"][0]["original"] == []
    second = client.post("/api/create", headers=H, data=preview(client, config)).json
    assert post("queue", **second)["config"]["labels"] == ["X"]

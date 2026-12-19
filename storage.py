"""SQLite project storage. All runtime SQL uses bound parameters."""

import json, sqlite3, zlib
from collections import defaultdict


def encode(x):
    return zlib.compress(
        json.dumps(
            x, ensure_ascii=False, separators=(",", ":"), allow_nan=False
        ).encode(),
        1,
    )


def decode(x):
    return json.loads(zlib.decompress(x))


def connect(path):
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA trusted_schema=OFF")
    db.setconfig(sqlite3.SQLITE_DBCONFIG_DEFENSIVE, True)
    db.setlimit(sqlite3.SQLITE_LIMIT_ATTACHED, 0)
    return db


def setup(db):
    db.executescript("""
 CREATE TABLE IF NOT EXISTS notes(
 id TEXT PRIMARY KEY, pid TEXT NOT NULL REFERENCES projects(id), ord INTEGER NOT NULL,
 source BLOB NOT NULL, work BLOB, UNIQUE(pid,ord));
 CREATE TABLE IF NOT EXISTS progress(
 doc TEXT REFERENCES notes(id), reviewer TEXT NOT NULL, done INTEGER NOT NULL CHECK(done IN(0,1)),
 PRIMARY KEY(doc,reviewer)) WITHOUT ROWID;
 CREATE TABLE IF NOT EXISTS clocks(
 id TEXT PRIMARY KEY, doc TEXT NOT NULL REFERENCES notes(id), user TEXT NOT NULL,
 tab TEXT NOT NULL, judge INTEGER NOT NULL, start REAL NOT NULL, last REAL NOT NULL,
 active REAL NOT NULL, live INTEGER NOT NULL, measured INTEGER NOT NULL, activity REAL NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS one_clock ON clocks(user) WHERE live=1;
 CREATE INDEX IF NOT EXISTS by_note ON clocks(doc);
 CREATE INDEX IF NOT EXISTS by_user ON access(user,pid);
 CREATE TABLE IF NOT EXISTS timeline(doc TEXT NOT NULL REFERENCES notes(id), body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS by_event ON timeline(doc);
 CREATE TABLE IF NOT EXISTS evaluations(pid TEXT NOT NULL REFERENCES projects(id), data BLOB NOT NULL);
 CREATE INDEX IF NOT EXISTS by_project ON evaluations(pid);
 """)
    with db:
        db.execute("BEGIN IMMEDIATE")
        for row in db.execute("SELECT id,body FROM projects"):
            p = json.loads(row["body"])
            if "docs" not in p:
                continue
            pid = row["id"]
            db.execute(
                "UPDATE projects SET body=? WHERE id=?",
                (json.dumps(dict(config=p["config"], evaluator=p["evaluator"])), pid),
            )
            insert(db, pid, p["docs"])
            for run in p.get("runs", []):
                record(db, pid, run)
        db.execute("PRAGMA user_version=2")


def record(db, pid, run):
    db.execute("INSERT INTO evaluations VALUES(?,?)", (pid, encode(run)))


def insert(db, pid, docs):
    db.executemany(
        "INSERT INTO notes(id,pid,ord,source) VALUES(?,?,?,?)",
        (
            (d["id"], pid, i, encode(dict(text=d["text"], items=d["items"])))
            for i, d in enumerate(docs)
        ),
    )
    for d in docs:
        if d.get("reviews") or d.get("events") or "gold" in d:
            save(db, d)
        for s in d.get("sessions", []):
            add_clock(db, d["id"], s, False)
            if s["live"]:
                log(db, d["id"], s["user"], "interrupted", s["last"], s["id"])


def save(db, d):
    work = {k: d[k] for k in ("reviews", "audit", "events", "gold") if k in d}
    db.execute("UPDATE notes SET work=? WHERE id=?", (encode(work), d["id"]))
    entries = list(d["reviews"].items())
    if "gold" in d:
        entries.append(("gold", d["gold"]))
    db.executemany(
        "INSERT INTO progress VALUES(?,?,?) ON CONFLICT(doc,reviewer) DO UPDATE SET done=excluded.done WHERE done<>excluded.done",
        ((d["id"], u, w["done"]) for u, w in entries),
    )


def unpack(r):
    d = dict(
        id=r["id"], **decode(r["source"]), reviews={}, audit=[], events=[], sessions=[]
    )
    if r["work"]:
        d.update(decode(r["work"]))
    return d


def project_docs(db, pid, history):
    clocks = defaultdict(list)
    logs = defaultdict(list)
    if history:
        for s in db.execute(
            "SELECT c.* FROM notes n JOIN clocks c ON c.doc=n.id WHERE n.pid=? ORDER BY c.rowid",
            (pid,),
        ):
            clocks[s["doc"]].append(dict(s))
        for r in db.execute(
            "SELECT t.* FROM notes n JOIN timeline t ON t.doc=n.id WHERE n.pid=? ORDER BY t.rowid",
            (pid,),
        ):
            logs[r["doc"]].append(json.loads(r["body"]))
    for row in db.execute(
        "SELECT id,source,work FROM notes WHERE pid=? ORDER BY ord", (pid,)
    ):
        d = unpack(row)
        if history:
            d["sessions"] = clocks[d["id"]]
            d["events"] = sorted(d["events"] + logs[d["id"]], key=lambda e: e["at"])
        yield d


def queue(db, pid, user, admin, blind):
    rows = db.execute(
        """SELECT n.id, p.done, g.done frozen,
 (SELECT count(*) FROM progress WHERE doc=n.id AND reviewer!='gold' AND done=1) completed
 FROM notes n LEFT JOIN progress p ON p.doc=n.id AND p.reviewer=?
 LEFT JOIN progress g ON g.doc=n.id AND g.reviewer='gold'
 WHERE n.pid=? ORDER BY n.ord""",
        (user, pid),
    )
    return [
        dict(
            id=r["id"],
            status="Sin revisar"
            if r["done"] is None
            else "Enviado"
            if r["done"]
            else "Borrador",
            ready=bool(admin and r["completed"] >= (2 if blind else 1)),
            frozen=bool(admin and r["frozen"]),
        )
        for r in rows
    ]


def add_clock(db, doc, s, live):
    db.execute(
        "INSERT INTO clocks VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        (
            s["id"],
            doc,
            s["user"],
            s["tab"],
            s["judge"],
            s["start"],
            s["last"],
            s["active"],
            live,
            s["measured"],
            s["last"],
        ),
    )


def log(db, doc, u, kind, now, sid):
    db.execute(
        "INSERT INTO timeline VALUES(?,?)",
        (doc, json.dumps(dict(actor=u, at=now, kind=kind, session=sid))),
    )


def tick(db, s, now, idle, kind=None, age=None):
    if not s["live"]:
        return False
    last = s["last"]
    activity = s["activity"]
    if now - last > 10 or now < last:
        kind = "interrupted"
        end = last
    else:
        if age is not None and now - age <= activity + idle:
            activity = max(activity, now - age)
        end = max(last, min(now, activity + idle))
        if now >= activity + idle:
            kind = "idle"
    db.execute(
        "UPDATE clocks SET active=active+?,last=?,activity=?,live=? WHERE id=?",
        (end - last, end, activity, kind is None, s["id"]),
    )
    if kind:
        log(db, s["doc"], s["user"], kind, now, s["id"])
    return kind is None


def stop(db, user, now):
    s = db.execute(
        """SELECT c.*,p.body FROM clocks c JOIN notes n ON n.id=c.doc
 JOIN projects p ON p.id=n.pid WHERE c.user=? AND live=1""",
        (user,),
    ).fetchone()
    if s:
        tick(db, s, now, json.loads(s["body"])["config"]["idle"], "pause")
        log(db, s["doc"], user, "close", now, s["id"])

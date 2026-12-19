import exports
from study import Study
import storage as store
import copy
import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
from collections import Counter, defaultdict
from contextlib import closing

from flask import current_app, Flask, abort, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from imports import add_label, corpus, check, parse, uid, validate
from metrics import VERSION, band, changes, percentiles, score


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def permit(ok):
    if not ok:
        abort(403)


def applicable(c, m, k):
    return m["label"] in c.get("applies", {}).get(k, c["labels"])


def initial(d, c):
    return (
        []
        if c["mode"] == "blind"
        else [{k: v for k, v in m.items() if k != "raw"} for m in d["items"]]
    )


def blank(items):
    return dict(items=items, v=0, done=False, undo=[])


def public(w):
    return {k: w[k] for k in ("items", "v", "done")}


def event(d, user, kind, **kwargs):
    d["events"].append(dict(at=time.time(), actor=user, kind=kind, **kwargs))


def restore(items, patch):
    if isinstance(patch, list):
        return patch  # migrated v1 snapshot
    items = [a for a in items if a["id"] != patch["id"]]
    if patch["old"]:
        items.insert(patch["index"], patch["old"])
    return items


def edit(d, w, c, x, user, judge):
    check(
        not w["done"] and w["v"] == x["v"],
        "Versión distinta o cerrada. Recargue antes de continuar.",
    )
    action = x["action"]
    key = x.get("field", "mention")
    check(key in ["mention", *c["attrs"]], "Campo desconocido")
    if action in ("add", "submit"):
        key = "mention"
    before = w["items"]
    items = list(before)
    idx = next((i for i, a in enumerate(items) if a["id"] == x.get("id")), None)
    m = None
    if idx is not None:
        m = items[idx] = copy.deepcopy(items[idx])
    if action == "undo":
        check(w["undo"], "Sin operaciones")
        patch = w["undo"].pop()
        items = restore(items, patch)
        if isinstance(patch, dict):
            key = patch["field"]
            m = next(a for a in before + items if a["id"] == patch["id"])
    else:
        if action == "submit":
            for a in items:
                for k in ["mention", *c["attrs"]]:
                    if not applicable(c, a, k):
                        continue
                    check(
                        k == "mention"
                        or a["attrs"][k] is not None
                        or (not judge and a["state"].get(k) == "doubt"),
                        "Falta valor de atributo",
                    )
                    check(
                        a["state"].get(k)
                        in (
                            ["confirmed", "corrected"]
                            if judge
                            else ["confirmed", "corrected", "doubt"]
                        ),
                        "Quedan decisiones pendientes",
                    )
            w["done"] = True
        elif action == "add":
            m = dict(
                id=uid(),
                doc_id=d["id"],
                label=x["label"],
                attrs=dict.fromkeys(c["attrs"]),
                scores={},
                cues={},
                state={"mention": "corrected"},
                **{k: x[k] for k in ["start", "end", "text"]},
            )
            items.append(m)
        else:
            check(m, "Seleccione una mención")
            check(key == "mention" or applicable(c, m, key), "Campo no aplicable")
            if action == "comment":
                text = x.get("comment")
                check(
                    isinstance(text, str) and len(text) <= 1500, "Comentario inválido"
                )
                comments = m.setdefault("comments", {})
                if text.strip():
                    comments[key] = text.strip()
                else:
                    comments.pop(key, None)
                if not comments:
                    m.pop("comments", None)
            elif action == "reject" and key == "mention":
                items.remove(m)
            elif action in ["confirm", "reject", "doubt", "change"]:
                if action == "change":
                    if key == "mention":
                        for k in ("start", "end", "text", "label"):
                            m[k] = x[k]
                    else:
                        m["attrs"][key] = x["value"]
                if key != "mention":
                    if action == "reject":
                        m["attrs"][key] = None
                    if action in ("confirm", "change"):
                        check(
                            m["attrs"][key] is not None,
                            "Elija un valor o no determinable",
                        )
                m["state"][key] = {
                    "confirm": "confirmed",
                    "reject": "pending",
                    "doubt": "doubt",
                    "change": "corrected",
                }[action]
            else:
                raise ValueError("Acción inválida")
        if action != "submit":
            idx = next(
                (i for i, a in enumerate(before) if a["id"] == m["id"]), len(before)
            )
            w["undo"].append(
                dict(
                    id=m["id"],
                    index=idx,
                    old=before[idx] if idx < len(before) else None,
                    field=key,
                )
            )
    for a in items:
        validate(a, d["text"], c)
    check(
        len(set((a["start"], a["end"], a["label"]) for a in items)) == len(items),
        "Mención duplicada",
    )
    w.update(items=items, v=w["v"] + 1)
    if action == "undo" and isinstance(patch, list):
        last = next(
            (
                log
                for log in reversed(d["audit"])
                if log["actor"] == user
                and log["judge"] == judge
                and log["before"] == items
                and log["after"] == before
            ),
            None,
        )
        if last:
            key = last["field"]
            m = next((a for a in before + items if a["id"] == last["mid"]), None)
    if action == "submit":
        m = None
    kind = "adjudicate" if judge and action == "submit" else action
    event(
        d,
        user,
        kind,
        field=key,
        mid=m["id"] if m else None,
        judge=judge,
        personal=True,
        source="keyboard" if x.get("source") == "keyboard" else "button",
    )
    d["audit"].append(
        dict(
            **d["events"][-1],
            before=[a for a in before if m and a["id"] == m["id"]],
            after=[a for a in items if m and a["id"] == m["id"]],
            reason=str(x.get("reason", ""))[:300],
            version=w["v"],
        )
    )
    event(d, user, "save", judge=judge)


def adjudicated(items, c):
    return [
        dict(
            m,
            attrs={
                k: v if applicable(c, m, k) else "ND" for k, v in m["attrs"].items()
            },
        )
        for m in items
    ]


def report(p):
    c = p["config"]
    docs = p["docs"]
    study = Study(c)
    gold = []
    pred = []
    left = []
    right = []
    actions = Counter()
    net = Counter()
    states = defaultdict(Counter)
    activity = defaultdict(Counter)
    unchanged = Counter()
    denominators = 0
    times = []
    rates = []
    elapsed = []
    done = empty = frozen = keys = total = agreement = 0
    documents = pending = 0
    for d in docs:
        study.add(d, initial(d, c))
        documents += 1
        pending += not any(w["done"] for w in d["reviews"].values())
        reviews = d["reviews"]
        completed = [w for w in reviews.values() if w["done"]]
        if len(completed) >= 2:
            agreement += 1
            left += completed[0]["items"]
            right += completed[1]["items"]
        if d.get("gold", {}).get("done"):
            frozen += 1
            gold += adjudicated(d["gold"]["items"], c)
            pred += d["items"]
        for log in d["audit"]:
            if not log["mid"]:
                continue
            mention = next(
                (m for m in log["before"] + log["after"] if m["id"] == log["mid"]), None
            )
            if not mention:
                continue
            k = log["field"]
            v = mention.get("score") if k == "mention" else mention["scores"].get(k)
            activity[
                " / ".join(
                    [
                        "adjudicación" if log["judge"] else "revisión",
                        mention["label"],
                        k,
                        band(v, c["cuts"]),
                    ]
                )
            ][log["kind"]] += 1
        for e in d["events"]:
            actions[e["kind"]] += 1
            if "source" in e and e["kind"] != "comment":
                total += 1
                keys += e["source"] == "keyboard"
        for u, w in reviews.items():
            done += w["done"]
            empty += w["done"] and not w["items"]
            net.update(changes(initial(d, c), w["items"]))
            originals = {a["id"]: a for a in initial(d, c)}
            for m in w["items"]:
                for k in ["mention", *c["attrs"]]:
                    if not applicable(c, m, k):
                        continue
                    old = originals.get(m["id"])
                    if (
                        old
                        and m["state"].get(k) == "confirmed"
                        and (
                            all(m[f] == old[f] for f in ("label", "start", "end"))
                            if k == "mention"
                            else m["attrs"][k] == old["attrs"][k]
                        )
                    ):
                        unchanged[k] += 1
                    v = m.get("score") if k == "mention" else m["scores"].get(k)
                    states[" / ".join([m["label"], k, band(v, c["cuts"])])][
                        m["state"].get(k, "pending")
                    ] += 1
            if w["done"]:
                sessions = [
                    s
                    for s in d["sessions"]
                    if s["user"] == u and not s["judge"] and s.get("measured", True)
                ]
                active = sum(s["active"] for s in sessions)
                times.append(active)
                elapsed.append(
                    max(s["last"] for s in sessions) - min(s["start"] for s in sessions)
                )
                count = len(w["items"]) + changes(initial(d, c), w["items"])["removed"]
                denominators += count
                if count:
                    rates.append(active / count)
    return dict(
        study=study.result(),
        mode=c["mode"],
        documents=documents,
        submitted=done,
        reviewed_empty=empty,
        frozen=frozen,
        pending_documents=pending,
        actions=dict(actions),
        unchanged_confirmations=dict(unchanged),
        by_field={k: dict(v) for k, v in activity.items()},
        reviewed_mentions=denominators,
        net=dict(net),
        states={k: dict(v) for k, v in states.items()},
        keyboard=keys,
        decisions=total,
        shortcut_ratio=round(keys / total, 4) if total else None,
        active_seconds=percentiles(times),
        elapsed_seconds=percentiles(elapsed),
        seconds_per_mention=percentiles(rates),
        agreement_docs=agreement,
        agreement=score(left, right, c["labels"], agreement_config=c)
        if agreement
        else None,
        evaluation=score(gold, pred, c["labels"])
        if frozen and c["role"] == "prediction"
        else None,
        evaluator=VERSION,
        schema=c["schema"],
        model=c["model"],
    )


def create_app(path="demo.sqlite", demo=False):
    if not demo:
        raise RuntimeError("Solo demo local sintética")
    if os.path.islink(path):
        raise RuntimeError("La base debe ser un fichero local ordinario")
    app = Flask(__name__, static_folder="dist", static_url_path="")
    app.extensions["preview_cache"] = {}
    app.config.update(
        MAX_FORM_MEMORY_SIZE=512 * 1024,
        MAX_FORM_PARTS=1024,
        MAX_CONTENT_LENGTH=32 * 1024**2,
        TRUSTED_HOSTS=["127.0.0.1", "localhost"],
    )
    with closing(store.connect(path)) as db:
        db.executescript("""
  create table if not exists users(id text primary key,name text unique,pw text,status text,admin integer,zoom integer default 100);
  create table if not exists sessions(token text primary key,user text,expires real);
  create table if not exists registrations(at real);
  create table if not exists attempts(at real);
  create table if not exists projects(id text primary key,body text);
  create table if not exists access(pid text,user text,primary key(pid,user));
  """)
        store.setup(db)
        if not db.execute("select 1 from users").fetchone():
            db.execute(
                "insert into users values(?,'admin',?,'active',1,100)",
                (uid(), generate_password_hash("admin")),
            )
            db.commit()

    os.chmod(path, 0o600)

    @app.before_request
    def local_only():
        # Reject stale copies even if an old deployment left a PDF in dist.
        if request.path.lower().endswith(".pdf"):
            abort(404)
        permit(
            request.remote_addr in ("127.0.0.1", "::1")
            and request.headers.get("Sec-Fetch-Site") not in ("cross-site", "same-site")
        )

    @app.get("/")
    def home():
        return app.send_static_file("index.html")

    @app.after_request
    def headers(res):
        res.headers.update(
            {
                "Cache-Control": "no-store",
                "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "X-Frame-Options": "DENY",
                "Cross-Origin-Resource-Policy": "same-origin",
                "Permissions-Policy": "microphone=(), camera=(), geolocation=()",
            }
        )
        return res

    @app.post("/api/<op>")
    def api(op):
        permit(
            request.headers.get("X-Review") == "local"
            and request.headers.get("Origin", request.host_url.rstrip("/"))
            == request.host_url.rstrip("/")
        )
        if op not in ("preview", "create"):
            request.max_content_length = 1024 * 1024
            if not request.is_json:
                abort(415)
        with closing(store.connect(path)) as db:
            db.row_factory = sqlite3.Row
            if op in ("home", "queue", "preview", "export", "corpus"):
                db.execute("BEGIN")
            else:
                db.execute("BEGIN IMMEDIATE")
            try:
                x = request.get_json() if request.is_json else {}
                check(isinstance(x, dict), "Solicitud inválida")
                for k in (
                    "pid",
                    "doc",
                    "id",
                    "sid",
                    "user",
                    "field",
                    "action",
                    "status",
                    "token",
                    "name",
                    "password",
                    "current",
                    "reason",
                ):
                    if k in x:
                        check(
                            isinstance(x[k], str) and len(x[k]) <= 512, "Campo inválido"
                        )
                result = dispatch(db, op, x)
                db.commit()
                return result
            except sqlite3.IntegrityError:
                return jsonify(error="Registro duplicado o no válido"), 400
            except sqlite3.ProgrammingError:
                return jsonify(error="Solicitud no válida"), 400
            except sqlite3.DatabaseError:
                return jsonify(error="Almacenamiento no disponible. Reintente."), 503
            except (
                TypeError,
                KeyError,
                AttributeError,
                RecursionError,
                OverflowError,
                UnicodeError,
            ):
                return jsonify(error="Formato no válido"), 400
            except ValueError as exc:
                return jsonify(error=str(exc)[:240]), 400

    return app


def dispatch(db, op, x):
    q = db.execute
    now = time.time()
    token = digest(request.cookies.get("review", ""))
    if op in ["register", "login"]:
        name = x["name"]
        pw = x["password"]
        check(
            isinstance(pw, str)
            and len(pw) <= 256
            and re.fullmatch(r"[\w.-]{1,48}", name),
            "Usuario o contraseña inválidos",
        )
        q("DELETE FROM sessions WHERE expires<=?", (now,))
        if op == "register":
            q("DELETE FROM registrations WHERE at<?", (now - 60,))
            if q("SELECT count(*) FROM registrations").fetchone()[0] >= 8:
                return jsonify(error="Espere un minuto"), 429
            q("INSERT INTO registrations VALUES(?)", (now,))
            if q("SELECT 1 FROM users WHERE name=?", (name,)).fetchone():
                return jsonify(error="Nombre no disponible"), 400
            check(len(pw) >= 8, "Mínimo 8 caracteres")
            q(
                "insert into users values(?,?,?,'pending',0,100)",
                (uid(), name, generate_password_hash(pw)),
            )
            return {}
        q("delete from attempts where at<?", (now - 60,))
        if q("select count(*) from attempts").fetchone()[0] >= 8:
            return jsonify(error="Espere un minuto"), 429
        row = q("select * from users where name=?", (name,)).fetchone()
        if (
            not row
            or not check_password_hash(row["pw"], pw)
            or row["status"] != "active"
        ):
            q("insert into attempts values(?)", (now,))
            return jsonify(error="Acceso no autorizado o pendiente"), 403
        raw = secrets.token_urlsafe(32)
        q("delete from sessions where token=?", (token,))
        q("insert into sessions values(?,?,?)", (digest(raw), row["id"], now + 28800))
        res = jsonify(ok=True)
        res.set_cookie("review", raw, httponly=True, samesite="Strict")
        return res
    row = q(
        "select * from users join sessions on user=id where token=? and expires>? and status='active'",
        (token, now),
    ).fetchone()
    permit(row)
    u = row["id"]
    admin = row["admin"]
    if op == "logout":
        if admin:
            current_app.extensions["preview_cache"].clear()
        store.stop(db, u, now)
        q("delete from sessions where token=?", (token,))
        res = jsonify(ok=True)
        res.delete_cookie("review")
        return res
    if op == "password":
        q("DELETE FROM attempts WHERE at<?", (now - 60,))
        if q("SELECT count(*) FROM attempts").fetchone()[0] >= 8:
            return jsonify(error="Espere un minuto"), 429
        if not check_password_hash(row["pw"], x["current"]):
            q("INSERT INTO attempts VALUES(?)", (now,))
            return jsonify(error="Clave actual incorrecta"), 400
        check(
            8 <= len(x["password"]) <= 256,
            "Clave actual incorrecta o nueva de menos de 8 caracteres",
        )
        q(
            "update users set pw=? where id=?",
            (generate_password_hash(x["password"]), u),
        )
        q("delete from sessions where user=? and token!=?", (u, token))
        return {}
    if op == "zoom":
        check(type(x["zoom"]) is int and 80 <= x["zoom"] <= 200, "Zoom inválido")
        q("update users set zoom=? where id=?", (x["zoom"], u))
        return {}
    if op == "account":
        permit(
            admin and u != x["user"] and x["status"] in ["active", "denied", "inactive"]
        )
        store.stop(db, x["user"], now)
        q("delete from sessions where user=?", (x["user"],))
        q("update users set status=? where id=? and admin=0", (x["status"], x["user"]))
        return {}
    if op == "home":
        projects = []
        assignments = defaultdict(list)
        for link in q(
            "SELECT a.pid,u.name FROM access a JOIN users u ON a.user=u.id WHERE ?=1 OR a.user=? ORDER BY u.name",
            (admin, u),
        ):
            assignments[link["pid"]].append(link["name"])
        for r in q(
            """SELECT projects.id,body,count(n.id) total,coalesce(sum(pr.done),0) submitted
            FROM projects LEFT JOIN notes n ON n.pid=projects.id
            LEFT JOIN progress pr ON pr.doc=n.id AND pr.reviewer=?
            WHERE ?=1 OR projects.id IN (SELECT pid FROM access WHERE user=?)
            GROUP BY projects.id ORDER BY projects.rowid DESC""",
            (u, admin, u),
        ):
            data = json.loads(r["body"])
            owner = bool(admin and data.get("owner", u) == u)
            if owner or row["name"] in assignments[r["id"]]:
                projects.append(
                    dict(
                        id=r["id"],
                        name=data["config"]["name"],
                        owner=owner,
                        total=r["total"],
                        submitted=r["submitted"],
                        users=assignments[r["id"]] if owner else [],
                    )
                )
        return dict(
            name=row["name"],
            zoom=row["zoom"],
            admin=admin,
            projects=projects,
            users=[dict(r) for r in q("select id,name,status from users where admin=0")]
            if admin
            else [],
        )
    if op in ["preview", "create"]:
        permit(admin)
        check(len(request.form["config"]) <= 65536, "Esquema demasiado grande")
        c = json.loads(request.form["config"])
        check(
            isinstance(c, dict)
            and set(c)
            <= set(
                "name labels attrs mode role idle cuts applies columns map links model schema".split()
            ),
            "Esquema no válido",
        )
        if set(c) == {"name"}:
            c.update(
                attrs=dict(negation=["yes", "no"], uncertainty=["yes", "no"]),
                role="prediction",
                idle=60,
                cuts=[0.5, 0.75, 0.9],
                map={},
                model="unknown",
                schema="v1",
            )
        check(c.get("mode", "assisted") == "assisted", "Flujo inválido")
        c["mode"] = "assisted"
        c.setdefault("applies", {})
        for k, ls in c["applies"].items():
            check(
                k in c["attrs"]
                and isinstance(ls, list)
                and set(ls) <= set(c["labels"]),
                "Aplicabilidad no válida",
            )
        cache = current_app.extensions["preview_cache"]
        files = request.files.getlist("files")
        if op == "preview":
            db.commit()
            original = c.copy()
            docs, preview = parse(files, c)
            if not preview["errors"]:
                ticket = secrets.token_urlsafe(32)
                packed = [
                    (d["id"], store.encode(dict(text=d["text"], items=d["items"])))
                    for d in docs
                ]
                check(
                    sum(len(b) for _, b in packed) <= 32 * 1024**2,
                    "Lote demasiado grande",
                )
                cache.clear()
                cache[ticket] = (
                    token,
                    time.monotonic(),
                    original,
                    packed,
                    preview["digest"],
                    c,
                )
                preview["digest"] = ticket
            return preview
        entry = cache.pop(request.form["confirm"], None)
        check(
            entry
            and entry[0] == token
            and time.monotonic() - entry[1] < 600
            and entry[2] == c,
            "Vista previa caducada o distinta. Repita la vista previa.",
        )
        packed = entry[3]
        if files:
            check(parse(files, c)[1]["digest"] == entry[4], "Lote distinto")

        c = entry[5]
        c.pop("links", None)
        pid = uid()
        q(
            "insert into projects values(?,?)",
            (pid, json.dumps(dict(config=c, evaluator=VERSION, owner=u))),
        )
        db.executemany(
            "INSERT INTO notes(id,pid,ord,source) VALUES(?,?,?,?)",
            ((note, pid, i, b) for i, (note, b) in enumerate(packed)),
        )
        return dict(pid=pid)
    pid = x["pid"]
    permit(
        admin or q("select 1 from access where user=? and pid=?", (u, pid)).fetchone()
    )
    r = q("select body from projects where id=?", (pid,)).fetchone()
    permit(r)
    p = json.loads(r[0])
    c = p["config"]
    # Before ownership was recorded the single administrator created every project.
    owner = bool(admin and p.get("owner", u) == u)
    if not owner:
        permit(q("SELECT 1 FROM access WHERE pid=? AND user=?", (pid, u)).fetchone())
    if op == "assign":
        permit(owner)
        username = x.get("username")
        check(
            isinstance(username, str) and type(x.get("allow")) is bool,
            "Asignación inválida",
        )
        invited = q(
            "SELECT id,status FROM users WHERE name=? AND admin=0", (username.strip(),)
        ).fetchone()
        check(
            invited
            and invited["id"] != u
            and (not x["allow"] or invited["status"] == "active"),
            "Usuario no disponible",
        )
        if x["allow"]:
            q(
                "INSERT OR IGNORE INTO access(pid,user) VALUES(?,?)",
                (pid, invited["id"]),
            )
        else:
            q("DELETE FROM access WHERE pid=? AND user=?", (pid, invited["id"]))
            store.stop(db, invited["id"], now, only=pid)
        return {}
    if op in ("brat", "final"):
        permit(owner)
        total = q("SELECT count(*) FROM notes WHERE pid=?", (pid,)).fetchone()[0]
        ready = q(
            "SELECT count(*) FROM notes n JOIN progress p ON n.id=p.doc WHERE n.pid=? AND p.reviewer='gold' AND p.done=1",
            (pid,),
        ).fetchone()[0]
        check(
            total and total == ready,
            f"Adjudique todas las notas antes de exportar. Hay {ready} de {total} cerradas.",
        )

        def final_documents():
            for doc in store.personal_docs(db, pid, u, False):
                check(doc.get("gold", {}).get("done"), "Falta adjudicar alguna nota")
                yield doc

        p["docs"] = final_documents()
        if op == "brat":
            return exports.brat(p), 200, {"Content-Type": "application/zip"}
        return corpus(p, "gold"), 200, {"Content-Type": "application/octet-stream"}
    if op in ("corpus", "export", "report", "audit", "publication"):
        permit(owner)
        if op in ("report", "audit", "publication"):
            for clock in q(
                "SELECT c.* FROM clocks c JOIN notes n ON n.id=c.doc WHERE n.pid=? AND live=1 AND last<?",
                (pid, now - 10),
            ).fetchall():
                store.tick(db, clock, now, c["idle"])
        p["docs"] = store.personal_docs(
            db, pid, u, op in ("report", "audit", "publication")
        )
    if op == "corpus":
        permit(owner)
        return corpus(p, x["layer"]), 200, {"Content-Type": "application/octet-stream"}
    if op in ("export", "report", "audit", "publication"):
        permit(owner)
        if op in ("report", "publication"):
            # Release the snapshot before scoring, then recheck the session.
            snapshot = p["docs"]

            def read_snapshot():
                yield from snapshot
                db.commit()

            p["docs"] = read_snapshot()
            result = report(exports.publication(p) if op == "publication" else p)
            permit(
                q(
                    "SELECT 1 FROM sessions WHERE token=? AND expires>?",
                    (token, time.time()),
                ).fetchone()
            )
            if op == "publication":
                result.pop("model")
                result.pop("schema")
                return result
            result["local_legend"] = exports.codes(c)
            store.record(
                db,
                pid,
                dict(
                    at=now,
                    actor=u,
                    scope="personal",
                    evaluator=VERSION,
                    model=c["model"],
                    schema=c["schema"],
                    report=result,
                ),
            )
            return result
        if op == "audit":
            return dict(
                runs=[
                    run
                    for a in q(
                        "SELECT data FROM evaluations WHERE pid=? ORDER BY rowid",
                        (pid,),
                    )
                    if (run := store.decode(a[0])).get("scope") == "personal"
                    and run["actor"] == u
                ],
                history=[
                    dict(
                        doc_id=d["id"],
                        audit=d["audit"],
                        events=d["events"],
                        sessions=d["sessions"],
                    )
                    for d in p["docs"]
                ],
            )
        return dict(
            config=c,
            documents=[
                dict(
                    doc_id=d["id"],
                    text=d["text"],
                    original=d["items"],
                    reviews={k: public(v) for k, v in d["reviews"].items()},
                    adjudication=public(d["gold"]) if "gold" in d else None,
                )
                for d in p["docs"]
            ],
        )

    if op == "queue":
        return dict(
            config={
                k: c[k]
                for k in ["name", "labels", "attrs", "mode", "cuts", "idle", "applies"]
            },
            docs=store.queue(db, pid, u, owner),
        )
    check(type(x.get("judge", False)) is bool, "Rol inválido")
    judge = x.get("judge", False)
    tab = x["tab"]
    check(isinstance(tab, str) and 0 < len(tab) <= 64, "Pestaña inválida")
    if judge:
        permit(owner)
    if op in ("beat", "pause", "close", "edit"):
        clock = q(
            """SELECT c.* FROM clocks c JOIN notes n ON n.id=c.doc
            WHERE n.pid=? AND c.id=? AND c.doc=? AND c.user=? AND c.tab=? AND c.judge=?""",
            (pid, x["sid"], x["doc"], u, tab, judge),
        ).fetchone()
        permit(clock)
        age = x.get("age")
        check(
            age is None or (type(age) in (float, int) and 0 <= age <= 86400),
            "Tiempo inválido",
        )
        if op != "edit":
            live = store.tick(
                db, clock, now, c["idle"], None if op == "beat" else "pause", age
            )
            if op == "close":
                store.log(db, x["doc"], u, "close", now, x["sid"])
            return dict(
                live=live,
                active=q(
                    "select active from clocks where id=?", (x["sid"],)
                ).fetchone()[0],
            )
        if not store.tick(db, clock, now, c["idle"], age=0):
            return jsonify(error="Sesión pausada. Reabra el documento."), 400
    else:
        permit(op == "open")
    r = q(
        "SELECT id,source,work FROM notes WHERE id=? AND pid=?", (x["doc"], pid)
    ).fetchone()
    permit(r)
    d = store.unpack(r)
    if judge:
        permit(d["reviews"].get(u, {}).get("done"))
        store.isolate_reference(d, u)
    if op == "open":
        store.stop(db, u, now)
        if judge:
            if "gold" not in d:
                seed = copy.deepcopy(d["reviews"][u]["items"])
                for mention in seed:
                    mention.pop("comments", None)
                d["gold"] = blank(seed)
                d["gold"]["baseline"] = d["reviews"][u]["items"]
                d["gold"]["owner"] = u
                store.save(db, d)
            w = d["gold"]
        else:
            if u not in d["reviews"]:
                d["reviews"][u] = blank(initial(d, c))
                store.save(db, d)
            w = d["reviews"][u]
        sid = uid()
        store.add_clock(
            db,
            d["id"],
            dict(
                id=sid,
                user=u,
                tab=tab,
                judge=judge,
                start=now,
                last=now,
                active=0,
                measured=not w["done"],
            ),
            not w["done"],
        )
        store.log(db, d["id"], u, "open", now, sid)
        if not w["done"]:
            store.log(db, d["id"], u, "start", now, sid)
        return dict(
            **public(w),
            sid=sid,
            text=d["text"],
            others=[d["reviews"][u]["items"]] if judge else [],
        )
    if judge:
        permit("gold" in d)
    w = d["gold"] if judge else d["reviews"][u]
    previous = len(c["labels"])
    if x["action"] == "add" or (
        x["action"] == "change" and x.get("field", "mention") == "mention"
    ):
        if x["label"] not in c["labels"]:
            add_label(c["labels"], x["label"])
    edit(d, w, c, x, u, judge)
    if len(c["labels"]) != previous:
        p["label_revision"] = p.get("label_revision", 0) + 1
        base = p.setdefault("base_schema", c["schema"])
        c["schema"] = f"{base}.{p['label_revision']}"
        q("UPDATE projects SET body=? WHERE id=?", (json.dumps(p), pid))
    if w["done"]:
        q("UPDATE clocks SET live=0 WHERE id=?", (x["sid"],))
        store.log(db, d["id"], u, "end", now, x["sid"])
    store.save(db, d)
    return dict(**public(w), labels=c["labels"])


if __name__ == "__main__":
    import sys

    os.umask(0o077)
    create_app(os.getenv("REVIEW_DB", "demo.sqlite"), sys.argv[1:] == ["--demo"]).run(
        host="127.0.0.1", port=int(os.getenv("REVIEW_PORT", 5050))
    )

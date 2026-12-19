"""Measure local Flask requests on a temporary synthetic project."""

import io, json, statistics, tempfile, time, os
from app import create_app


def run(n=1000):
    with tempfile.TemporaryDirectory() as root:
        path = root + "/bench.sqlite"
        client = create_app(path, True).test_client()

        def post(op, **kw):
            r = client.post("/api/" + op, headers={"X-Review": "local"}, **kw)
            assert r.status_code == 200, r.data[:100]
            return r.json

        def measure(key, func, reps=9):
            times = []
            for _ in range(reps):
                t = time.perf_counter()
                out = func()
                times.append(1000 * (time.perf_counter() - t))
            print(key, round(statistics.median(times), 2), "ms")
            return out

        post("login", json=dict(name="admin", password="admin"))
        note = "Síntoma de ejemplo. Sin cambios. " * 60
        data = json.dumps(
            [
                dict(
                    nlp_output=dict(
                        record_metadata=dict(text=note, record_id=i + 1),
                        annotations=[
                            dict(
                                start_offset=0,
                                end_offset=7,
                                concept_class="X",
                                concept_mention_string="Síntoma",
                            )
                        ],
                    )
                )
                for i in range(n)
            ]
        ).encode()
        form = dict(
            config=json.dumps(
                dict(
                    name="bench",
                    model="1",
                    schema="1",
                    labels=["X"],
                    attrs=dict(negation=["yes", "no"], uncertainty=["yes", "no"]),
                    idle=60,
                    cuts=[0.5, 0.75, 0.9],
                    map={},
                    mode="assisted",
                    role="prediction",
                )
            )
        )

        def upload(op):
            return post(op, data=dict(form, files=(io.BytesIO(data), "s.json")))

        form["confirm"] = measure("preview", lambda: upload("preview"), 1)["digest"]
        p = measure("create", lambda: post("create",data=form), 1)
        measure("home", lambda: post("home", json={}))
        d = measure("queue", lambda: post("queue", json=p))["docs"][0]
        x = dict(p, doc=d["id"], tab="bench")
        w = measure("open", lambda: post("open", json=x))
        x.update(sid=w["sid"], id=w["items"][0]["id"])
        measure("beat", lambda: post("beat", json=x))

        def update():
            nonlocal w
            w = post("edit", json=dict(x, v=w["v"], action="confirm"))

        measure("edit", update)
        print(os.stat(path).st_size, "bytes")


if __name__ == "__main__":
    run()

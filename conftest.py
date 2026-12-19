"""Authenticated synthetic demo shared by the API tests."""

import pytest
from app import create_app

H = {"X-Review": "local"}


@pytest.fixture
def local(tmp_path):
    path = tmp_path / "tool.sqlite"
    app = create_app(path, True)
    app.testing = True
    client = app.test_client()

    def post(op, expected=200, **x):
        r = client.post("/api/" + op, headers=H, json=x)
        assert r.status_code == expected, (op, r.data[:200])
        return r.json if r.is_json else None

    post("login", name="admin", password="admin")
    return client, post, path

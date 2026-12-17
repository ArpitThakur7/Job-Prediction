"""With MongoDB down, get_db must not retry the connection on every request (each try blocks for seconds)."""

import backend.database as database


def test_get_db_remembers_mongo_is_down(monkeypatch):
    attempts = []

    class DownClient:
        def __init__(self, uri, **_):
            attempts.append(uri)
            self.admin = self

        def command(self, *_):
            raise ConnectionError("down")

    monkeypatch.setattr(database, "MongoClient", DownClient)
    monkeypatch.setattr(database, "_mongo_client", None)
    monkeypatch.setattr(database, "_mongo_down_until", 0.0, raising=False)

    assert database.get_db() is None
    first = len(attempts)
    assert first > 0
    assert database.get_db() is None
    assert len(attempts) == first  # second call within the window makes no new attempts


def test_get_db_retries_after_the_window(monkeypatch):
    attempts = []

    class DownClient:
        def __init__(self, uri, **_):
            attempts.append(uri)
            self.admin = self

        def command(self, *_):
            raise ConnectionError("down")

    clock = [1000.0]
    monkeypatch.setattr(database, "MongoClient", DownClient)
    monkeypatch.setattr(database, "_mongo_client", None)
    monkeypatch.setattr(database, "_mongo_down_until", 0.0, raising=False)
    monkeypatch.setattr(database.time, "monotonic", lambda: clock[0], raising=False)

    database.get_db()
    first = len(attempts)
    clock[0] += 31
    database.get_db()
    assert len(attempts) == 2 * first

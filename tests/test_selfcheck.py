"""The offline verifier must not open a webcam or share a player's scores."""
import json
import sys
from types import SimpleNamespace

import mountains
from src import selfcheck


def test_synthetic_gestures_leave_session_ready():
    game = mountains.Game(camera_factory=selfcheck.ReplayCamera)
    selfcheck.check_gestures(game)
    state = json.loads(game.tick([]))
    assert state["replay"] and state["status"] == "off"
    assert state["battle"]["phase"] == "ready"
    assert state["battle"]["kills"] == game.casts == game.hits == 0


def test_review_is_temporary_and_replays_two_upright_palms(monkeypatch):
    databases = []

    def review(game):
        databases.append(game._storage.db_path)
        game.enable(True)
        for _ in range(6):
            state = json.loads(game.tick([]))
        assert state["replay"] and state["lightningReady"]
        assert state["frame"] == "" and state["battle"]["shield"] > 0
        assert [h["side"] for h in state["hands"]] == ["Left", "Right"]
        assert all(h["upright"] and len(h["points"]) == 21 for h in state["hands"])
        game.enable(False)

    monkeypatch.setattr(sys, "argv", ["mountains.py", "--test", "--review"])
    monkeypatch.setattr(mountains, "run_window", review)
    mountains.main()
    assert len(databases) == 1 and not databases[0].exists()


def test_window_check_failure_sets_nonzero_exit_and_diagnostic(monkeypatch, tmp_path):
    def broken_window(window, game):
        raise RuntimeError("Simulated renderer failure")

    closed = []
    fake_webview = SimpleNamespace(
        create_window=lambda *args, **kwargs: SimpleNamespace(destroy=lambda: closed.append(True)),
        start=lambda verify, **kwargs: verify(),
    )
    monkeypatch.setitem(sys.modules, "webview", fake_webview)
    monkeypatch.setattr(sys, "argv", ["mountains.py", "--test"])
    monkeypatch.setattr(mountains, "scene_bytes", lambda: b"geometry")
    monkeypatch.setattr(selfcheck, "check_backend", lambda game: None)
    monkeypatch.setattr(selfcheck, "check_window", broken_window)
    monkeypatch.chdir(tmp_path)
    assert mountains.main() == 1
    assert closed == [True]
    assert "Simulated renderer failure" in (tmp_path / "build/window-test.txt").read_text("utf-8")

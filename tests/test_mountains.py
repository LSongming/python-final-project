import json
import sqlite3
import threading
from urllib.request import Request, build_opener, ProxyHandler
from urllib.error import HTTPError

import pytest

import mountains
import src.storage as storage_module
from src.models import HandInfo, StaticGesture, VisionSnapshot


def test_local_only(monkeypatch):
    monkeypatch.setattr(mountains, "scene_bytes", lambda: b"geometry")
    server, url = mountains.server(mountains.Game())
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    urlopen = build_opener(ProxyHandler({})).open
    try:
        assert url.startswith("http://127.0.0.1:")
        assert b'game.js' in urlopen(url).read()
        assert urlopen(url+"scene").read() == b"geometry"
        with pytest.raises(HTTPError) as err:
            urlopen(Request(url+"on", data=b"", headers={"Origin":"https://example.org"}))
        assert err.value.code == 403
        assert json.load(urlopen(Request(url+"poll", data=b"", headers={"Origin": url.rsplit("/",2)[0]}))) == {"status":"off"}
    finally:
        server.shutdown()
        server.server_close()


def test_camera_timing(monkeypatch):
    class Camera:
        def start(self):
            self.snap = VisionSnapshot(timestamp=1., camera_ok=True, hands=[
                HandInfo("Right", StaticGesture.FIST, (.5,.5), (.5,.5))])

        def get_snapshot(self):
            return self.snap

        def pop_events(self):
            return []

        def stop(self):
            self.closed = True

    monkeypatch.setattr(mountains, "VisionPipeline", Camera)
    game = mountains.Game()
    game.enable(True)
    cam = game.camera
    first = game.poll()
    assert first == game.poll()
    for _ in range(20):
        cam.snap.timestamp += .1
        state = game.poll()
    assert state["pose"]=="idle"
    assert state["actions"] == []
    game.enable(False)
    assert cam.closed and game.poll()["status"] == "off"




def test_preview_frame_and_landmarks(monkeypatch):
    import base64
    import cv2
    import numpy as np

    snap = VisionSnapshot(timestamp=1., camera_ok=True, fps=25,
        frame_rgb=np.full((360,640,3), [230,40,30], dtype=np.uint8),
        hands=[HandInfo(side, StaticGesture.OPEN_PALM, (.5,.5), (.5,.5),
                        [(.33,.42,.02)]*21) for side in ("Left","Right")])
    class Fake:
        def get_snapshot(self):
            return snap
        def pop_events(self):
            return []
        def stop(self):
            pass
    game = mountains.Game()
    game.camera = Fake()
    state = json.loads(game.tick([]))
    frame = cv2.imdecode(np.frombuffer(base64.b64decode(state["frame"]),np.uint8),1)
    assert frame.shape == (270,480,3)
    assert frame[0,0,2] > 220
    assert state["pose"] == "idle"
    assert state["fps"] == 25 and state["guardProgress"] == 0
    assert all(h["points"] == [[.33,.42]]*21 and h["gesture"] == "open_palm"
               for h in state["hands"])
    game.enable(False)
    assert "frame" not in json.loads(game.tick([]))

def test_hand_identity_and_aim():
    snap = VisionSnapshot(timestamp=1., camera_ok=True, hands=[
        HandInfo("Right", StaticGesture.FIST, (.24,.4), (.26,.42)),
        HandInfo("Left", StaticGesture.OPEN_PALM, (.75,.4), (.72,.41))])

    class Fake:
        def get_snapshot(self):
            return snap

        def pop_events(self):
            return []

    game = mountains.Game()
    game.camera = Fake()
    for _ in range(10):
        snap.timestamp += .1
        state = game.poll()
    left, right = state["hands"]
    assert (left["side"],left["x"],left["y"]) == ("Left",.26,.42)
    assert right["side"] == "Right" and right["x"] == .72
    assert left["fist"] and not right["fist"]
    assert snap.hands[0].handedness == "Right"
    snap.hands[0].gesture = StaticGesture.OPEN_PALM
    snap.timestamp += .1
    assert not game.poll()["actions"]
    game.swap_hands()
    assert [h["side"] for h in game.poll()["hands"]] == ["Right","Left"]
    assert not any(game.palm.fireball_held.values())

@pytest.mark.parametrize("kind",["cannon","wave","claw","heavy","conjure","fireball","guard","ultimate","reset"])
def test_command_validation(kind):
    game = mountains.Game()
    assert "frenzy" in json.loads(game.tick([[kind,"Right",.5,.5,1]]))["battle"]
    for bad in (["fake","Right",.5,.5,1],[kind,"Right",2,.5,1],[kind,"Other",.5,.5,1]):
        with pytest.raises(ValueError):
            game.tick([bad])


def test_snap_throw_explode_after_handedness_calibration():
    points = [(.6,.5,0.)]*21
    points[0]=(.6,.7,0.)
    points[5]=(.55,.5,0.)
    points[17]=(.65,.5,0.)
    points[4]=(.6,.4,0.)
    points[12]=(.6,.42,0.)
    # The camera reports Left before the game's default handedness swap.
    hand=HandInfo("Left",StaticGesture.NONE,(.6,.5),(.6,.5),points)
    snap=VisionSnapshot(timestamp=1.,camera_ok=True,hands=[hand])

    class Fake:
        def get_snapshot(self):
            return snap
        def pop_events(self):
            return []

    game=mountains.Game()
    game.camera=Fake()
    assert json.loads(game.tick([]))["snapArmed"]
    points[12]=(.6,.57,0.)
    snap.timestamp+=.06
    state=json.loads(game.tick([]))
    assert state["hands"][0]["fireballHeld"]
    assert state["battle"]["events"]==[["conjure","Right",.6,.5]]
    for _ in range(4):
        snap.timestamp+=.08
        game.tick([])
    snap.timestamp+=.07
    hand.palm_center_norm=(.49,.4)
    assert json.loads(game.tick([]))["holding"]
    for ratio in (1.,1.,1.,1.13,1.28):
        snap.timestamp+=.06
        hand.landmarks_norm=[(.6+(x-.6)*ratio,.5+(y-.5)*ratio,z) for x,y,z in points]
        state=json.loads(game.tick([]))
    assert not state["hands"][0]["fireballHeld"]
    assert state["battle"]["events"][0][:3]==["cast","fireball","Right"]
    events=[]
    for _ in range(12):
        events.extend(game.battle.tick(.06,[])["events"])
    assert sum(e[0]=="explode" for e in events)==1
    assert any(e[0]=="damage" for e in events)


def test_sqlite_records_saved_and_served(monkeypatch, tmp_path):
    from src.storage import StatsStorage

    monkeypatch.setattr(mountains, "scene_bytes", lambda: b"geometry")
    storage = StatsStorage(tmp_path / "stats.db")
    game = mountains.Game(storage=storage)
    # Force wave 3 with one low-HP imp to trigger victory cleanly
    game.battle.wave = 2
    game.battle.phase = "fight"
    game.battle.kills = 9
    game.battle.mobs = [dict(id=99, kind="imp", hp=10, maxHp=130, x=.5, y=.5, home=.5, height=.5, z=8., timer=5., windup=0.)]
    game.battle.duel = None
    state = json.loads(game.tick([["heavy", "Right", .5, .5, 1.0]]))
    assert state["battle"]["phase"] == "won"
    assert state["battle"]["record"]["bossDefeated"] is True
    assert state["battle"]["record"]["score"] > 1500
    assert state["battle"]["record"]["saveStatus"] == "saved"
    # Second tick in won state must not duplicate SQLite insertion
    json.loads(game.tick([]))
    assert len(storage.get_top_scores(limit=10)) == 1

    server, url = mountains.server(game)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    urlopen = build_opener(ProxyHandler({})).open
    try:
        origin = url.rsplit("/", 2)[0]
        payload = json.load(urlopen(Request(url + "records", data=b"", headers={"Origin": origin})))
        assert payload["fallback"] is False and payload["error"] == ""
        assert len(payload["records"]) == 1
        assert payload["records"][0]["bossDefeated"] is True
        assert payload["records"][0]["score"] == state["battle"]["record"]["score"]
    finally:
        server.shutdown()
        server.server_close()


def test_readonly_install_uses_same_fallback_for_save_and_reload(monkeypatch, tmp_path):
    portable = tmp_path / "data" / "stats.db"
    monkeypatch.setattr(storage_module, "default_db_path", lambda: portable)
    # Deterministic even under an administrator account on Windows.
    portable.parent.write_text("not a directory")
    monkeypatch.setenv("LOCALAPPDATA", str(portable.parent))
    game = mountains.Game()
    game.battle.phase = "lost"
    assert json.loads(game.tick([]))["battle"]["record"]["saveStatus"] == "failed"
    assert not game.record_saved
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "user"))
    assert game.records_response()["fallback"]
    record = json.loads(game.tick([]))["battle"]["record"]
    assert record["saveStatus"] == "fallback" and game.record_saved
    assert (tmp_path / "user" / "XuanFu" / "xuanfu_stats.db").is_file()
    assert mountains.Game().records_response() == game.records_response()
    result = game.records_response()
    assert result["fallback"] and not result["error"]
    assert len(result["records"]) == 1 and result["records"][0]["score"] == record["score"]
    with pytest.raises(OSError):
        storage_module.StatsStorage(portable)


def test_readonly_sqlite_when_saving_switches_once(monkeypatch, tmp_path):
    portable = tmp_path / "portable.db"
    monkeypatch.setattr(storage_module, "default_db_path", lambda: portable)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "user"))
    storage = storage_module.StatsStorage()
    connect = storage._connect

    def changed_permissions():
        if storage.db_path == portable:
            return sqlite3.connect(portable.as_uri() + "?mode=ro", uri=True)
        return connect()

    monkeypatch.setattr(storage, "_connect", changed_permissions)
    game = mountains.Game(storage=storage)
    game.battle.phase = "lost"
    for _ in range(3):
        assert json.loads(game.tick([]))["battle"]["record"]["saveStatus"] == "fallback"
    assert storage_module.StatsStorage(portable).get_top_scores() == []
    assert len(game.records_response()["records"]) == 1


def test_records_retry_only_on_leaderboard_and_once_per_match(tmp_path, monkeypatch):
    storage = storage_module.StatsStorage(tmp_path / "stats.db")
    game = mountains.Game(storage=storage)
    game.battle.phase = "lost"
    attempts = []
    save = storage.save_record

    def save_after_retry(record):
        attempts.append(record)
        if len(attempts) < 3:
            raise sqlite3.OperationalError("database is locked")
        return save(record)

    monkeypatch.setattr(storage, "save_record", save_after_retry)
    for _ in range(3):
        record = json.loads(game.tick([]))["battle"]["record"]
        assert record["saveStatus"] == "failed" and not game.record_saved
    assert len(attempts) == 1 and not game.get_records()
    assert "尚未保存" in game.records_response()["error"]
    assert not game.records_response()["error"] and game.record_saved
    assert json.loads(game.tick([]))["battle"]["record"]["saveStatus"] == "saved"
    assert len(game.records_response()["records"]) == 1
    assert len(attempts) == 3 and attempts[0] is attempts[-1]
    game.tick([["reset", "Right", .5, .5, 1.]])
    assert not game.record_saved
    game.battle.phase = "lost"
    game.tick([])
    assert len(game.records_response()["records"]) == 2


def test_damaged_database_reports_error_instead_of_empty_board(tmp_path, monkeypatch):
    portable = tmp_path / "damaged.db"
    portable.write_bytes(b"not a SQLite database")
    monkeypatch.setattr(storage_module, "default_db_path", lambda: portable)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "user"))
    game = mountains.Game()
    payload = game.records_response()
    assert "读取失败" in payload["error"] and not payload["fallback"]
    assert not storage_module.user_db_path().exists()
    assert portable.read_bytes() == b"not a SQLite database"

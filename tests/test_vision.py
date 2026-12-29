"""Deterministic camera-free vision tests."""
import threading

import numpy as np
import pytest

from src.models import DrawMode, ElementType, GestureEvent, RuneType, StaticGesture as G
from src.vision import HandTracker, RuneRecognizer, VisionPipeline, camera_worker
from src.vision.hand_tracker import classify_static_gesture
from src.vision.rune_recognizer import StrokeTracker


def path(rune):
    if rune == RuneType.CIRCLE:
        a = np.linspace(.7, 2*np.pi+.7, 91)
        return .5 + .25*np.column_stack((np.cos(a), np.sin(a)))
    vertices = {
        RuneType.HORIZONTAL: [(0, .5), (1, .5)],
        RuneType.VERTICAL: [(.5, 0), (.5, 1)],
        RuneType.TRIANGLE: [(.25, .5), (.5, 0), (1, 1), (0, 1), (.25, .5)],
        RuneType.V_SHAPE: [(0, 0), (.5, .92), (1, .05)],
    }[rune]
    return .25 + .5*np.concatenate([np.linspace(a, b, 24) for a, b in zip(vertices, vertices[1:])])


@pytest.mark.parametrize("rune", list(RuneType))
@pytest.mark.parametrize("direction", [1, -1])
@pytest.mark.parametrize("noise", [0., .006])
def test_recognize(rune, direction, noise):
    rng = np.random.default_rng(42)
    recognizer = RuneRecognizer()
    points = path(rune)[::direction]
    for _ in range(10 if noise else 1):
        stroke = list(map(tuple, points + rng.normal(0, noise, points.shape)))
        event = recognizer.recognize(stroke)
        assert event and event.rune == rune
        assert .8 <= event.score <= 1
        assert event.points_norm == stroke
        assert np.allclose(event.center_norm, (.5, .5), atol=.13)


def test_reject():
    r = RuneRecognizer()
    assert r.recognize([(0, 0), (1, 1)]) is None
    assert r.recognize(path(RuneType.HORIZONTAL)*.1) is None
    assert r.recognize([(0, 0)] * 20) is None
    assert r.recognize(np.random.default_rng(0).random((80, 2))) is None
    assert r.recognize([(0, .5), (.9, .5)] * 10) is None
    assert r.recognize(np.linspace((0, 0), (1, 1), 32)) is None


@pytest.mark.parametrize("pause", [True, False])
def test_commit(pause):
    s = StrokeTracker()
    for i in range(16):
        assert s.update((i/32, .2), True, i/32) is None
    assert s.update((15/32, .201), True, 15/32 + .24) is None
    assert len(s.points) == 16
    event = s.update((15/32, .2), pause, 15/32 + (.25 if pause else .245))
    assert event.rune == RuneType.HORIZONTAL and not s.points
    assert s.update(None, False, 1.) is None


def hand(gesture, x=.5):
    p = np.zeros((21, 3))
    p[0, :2] = x, .7
    p[1:5, :2] = [(x-.06, .65), (x-.10, .61), (x-.15, .57), (x-.20, .53)]
    if gesture == G.THUMB_UP:
        p[3:5, :2] = [(x-.11, .52), (x-.12, .43)]
    if gesture == G.FIST:
        p[3:5, :2] = [(x-.06, .57), (x, .56)]
    extended = {G.OPEN_PALM: 4, G.PINCH: 4, G.SWORD_FINGER: 1, G.PEACE: 2}.get(gesture, 0)
    for i in range(4):
        base = 5 + i*4
        u = x + (i-1.5)*.05
        p[base:base+4, :2] = [(u, .50), (u, .43), (u, .49), (u, .55)]
        if i < extended:
            spread = -.07 if gesture == G.PEACE and i == 0 else 0
            p[base+2:base+4, :2] = [(u+spread/2, .37), (u+spread, .31)]
    if gesture == G.PINCH:
        p[8] = p[4] + [.01, .01, 0]
    return list(map(tuple, p))


@pytest.mark.parametrize("gesture", [g for g in G if g != G.NONE])
def test_classify(gesture):
    assert classify_static_gesture(hand(gesture)) == gesture


@pytest.fixture
def process():
    tracker = HandTracker.__new__(HandTracker)
    tracker._init_state()

    def run(t, right=None, left=None, x=.7, mode=DrawMode.SWORD, dominant="Right"):
        tracker._detect = lambda *_: [(side, .99, hand(g, center))
                                      for side, g, center in (("Left", left, .3), ("Right", right, x)) if g]
        return tracker.process(None, mode, dominant, t)
    return run


def test_debounce_and_cooldown(process):
    assert [process(t/30, G.OPEN_PALM)[3] for t in range(3)] == [False, False, True]
    assert not process(.1, G.FIST)[2]
    assert not process(.2, G.FIST)[2]
    assert process(.3, G.FIST)[2][0].kind == "fist_detonate"
    process(.4)
    for t in [.5, .6, .7, 1.49]:
        assert not process(t, G.FIST)[2]
    assert process(1.51, G.FIST)[2]
    assert not process(3., G.FIST)[2]


@pytest.mark.parametrize("gesture,element", [(G.OPEN_PALM, ElementType.ICE),
    (G.THUMB_UP, ElementType.FIRE), (G.FIST, ElementType.FIRE),
    (G.PEACE, ElementType.THUNDER), (G.SWORD_FINGER, ElementType.GOLD)])
def test_secondary(process, gesture, element):
    hands, _, _, shield, _, active, _ = process(0, G.PEACE, gesture)
    assert hands[0].is_drawing and not hands[1].is_drawing
    assert active == element and shield == (gesture == G.OPEN_PALM)


def test_modes_and_smoothing(process):
    assert process(0, None, G.PINCH, mode=DrawMode.PINCH)[0][0].is_drawing
    hands = process(.1, G.FIST, G.SWORD_FINGER, dominant="Left")[0]
    assert hands[0].handedness == "Left" and hands[0].is_drawing
    assert not process(.2, G.SWORD_FINGER, mode=DrawMode.PINCH)[1]
    for i in range(21):
        result = process(.3+i/30, G.SWORD_FINGER, x=.3+i*.02)
    assert .60 < result[0][0].cursor_norm[0] < .625
    assert process(1.)[2][0].rune_event.rune == RuneType.HORIZONTAL


def test_dual(process):
    def near(t):
        return process(t, G.OPEN_PALM, G.OPEN_PALM, x=.4)
    assert near(0)[4] == 0
    assert near(.225)[4] == pytest.approx(.5)
    result = near(.45)
    assert result[4] == 1 and result[2][0].kind == "dual_ultimate"
    assert result[2][0].position_norm == pytest.approx((.35, .54))
    assert not near(.6)[2]
    assert process(1.1)[4] == 0
    assert not near(2.4)[2]
    assert near(2.5)[4] == 0
    assert near(3.)[2][0].kind == "dual_ultimate"


def test_missing_model(tmp_path):
    with pytest.raises(FileNotFoundError):
        HandTracker(tmp_path / "missing.task")


class Camera:
    def __init__(self, opened):
        self.opened = opened
        self.released = False

    def isOpened(self):
        return self.opened

    def release(self):
        self.released = True

    def set(self, *_):
        pass


def test_camera_failure(monkeypatch):
    camera = Camera(False)
    monkeypatch.setattr(camera_worker.cv2, "VideoCapture", lambda *_: camera)
    pipe = VisionPipeline()
    pipe.start()
    pipe._thread.join(2)
    snap = pipe.get_snapshot()
    assert not snap.camera_ok and snap.camera_error and camera.released
    pipe.stop()


@pytest.mark.parametrize("level", [44, 45])
def test_pipeline(monkeypatch, level):
    camera = Camera(True)
    published, finish, closed = threading.Event(), threading.Event(), threading.Event()
    frame = np.full((2, 2, 3), level, dtype=np.uint8)
    frame[0, 0] = [level-1, level, level+1]

    def read():
        if hasattr(camera, "sent"):
            published.set()
            finish.wait(3)
            return False, None
        camera.sent = True
        return True, frame
    camera.read = read

    class FakeTracker:
        def __init__(self, model):
            pass

        def process(self, rgb, mode, side, now):
            assert mode == DrawMode.PINCH and side == "Left"
            return [], [], [GestureEvent("fist_detonate", now)], False, 0., ElementType.GOLD, ""

        def close(self):
            closed.set()

    monkeypatch.setattr(camera_worker, "HandTracker", FakeTracker)
    monkeypatch.setattr(camera_worker.cv2, "VideoCapture", lambda *_: camera)
    pipe = VisionPipeline()
    pipe.set_draw_mode(DrawMode.PINCH)
    pipe.set_dominant_hand("Left")
    pipe.start()
    try:
        assert published.wait(2)
        snap = pipe.get_snapshot()
        assert snap.camera_ok and snap.brightness_ok == (level >= 45)
        assert np.array_equal(snap.frame_rgb, frame[:, ::-1, ::-1])
        assert len(pipe.pop_events()) == 1 and not pipe.pop_events()
    finally:
        finish.set()
        pipe.stop()
    assert closed.is_set() and camera.released


@pytest.mark.parametrize("rune", [RuneType.CIRCLE, RuneType.TRIANGLE])
def test_widescreen_closed_strokes(rune):
    recognizer = RuneRecognizer()
    shape = path(rune)[:-1]
    for offset in range(0, len(shape), 3):
        p = np.roll(shape, offset, axis=0)
        points = .5 + (np.vstack((p, p[0])) - .5) * [9/16, 1]
        assert recognizer.recognize(points).rune == rune


def test_open_palm_with_foreshortened_thumb_and_widescreen_aspect():
    pts = list(hand(G.OPEN_PALM))
    # Bend thumb inward toward palm (common webcam foreshortening)
    pts[4] = (pts[2][0] + 0.01, pts[2][1] - 0.01, 0.0)
    assert classify_static_gesture(pts, aspect=16 / 9) == G.OPEN_PALM


def test_mid_stroke_transient_none_does_not_break_rune(process):
    # Simulate drawing a horizontal stroke with 1 transient NONE blur frame in the middle
    for i in range(8):
        process(i / 30, G.SWORD_FINGER, x=0.25 + i * 0.03)
    # Single ambiguous NONE frame mid-stroke (e.g. fast motion blur)
    blur = hand(G.SWORD_FINGER, x=0.49)
    # Tuck index halfway so classify_static_gesture -> NONE while ring/little curled
    blur = list(blur)
    blur[8] = (blur[6][0], blur[6][1] + 0.01, 0.0)
    blur[12] = (blur[10][0], blur[10][1] - 0.12, 0.0)
    tracker = HandTracker.__new__(HandTracker)
    tracker._init_state()
    for i in range(8):
        pts = hand(G.SWORD_FINGER, x=0.25 + i * 0.03)
        tracker._detect = lambda *_, p=pts: [("Right", 0.99, p)]
        tracker.process(None, DrawMode.SWORD, "Right", i / 30)
    tracker._detect = lambda *_: [("Right", 0.99, blur)]
    _, stroke_after_blur, evs_blur, *_ = tracker.process(None, DrawMode.SWORD, "Right", 8 / 30)
    assert len(stroke_after_blur) >= 8 and not evs_blur
    for i in range(9, 17):
        pts = hand(G.SWORD_FINGER, x=0.25 + i * 0.03)
        tracker._detect = lambda *_, p=pts: [("Right", 0.99, p)]
        tracker.process(None, DrawMode.SWORD, "Right", i / 30)
    tracker._detect = lambda *_: []
    _, _, evs_end, *_ = tracker.process(None, DrawMode.SWORD, "Right", 17 / 30)
    assert evs_end and evs_end[0].rune_event.rune == RuneType.HORIZONTAL


def test_dual_ultimate_tolerates_brief_single_hand_occlusion(process):
    assert process(0.0, G.OPEN_PALM, G.OPEN_PALM, x=0.48)[4] == 0.0
    assert process(0.225, G.OPEN_PALM, G.OPEN_PALM, x=0.48)[4] == pytest.approx(0.5)
    # Brief 0.06s occlusion where MediaPipe temporarily sees only 1 hand
    prog = process(0.285, G.OPEN_PALM, None, x=0.42)[4]
    assert prog == pytest.approx(0.5)
    res = process(0.46, G.OPEN_PALM, G.OPEN_PALM, x=0.48)
    assert res[4] == 1.0 and res[2] and res[2][0].kind == "dual_ultimate"

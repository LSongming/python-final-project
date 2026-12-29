"""Local desktop diagnostics. Replay uses synthetic landmarks, never a webcam."""
from contextlib import closing
import time

import numpy as np

from src.models import DrawMode, HandInfo, VisionSnapshot
from src.vision import HandTracker
from src.vision.hand_tracker import classify_static_gesture

STEP = .06


def sample_hand(side, x, y, *, scale=1., pinch=False):
    """A mirrored, 16:9 palm in MediaPipe landmark order, before Game calibration."""
    offsets = [
        (0, .14), (.043, .085), (.078, .039), (.108, -.02), (.13, -.08),
        (.054, -.04), (.063, -.128), (.071, -.18), (.078, -.225),
        (.015, -.055), (.018, -.156), (.021, -.22), (.023, -.27),
        (-.025, -.045), (-.032, -.139), (-.037, -.19), (-.042, -.234),
        (-.06, -.015), (-.076, -.08), (-.088, -.119), (-.098, -.15),
    ]
    if pinch:
        offsets[3:5] = [(.082, -.056), (.068, -.115)]
        offsets[10:13] = [(.033, -.177), (.055, -.175), (.066, -.12)]
    sign = 1 if side == "Left" else -1
    points = [(x + sign * dx * scale, y + dy * scale, 0.) for dx, dy in offsets]
    return HandInfo("Right" if side == "Left" else "Left",
                    classify_static_gesture(points, aspect=16/9),
                    points[8][:2], (x, y), points)


def _pair(y=.52, spread=.23):
    return [sample_hand("Left", .5-spread, y), sample_hand("Right", .5+spread, y)]


class ReplayCamera:
    """Repeat a stable guard in review mode, or consume one frame per test poll."""
    replay = True

    def start(self):
        self.stamp = 0.
        self.hands = _pair()
        self.frames = iter(())

    def get_snapshot(self):
        self.stamp += STEP
        self.hands = next(self.frames, self.hands)
        return VisionSnapshot(timestamp=self.stamp, camera_ok=True, hands=self.hands)

    def pop_events(self):
        return []

    def stop(self):
        pass


def check_gestures(game):
    """Advance calibrated gestures and combat on the same deterministic clock."""
    def replay(frames, expected):
        game.tick([["reset", "Right", .5, .5, 1.]])
        game.camera.frames = iter(frames)
        actions, events = [], []
        for _ in frames:
            state = game.poll()
            actions.extend(a[0] for a in state["actions"])
            result = game.battle.tick(STEP, state["actions"])
            events.extend(item[0] for item in result["events"])
        if actions != expected:
            raise RuntimeError(f"Replay expected {expected}, got {actions}")
        return events

    game.enable(True)
    try:
        left = sample_hand("Left", .28, .51)
        replay([[left]] * 17, ["cannon", "cannon"])
        replay([_pair(spread=s) for s in (.12, .22, .32)], ["wave"])
        storm = replay([_pair()] * 6 + [_pair(.61), _pair(.71)], ["guard", "lightning"])
        if "guard" not in storm or storm.count("damage") != 3:
            raise RuntimeError("Shield or full-screen lightning failed")
        snap = sample_hand("Right", .66, .52, pinch=True)
        push = [[sample_hand("Right", .66, .52, scale=s)] for s in (1., 1., 1., 1., 1.07, 1.17)]
        fire = replay([[snap]] + push + [[]] * 8, ["conjure", "fireball"])
        if fire.count("explode") != 1 or "damage" not in fire:
            raise RuntimeError("Thrown fireball did not explode and deal damage")
    finally:
        game.enable(False)
        game.tick([["reset", "Right", .5, .5, 1.]])


def check_backend(game):
    # Separate actual detector inference from synthetic post-detection gestures.
    with closing(HandTracker()) as tracker:
        hands, *_ = tracker.process(np.zeros((360, 640, 3), np.uint8),
                                    DrawMode.SWORD, "Right", time.time())
        if hands:
            raise RuntimeError("MediaPipe reported hands on a blank frame")
    check_gestures(game)


def check_window(window, game):
    js = window.evaluate_js

    def wait(expression, timeout=6):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if js(expression):
                return
            time.sleep(.1)
        raise RuntimeError(f"Desktop self-check timed out waiting for {expression}")

    wait("document.body?.dataset.ready === 'yes' && document.body.dataset.battle === 'ready'", 25)
    # Read the just-drawn WebGL buffer inside requestAnimationFrame, before
    # Chromium discards it. A blank canvas or a lost context must fail.
    js("""requestAnimationFrame(() => {
        const gl = document.querySelector('#view').getContext('webgl2');
        if (!gl || gl.isContextLost()) return;
        const pixel = new Uint8Array(4), samples = new Set();
        for (const v of [.18, .36, .5, .74, .88]) {
            gl.readPixels(gl.drawingBufferWidth*v, gl.drawingBufferHeight*v,
                          1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            samples.add(pixel.join(','));
        }
        document.body.dataset.glSamples = samples.size;
    })""")
    wait("Number(document.body.dataset.glSamples) > 1")
    js("document.querySelector('#guide').click()")
    wait("!document.querySelector('#guideModal').hidden")
    js("document.querySelector('#guideModal [data-close]').click()")
    wait("document.querySelector('#guideModal').hidden")
    js("document.querySelector('#camera').click()")
    wait("document.body.classList.contains('armed') && !document.querySelector('#preview').hidden")
    with game.lock:
        game.camera.frames = iter([_pair(.61), _pair(.71)])
    wait("document.body.dataset.battle === 'fight' && document.querySelector('#counter').textContent.includes('2 / 10')")
    js("document.querySelector('#camera').click()")
    wait("document.querySelector('#preview').hidden")

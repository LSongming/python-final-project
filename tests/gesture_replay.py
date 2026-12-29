"""Run with python -m tests.gesture_replay from the project root.

Controlled sampling-rate experiment on synthetic landmarks. No webcam photos,
training examples or claims about human gesture recognition are involved.
"""
import random
from dataclasses import replace

from src.game.palm import PalmController
from src.selfcheck import sample_hand
from src.vision.hand_tracker import classify_static_gesture


def run_sequence(hz, seed, kind, jitter=.006):
    rng = random.Random(seed)
    control = PalmController()
    result = []

    def hand(side, x, y, **kw):
        model = sample_hand(side, x, y, **kw)
        dx, dy = rng.uniform(-jitter, jitter), rng.uniform(-jitter, jitter)
        points = [(u+dx+rng.uniform(-.002, .002), v+dy+rng.uniform(-.002, .002), z)
                  for u, v, z in model.landmarks_norm]
        return replace(model, handedness=side, palm_center_norm=(x+dx, y+dy),
                       landmarks_norm=points, cursor_norm=points[8][:2],
                       gesture=classify_static_gesture(points, aspect=16/9))

    for n in range(hz):
        t = n / hz
        if kind == "cannon":
            hands = [hand("Left", .3, .5)]
        elif kind == "fireball":
            size = 1 + min(.18, max(0., (t-.5)*.9))
            hands = [hand("Right", .7, .5, pinch=t<.16, scale=size)]
        elif kind == "idle":
            hands = [hand("Right", .7, .5)]
        else:
            a = min(1., max(0., (t-.45)/.20))
            y = .48 + (.22*a if kind=="lightning" else 0.)
            spread = (.11 + .22*min(1., t/.2)) if kind=="wave" else .22
            hands = [hand("Left", .5-spread, y), hand("Right", .5+spread, y)]
            if kind == "wave" and t > .30:
                hands = []
        result.extend(a[0] for a in control.update(hands, 1/hz))
    return result


if __name__ == "__main__":
    expected = {"guard": ["guard"], "cannon": ["cannon", "cannon"],
                "wave": ["wave"], "lightning": ["guard", "lightning"],
                "fireball": ["conjure", "fireball"], "idle": []}
    for hz, jitter in ((15, .006), (24, .006), (30, .006), (30, .03)):
        for kind, events in expected.items():
            ok = sum(run_sequence(hz, seed, kind, jitter) == events for seed in range(20))
            print(hz, jitter, kind, ok, "/ 20")

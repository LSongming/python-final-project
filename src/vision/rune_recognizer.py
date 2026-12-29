"""Single-stroke $1 matching in mirrored screen coordinates."""
import math
import time

import numpy as np

from src.config import (RUNE_MIN_PATH_LENGTH, RUNE_MIN_POINTS, RUNE_MIN_SCORE,
                        RUNE_PAUSE_COMMIT_SEC)
from src.models import RuneEvent, RuneType

Point = tuple[float, float]


def _lengths(points):
    return np.r_[0., np.linalg.norm(np.diff(points, axis=0), axis=1).cumsum()]


def _resample(points, lengths):
    samples = np.linspace(0, lengths[-1], 64)
    return np.column_stack([np.interp(samples, lengths, axis) for axis in points.T])


def _normalize(points):
    centered = points - points.mean(axis=0)
    angle = math.atan2(*(-centered[0])[::-1])
    c, s = math.cos(angle), math.sin(angle)
    rotated = centered @ np.array([[c, -s], [s, c]])
    # Uniform scaling preserves thin strokes and avoids amplifying line jitter.
    scaled = rotated / np.ptp(rotated, axis=0).max()
    return scaled - scaled.mean(axis=0)


def _best_distance(candidate, templates):
    """Independent golden-section angle searches, vectorized over templates."""
    def distance(angles):
        c, s = np.cos(angles)[:, None], np.sin(angles)[:, None]
        x, y = candidate.T
        return np.hypot(c*x - s*y - templates[:, :, 0],
                        s*x + c*y - templates[:, :, 1]).mean(axis=1)

    lo = np.full(len(templates), -math.pi / 4)
    hi = -lo
    ratio = (math.sqrt(5) - 1) / 2
    while hi[0] - lo[0] > math.radians(2):
        a = hi - ratio * (hi - lo)
        b = lo + ratio * (hi - lo)
        left = distance(a) < distance(b)
        lo, hi = np.where(left, lo, a), np.where(left, b, hi)
    return distance((lo + hi) / 2)


class RuneRecognizer:
    def __init__(self):
        t = np.linspace(0, math.tau, 65)
        shapes = {
            RuneType.HORIZONTAL: [(0, 0), (1, 0)],
            RuneType.VERTICAL: [(0, 0), (0, 1)],
            RuneType.V_SHAPE: [(0, 0), (.5, 1), (1, 0)],
            RuneType.TRIANGLE: [(.5, 0), (1, 1), (0, 1), (.5, 0)],
            RuneType.CIRCLE: np.column_stack([np.cos(t), np.sin(t)]),
        }
        self.templates = {}
        for rune, shape in shapes.items():
            p = _resample(np.asarray(shape), _lengths(shape))
            variants = [p]
            # A triangle can start midway down any edge. Circles are already
            # invariant to the starting angle after indicative rotation.
            if rune == RuneType.TRIANGLE:
                variants = [np.roll(p[:-1], i, axis=0) for i in range(0, 63, 3)]
                variants = [np.vstack((v, v[0])) for v in variants]
            self.templates[rune] = np.stack([_normalize(q) for v in variants
                                             for q in (v, v[::-1])])

    def recognize(self, points_norm: list[Point]) -> RuneEvent | None:
        if len(points_norm) < RUNE_MIN_POINTS:
            return None
        raw = np.asarray(points_norm, dtype=float)
        lengths = _lengths(raw)
        if not np.isfinite(lengths[-1]) or lengths[-1] < RUNE_MIN_PATH_LENGTH:
            return None
        p = _resample(raw, lengths)
        w, h = np.ptp(p, axis=0)
        span = max(w, h)
        if span < .04:
            return None
        center = tuple(p.mean(axis=0))
        gap = math.dist(p[0], p[-1]) / span
        # Inspect orientation before $1 rotation erases the line direction.
        # Reject backtracking and scribbles using a lightly smoothed path.
        smooth = np.column_stack([np.convolve(a, np.ones(5)/5, 'valid') for a in p.T])
        travel = _lengths(np.vstack((p[0], smooth, p[-1])))[-1] / span
        if min(w, h) < .45 * span:
            if gap < .72 or travel > 1.55:
                return None
            choices = [RuneType.HORIZONTAL if w > h else RuneType.VERTICAL]
        elif gap < .50 and 1.95 < travel < 4.6:
            # A physical circle in a 16:9 frame has normalized width/height
            # near 9/16. Restore proportions before measuring arc length.
            square = raw / np.array([w, h])
            p = _resample(square, _lengths(square))
            choices = [RuneType.TRIANGLE, RuneType.CIRCLE]
        elif gap > .45 and 1.30 < travel < 2.95 and p[:, 1].max() - max(p[0, 1], p[-1, 1]) > .30*h:
            choices = [RuneType.V_SHAPE]
        else:
            return None
        candidate = _normalize(p)
        distances = {r: _best_distance(candidate, self.templates[r]).min() for r in choices}
        rune = min(distances, key=distances.get)
        score = float(1 - math.sqrt(2) * distances[rune])
        if score < RUNE_MIN_SCORE:
            return None
        return RuneEvent(rune, score, list(points_norm), center, time.time())


class StrokeTracker:
    def __init__(self, recognizer=None):
        self.recognizer = recognizer or RuneRecognizer()
        self.reset()

    def reset(self):
        self.points: list[Point] = []
        self.last_move = None

    def update(self, point: Point | None, is_drawing: bool, timestamp: float) -> RuneEvent | None:
        event = None
        paused = self.last_move is not None and timestamp - self.last_move >= RUNE_PAUSE_COMMIT_SEC
        moved = point is not None and (not self.points or math.dist(point, self.points[-1]) > .004)
        if self.points and (not is_drawing or paused):
            points = self.points
            self.reset()
            event = self.recognizer.recognize(points)
        if is_drawing and moved:
            self.points.append(point)
            self.last_move = timestamp
        return event


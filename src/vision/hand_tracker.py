"""MediaPipe adapter and per-frame gesture state machine."""
import math
from pathlib import Path

import cv2
import numpy as np

from src.config import (COLOR_GOLD, COLOR_JADE, DUAL_ULTIMATE_HOLD_SEC,
                        DUAL_ULTIMATE_MAX_DIST, FIST_COOLDOWN_SEC, MODEL_PATH)
from src.models import DrawMode, ElementType, GestureEvent, HandInfo, StaticGesture
from .rune_recognizer import StrokeTracker


def classify_static_gesture(
    landmarks_norm: list[tuple[float, float, float]],
    aspect: float = 1.0,
) -> StaticGesture:
    if len(landmarks_norm) != 21:
        return StaticGesture.NONE
    p = np.asarray(landmarks_norm, dtype=float).copy()
    if aspect > 0 and aspect != 1.0:
        # Correct x/z into isotropic pixel-proportional space on widescreen cameras.
        p[:, 0] *= aspect
        p[:, 2] *= aspect
    norm = np.linalg.norm
    scale = max(norm(p[9]-p[0]), norm(p[5]-p[17]))
    if scale < 1e-6 or not np.isfinite(p).all():
        return StaticGesture.NONE

    def straight(tip):
        first = p[tip-1] - p[tip-2]
        last = p[tip] - p[tip-1]
        # For long fingers measure the PIP bend, for the thumb use IP.
        if tip != 4:
            first = p[tip-2] - p[tip-3]
            last = p[tip] - p[tip-2]
        return (first @ last > .52 * norm(first) * norm(last)
                and norm(p[tip]-p[0]) > norm(p[tip-2]-p[0]) + .08*scale)

    thumb, index, middle, ring, little = map(straight, (4, 8, 12, 16, 20))
    if not any((index, middle, ring, little)):
        if thumb and p[2, 1]-p[4, 1] > .35*scale and p[4, 1] < p[5, 1]:
            return StaticGesture.THUMB_UP
        return StaticGesture.FIST
    if norm(p[4]-p[8]) < .34*scale and any((middle, ring, little)):
        return StaticGesture.PINCH
    if index and not (ring or little):
        if middle and norm(p[8]-p[12]) > .46*scale:
            return StaticGesture.PEACE
        return StaticGesture.SWORD_FINGER
    # Four long fingers extended is a reliable real-human open palm even when
    # the thumb is foreshortened toward the webcam.
    if all((index, middle, ring, little)):
        return StaticGesture.OPEN_PALM
    return StaticGesture.NONE


class HandTracker:
    def __init__(self, model_path: Path = MODEL_PATH):
        if not Path(model_path).is_file():
            raise FileNotFoundError(f"Hand landmark model missing: {model_path}")
        try:
            import mediapipe as mp
            vision = mp.tasks.vision
            options = vision.HandLandmarkerOptions(
                base_options=mp.tasks.BaseOptions(model_asset_buffer=Path(model_path).read_bytes()),
                running_mode=vision.RunningMode.VIDEO, num_hands=2)
            self.detector = vision.HandLandmarker.create_from_options(options)
        except (ImportError, AttributeError) as exc:
            raise RuntimeError("MediaPipe Tasks HandLandmarker unavailable") from exc
        self.mp = mp
        self.last_ms = -1
        self._init_state()

    def _init_state(self):
        self.stroke = StrokeTracker()
        self.cursors = {}
        self.previous = {}
        self.owner = None
        self.fist_ready = self.dual_ready = -math.inf
        self.fist_sent = self.dual_sent = False
        self.hold_start = self.last_time = None
        self.dual_lost_since = None
        self.draw_none_grace = 0
        self.progress = 0.

    def close(self):
        if self.detector is not None:
            self.detector.close()
            self.detector = None

    def _detect(self, frame_rgb, timestamp):
        image = self.mp.Image(image_format=self.mp.ImageFormat.SRGB,
                              data=np.ascontiguousarray(frame_rgb))
        self.last_ms = max(self.last_ms + 1, int(timestamp * 1000))
        result = self.detector.detect_for_video(image, self.last_ms)
        for landmarks, categories in zip(result.hand_landmarks, result.handedness):
            # Pass through detector labels. The 3D game calibrates left/right
            # once for both the palm controller and its mirrored preview.
            label = categories[0]
            yield label.category_name, label.score, [(p.x, p.y, p.z) for p in landmarks]

    def _dual(self, hands, now, events):
        dt = 0 if self.last_time is None else max(0, now - self.last_time)
        self.last_time = now
        palms = [h.palm_center_norm for h in hands]
        near_now = len(palms) == 2 and math.dist(*palms) < DUAL_ULTIMATE_MAX_DIST
        # Allow a brief 0.12s occlusion tolerance when two palms nearly touch and
        # MediaPipe momentarily merges them into one detection.
        if not near_now:
            if (self.hold_start is not None and not self.dual_sent
                    and len(palms) == 1 and self.dual_lost_since is None):
                self.dual_lost_since = now
                return
            if (self.dual_lost_since is not None
                    and len(palms) == 1 and now - self.dual_lost_since < 0.12):
                return
            self.dual_lost_since = None
            self.hold_start = None
            self.dual_sent = False
            self.progress = max(0., self.progress - dt / DUAL_ULTIMATE_HOLD_SEC)
        elif self.dual_sent:
            self.dual_lost_since = None
            self.progress = 1.
        elif now >= self.dual_ready:
            self.dual_lost_since = None
            if self.hold_start is None:
                self.hold_start = now
            self.progress = min(1., (now - self.hold_start) / DUAL_ULTIMATE_HOLD_SEC)
            if now >= self.hold_start + DUAL_ULTIMATE_HOLD_SEC:
                self.progress = 1.
                events.append(GestureEvent("dual_ultimate", now, tuple(np.mean(palms, axis=0))))
                self.dual_ready = now + 2.
                self.dual_sent = True
        else:
            self.dual_lost_since = None
            self.progress = 0.

    def process(self, frame_rgb: np.ndarray, draw_mode: DrawMode,
                dominant_hand: str, timestamp: float):
        detections = sorted(self._detect(frame_rgb, timestamp), key=lambda d: -d[1])
        # If both labels coincide, trust the more confident classification.
        if len(detections) == 2 and detections[0][0] == detections[1][0]:
            side, score, pts = detections[1]
            detections[1] = ("Right" if side == "Left" else "Left", score, pts)
        detections.sort(key=lambda d: d[0] != dominant_hand)
        hands, events = [], []
        cursors, stable = {}, {}
        element = ElementType.GOLD
        shield = False
        owner = (detections[0][0], draw_mode) if detections else None
        if owner and self.owner and owner != self.owner:
            self.stroke.reset()
            self.previous = {}
            self.fist_sent = False
        self.owner = owner

        aspect = 1.0
        if frame_rgb is not None and hasattr(frame_rgb, "shape") and len(frame_rgb.shape) >= 2 and frame_rgb.shape[0] > 0:
            aspect = float(frame_rgb.shape[1]) / float(frame_rgb.shape[0])

        for i, (side, score, points) in enumerate(detections):
            gesture = classify_static_gesture(points, aspect=aspect)
            if i == 0 and draw_mode == DrawMode.SWORD and gesture == StaticGesture.PEACE:
                gesture = StaticGesture.SWORD_FINGER
            old, count = self.previous.get(side, (None, 0))
            count = count + 1 if old == gesture else 1
            stable[side] = gesture, count
            tip = np.clip(points[8][:2], 0, 1)
            pen = StaticGesture.PINCH if draw_mode == DrawMode.PINCH else StaticGesture.SWORD_FINGER
            # Never blend a fresh pen-down with the preceding pose.
            if gesture == pen and old != pen:
                cursor = tuple(tip)
            else:
                cursor = tuple(.65*tip + .35*np.asarray(self.cursors.get(side, tip)))
            cursors[side] = cursor
            palm = tuple(np.clip(np.mean([points[j][:2] for j in (0, 5, 9, 13, 17)], axis=0), 0, 1))

            is_pen = (i == 0 and gesture == pen and self.progress <= 0.20)
            hands.append(HandInfo(side, gesture, cursor, palm, points, score, is_pen))
            if gesture == StaticGesture.OPEN_PALM and (i or count >= 3):
                shield = True
            if i:
                element = {
                    StaticGesture.FIST: ElementType.FIRE,
                    StaticGesture.THUMB_UP: ElementType.FIRE,
                    StaticGesture.OPEN_PALM: ElementType.ICE,
                    StaticGesture.PEACE: ElementType.THUNDER,
                }.get(gesture, ElementType.GOLD)
            elif gesture == StaticGesture.FIST and count >= 3 and not self.fist_sent:
                if timestamp >= self.fist_ready:
                    events.append(GestureEvent("fist_detonate", timestamp, palm))
                    self.fist_ready = timestamp + FIST_COOLDOWN_SEC
                    self.fist_sent = True

        self.previous, self.cursors = stable, cursors
        self._dual(hands, timestamp, events)
        primary = hands[0] if hands else None
        if not primary or primary.gesture != StaticGesture.FIST:
            self.fist_sent = False

        # Preserve stroke continuity across up to 2 transient NONE motion-blur frames,
        # while committing immediately on deliberate gesture switches (e.g. OPEN_PALM/FIST).
        drawing_now = bool(primary and primary.is_drawing and self.progress <= 0.20)
        if drawing_now:
            self.draw_none_grace = 0
        elif (self.stroke.points and primary is not None
              and primary.gesture == StaticGesture.NONE
              and self.progress <= 0.20 and self.draw_none_grace < 2):
            self.draw_none_grace += 1
            drawing_now = True
        else:
            self.draw_none_grace = 0

        rune = self.stroke.update(primary.cursor_norm if primary else None, drawing_now, timestamp)
        if rune:
            events.append(GestureEvent("rune", timestamp, rune.center_norm, rune))
        debug = " ".join(f"{h.handedness} {h.gesture.value}" for h in hands)
        return hands, self.stroke.points.copy(), events, shield, self.progress, element, debug

    @staticmethod
    def draw_hand_skeleton(frame_rgb: np.ndarray, hands: list[HandInfo]) -> np.ndarray:
        out = frame_rgb.copy()
        height, width = out.shape[:2]
        for hand in hands:
            if len(hand.landmarks_norm) != 21:
                continue
            pts = (np.asarray(hand.landmarks_norm)[:, :2] * (width, height)).astype(np.int32)
            color = COLOR_GOLD if hand.handedness == "Right" else COLOR_JADE
            cv2.polylines(out, [pts[[0, 5, 9, 13, 17]]], True, color, 2, cv2.LINE_AA)
            for tip in (4, 8, 12, 16, 20):
                start = 0 if tip == 4 else tip - 3
                cv2.polylines(out, [pts[start:tip+1]], False, color, 2, cv2.LINE_AA)
                cv2.circle(out, tuple(pts[tip]), 4, color, -1, cv2.LINE_AA)
        return out




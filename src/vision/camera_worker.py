"""Background capture with a single writer and atomic snapshot publication."""
import sys
import threading
import time
from contextlib import closing
from pathlib import Path

import cv2

from src.config import CAMERA_FPS, CAMERA_HEIGHT, CAMERA_INDEX, CAMERA_WIDTH, MODEL_PATH
from src.models import DrawMode, GestureEvent, VisionSnapshot
from .hand_tracker import HandTracker


class VisionPipeline:
    def __init__(self, camera_index: int = CAMERA_INDEX, model_path: Path = MODEL_PATH,
                 draw_mode: DrawMode = DrawMode.SWORD, dominant_hand: str = "Right"):
        self.camera_index = camera_index
        self.model_path = model_path
        self._mode = draw_mode
        self._dominant = dominant_hand
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = None
        self._snapshot = VisionSnapshot()
        self._events = []

    def start(self) -> None:
        with self._lock:
            if self._thread and self._thread.is_alive():
                return
            self._stop.clear()
            self._snapshot = VisionSnapshot()
            self._events.clear()
            self._thread = threading.Thread(target=self._run, name="RuneVision", daemon=True)
            self._thread.start()

    def stop(self) -> None:
        with self._lock:
            self._stop.set()
            thread = self._thread
        # A native camera driver may block inside read(). Only its owner
        # releases the handle, so shutdown never races a native read.
        if thread:
            thread.join(timeout=2.)
        with self._lock:
            self._snapshot = VisionSnapshot()
            self._events.clear()

    def set_draw_mode(self, mode: DrawMode) -> None:
        with self._lock:
            self._mode = mode

    def set_dominant_hand(self, hand: str) -> None:
        if hand not in ("Right", "Left"):
            raise ValueError("Expected Right or Left")
        with self._lock:
            self._dominant = hand

    def get_snapshot(self) -> VisionSnapshot:
        # Frames and hand records are never mutated after publication.
        with self._lock:
            return self._snapshot

    def pop_events(self) -> list[GestureEvent]:
        with self._lock:
            events, self._events = self._events, []
            return events

    def _open(self):
        if sys.platform == "win32":
            try:
                cap = cv2.VideoCapture(self.camera_index, cv2.CAP_DSHOW)
                if cap.isOpened():
                    return cap
                cap.release()
            except cv2.error:
                pass
        return cv2.VideoCapture(self.camera_index)

    def _run(self):
        try:
            cap = self._open()
            try:
                if not cap.isOpened():
                    raise RuntimeError(f"无法打开摄像头 {self.camera_index}，请检查连接和权限")
                cap.set(cv2.CAP_PROP_FRAME_WIDTH, CAMERA_WIDTH)
                cap.set(cv2.CAP_PROP_FRAME_HEIGHT, CAMERA_HEIGHT)
                cap.set(cv2.CAP_PROP_FPS, CAMERA_FPS)
                with closing(HandTracker(self.model_path)) as tracker:
                    self._stream(cap, tracker)
            finally:
                cap.release()
        except Exception as exc:
            with self._lock:
                if not self._stop.is_set():
                    self._snapshot = VisionSnapshot(timestamp=time.time(), camera_error=str(exc))
                    self._events.clear()

    def _stream(self, cap, tracker):
        last, fps = None, 0.
        while not self._stop.is_set():
            ok, frame = cap.read()
            if self._stop.is_set():
                return
            if not ok or frame is None:
                raise RuntimeError("摄像头读取失败，请检查设备是否断开或被占用")
            now = time.time()
            if last is not None and now > last:
                rate = 1 / (now - last)
                fps = .9*fps + .1*rate if fps else rate
            last = now
            rgb = cv2.cvtColor(cv2.flip(frame, 1), cv2.COLOR_BGR2RGB)
            with self._lock:
                mode, dominant = self._mode, self._dominant
            hands, stroke, events, shield, progress, element, debug = tracker.process(
                rgb, mode, dominant, now)
            snapshot = VisionSnapshot(
                timestamp=now, camera_ok=True, fps=fps, frame_rgb=rgb, hands=hands,
                active_stroke_norm=stroke, shield_active=shield, dual_ultimate_progress=progress,
                active_element=element, brightness_ok=bool(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).mean() >= 45),
                primary_cursor_norm=hands[0].cursor_norm if hands else None, last_debug_text=debug)
            with self._lock:
                if self._stop.is_set():
                    return
                self._snapshot = snapshot
                self._events.extend(events)

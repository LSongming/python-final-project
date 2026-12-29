"""Shared data contracts between src/vision (Codex) and src/game + src/ui (Antigravity)."""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Dict, List, Optional, Tuple

import numpy as np


class RuneType(str, Enum):
    HORIZONTAL = "horizontal"
    VERTICAL = "vertical"
    V_SHAPE = "v_shape"
    TRIANGLE = "triangle"
    CIRCLE = "circle"


class StaticGesture(str, Enum):
    NONE = "none"
    SWORD_FINGER = "sword_finger"   # 食指（或食指+中指）伸出，其余弯曲 -> 画符
    PINCH = "pinch"                 # 拇指+食指捏合 -> 可选画符模式
    OPEN_PALM = "open_palm"         # 五指张开 -> 八卦护盾 / 左手寒冰
    FIST = "fist"                   # 握拳 -> 符爆引爆 / 左手离火
    PEACE = "peace"                 # 比耶/剪刀手 -> 左手震雷
    THUMB_UP = "thumb_up"           # 竖大拇指 -> 辅助/左手离火


class ElementType(str, Enum):
    GOLD = "gold"
    FIRE = "fire"
    ICE = "ice"
    THUNDER = "thunder"


class DrawMode(str, Enum):
    SWORD = "sword"                 # 默认：剑指凌空画符
    PINCH = "pinch"                 # 可选：拇指食指捏合画符


@dataclass
class HandInfo:
    """Single detected hand in mirrored player-facing normalized coordinates [0, 1]."""

    handedness: str                 # "Right" or "Left" (player's actual right/left hand)
    gesture: StaticGesture
    cursor_norm: Tuple[float, float]
    palm_center_norm: Tuple[float, float]
    landmarks_norm: List[Tuple[float, float, float]] = field(default_factory=list)
    confidence: float = 1.0
    is_drawing: bool = False


@dataclass
class RuneEvent:
    """Recognized unistroke rune committed by the player."""

    rune: RuneType
    score: float                    # Confidence in [0.0, 1.0]
    points_norm: List[Tuple[float, float]]
    center_norm: Tuple[float, float]
    timestamp: float


@dataclass
class GestureEvent:
    """One-shot discrete event consumed by the game loop via pipeline.pop_events()."""

    kind: str                       # "rune" | "fist_detonate" | "dual_ultimate"
    timestamp: float
    position_norm: Tuple[float, float] = (0.5, 0.5)
    rune_event: Optional[RuneEvent] = None


@dataclass
class VisionSnapshot:
    """Thread-safe snapshot of current vision state polled by the 60 FPS game loop."""

    timestamp: float = 0.0
    camera_ok: bool = False
    camera_error: str = ""
    fps: float = 0.0
    frame_rgb: Optional[np.ndarray] = None  # Mirrored RGB uint8 array (H, W, 3)
    hands: List[HandInfo] = field(default_factory=list)
    active_stroke_norm: List[Tuple[float, float]] = field(default_factory=list)
    shield_active: bool = False
    dual_ultimate_progress: float = 0.0     # [0.0, 1.0]
    active_element: ElementType = ElementType.GOLD
    brightness_ok: bool = True
    primary_cursor_norm: Optional[Tuple[float, float]] = None
    last_debug_text: str = ""


@dataclass
class ScoreRecord:
    """Single finished match record persisted in SQLite."""

    player_name: str
    score: int
    max_combo: int
    wave_reached: int
    boss_defeated: bool
    runes_cast: int
    runes_hit: int
    duration_sec: float
    rune_counts: Dict[str, int] = field(default_factory=dict)
    created_at: str = ""

"""Shared configuration, theme palette, and gameplay constants."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Tuple

# Paths
PROJECT_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = PROJECT_ROOT / "assets"
MODEL_PATH = ASSETS_DIR / "models" / "hand_landmarker.task"
DATA_DIR = PROJECT_ROOT / "data"
DB_PATH = DATA_DIR / "xuanfu_stats.db"

# Display & timing
WINDOW_TITLE = "玄符镇妖录 · 手势结印对战"
WINDOW_WIDTH = 1280
WINDOW_HEIGHT = 720
TARGET_FPS = 60

# Camera defaults
CAMERA_INDEX = 0
CAMERA_WIDTH = 640
CAMERA_HEIGHT = 360
CAMERA_FPS = 30

# Eastern Cyber-Taoist Ink & Cinnabar Palette (RGB)
COLOR_BG_DARK = (11, 16, 30)         # 玄墨深蓝底
COLOR_BG_PANEL = (18, 26, 46)        # 界面卡片底
COLOR_BG_PANEL_BORDER = (72, 92, 130)
COLOR_GOLD = (255, 210, 102)         # 流金符光
COLOR_GOLD_DIM = (180, 145, 70)
COLOR_CINNABAR = (255, 76, 68)       # 朱砂红
COLOR_JADE = (64, 224, 208)          # 青玉灵光
COLOR_THUNDER = (168, 120, 255)      # 紫霄雷芒
COLOR_ICE = (96, 200, 255)           # 坎水寒冰
COLOR_TEXT_MAIN = (242, 240, 232)    # 宣纸白
COLOR_TEXT_SUB = (165, 176, 198)
COLOR_SUCCESS = (92, 230, 152)
COLOR_WARNING = (255, 184, 77)
COLOR_DANGER = (255, 86, 102)

# Rune metadata: key -> (Chinese name, symbol, RGB color, base damage, description)
RUNE_META: Dict[str, Tuple[str, str, Tuple[int, int, int], int, str]] = {
    "horizontal": ("破风剑斩", "—", COLOR_GOLD, 40, "横划剑气，精准斩破横纹妖灵"),
    "vertical": ("烈焰符刃", "|", COLOR_CINNABAR, 50, "竖劈火刃，重创竖纹妖灵"),
    "v_shape": ("五雷破煞", "V", COLOR_THUNDER, 45, "V字引雷，破雷纹并电弧溅射"),
    "triangle": ("镇妖封印", "△", COLOR_JADE, 55, "三角镇印，破除重甲并短暂停滞"),
    "circle": ("乾坤护阵", "○", COLOR_ICE, 35, "画圆聚气，击碎弹幕并回复灵力"),
}

# Element metadata: key -> (Chinese name, RGB color, damage_mult, desc)
ELEMENT_META: Dict[str, Tuple[str, Tuple[int, int, int], float, str]] = {
    "gold": ("太极金", COLOR_GOLD, 1.0, "默认灵气"),
    "fire": ("离火印", COLOR_CINNABAR, 1.35, "左手握拳/点赞：伤害提升 35%"),
    "ice": ("坎水印", COLOR_ICE, 1.1, "左手张掌：攻击附带寒冰减速"),
    "thunder": ("震雷印", COLOR_THUNDER, 1.15, "左手比耶：命中触发雷弧溅射"),
}

# Recognition thresholds
RUNE_MIN_POINTS = 10
RUNE_MIN_PATH_LENGTH = 0.12          # Normalized screen units
RUNE_MIN_SCORE = 0.68                # $1 Recognizer acceptance threshold
RUNE_PAUSE_COMMIT_SEC = 0.25         # Auto-commit stroke after pause
FIST_COOLDOWN_SEC = 1.2              # Prevent repeated fist detonate triggers
DUAL_ULTIMATE_HOLD_SEC = 0.45        # Hold two hands together to unleash ultimate
DUAL_ULTIMATE_MAX_DIST = 0.24        # Normalized distance between two palm centers (avoids overlap occlusion)

# Gameplay tuning
PLAYER_MAX_HP = 100
PLAYER_MAX_ENERGY = 100.0
ULTIMATE_ENERGY_COST = 100.0
SHIELD_RADIUS = 135
SHIELD_ENERGY_DRAIN_PER_SEC = 12.0
ENERGY_REGEN_PER_SEC = 5.5

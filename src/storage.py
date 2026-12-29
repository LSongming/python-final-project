"""SQLite persistence for leaderboard and post-match rune statistics."""

from __future__ import annotations

import json
import os
import sqlite3
import sys
import tempfile
from contextlib import closing
from datetime import datetime
from pathlib import Path
from typing import List, Optional

from src.config import DB_PATH
from src.models import ScoreRecord


def default_db_path() -> Path:
    """Prefer a portable database beside the executable or in the source tree."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent / "data" / "xuanfu_stats.db"
    return DB_PATH


def user_db_path() -> Path:
    base = os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local"
    return Path(base) / "XuanFu" / "xuanfu_stats.db"


class StatsStorage:
    """Manages local SQLite storage for scores and per-rune accuracy stats."""

    def __init__(self, db_path: Optional[Path] = None) -> None:
        self.db_path = Path(db_path) if db_path is not None else default_db_path()
        self.fallback = False
        self._portable = db_path is None
        try:
            # SQLite can open an existing database read-only. Check both the file
            # and journal directory before showing a possibly different leaderboard.
            if self._portable and self.db_path.is_file():
                with self.db_path.open("r+b"), tempfile.TemporaryFile(dir=self.db_path.parent):
                    pass
            self._init_db()
        except (OSError, sqlite3.Error) as exc:
            if not self._switch_to_user_db(exc):
                raise

    def _switch_to_user_db(self, exc: Exception) -> bool:
        # Never redirect an explicitly supplied path, a lock, or a corrupt database.
        if not self._portable or self.fallback:
            return False
        code = getattr(exc, "sqlite_errorcode", 0) & 0xff
        if not isinstance(exc, (PermissionError, FileExistsError, NotADirectoryError)) and (
            code not in (sqlite3.SQLITE_READONLY, sqlite3.SQLITE_CANTOPEN, sqlite3.SQLITE_PERM)
        ):
            return False
        alternate = StatsStorage(user_db_path())
        self.db_path = alternate.db_path
        self.fallback = True
        return True

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(str(self.db_path), timeout=0.5)

    def _init_db(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._connect()) as conn, conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS matches (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    player_name TEXT NOT NULL,
                    score INTEGER NOT NULL,
                    max_combo INTEGER NOT NULL,
                    wave_reached INTEGER NOT NULL,
                    boss_defeated INTEGER NOT NULL,
                    runes_cast INTEGER NOT NULL,
                    runes_hit INTEGER NOT NULL,
                    duration_sec REAL NOT NULL,
                    rune_counts_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )

    def save_record(self, record: ScoreRecord) -> int:
        try:
            return self._insert(record)
        except (OSError, sqlite3.Error) as exc:
            # Permissions may change between opening the leaderboard and finishing.
            if not self._switch_to_user_db(exc):
                raise
            return self._insert(record)

    def _insert(self, record: ScoreRecord) -> int:
        created_at = record.created_at or datetime.now().strftime("%Y-%m-%d %H:%M")
        with closing(self._connect()) as conn, conn:
            cur = conn.execute(
                """
                INSERT INTO matches (
                    player_name, score, max_combo, wave_reached, boss_defeated,
                    runes_cast, runes_hit, duration_sec, rune_counts_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record.player_name,
                    int(record.score),
                    int(record.max_combo),
                    int(record.wave_reached),
                    1 if record.boss_defeated else 0,
                    int(record.runes_cast),
                    int(record.runes_hit),
                    float(record.duration_sec),
                    json.dumps(record.rune_counts, ensure_ascii=False),
                    created_at,
                ),
            )
            return int(cur.lastrowid)

    def get_top_scores(self, limit: int = 8) -> List[ScoreRecord]:
        with closing(self._connect()) as conn:
            rows = conn.execute(
                """
                SELECT player_name, score, max_combo, wave_reached, boss_defeated,
                       runes_cast, runes_hit, duration_sec, rune_counts_json, created_at
                FROM matches
                ORDER BY score DESC, max_combo DESC, id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()

        records: List[ScoreRecord] = []
        for row in rows:
            try:
                rune_counts = json.loads(row[8]) if row[8] else {}
            except json.JSONDecodeError:
                rune_counts = {}
            records.append(
                ScoreRecord(
                    player_name=row[0],
                    score=row[1],
                    max_combo=row[2],
                    wave_reached=row[3],
                    boss_defeated=bool(row[4]),
                    runes_cast=row[5],
                    runes_hit=row[6],
                    duration_sec=row[7],
                    rune_counts=rune_counts,
                    created_at=row[9],
                )
            )
        return records

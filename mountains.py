"""Windows desktop shell (PyWebView2) and internal loopback Python/MediaPipe runtime."""
from dataclasses import replace
import argparse
import base64
import cv2
import json
import sqlite3
import sys
import traceback
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from src.game.landscape import scene_bytes
from src.game.defense import Defense
from src.game.palm import PalmController
from src.models import ScoreRecord, StaticGesture
from src.storage import StatsStorage
from src.vision import VisionPipeline

WEB = Path(__file__).resolve().parent / "web"


def preview_frame(frame):
    """Encode only the current mirrored frame. Nothing is written to disk."""
    if frame is None:
        return ""
    height, width = frame.shape[:2]
    if width > 480:
        frame = cv2.resize(frame, (480, round(height*480/width)), interpolation=cv2.INTER_AREA)
    ok, jpg = cv2.imencode(".jpg", cv2.cvtColor(frame, cv2.COLOR_RGB2BGR),
                           [cv2.IMWRITE_JPEG_QUALITY, 72])
    return base64.b64encode(jpg).decode("ascii") if ok else ""


class Game:
    def __init__(self, storage=None, *, camera_factory=None):
        self.lock = threading.RLock()
        self.battle = Defense()
        self.tick_time = time.monotonic()
        self.swap_sides = True
        self.camera = None
        self._camera_factory = camera_factory or VisionPipeline
        self.palm = PalmController()
        self.last = None
        self.state = {}
        self._storage = storage
        self._reset_match_stats()

    def _reset_match_stats(self):
        self.match_duration = 0.0
        self.casts = 0
        self.hits = 0
        self.combo = 0
        self.max_combo = 0
        self.skill_counts = {}
        self.last_record = None
        self._pending_record = None

    @property
    def record_saved(self):
        return self.last_record is not None and self._pending_record is None

    def _get_storage(self):
        if self._storage is None:
            self._storage = StatsStorage()
        return self._storage

    @staticmethod
    def _serialize_record(record: ScoreRecord) -> dict:
        return dict(
            playerName=record.player_name,
            score=int(record.score),
            maxCombo=int(record.max_combo),
            waveReached=int(record.wave_reached),
            bossDefeated=bool(record.boss_defeated),
            casts=int(record.runes_cast),
            hits=int(record.runes_hit),
            durationSec=round(float(record.duration_sec), 1),
            skillCounts=dict(record.rune_counts),
            createdAt=record.created_at,
        )

    def _record_match_if_finished(self, battle: dict):
        if battle["phase"] not in ("won", "lost"):
            return
        if self.last_record is not None:
            battle["record"] = self.last_record
            return
        won = battle["phase"] == "won"
        speed_bonus = max(0, int((180.0 - self.match_duration) * 10)) if won else 0
        score = (
            battle["kills"] * 200
            + battle["wave"] * 300
            + battle["hp"] * 12
            + (1500 if won else 0)
            + speed_bonus
            + self.max_combo * 25
        )
        record = ScoreRecord(
            player_name="御符宗师" if self.camera else "守山弟子",
            score=score,
            max_combo=self.max_combo,
            wave_reached=battle["wave"],
            boss_defeated=won,
            runes_cast=self.casts,
            runes_hit=self.hits,
            duration_sec=round(self.match_duration, 1),
            rune_counts=dict(self.skill_counts),
            created_at=time.strftime("%Y-%m-%d %H:%M"),
        )
        self._pending_record = record
        self.last_record = self._serialize_record(record)
        self._save_pending_record()
        battle["record"] = self.last_record

    def _save_pending_record(self):
        if self._pending_record is None:
            return
        try:
            storage = self._get_storage()
            storage.save_record(self._pending_record)
        except (OSError, sqlite3.Error):
            self.last_record["saveStatus"] = "failed"
            return
        self._pending_record = None
        self.last_record["saveStatus"] = "fallback" if getattr(storage, "fallback", False) else "saved"

    def get_records(self, limit: int = 8) -> list[dict]:
        with self.lock:
            rows = self._get_storage().get_top_scores(limit=limit)
            return [self._serialize_record(r) for r in rows]

    def records_response(self) -> dict:
        with self.lock:
            # Retry only on an explicit request, never on each render tick.
            self._save_pending_record()
            error = ""
            try:
                rows = self.get_records()
            except (OSError, sqlite3.Error):
                rows = []
                error = "战绩读取失败，请检查数据库和目录权限后重新打开战绩榜。"
            if self._pending_record is not None:
                error = "本局战绩尚未保存，请检查磁盘空间和写入权限后重新打开战绩榜。" + error
            return dict(records=rows, fallback=getattr(self._storage, "fallback", False), error=error)

    def enable(self, enabled):
        with self.lock:
            if self.camera:
                self.camera.stop()
                self.camera = None
            self.palm = PalmController()
            self.last = None
            self.state = {}
            if enabled:
                self.camera = self._camera_factory()
                self.camera.start()

    def tick(self, commands):
        if not isinstance(commands, list) or len(commands)>20:
            raise ValueError
        for action in commands:
            if (not isinstance(action, list) or len(action)!=5
                    or action[0] not in ("lightning","cannon","wave","claw","heavy","conjure","fireball","guard","blast","slash","ultimate","restore","reset")
                    or action[1] not in ("Right","Left")
                    or not all(isinstance(v,(float,int)) and 0<=v<=1 for v in action[2:])):
                raise ValueError
        with self.lock:
            now = time.monotonic()
            dt = min(.15, now-self.tick_time)
            self.tick_time = now
            state = self.poll()
            detected = state.pop("actions", [])
            if self.palm.fireball_held["Right"] or any(a[0]=="fireball" for a in detected):
                commands = [cmd for cmd in commands if cmd[0]=="reset"]
            if self.battle.phase in ("lost","won"):
                detected = []
            if any(cmd[0] == "reset" for cmd in commands):
                self.palm = PalmController()
                self.last = None
                self.state = {}
                self._reset_match_stats()
                state = {"status":"loading" if self.camera else "off"}
            else:
                commands.extend(detected)
            maintaining = state.get("pose")=="guard" and state.get("guardProgress",0)>=.999
            battle = self.battle.tick(dt,commands,maintaining)
            if battle["phase"] in ("fight", "next"):
                self.match_duration += dt
            for ev in battle["events"]:
                ev_kind = ev[0]
                if ev_kind == "cast":
                    self.casts += 1
                    skill = ev[1]
                    self.skill_counts[skill] = self.skill_counts.get(skill, 0) + 1
                elif ev_kind == "damage":
                    self.hits += 1
                    self.combo += 1
                    self.max_combo = max(self.max_combo, self.combo)
                elif ev_kind in ("parry", "boss_break", "interrupt"):
                    self.combo += 2
                    self.max_combo = max(self.max_combo, self.combo)
                elif ev_kind == "hurt" and len(ev) > 1 and ev[1] > 0:
                    self.combo = 0
            self._record_match_if_finished(battle)
            state["battle"] = battle
            if getattr(self._camera_factory, "replay", False):
                state["replay"] = True
            if state["battle"]["phase"] in ("lost","won") and self.palm.fireball_held["Right"]:
                self.palm = PalmController()
                self.last = None
            return json.dumps(state).encode()

    def swap_hands(self):
        with self.lock:
            self.swap_sides = not self.swap_sides
            self.palm = PalmController()
            self.last = None
            self.state = {}
            for side in ("Left", "Right"):
                self.battle.next_attack.pop(side, None)
                self.battle.next_attack.pop(f"fireball_{side}", None)

    def poll(self):
        with self.lock:
            if not self.camera:
                return {"status": "off"}
            snap = self.camera.get_snapshot()
            self.camera.pop_events()
            if not snap.camera_ok:
                return {"status": "error" if snap.camera_error else "loading"}
            actions = []
            if snap.timestamp != self.last:
                elapsed = snap.timestamp-self.last if self.last is not None else .033
                if elapsed > self.palm.SNAP_WINDOW:
                    self.palm.update([], elapsed)
                dt = min(.12, max(.001, elapsed))
                self.last = snap.timestamp
                # Calibrate identity once for both gesture actions and the HUD.
                # Keep the mirrored camera coordinates and shared snapshot intact.
                hands = snap.hands
                if self.swap_sides:
                    hands = [replace(h, handedness="Left" if h.handedness == "Right" else "Right")
                             for h in hands]
                if snap.frame_rgb is not None:
                    height, width = snap.frame_rgb.shape[:2]
                    self.palm.aspect = width / height
                can_throw = (self.battle.phase in ("ready","fight","next") and
                             self.battle.time >= self.battle.next_attack.get("fireball_Right", 0))
                actions = self.palm.update(hands, dt, can_throw=can_throw)
                self.state = dict(status="on", light=bool(snap.brightness_ok),
                    replay=getattr(self.camera, "replay", False),
                    frame=preview_frame(snap.frame_rgb), stamp=snap.timestamp,
                    fps=round(snap.fps), guardProgress=self.palm.guard_progress,
                    lightningReady=self.palm.lightning_ready,
                    pose=self.palm.mode, poseProgress=self.palm.progress,
                    holding=self.palm.fireball_held["Right"],
                    snapArmed=self.palm.snap_armed,
                    hands=[dict(side=h.handedness, gesture=h.gesture.value,
                                points=[[round(float(x),4), round(float(y),4)]
                                        for x,y,_ in h.landmarks_norm],
                                x=float(h.palm_center_norm[0]),
                                y=float(h.palm_center_norm[1]), fist=h.gesture == StaticGesture.FIST,
                                upright=self.palm.upright(h),
                                fireballHeld=bool(self.palm.fireball_held[h.handedness]),
                                fireballCharge=float(self.palm.fireball_held[h.handedness])) for h in hands])
            return dict(self.state, actions=actions)


def server(game):
    prefix = "/" + secrets.token_urlsafe(24) + "/"
    scene = scene_bytes()
    types = {".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".svg":"image/svg+xml"}
    files = {f.name:f for f in WEB.iterdir() if f.suffix in types}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, data, mime):
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Frame-Options", "DENY")
            self.end_headers()
            try:
                self.wfile.write(data)
            except (ConnectionError, OSError):
                pass

        def route(self):
            if self.headers.get("Host") == address and self.path.startswith(prefix):
                return self.path[len(prefix):] or "index.html"

        def do_GET(self):
            path = self.route()
            if path in files:
                self.reply(files[path].read_bytes(), types[files[path].suffix]+"; charset=utf-8")
            elif path == "scene":
                self.reply(scene, "application/octet-stream")
            else:
                self.send_error(404)

        def do_POST(self):
            path = self.route()
            if self.headers.get("Origin") != "http://" + address or path not in ("on","off","poll","tick","swap","records"):
                return self.send_error(403)
            if path == "records":
                return self.reply(json.dumps(game.records_response()).encode(), "application/json")
            if path == "tick":
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 4096:
                        raise ValueError
                    return self.reply(game.tick(json.loads(self.rfile.read(size))), "application/json")
                except ValueError:
                    return self.send_error(400)
            if path == "swap":
                game.swap_hands()
                return self.reply(b"{}", "application/json")
            if path != "poll":
                game.enable(path == "on")
            self.reply(json.dumps(game.poll()).encode(), "application/json")

    http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    address = f"127.0.0.1:{http.server_port}"
    return http, "http://" + address + prefix


def main():
    for stream in ("stdout", "stderr"):
        if getattr(sys, stream) is None:
            import os
            setattr(sys, stream, open(os.devnull, "w"))
    parser = argparse.ArgumentParser(description="《玄符镇妖录》Windows 3D 桌面端")
    parser.add_argument("--test", action="store_true", help="运行桌面窗口与 MediaPipe 自检")
    parser.add_argument("--review", action="store_true", help="与 --test 同用，手动演示双掌关键点回放及临时战绩")
    args = parser.parse_args()
    if args.review and not args.test:
        parser.error("--review 需与 --test 一起使用")
    if not args.test:
        return run_window(Game())

    from tempfile import TemporaryDirectory
    from src.selfcheck import ReplayCamera, check_backend, check_window
    with TemporaryDirectory(prefix="xuanfu-check-") as folder:
        storage = StatsStorage(Path(folder) / "stats.db")
        game = Game(storage=storage, camera_factory=ReplayCamera)
        if args.review:
            return run_window(game)

        log = Path("build/window-test.txt")
        try:
            log.parent.mkdir(exist_ok=True)
            log.write_text("Starting", encoding="utf-8")
            check_backend(game)
            run_window(game, check_window)
            log.write_text("WebGL + MediaPipe OK\nFive gesture replays + battle + UI OK", encoding="utf-8")
        except Exception:
            error = traceback.format_exc()
            print(error, file=sys.stderr)
            try:
                log.write_text(error, encoding="utf-8")
            except OSError:
                pass
            return 1


def run_window(game, check=None):
    http, url = server(game)
    thread = threading.Thread(target=http.serve_forever, daemon=True)
    thread.start()
    try:
        import webview
        window = webview.create_window("玄符镇妖录  ·  山门守卫战", url, width=1280, height=760,
                                       min_size=(880,540), background_color="#153538")
        # pywebview calls checks on a worker thread. Forward failures to main
        # so a broken scene or a prematurely closed window cannot exit with 0.
        failure = RuntimeError("Window closed before self-check finished")

        def verify():
            nonlocal failure
            try:
                check(window, game)
                failure = None
            except Exception as exc:
                failure = exc
            finally:
                window.destroy()
        webview.start(verify if check else None, gui="edgechromium")
        if check and failure is not None:
            raise failure
    finally:
        http.shutdown()
        http.server_close()
        game.enable(False)


if __name__ == "__main__":
    sys.exit(main())




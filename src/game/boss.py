"""Timing and counter rules for the third-wave duel, in simulation seconds."""
import math


class BossDuel:
    BREAK_WINDOW = 1.55
    SWORD_GAP = .38

    def __init__(self, mob):
        self.mob = mob
        self.angle = 0.
        self.rage = False
        self.skill = "swords"
        self.next_skill = "swords"
        self.index = 0
        self.count = 3
        self._stage("rest", .65)

    def _stage(self, name, seconds):
        self.stage = name
        self.remaining = self.duration = seconds

    def _event(self, events, name, *args):
        events.append([name, self.skill, self.mob["x"], self.mob["y"], *args])

    def _cast(self, skill, events):
        self.skill = skill
        self.next_skill = "eclipse" if skill == "swords" else "swords"
        self.index = 0
        self.count = (5 if self.rage else 3) if skill == "swords" else 1
        self._stage("cast", {"nova": 2.30, "swords": 2.15, "eclipse": 2.65}[skill])
        self._event(events, "boss_start")

    @property
    def breakable(self):
        return (self.stage == "cast" and self.skill == "eclipse"
                and self.remaining <= self.BREAK_WINDOW)

    @property
    def multiplier(self):
        if self.stage == "stun":
            return 1.6
        if self.stage == "rest":
            return 1.
        return {"swords": .32, "nova": .18, "eclipse": .45}[self.skill]

    def hit(self, kind, amount, events):
        # A projectile counts when it connects, not when it leaves the hand.
        if self.breakable and kind in ("heavy", "fireball", "wave", "ultimate"):
            self._stage("stun", 1.85)
            self._event(events, "boss_break")
        return max(1, round(amount * self.multiplier))

    def step(self, dt, battle, events):
        self.angle += dt * (1.42 if self.rage else .86)
        self.mob["x"] = .5 + .105 * math.sin(self.angle)
        self.mob["y"] = .455 + .034 * math.sin(self.angle * 1.6)
        self.mob["z"] = 8.4 + .62 * math.cos(self.angle)
        # Draw the boss and its hit target to centre together for the transformation.
        if self.skill == "nova":
            progress = 1 - self.remaining / self.duration
            focus = min(1., progress * 3) if self.stage == "cast" else 1 - progress
            focus = focus * focus * (3 - 2 * focus)
            self.mob["x"] += (.5 - self.mob["x"]) * focus
            self.mob["y"] += (.472 - self.mob["y"]) * focus
            self.mob["z"] += (8.4 - self.mob["z"]) * focus
        # Finish an already telegraphed attack before the one-off phase change.
        self.remaining -= dt
        recovered = self.stage == "rest" or (self.stage == "stun" and self.remaining <= 1e-8)
        if not self.rage and self.mob["hp"] <= self.mob["maxHp"] / 2 and recovered:
            self.rage = True
            battle.next_attack.pop("guard", None)
            self._cast("nova", events)
            return
        if self.remaining > 1e-8:
            return
        if self.stage != "cast":
            self._cast(self.next_skill, events)
            return

        # Eclipse pierces sustained guard. The two other casts cannot be stun-locked.
        power = {"swords": 18, "nova": 50,
                 "eclipse": 46 if self.rage else 38}[self.skill]
        blocked = self.skill != "eclipse" and battle.shield > 0
        loss = 0 if blocked else power
        battle.hp = max(0, battle.hp - loss)
        self._event(events, "boss_hit", loss, self.index)
        events.append(["hurt", loss, self.mob["x"], self.mob["y"]])
        if not battle.hp:
            battle.phase = "lost"
            return
        if self.skill == "nova":
            # Let a fresh shield cover the five blades immediately following the transition.
            battle.next_attack.pop("guard", None)
        if blocked and battle.time - battle.shield_started <= .60:
            battle.shield_started = -10.
            amount = 200 if self.skill == "nova" else 90
            battle.energy = min(100, battle.energy + 25)
            events.append(["parry", self.mob["id"], self.mob["x"], self.mob["y"], amount])
            battle.damage(self.mob, amount, events)
        if self.index + 1 < self.count:
            self.index += 1
            # Carry timing over between blades so a low FPS does not stretch the volley.
            self.remaining += self.SWORD_GAP
            self.duration = self.SWORD_GAP
        else:
            self._stage("rest", .75 if self.rage else 1.1)

    def snapshot(self):
        return dict(id=self.mob["id"], x=self.mob["x"], y=self.mob["y"], z=self.mob["z"],
                    hp=self.mob["hp"], maxHp=self.mob["maxHp"], rage=self.rage,
                    skill=self.skill, stage=self.stage, remaining=round(self.remaining, 4),
                    duration=self.duration, count=self.count, index=self.index,
                    breakable=self.breakable, multiplier=self.multiplier, nextSkill=self.next_skill)


"""Authoritative battle state in normalized screen space. Z is distance in metres."""
import math
from .boss import BossDuel


class Defense:
    waves = (("imp", "wraith", "imp"), ("wraith", "imp", "imp", "wraith"),
             ("imp", "boss", "imp"))
    names = ("山门初劫", "幽魂夜袭", "玄煞妖王")
    health = {"imp": 130, "wraith": 180, "boss": 3900}

    def __init__(self):
        self.time = 0.
        self.hp = 100
        self.kills = 0
        self.energy = 45
        self.wave = 0
        self.phase = "ready"
        self.shield = 0
        self.next_attack = {}
        self.frenzy = 0.
        self.shield_started = -10.
        self.fireballs = []
        self.next_fireball_id = 1
        self.spawn()

    def spawn(self):
        self.mobs = []
        self.duel = None
        types = self.waves[self.wave]
        for i,kind in enumerate(types):
            hp = self.health[kind] + (35 if self.wave == 1 else 0)
            x = .21 + .58*i/(len(types)-1)
            y = .45 if kind=="boss" else (.37 if kind=="wraith" else .51)
            self.mobs.append(dict(id=10*self.wave+i, kind=kind, hp=hp, maxHp=hp,
                x=x, y=y, home=x, height=y, z=9., timer=(2.55, 2.1, 4.35)[self.wave]+i*.89, windup=0.))
            if kind == "boss":
                self.duel = BossDuel(self.mobs[-1])
                self.next_attack.pop("guard", None)

    def targets(self, kind, x, y):
        if kind in ("ultimate","wave"):
            return self.mobs.copy()
        heavy = kind == "heavy"
        radius = .38 if heavy else (.42 if self.frenzy else .30)
        candidates = sorted(self.mobs, key=lambda m: self.distance(m,x,y))
        if kind=="cannon":
            return candidates[:1] if candidates and self.distance(candidates[0],x,y)<.53 else []
        hits = [m for m in candidates if self.distance(m,x,y) <=
                radius + ((.10 if heavy else .08) if m["kind"]=="boss" else 0)]
        if not hits and candidates and self.distance(candidates[0],x,y) < (.50 if heavy else .44):
            return candidates[:1]
        return hits[:3 if heavy else 2]

    @staticmethod
    def distance(m, x, y):
        return math.hypot((m["x"]-x)*.72,(m["y"]-y)*.95)

    def damage(self, m, amount, events, kind=None):
        if m["kind"] == "boss" and kind:
            amount = self.duel.hit(kind, amount, events)
        m["hp"] -= amount
        events.append(["damage",m["id"],m["x"],m["y"],amount,m["hp"]<=0])
        if m["hp"] <= 0:
            self.mobs.remove(m)
            if m["kind"] == "boss":
                self.duel = None
            self.kills += 1

    def launch_fireball(self, side, x, y, power, events):
        key = f"fireball_{side}"
        if self.time + 1e-8 < self.next_attack.get(key, 0):
            return
        delay = .45 if self.frenzy else .85
        self.next_attack[key] = self.time + delay
        if self.phase != "next":
            self.phase = "fight"

        # Soft-lock onto the nearest mob within generous aiming cone if present
        tx, ty, tz, target_id = x, y, 8.6, None
        if self.mobs:
            nearest = min(self.mobs, key=lambda m: self.distance(m, x, y))
            if self.distance(nearest, x, y) <= .42:
                tx, ty, tz, target_id = nearest["x"], nearest["y"], nearest["z"], nearest["id"]

        sx = .72 if side == "Right" else .28
        sy = .74
        radius = .36 + .14 * power + (.08 if self.frenzy else 0.)
        base_damage = int((60 + 40 * power) * (1.35 if self.frenzy else 1.))
        fb = dict(
            id=self.next_fireball_id,
            side=side,
            target_id=target_id,
            x=sx, y=sy, z=1.6,
            sx=sx, sy=sy,
            tx=tx, ty=ty, tz=tz,
            progress=0.,
            flight=.40,
            power=float(power),
            frenzy=bool(self.frenzy),
            radius=round(radius, 3),
            damage=base_damage,
        )
        self.next_fireball_id += 1
        self.fireballs.append(fb)
        events.append(["cast", "fireball", side, tx, ty, power])

    def _explode_fireball(self, fb, events):
        ex, ey = fb["x"], fb["y"]
        radius = fb["radius"]
        events.append(["explode", fb["id"], round(ex, 4), round(ey, 4), radius, fb["power"]])
        gained = 0
        for m in self.mobs[:]:
            dist = self.distance(m, ex, ey)
            eff_r = radius + (.09 if m["kind"] == "boss" else 0.)
            if dist > eff_r:
                continue
            # Full damage inside inner core (<=45% radius), smooth splash falloff down to 65% at rim
            if dist <= eff_r * .45:
                mult = 1.0
            else:
                ratio = (dist - eff_r * .45) / max(1e-6, eff_r * .55)
                mult = 1.0 - .35 * min(1., ratio)
            dmg = max(1, int(round(fb["damage"] * mult)))
            if m["kind"] != "boss":
                m["z"] = min(10.5, m["z"] + 1.4 + .9 * fb["power"])
            if fb["power"] >= .80 and m["windup"] > 0:
                m["timer"] += 1.6
                m["windup"] = 0.
                gained += 8
                events.append(["interrupt", m["id"], m["x"], m["y"]])
            gained += 5 if m["kind"] == "boss" else 9
            self.damage(m, dmg, events, "fireball")
        if gained:
            self.energy = min(100, self.energy + min(32, gained))

    def _step_fireballs(self, dt, events):
        if not self.fireballs:
            return
        remaining = []
        for fb in self.fireballs:
            if fb.get("target_id") is not None:
                locked = next((m for m in self.mobs if m["id"] == fb["target_id"]), None)
                if locked is not None:
                    fb["tx"], fb["ty"], fb["tz"] = locked["x"], locked["y"], locked["z"]
            fb["progress"] = min(1., fb["progress"] + dt / fb["flight"])
            p = fb["progress"]
            fb["x"] = fb["sx"] + (fb["tx"] - fb["sx"]) * p
            fb["y"] = fb["sy"] + (fb["ty"] - fb["sy"]) * p - .14 * math.sin(p * math.pi)
            fb["z"] = 1.6 + (fb["tz"] - 1.6) * p

            direct_hit = False
            if p >= .62:
                for m in self.mobs:
                    hit_r = .20 if m["kind"] == "boss" else .15
                    if self.distance(m, fb["x"], fb["y"]) <= hit_r and abs(m["z"] - fb["z"]) <= 2.0:
                        direct_hit = True
                        break

            if direct_hit or p >= 1. - 1e-8:
                self._explode_fireball(fb, events)
            else:
                remaining.append(fb)
        self.fireballs = remaining

    def attack(self, action, events):
        kind, side, x, y, power = action
        kind = {"slash":"claw","blast":"heavy","restore":"guard"}.get(kind,kind)
        if kind == "conjure":
            events.append(["conjure", side, x, y])
            return
        if kind == "fireball":
            self.launch_fireball(side, x, y, power, events)
            return
        if kind == "guard":
            if self.time >= self.next_attack.get("guard",0):
                self.shield_started = self.time
                self.shield = 2.
                self.next_attack["guard"] = self.time+4.5
                events.append(["guard"])
            return
        if kind in ("ultimate","lightning"):
            # The gesture itself calls lightning. A full meter adds frenzy;
            # the keyboard ultimate still requires a full meter.
            if kind=="ultimate" and self.energy < 100:
                events.append(["empty"])
                return
            if self.energy >= 100:
                self.energy = 0
                self.frenzy = 4.5
            kind = "ultimate"
            damage = 150
        elif kind in ("cannon","wave"):
            if self.time < self.next_attack.get(kind,0):
                return
            self.next_attack[kind] = self.time+(.42 if kind=="cannon" else .85)
            damage = (54 if kind=="cannon" else 85) * (1.35 if self.frenzy else 1.)
            damage = round(damage)
        elif kind in ("claw","heavy"):
            heavy = kind == "heavy"
            key = "heavy" if heavy else side
            if self.time+1e-8 < self.next_attack.get(key,0):
                return
            if heavy:
                delay = .28 if self.frenzy else .45
                damage = int((72+52*power)*(1.35 if self.frenzy else 1))
            else:
                delay = .13 if self.frenzy else .22
                damage = 48 if self.frenzy else 30
            self.next_attack[key] = self.time+delay
        else:
            return
        if self.phase != "next":
            self.phase = "fight"
        targets = self.targets(kind,x,y)
        if targets and kind not in ("ultimate","wave"):
            x,y = targets[0]["x"],targets[0]["y"]
        events.append(["cast",kind,side,x,y,power])
        for m in targets:
            gain = {"claw":11, "heavy":18, "ultimate":0,"cannon":13,"wave":11}[kind]
            if m["kind"] == "boss":
                gain //= 2
            else:
                m["z"] = min(10.5, m["z"]+(.55 if kind in ("claw","cannon") else 2.3))
            if kind in ("heavy","wave","ultimate") and m["windup"]>0:
                m["timer"] += 2.2
                m["windup"] = 0.
                if kind in ("heavy","wave"):
                    gain += 12
                    events.append(["interrupt",m["id"],m["x"],m["y"]])
            self.energy = min(100,self.energy+gain)
            self.damage(m,damage,events,kind)

    def tick(self, dt, actions, maintaining=False):
        events = []
        self.time += dt
        self.shield = max(0., self.shield-dt)
        self.frenzy = max(0., self.frenzy-dt)
        for action in actions:
            if action[0]=="reset":
                self.__init__()
                events.clear()
                break
            # Let ranged attacks travel through empty space during intermissions.
            if self.phase in ("ready","fight") or (
                    self.phase=="next" and action[0] in ("cannon","conjure","fireball")):
                self.attack(action,events)
        if maintaining and self.phase in ("ready","fight"):
            # Sustained pose protects without repeatedly granting a parry.
            self.shield = max(self.shield,.16)
        if self.phase=="next" and self.time>=self.next_wave:
            self.wave+=1
            self.spawn()
            self.phase="fight"
            self.hp=min(100,self.hp+10)
        if self.phase in ("fight","next"):
            self._step_fireballs(dt, events)
        for m in self.mobs[:]:
            if m["kind"] == "boss":
                if self.phase == "fight":
                    self.duel.step(dt, self, events)
                    if self.phase == "lost":
                        break
                continue
            a = self.time*.95 + m["id"]*2.3
            m["x"] = m["home"]+.061*math.sin(a)
            m["y"] = m["height"]+.047*math.sin(a*1.6)
            if self.phase!="fight":
                continue
            m["timer"]-=dt
            m["windup"]=max(0., min(1., (1.35-m["timer"])/1.35))
            m["z"]=max(5.3,m["z"]-dt*.74)
            if m["timer"]<=0:
                m["windup"]=0.
                m["timer"]=3.8
                m["z"]=9.
                loss=0 if self.shield else (16 if m["kind"]=="wraith" else 12)
                self.hp=max(0,self.hp-loss)
                events.append(["hurt",loss,m["x"],m["y"]])
                if self.shield and self.time-self.shield_started <= .60:
                    m["z"] = 9.2
                    self.energy = min(100,self.energy+25)
                    events.append(["parry",m["id"],m["x"],m["y"],45])
                    self.damage(m,45,events)
                if not self.hp:
                    self.phase="lost"
                    break
        if self.phase=="fight" and not self.mobs:
            if self.wave == len(self.waves)-1:
                self.phase="won"
            else:
                self.phase="next"
                self.next_wave=self.time+1.6
        fb_cd = min(
            max(0., self.next_attack.get("fireball_Right", 0) - self.time),
            max(0., self.next_attack.get("fireball_Left", 0) - self.time),
        )
        return dict(frenzy=self.frenzy,hp=self.hp,energy=self.energy,shield=self.shield,kills=self.kills,
                    boss=self.duel.snapshot() if self.duel and self.phase=="fight" else None,
                    guard=max(0.,self.next_attack.get("guard",0)-self.time),
                    fireballCd=fb_cd,
                    fireballs=[dict(id=f["id"],x=round(f["x"],4),y=round(f["y"],4),z=round(f["z"],3),
                                    power=f["power"],radius=f["radius"],progress=round(f["progress"],3),
                                    frenzy=f["frenzy"]) for f in self.fireballs],
                    wave=self.wave+1,name=self.names[self.wave],phase=self.phase,
                    mobs=self.mobs,events=events)





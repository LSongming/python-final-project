"""Mutually exclusive camera gestures. All positions are mirrored screen units."""
from collections import deque
import math

from src.models import HandInfo, StaticGesture as G

SIDES = ("Right", "Left")
PalmAction = tuple[str, str, float, float, float]


class PalmController:
    SNAP_WINDOW = .20
    GUARD_TIME = .20
    CANNON_TIME = .32
    WAVE_DIST = .18
    PUSH_RATIO = 1.10

    def __init__(self):
        self.aspect = 16/9
        self.now = 0.
        self.mode = "idle"
        self.progress = 0.
        self.fireball_held = dict.fromkeys(SIDES, False)
        self._contact = None
        self._throw_ready = self._snap_ready = 0.
        self._depth = deque()
        self._history = deque()
        self._downstroke = deque()
        self._armed_until = -1.
        self._steady_since = self._quiet_until = 0.
        self._posture = None
        self._guard_latched = False
        self._next_shot = self._wave_ready = 0.
        self._right_seen = -10.
        self._last_upright = -10.

    @property
    def snap_armed(self):
        return self._contact is not None

    @property
    def guard_progress(self):
        return self.progress if self.mode == "guard" else 0.

    def _dist(self, p, i, j):
        return math.hypot((p[i][0]-p[j][0])*self.aspect, p[i][1]-p[j][1])

    def _size(self, hand):
        # Use rigid palm landmarks only. Opening fingers must never launch a ball.
        p = hand.landmarks_norm
        if len(p) != 21:
            return None
        # Keep the length independent of the outer knuckles used for width.
        length = (self._dist(p,0,9)+self._dist(p,0,13))*.5
        width = self._dist(p,5,17)
        if not all(math.isfinite(v) and v>.015 for v in (length,width)):
            return None
        return length,width

    def upright(self, hand):
        if not hand or hand.gesture != G.OPEN_PALM:
            return False
        p = hand.landmarks_norm
        if len(p)!=21:
            return False
        # Palm axis within 35 degrees of vertical, at least three fingers up.
        dy = p[0][1]-p[9][1]
        dx = abs(p[9][0]-p[0][0])*self.aspect
        return (dy>.025 and dx<.70*dy and
                sum(p[j][1] < p[j-2][1]-.09*dy for j in (8,12,16,20))>=3)

    def _snap(self, right):
        if self._contact and self.now-self._contact[0]>self.SNAP_WINDOW:
            self._contact = None
        if not right or self.now < self._snap_ready:
            return False
        size = self._size(right)
        if not size:
            return False
        p = right.landmarks_norm
        scale = max(size)
        gap = self._dist(p,4,12)/scale
        reach = self._dist(p,0,12)/scale
        if gap<=.30 and reach>=(1.15 if right.gesture==G.FIST else .82):
            self._contact = self.now,gap
        elif self._contact and gap>=.54:
            when,start = self._contact
            self._contact = None
            return (gap-start)/max(.001,self.now-when)>=1.65
        return False

    def _push(self, right):
        self.mode = "held"
        size = self._size(right) if right else None
        history = self._depth
        if not size:
            history.clear()
            return []
        x,y = right.palm_center_norm
        length,width = size
        while history and self.now-history[0][0]>.50:
            history.popleft()
        if history and self.now-history[-1][0]>.18:
            history.clear()
        if self.now < self._throw_ready:
            history.clear()
        history.append((self.now,x,y,length,width))
        if len(history)<3:
            return []

        # Compare apparent palm area rather than requiring both dimensions
        # to grow equally. Two samples confirm motion, rejecting single spikes.
        prev = history[-2]
        for when,u,v,l,w in list(history)[:-2]:
            elapsed = self.now-when
            if elapsed<.05:
                continue
            gain = math.sqrt(length/l * width/w)
            prior = math.sqrt(prev[3]/l * prev[4]/w)
            # A forward flick can travel up/down in the image as well.
            flick = abs(y-v)>.075 and abs(x-u)<.15 and abs(y-v)/elapsed>.42
            threshold = 1.065 if flick else self.PUSH_RATIO
            expansion = min(length/l,width/w)
            self.progress = max(self.progress,min(1.,(gain-1)/(threshold-1)))
            if (gain>=threshold and expansion>=1.035 and prior>=1.035
                    and min(prev[3]/l,prev[4]/w)>=1.01):
                self.fireball_held["Right"] = False
                self._snap_ready = self.now+.85
                self._quiet_until = self.now+.36
                self.mode = "throw"
                history.clear()
                return [("fireball","Right",x,y,1.)]
        return []

    @property
    def lightning_ready(self):
        return self.now <= self._armed_until

    def _lightning(self, pair):
        """Both palms must travel down together after a stable upright guard."""
        history = self._downstroke
        if not self.lightning_ready:
            history.clear()
            return False
        if not pair:
            if history and self.now-history[-1][0]>.12:
                self._armed_until = -1.
                history.clear()
            return False
        while history and self.now-history[0][0]>.38:
            history.popleft()
        history.append((self.now,pair))
        if len(history)<3:
            return False
        # Positive y points down in the mirrored image. Overlap prevents
        # sequential hand drops from being mistaken for a single swing.
        overlap = 0.
        for i in range(len(history)-2,-1,-1):
            when, old = history[i]
            following = history[i+1][1]
            overlap += max(0., min(b[1]-a[1] for a,b in zip(old,following)))
            dt = self.now-when
            if dt<.055 or overlap<.085:
                continue
            if all(y-v >= max(.145, .54*dt, 1.15*abs(x-u))
                   for (x,y),(u,v) in zip(pair,old)):
                return True
        return False

    def _wave(self, pair):
        if not pair or self.now<self._wave_ready:
            self._history.clear()
            return False
        h = self._history
        while h and self.now-h[0][0]>.36:
            h.popleft()
        h.append((self.now,pair))
        if len(h)<3:
            return False
        for when,old in h:
            elapsed = self.now-when
            if elapsed<.07:
                continue
            # Both palms must sweep sideways. A downward stroke that missed
            # lightning must never be reinterpreted as an attack wave.
            if any(abs(x-u) < max(self.WAVE_DIST, elapsed*.64, abs(y-v))
                   for (x,y),(u,v) in zip(pair,old)):
                continue
            overlap = sum(min(.08, *(math.dist(a,b) for a,b in zip(prev,new)))
                          for (t,prev),(_,new) in zip(h,list(h)[1:]) if t>=when)
            if overlap>=.10:
                return True
        return False

    def _reset_pose(self):
        self._posture = None
        self._guard_latched = False
        self._history.clear()
        self._armed_until = -1.
        self._downstroke.clear()

    def update(self, hands: list[HandInfo], dt: float, *, can_throw=True) -> list[PalmAction]:
        if not math.isfinite(dt) or dt<=0:
            return []
        self.now += dt
        self.progress = 0.
        self.mode = "idle"
        seen = {}
        for hand in sorted(hands,key=lambda h:h.confidence):
            if hand.handedness in SIDES and all(math.isfinite(v) and 0<=v<=1 for v in hand.palm_center_norm):
                seen[hand.handedness] = hand
        r,l = seen.get("Right"),seen.get("Left")
        if r:
            self._right_seen = self.now
        if self.fireball_held["Right"]:
            return self._push(r if can_throw else None)
        if self.now<self._quiet_until:
            return []

        if self._snap(r):
            self._reset_pose()
            self.fireball_held["Right"] = True
            self._throw_ready = self.now+.14
            self.mode = "held"
            return [("conjure","Right",*r.palm_center_norm,1.)]
        if self.snap_armed:
            self._reset_pose()
            self.mode = "snap"
            return []

        pair = (r.palm_center_norm,l.palm_center_norm) if r and l else None
        if self._lightning(pair):
            self._reset_pose()
            self._quiet_until = self.now+.48
            self._wave_ready = self.now+.65
            self.mode = "lightning"
            return [("lightning","Right",.5,.5,1.)]
        if self._wave(pair):
            self._reset_pose()
            self._wave_ready = self.now+.9
            self._quiet_until = self.now+.35
            self.mode = "wave"
            return [("wave","Right",*(sum(a)/2 for a in zip(*pair)),1.)]

        if self.upright(l) and not r:
            # Only require an initial upright pose. Movement and aiming at
            # empty space must never restart the firing interval.
            if self._posture!="cannon":
                self._steady_since = self.now-min(dt,.07)
            self._posture = self.mode = "cannon"
            self._last_upright = self.now
            self._guard_latched = False
            self.progress = min(1.,(self.now-self._steady_since)/self.CANNON_TIME,
                                (self.now-self._right_seen)/.40)
            if self.progress>=.999 and self.now>=self._next_shot:
                self._next_shot = self.now+.48
                return [("cannon","Left",*l.palm_center_norm,1.)]
            return []

        # A brief lost or uncertain sample pauses firing without disarming.
        if (not r and self._posture=="cannon" and self.now-self._last_upright<.15
                and (not l or l.gesture==G.NONE)):
            return []
        if not (self.upright(l) and self.upright(r)):
            self._posture = None
            self._guard_latched = False
            return []
        if self._posture!="guard" or any(math.dist(a,b)>.055 for a,b in zip(self._anchor,pair)):
            self._posture = "guard"
            self._anchor = pair
            self._steady_since = self.now-min(dt,.07)
        else:
            # A noisy first frame is a poor reference for the whole hold.
            # Follow small fluctuations without following a full swing.
            self._anchor = tuple((.75*u+.25*x,.75*v+.25*y)
                                 for (u,v),(x,y) in zip(self._anchor,pair))
        self.mode = "guard"
        self.progress = min(1.,(self.now-self._steady_since)/self.GUARD_TIME)
        if self.progress>=.999:
            if not self.lightning_ready:
                self._downstroke.clear()
                self._downstroke.append((self.now,pair))
            self._armed_until = self.now+.42
        if self.progress>=.999 and not self._guard_latched:
            self._guard_latched = True
            return [("guard","Right",*(sum(a)/2 for a in zip(*pair)),1.)]
        return []


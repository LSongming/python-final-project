import pytest
from src.models import StaticGesture as G, HandInfo
from src.game.palm import PalmController


def hand(side="Right", x=.6, y=.5, size=.15, pose=G.OPEN_PALM, gap=.9):
    pts=[(x,y,0.)]*21
    pts[0]=(x,y+size*.6,0.)
    for i in range(4):
        u=x+(i-1.5)*size*.17
        for j in range(4):
            pts[5+i*4+j]=(u,y-size*(.4+.26*j),0.)
    pts[4]=(pts[12][0],pts[12][1]+size*gap,0.)
    return HandInfo(side,pose,(x,y),(x,y),pts)


def sample(c, hands, n=10, dt=.05):
    return [event for _ in range(n) for event in c.update(hands,dt)]


def conjure(c):
    assert not c.update([hand(gap=.12)],.05)
    assert c.snap_armed
    c.update([],.05)
    assert c.update([hand()],.05)==[("conjure","Right",.6,.5,1.)]
    assert c.fireball_held["Right"]


def test_single_left_auto_cannon_and_second_hand_cancels():
    c=PalmController()
    left=hand("Left",.32)
    assert not sample(c,[left],6)
    assert sample(c,[left],2)==[("cannon","Left",.32,.5,1.)]
    assert len(sample(c,[left],10))==1
    assert not sample(c,[left,hand(pose=G.FIST)],20)


def test_guard_no_cannon_when_right_drops():
    c=PalmController()
    left=hand("Left",.4)
    assert not sample(c,[left],4)
    assert sample(c,[left,hand()],15)==[("guard","Right",.5,.5,1.)]
    assert not sample(c,[left],6)
    assert all(a[0]=="guard" for a in sample(c,[left,hand()]))


@pytest.mark.parametrize("side",["Left","Right"])
def test_sideways_or_inverted_are_not_upright(side):
    c=PalmController()
    h=hand(side)
    for wrist in [(.45,.5,0.),(.6,.23,0.)]:
        h.landmarks_norm[0]=wrist
        assert not sample(c,[h])
        assert not sample(c,[h,hand("Right" if side=="Left" else "Left")])


@pytest.mark.parametrize("pose",list(G))
def test_no_old_gestures(pose):
    c=PalmController()
    assert not sample(c,[hand(pose=pose)])
    assert not sample(c,[hand(pose=G.FIST),hand("Left",.5,pose=G.FIST)])
    assert not sample(c,[hand(x=.2),hand(x=.8)],4)


def test_broad_synchronous_wave_one_event():
    c=PalmController()
    events=[]
    for i in range(6):
        events+=c.update([hand(x=.55+i*.055),hand("Left",.45-i*.055)],.05)
    assert len(events)==1 and events[0][0]=="wave"
    assert not sample(c,[hand(),hand("Left")],4)


def test_single_or_asynchronous_moves_do_not_wave():
    c=PalmController()
    for i in range(8):
        l=.2+min(i,3)*.07
        r=.6+max(i-4,0)*.07
        assert not c.update([hand("Left",l,pose=G.NONE),hand(x=r,pose=G.NONE)],.04)


def test_fireball_persists_and_blocks_other_spells():
    c=PalmController()
    conjure(c)
    assert not sample(c,[],25,.5)
    assert not sample(c,[hand("Left",.3)],15)
    assert not sample(c,[hand("Left",.3),hand()],20)
    for i in range(6):
        assert not c.update([hand("Left",.4-i*.05,size=.12+i*.02),hand(x=.55+i*.06)],.05)
    assert c.fireball_held["Right"]


@pytest.mark.parametrize("base",[.08,.14,.21])
def test_forward_push_only_after_settling(base):
    c=PalmController()
    conjure(c)
    assert not sample(c,[hand(size=base*1.5)],4)
    assert not sample(c,[hand(size=base)],6)
    events=[]
    for ratio in [1.04,1.14,1.26,1.36]:
        events+=c.update([hand(size=base*ratio)],.05)
    assert events==[("fireball","Right",.6,.5,1.)]
    assert not c.fireball_held["Right"]


def test_rotation_single_spike_and_reacquisition_do_not_throw():
    c=PalmController()
    conjure(c)
    sample(c,[hand()],12)
    assert not c.update([hand(size=.24)],.05)
    assert not c.update([hand()],.05)
    wider=hand()
    wider.landmarks_norm[5]=(.52,.44,0.)
    assert not sample(c,[wider])
    c.update([],.14)
    assert not sample(c,[hand(size=.28)])


def test_left_snap_slow_open_and_fist_do_not_ignite():
    c=PalmController()
    for gap in (.05,.8,.1,.9):
        assert not c.update([hand("Left",gap=gap,pose=G.NONE)],.05)
    for gap in (.15,.34,.4,.44,.49,.58):
        assert not c.update([hand(gap=gap)],.06)
    assert not c.fireball_held["Right"]
    assert not c.update([],float("nan"))
    assert not c.update([],-1)


def test_moving_left_palm_continuous_fire_and_dropout():
    c=PalmController()
    shots=[]
    for i in range(46):
        h=hand("Left",x=.04+.09*(i%10),y=.89)
        shots.extend(c.update([] if i==15 else [h],.05))
    assert len(shots)==4
    assert all(a[:2]==("cannon","Left") for a in shots)
    assert not sample(c,[hand("Left",pose=G.FIST)],12)


@pytest.mark.parametrize("dx,dy,ratio",[(.21,0,1.12),(0,.10,1.08),(0,0,1.105)])
def test_small_right_push_without_aim(dx,dy,ratio):
    c=PalmController()
    conjure(c)
    sample(c,[hand(x=.72,y=.78)],7)
    assert not c.update([hand(x=.72+dx/2,y=.78+dy/2,size=.15*1.05)],.06)
    assert c.update([hand(x=.72+dx,y=.78+dy,size=.15*ratio)],.06)==[
        ("fireball","Right",.72+dx,.78+dy,1.)]


def armed_pair():
    c=PalmController()
    assert sample(c,[hand("Left",.28,.34),hand("Right",.72,.34)],6)[0][0]=="guard"
    assert c.lightning_ready
    return c


@pytest.mark.parametrize("dt,step",[(.033,.04),(.06,.06),(.1,.085)])
def test_guard_then_synchronized_down_is_one_lightning(dt,step):
    c=armed_pair()
    moves=[]
    for i in range(1,7):
        moves.extend(c.update([hand("Left",.28,.34+i*step,pose=G.NONE),
                               hand("Right",.72,.34+i*step,pose=G.NONE)],dt))
    assert [a[0] for a in moves]==["lightning"]
    assert not c.lightning_ready


def test_guard_horizontal_sweep_still_wave():
    c=armed_pair()
    moves=[]
    for i in range(1,5):
        moves.extend(c.update([hand("Left",.28-i*.05,.34),
                               hand("Right",.72+i*.05,.34)],.05))
    assert [a[0] for a in moves]==["wave"]


def test_downstroke_without_guard_cannot_trigger_wave():
    controller = PalmController()
    moves = []
    for i in range(6):
        moves.extend(controller.update([hand("Left", .25, .3 + i*.05),
                                        hand("Right", .75, .3 + i*.05)], .04))
    assert not moves


def test_noisy_guard_then_downstroke():
    controller = PalmController()
    moves = []
    for dx in [-.03, 0., .03, 0., -.03, .03, .03, 0.]:
        moves.extend(controller.update([hand("Left", .25+dx, .3),
                                        hand("Right", .75-dx, .3)], 1/30))
    for y in [.35, .40, .46, .52]:
        moves.extend(controller.update([hand("Left", .25, y), hand("Right", .75, y)], 1/30))
    assert [a[0] for a in moves] == ["guard", "lightning"]


def test_boss_guard_then_downstroke_counters_eclipse():
    from src.game.defense import Defense

    game = Defense()
    game.wave = 2
    game.spawn()
    game.mobs = [game.duel.mob]
    game.phase = "fight"
    controller = PalmController()
    events = []
    for i in range(130):
        drop = max(0, i-119) * .05
        pose = G.NONE if drop else G.OPEN_PALM
        pair = [hand("Left", .28, .34+drop, pose=pose),
                hand("Right", .72, .34+drop, pose=pose)]
        actions = controller.update(pair, .05)
        holding = controller.mode == "guard" and controller.guard_progress >= .999
        events.extend(game.tick(.05, actions, holding)["events"])
    assert game.hp == 100
    assert [e[4] for e in events if e[0] == "boss_hit"] == [0, 0, 0]
    assert sum(e[:2] == ["boss_break", "eclipse"] for e in events) == 1
    assert game.duel.stage == "stun"


@pytest.mark.parametrize("case",["slow","alternating","unarmed","one","lost","held"])
def test_no_unintended_lightning(case):
    c=PalmController() if case in ("unarmed","held") else armed_pair()
    if case=="lost":
        c.update([],.24)
    if case=="held":
        conjure(c)
    for i in range(9):
        left=min(i,4)*.05
        right=left
        if case=="alternating":
            right=max(0,i-4)*.05
        elif case=="one":
            right=0
        elif case=="slow":
            left=right=i*.012
        events=c.update([hand("Left",.28,.34+left,pose=G.NONE),
                         hand("Right",.72,.34+right,pose=G.NONE)],.05)
        assert not any(e[0]=="lightning" for e in events)

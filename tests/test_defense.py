from src.game.defense import Defense


def test_automatic_waves_and_win():
    game = Defense()
    for i in range(600):
        if game.mobs:
            target = game.mobs[0]
            actions = [["heavy","Right",target["x"],target["y"],1]]
            duel = game.duel
            if (duel and duel.stage == "cast" and duel.skill in ("swords", "nova")
                    and duel.index == 0 and duel.remaining < .4):
                actions.append(["guard","Right",.5,.5,1])
        else:
            actions = []
        result = game.tick(.1, actions)
        if result["phase"] == "won":
            break
    assert result["kills"] == 10 and result["phase"] == "won"
    assert game.tick(.1, [["reset","Right",0,0,0]])["phase"] == "ready"
    assert game.hp == 100 and game.kills == 0


def test_damage_and_guard():
    game = Defense()
    game.tick(.01,[["heavy","Right",0,0,.25]])
    game.mobs[0]["timer"] = .05
    game.tick(.1,[["guard","Right",.5,.5,1]])
    assert game.hp == 100
    for _ in range(500):
        game.tick(.1,[])
    assert game.hp == 0 and game.phase == "lost"


def test_target_priority_area_cap_and_soft_lock():
    game=Defense()
    for m,x in zip(game.mobs,[.4,.45,.5]):
        m.update(x=x,y=.5)
    assert game.targets("claw",.5,.5)==game.mobs[:0:-1]
    assert len(game.targets("heavy",.5,.5))==3
    game.mobs=game.mobs[-1:]
    assert game.targets("claw",0,.5)==game.mobs
    assert not game.targets("claw",0,0)
    assert game.targets("heavy",0,.8)==game.mobs


def test_interrupt_and_cooldown():
    game=Defense()
    mob=game.mobs[1]
    game.mobs=[mob]
    mob.update(z=6.,timer=1.,windup=.2)
    game.tick(.01,[["heavy","Left",.5,.5,1.]])
    assert mob["hp"]==mob["maxHp"]-124 and mob["timer"]>3 and not mob["windup"]
    assert 8.2 < mob["z"] < 8.4 and game.energy==75
    assert not game.tick(.1,[["heavy","Right",.5,.5,1.]])["events"]
    mob.update(windup=.6,timer=.54)
    assert any(e[0]=="interrupt" for e in game.tick(.36,[["heavy","Right",.5,.5,1.]])["events"])


def test_parry_kill_and_late_block():
    game=Defense()
    game.phase="fight"
    game.mobs[0].update(hp=45,timer=.12)
    game.mobs[1]["timer"]=.9
    game.tick(.05,[["guard","Right",.5,.5,1]])
    state=game.tick(.1,[])
    assert any(e[0]=="parry" for e in state["events"])
    assert state["kills"]==1 and state["energy"]==70
    state=game.tick(.8,[])
    assert state["hp"]==100 and state["energy"]==70
    assert not any(e[0]=="parry" for e in state["events"])


def test_frenzy_damage_and_claw_speed():
    game=Defense()
    game.wave=2
    game.spawn()
    ultimate=["ultimate","Left",.5,.5,1]
    assert game.tick(.01,[ultimate])["events"]==[["empty"]]
    game.energy=100
    state=game.tick(.01,[ultimate])
    assert state["energy"]==0 and state["frenzy"]==4.5 and state["kills"]==2
    boss=game.mobs[0]
    assert boss["hp"]==boss["maxHp"]-150
    for _ in range(2):
        game.tick(.13,[["claw","Right",.5,.45,1]])
    assert boss["hp"]==boss["maxHp"]-246
    game.tick(4.6,[])
    assert game.frenzy==0


def test_light_attack_alternates_and_legacy_aliases():
    game=Defense()
    light=["claw","Left",.5,.5,1]
    first=game.tick(.03,[light])
    assert first["energy"]==67
    assert not game.tick(.06,[light])["events"]
    assert game.tick(.06,[["slash","Right",.5,.5,1]])["events"][0][1]=="claw"
    assert game.tick(.03,[["restore","Left",.5,.5,1]])["shield"]==2
    assert game.tick(.03,[["blast","Left",.5,.5,1]])["events"][0][1]=="heavy"


def test_fireball_flight_and_aoe_splash_damage_with_falloff_and_interrupt():
    game = Defense()
    # Arrange 3 mobs: mob0 at blast center, mob1 inside outer AoE ring, mob2 outside AoE radius
    game.mobs[0].update(x=.50, y=.50, home=.50, height=.50, hp=120, maxHp=120, windup=.6, timer=.54, z=8.0)
    game.mobs[1].update(x=.96, y=.50, home=.96, height=.50, hp=120, maxHp=120, windup=0., timer=4.0, z=8.0)
    game.mobs[2].update(x=.02, y=.02, home=.02, height=.02, hp=120, maxHp=120, windup=0., timer=4.0, z=8.0)

    # Conjure event passes through without error
    c_state = game.tick(.02, [["conjure", "Right", .50, .50, 1.0]])
    assert ["conjure", "Right", .50, .50] in c_state["events"]

    # Launch fireball toward (.50, .50) -> flies first before exploding
    launch = game.tick(.05, [["fireball", "Right", .50, .50, 1.0]])
    assert any(e[:2] == ["cast", "fireball"] for e in launch["events"])
    assert len(launch["fireballs"]) == 1
    assert launch["fireballCd"] == 0.0  # Left hand still ready

    # Advance flight until detonation
    all_events = []
    for _ in range(10):
        st = game.tick(.06, [])
        all_events.extend(st["events"])
        if not st["fireballs"]:
            break

    assert not st["fireballs"]
    assert any(e[0] == "explode" for e in all_events)
    assert any(e[0] == "interrupt" for e in all_events)
    dmg_by_id = {e[1]: e[4] for e in all_events if e[0] == "damage"}
    # Core mob took full damage (100), outer AoE mob took splash damage (<100, >=65), far mob unharmed
    assert dmg_by_id[game.mobs[0]["id"]] == 100
    assert 65 <= dmg_by_id[game.mobs[1]["id"]] < 100
    assert game.mobs[2]["id"] not in dmg_by_id
    assert game.energy > 45

def test_cannon_and_wave_are_distinct():
    game=Defense()
    result=game.tick(.03,[["cannon","Left",.5,.37,1.]])
    assert sum(e[0]=="damage" for e in result["events"])==1
    game.mobs[0].update(timer=.4,windup=.7)
    result=game.tick(.03,[["wave","Right",.5,.4,1.]])
    assert sum(e[0]=="damage" for e in result["events"])==3
    assert any(e[0]=="interrupt" for e in result["events"])


def test_held_shield_does_not_repeat_perfect_parry():
    game=Defense()
    game.phase="fight"
    game.tick(.03,[["guard","Right",.5,.5,1.]])
    for _ in range(52):
        state=game.tick(.1,[],maintaining=True)
        assert not any(e[0]=="parry" for e in state["events"])
    assert game.hp==100 and game.shield>0

def test_missed_ranged_attacks_and_intermission():
    game=Defense()
    game.mobs=[]
    game.phase="next"
    game.next_wave=1.6
    events=[]
    for n in range(14):
        commands=[]
        if n%5==0:
            commands.append(["cannon","Left",.03,.99,1])
        if n==1:
            commands.append(["fireball","Right",.96,.97,1])
        state=game.tick(.1,commands)
        events.extend(state["events"])
    assert [e[1] for e in events if e[0]=="cast"]==["cannon","fireball","cannon","cannon"]
    assert any(e[0]=="explode" and e[2:4]==[.96,.97] for e in events)
    assert not any(e[0]=="damage" for e in events)
    assert game.phase=="next"
    game.tick(.25,[])
    assert game.phase=="fight" and game.wave==1


def test_fire_into_empty_corner_while_enemies_alive():
    game=Defense()
    for m in game.mobs:
        m.update(x=.1,y=.15,home=.1,height=.15)
    events=[]
    for n in range(12):
        actions=[["cannon","Left",.98,.97,1]] if n%5==0 else []
        if n==0:
            actions.append(["fireball","Right",.98,.97,1])
        events.extend(game.tick(.1,actions)["events"])
    assert sum(e[:2]==["cast","cannon"] for e in events)==3
    assert any(e[0]=="explode" and e[2:4]==[.98,.97] for e in events)
    assert not any(e[0]=="damage" for e in events)


def test_lightning_hits_every_target_without_aim_and_interrupts():
    game=Defense()
    game.energy=0
    for m in game.mobs:
        m.update(hp=200,maxHp=200,timer=.15,windup=.8)
    state=game.tick(.03,[["lightning","Right",0,0,1.]])
    assert [m["hp"] for m in state["mobs"]]==[50,50,50]
    assert all(m["timer"]>2 and m["windup"]==0 for m in state["mobs"])
    assert state["energy"]==0 and state["frenzy"]==0
    assert sum(e[0]=="damage" for e in state["events"])==3
    game.energy=100
    state=game.tick(.03,[["lightning","Right",.5,.5,1.]])
    assert state["kills"]==3 and state["energy"]==0 and state["frenzy"]==4.5

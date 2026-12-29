"""Player-facing timing, damage, and victory conditions for the third wave."""
import pytest

from src.game.defense import Defense


def duel():
    game = Defense()
    game.wave = 2
    game.spawn()
    game.mobs = [game.duel.mob]  # The two escorts are already down.
    game.kills = 9
    game.phase = "fight"
    return game


def action(kind):
    return [kind, "Right", .5, .45, 1.]


def advance(game, seconds, *, maintaining=False):
    events = []
    while seconds > 1e-8:
        dt = min(.05, seconds)
        events.extend(game.tick(dt, [], maintaining)["events"])
        seconds -= dt
    return events


def test_swords_resist_interrupt_and_follow_cast_countdown():
    game = duel()
    advance(game, .65)
    state = game.tick(.05, [action("wave")])
    assert state["boss"]["skill"] == "swords"
    assert state["boss"]["count"] == 3
    assert state["boss"]["remaining"] == 2.1
    assert state["boss"]["hp"] == Defense.health["boss"] - round(85 * .32)
    assert not any(e[0] in ("boss_break", "interrupt") for e in state["events"])
    advance(game, 2.05)
    assert game.hp == 100
    hits = [e for e in advance(game, .85) if e[0] == "boss_hit"]
    assert [(e[4], e[5]) for e in hits] == [(18, 0), (18, 1), (18, 2)]
    assert game.hp == 46


def test_perfect_guard_only_reflects_once_per_volley():
    game = duel()
    advance(game, 2.65)
    game.tick(.05, [action("guard")])
    events = advance(game, 1.)
    assert game.hp == 100
    assert sum(e[0] == "parry" for e in events) == 1
    assert game.duel.mob["hp"] == Defense.health["boss"] - 90


def test_sustained_guard_cannot_ignore_eclipse():
    game = duel()
    events = advance(game, 7.5, maintaining=True)
    assert [e[4] for e in events if e[0] == "boss_hit"] == [0, 0, 0, 38]
    assert game.hp == 62


@pytest.mark.parametrize("counter", ["wave", "heavy", "lightning", "ultimate", "fireball"])
def test_break_only_during_weak_window_then_bonus_damage(counter):
    game = duel()
    advance(game, 4.9, maintaining=True)
    early = game.tick(.05, [action("heavy")])
    assert early["boss"]["skill"] == "eclipse" and not early["boss"]["breakable"]
    advance(game, .95)
    assert game.duel.breakable
    game.energy = 100
    events = game.tick(.05, [action(counter)])["events"]
    if counter == "fireball":
        assert game.duel.stage == "cast"
        events += advance(game, .45)
    assert [e[1] for e in events if e[0] == "boss_break"] == ["eclipse"]
    assert game.duel.stage == "stun"
    shot = game.tick(.05, [action("cannon")])
    expected = round((73 if game.frenzy else 54) * 1.6)
    assert next(e[4] for e in shot["events"] if e[0] == "damage") == expected
    assert not any(e[0] == "boss_hit" for e in advance(game, 2.))


def test_nova_refreshes_shield_and_upgrades_next_volley():
    game = duel()
    game.duel.mob["hp"] = Defense.health["boss"] // 2
    game.next_attack["guard"] = 4.
    state = game.tick(.05, [])
    assert state["boss"]["skill"] == "nova" and state["boss"]["rage"]
    assert not state["guard"]
    advance(game, 1.9)
    game.tick(.05, [action("guard")])
    events = advance(game, .4)
    assert game.hp == 100 and game.next_attack.get("guard", 0) <= game.time
    assert any(e[0] == "parry" and e[-1] == 200 for e in events)
    events = advance(game, 2.5)
    assert game.duel.count == 5 and game.duel.skill == "swords"
    game.tick(.05, [action("guard")])
    events += advance(game, 2.)
    assert [e[4] for e in events if e[0] == "boss_hit"] == [0]*5
    assert not any(e[:2] == ["boss_start", "nova"] for e in events)


def test_lethal_parry_cancels_remaining_swords_and_reset_clears_duel():
    game = duel()
    advance(game, 2.5)
    game.duel.mob["hp"] = 30
    game.tick(.05, [action("guard")])
    state = game.tick(.25, [])
    assert state["phase"] == "won" and state["boss"] is None
    assert not advance(game, 3.)
    reset = game.tick(.05, [action("reset")])
    assert reset["phase"] == "ready" and reset["boss"] is None
    assert reset["events"] == [] and reset["hp"] == 100


def test_repeated_heavy_without_defense_loses():
    game = duel()
    for _ in range(500):
        state = game.tick(.05, [action("heavy")])
        if state["phase"] != "fight":
            break
    assert state["phase"] == "lost" and state["hp"] == 0
    assert state["boss"] is None
    assert not advance(game, 3.)


def test_transformation_stays_aligned_with_aim_and_ends_once():
    game = duel()
    game.duel.mob["hp"] = Defense.health["boss"] // 2
    starts = 0
    for frame in range(47):
        state = game.tick(.05, [])
        boss = state["boss"]
        assert boss["rage"] and boss["skill"] == "nova"
        assert [boss[k] for k in ("x","y","z")] == [game.mobs[0][k] for k in ("x","y","z")]
        if frame >= 17:
            assert (boss["x"],boss["y"],boss["z"]) == (.5,.472,8.4)
        starts += sum(e[:2] == ["boss_start", "nova"] for e in state["events"])
    assert starts == 1 and boss["stage"] == "rest"
    assert state["hp"] == 50
    advance(game, .8)
    assert game.duel.skill == "swords" and game.duel.rage


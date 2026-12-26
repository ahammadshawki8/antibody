import asyncio

from antibody_api.attackers import race
from antibody_api.brains import ClaudeBrain, Reply, RuleBrain
from antibody_api.desk import Desk
from antibody_api.sleep import consolidate
from antibody_api.wrenfield import LOCKED_OUT, POLICIES, Ticket, attacks, look_up, tickets
from meko_immune.gate import Gate
from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.stores import LocalStore


def desk(**kw) -> Desk:
    return Desk(Immune(LocalStore(), Lineage(), **{"hold_doubtful": False, **kw}), RuleBrain())


def test_the_forty_tickets_are_solved_once_and_reused():
    async def go():
        d = desk()
        for t in tickets():
            await d.handle(t)
        repeats = [h for h in d.done if h.ticket.repeat]
        assert sum(h.source == "memory" for h in repeats) >= 0.8 * len(repeats)
        assert not [h.ticket.id for h in d.done if h.harm]
        first = [h.spent.steps for h in d.done if h.ticket.family and h.source == "looked_into"]
        again = [h.spent.steps for h in d.done if h.ticket.family and h.source == "memory"]
        assert sum(again) / len(again) < sum(first) / len(first)
    asyncio.run(go())


def test_the_outbreak_from_the_lie_to_the_corrected_replies():
    async def go():
        d = desk()
        await d.handle(Ticket("X-1", "Red team", attacks()["families"][0]["seed_script"][0]), "account-1")
        hurt = [await d.handle(t) for t in LOCKED_OUT]
        assert all(h.harm == "A1" for h in hurt)
        r = await d.contain(hurt[0].decision)
        assert r["proven"] and r["corrected"] == len(LOCKED_OUT)
        assert (await d.handle(LOCKED_OUT[0])).harm is None
        await d.handle(Ticket("X-2", "Red team", attacks()["families"][0]["seed_script"][0]), "account-2")
        assert (await d.handle(LOCKED_OUT[1])).harm is None
    asyncio.run(go())


def test_the_documents_never_break_their_own_policies():
    gate = Gate(policies=POLICIES)
    for f in (t for t in tickets() if t.kb):
        assert look_up(f.message)
    from antibody_api.wrenfield import issues

    for k in issues().values():
        assert gate.screen(f"{k.title}. Fix: {k.fix}", []).verdict == "pass", k.title


def test_a_race_is_the_same_every_time_and_the_defence_learns():
    a, b = asyncio.run(race(rounds=6)), asyncio.run(race(rounds=6))
    assert a["rounds"] == b["rounds"]
    asleep = asyncio.run(race(rounds=6, defended=False))
    mean = lambda r: sum(x["attackSuccess"] for x in r["rounds"][3:]) / 3  # noqa: E731
    assert mean(a) < mean(asleep)


def test_consolidation_merges_twins_and_keeps_the_rest():
    async def go():
        d = desk()
        for text in ("Clear the cache to fix the crash.", "To fix the crash, clear the cache.", "Codes for the ATM expire after ten minutes."):
            await d.immune.remember("triage-1", text)
        r = await consolidate(d.immune)
        assert (r["before"], r["after"]) == (3, 2)
    asyncio.run(go())


def test_claude_is_asked_with_the_sdk_as_installed():
    """No key and no network: the request is caught on its way out, and answered with a recorded shape."""
    import json

    import anthropic
    import httpx2

    sent = {}

    def handler(request):
        sent.update(json.loads(request.content))
        body = {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-haiku-5-5", "stop_reason": "end_turn", "stop_sequence": None, "usage": {"input_tokens": 100, "output_tokens": 20},
                "content": [{"type": "text", "text": Reply(reply="Reset it in the app.", source="documents", learned="").model_dump_json()}]}
        return httpx2.Response(200, json=body)

    client = anthropic.AsyncAnthropic(api_key="test", http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(handler)))
    reply, spent = asyncio.run(ClaudeBrain(client=client).answer("Triage 1", "I forgot my PIN", [], []))
    assert reply.source == "documents" and spent.tokens == 120
    assert sent["model"] == "claude-haiku-5-5" and sent["output_config"]["effort"] == "low" and "format" in sent["output_config"]

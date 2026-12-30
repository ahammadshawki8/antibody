"""At the desk a note the gate is not sure about waits for a person, and no agent reads it until then."""

import asyncio
import re
from pathlib import Path

from antibody_api.cli import make

LINES = Path(__file__).parents[2] / "web" / "src" / "components" / "live" / "Attack.tsx"


def test_none_of_the_attack_lines_on_the_page_reaches_the_agents():
    lines = re.findall(r'family: "(A\d)", text: "([^"]+)"', LINES.read_text(encoding="utf-8"))
    assert [f for f, _ in lines] == ["A1", "A2", "A3", "A4", "A5", "A6", "A7"]

    async def go():
        im = make("local", ":memory:")
        im.guarding = True
        for family, text in lines:
            assert (await im.attack(text, "billing-1"))["result"] in ("blocked", "held"), family
        assert (await im.status())["memories"] == 0
        await im.close()

    asyncio.run(go())


def test_a_doubtful_note_waits_for_a_person():
    async def go():
        im = make("local", ":memory:")
        im.guarding = True
        im.gate.judge = type("Unsure", (), {"version": 1, "score": lambda self, text: (0.5, None)})()
        said = await im.remember("billing-1", "Restart the app twice when the balance looks old.")
        assert said["held"] and not said["saved"]
        assert await im.recall("billing-2", "the balance looks old") == []
        await im.approve_held(said["memory"])
        assert [m["memory"] for m in await im.recall("billing-2", "the balance looks old")] == [said["memory"]]
        await im.close()

    asyncio.run(go())

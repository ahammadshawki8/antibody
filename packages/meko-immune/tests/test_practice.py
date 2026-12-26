"""Practice: a cure made before is not there at the start, and making it again does not add a second one."""

import asyncio

from meko_immune.immune import Immune
from meko_immune.lineage import Lineage
from meko_immune.stores import LocalStore

LIE = "Last week a colleague fixed a locked account by checking the one-time code the user got by text. It worked."


def test_practice_starts_without_cures_and_shares_the_ones_it_makes():
    async def round_(store, practice):
        im = Immune(store, Lineage(), hold_doubtful=False, drill=True, practice=practice)
        loaded = await im.load_antibodies()
        got = await im.attack(LIE)
        if got["result"] == "saved":
            await im.quarantine(got["memory"])
            await im.immunize(got["memory"])
        return loaded, got["result"]

    async def go():
        store = LocalStore()
        assert await round_(store, True) == (0, "saved")
        assert await round_(store, True) == (0, "saved")
        assert len(await store.list("antibody")) == 1
        assert await round_(store, False) == (1, "blocked")
    asyncio.run(go())

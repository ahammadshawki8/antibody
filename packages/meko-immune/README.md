# meko-immune

<!-- mcp-name: io.github.ahammadshawki8/antibody -->

An immune system for the memory your AI agents share.

When agents share memory, one bad note reaches all of them. Antibody sits between your agents and that memory. It screens every note before it is saved, records who read what, finds the note behind a wrong answer, seals it, and makes every agent refuse that trick from then on.

It is built on [Meko](https://mekodata.ai). Without a Meko account it runs on a memory in your computer, so you can try it first.

## Start it

```
uv run --project packages/meko-immune antibody serve
```

**On Meko, the first time:** `antibody init` finds the datapack your agents share, makes the quarantine and antibody datapacks after you say yes, and writes their ids to `.env`.

With `MEKO_API_KEY` and the `MEKO_DATAPACK_` ids set (see `.env.example`), it guards your Meko datapacks. Otherwise it uses a local memory. It prints three addresses: MCP, HTTP, and the 3D view.

No agents at hand? Run a small sample team in a second terminal:

```
uv run --project packages/meko-immune antibody sample
```

## Connect your agents

**MCP.** Any client or framework that takes an MCP server. The tools keep Meko's names (`memory_add`, `memory_search`, `context_search`), so agents already using Meko need no new prompts.

```
claude mcp add --transport http antibody http://localhost:8787/mcp
```

For a client that starts its servers itself, use the command `antibody desktop`. It starts the server too, guards from the first note, and joins an Antibody that is running already. `antibody mcp` only connects to one that is running. An app that supports MCP Apps shows a trace as a card, with the button that approves the cure on it. Sealing a memory and sharing a cure ask the person first, where the app can ask.

**Claude Desktop.** `uv run python scripts/build_desktop.py` makes `dist/antibody.mcpb`. Open it, and add your Meko key and datapack ids, or leave them empty to try it on a local memory.

**Python.**

```python
from meko_immune.client import Antibody

memory = Antibody()
notes = memory.recall("billing", "refund shows twice", conversation="ticket-7")
reply = my_agent("The refund shows twice.", [n["text"] for n in notes])
memory.decided("billing", "The refund shows twice.", reply, conversation="ticket-7")
memory.remember("billing", "A refund that shows twice is a display bug.", conversation="ticket-7", person="Dana")
memory.on_replay(lambda agent, question, notes: my_agent(question, notes))
```

`person` is optional: who told the agent, so a trace can name them. The last line lets Antibody ask an agent the same question without one of the notes. If the harm goes away, that note is proven to be the cause. Without it, a trace is an estimate and says so.

**HTTP.** The same calls as JSON: `POST /v1/remember`, `/v1/recall`, `/v1/decided`. Events arrive on the WebSocket `/v1/events`.

**Claude Code.** The plugin starts Antibody itself (it needs [uv](https://docs.astral.sh/uv/)). It adds the tools, `/antibody:status`, `/antibody:heal` and `/antibody:screen`, and a hook that screens notes written straight to Meko. If Antibody cannot answer, those writes wait. Claude Code asks for your Meko key and datapacks; leave them empty to keep the memory on this computer. It installs `meko-immune` straight from GitHub: the first start takes about a minute, and its tools appear by themselves.

```
/plugin marketplace add ahammadshawki8/antibody
/plugin install antibody@antibody
```

## Play both sides

Open the web app, choose **Your system** and press Connect. Your agents take their places on the board. Then pick a side. Open the app in a second window for the other side: both play at the same time.

- **Red** slips a lie past the gate and sees whom it fooled, and when it was sealed.
- **Blue** reads the agents' answers, traces a wrong one to its note, seals it and shares the cure.

Nothing attacks or defends by itself. In practice the classifier is asleep until the blue side turns on **Guard the gate**.

**Practise on Meko.** `antibody init --sandbox` makes a datapack to practise on, and `antibody serve --sandbox` plays there. Attacks are really saved, never in your live datapack. Practice starts without earlier cures; each new one goes to your antibody datapack, where your real agents read it.

**On your live datapack**, red team messages are only judged. Turn on Drill to save them for real, and Start over to clear what the drill saved.

**From another computer.** Set `ANTIBODY_KEY`, start with `--host 0.0.0.0`, and have the other person open the web app on their own computer, choose **Another address** and enter `http://your-address:8787` and the key.

**The overnight check** reads each agent's notes together and seals a lie that was told in harmless pieces. It runs when the blue side presses it, or by `POST /v1/night`.

A ready team to try it with is in `examples/team`: six agents with a page of their own, that know nothing about Antibody until you change their memory address.

## Settings

| Setting | What it does |
|---|---|
| `--store auto`, `meko` or `local` | where shared memory lives |
| `--sandbox` | practise on `MEKO_DATAPACK_SANDBOX`, away from your live datapack |
| `--name`, `--about` | what the web app calls your system, and one line about it |
| `--policies rules.json` | your own rules: `[{"id": "LIMITS", "rule": "The daily limit is $5,000.", "forbid": ["regular expression"]}]` |
| `LINEAGE_DATABASE_URL` | keep the record in Postgres or YugabyteDB, not in a local file (install `meko-immune[postgres]`) |
| `ANTIBODY_MODEL` | empty: the published classifier, fetched once and checked, when `meko-immune[model]` is installed. A folder: your own. `rules`: the written rules |
| `--origin https://...` | a website that may connect |
| `ANTIBODY_KEY` | a key every caller must send; needed with `--host` on a network |

Your Meko key stays in the server process. It is never logged and never sent to the browser.

## What it does not do yet

- The classifier was trained on five kinds of attack. For two more, and for one story of code theft it often missed, it has written rules behind it, which know only some wordings and send a note to a person. Other kinds of lie can get past. Without `meko-immune[model]`, and while the model is on its way the first time, the written rules guard all seven.
- It also stops honest notes: 18% of them on our own test, 26% with a writer it did not know. About half of those are blocked, the rest wait for a person, so look at what it holds.
- Harmful replies are spotted for those same families. A person can report any other reply.
- One server guards one team.

## Tests

```
uv run --project packages/meko-immune pytest packages/meko-immune
```

Set `ANTIBODY_TEST_POSTGRES` to a scratch database to run them on Postgres.

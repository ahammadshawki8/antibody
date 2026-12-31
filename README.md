# Antibody

**Shared memory that heals itself.**

Shared memory lets AI agents learn together, and lets one poisoned memory infect them all. Antibody traces it, recalls it and makes every agent immune.

**Try it: [antibody-hive.vercel.app](https://antibody-hive.vercel.app).** No install and no account. Take a guided tour, or choose **Your system** and open a room to play attack against defense with a friend.

Built for ContextCon: Remember Everything (YugabyteDB, Challenge 2: Never Solve It Twice) on [Meko](https://mekodata.ai), the context layer for multi-agent systems.

## What it does
- A multi-agent support desk for Wrenfield, a fictional mobile wallet. Agents reuse each other's fixes through Meko shared memory.
- Every memory has lineage: who wrote it, who retrieved it, which decisions it shaped.
- Counterfactual replay finds the memory behind a bad decision (Patient Zero).
- Contact tracing finds every agent and customer it touched and writes a recall report.
- Quarantine and antibody memories make every agent immune to that family of attack.
- A gate screens every memory before it is saved, with a small classifier we trained (11 ms a note on a laptop) and written rules behind it. The model is public: [ahnaf-jamil/antibody-guard](https://huggingface.co/ahnaf-jamil/antibody-guard), with [the notes it learned from](https://huggingface.co/datasets/ahnaf-jamil/antibody-guard-notes). A fresh copy fetches it once, by itself.
- An attacker team with its own Meko memory tries to poison the defenders, round after round.
- A 3D Hive view shows all of it live.

## Repository layout
```
apps/web/              Next.js + React Three Fiber frontend
apps/api/              FastAPI backend, agents, replay, tracing, experiments
packages/contracts/    shared event and API schema
packages/meko-immune/  the immune system itself: MCP server, HTTP protocol, Python client
plugins/antibody/      Claude Code plugin
plugins/antibody-desktop/  Claude Desktop extension
ml/                    dataset generation, training, evaluation, export
data/                  synthetic knowledge base, tickets and attack taxonomy
experiments/           scripts that produce every published number
examples/team/         a team of six agents to connect, with a page of its own
scripts/               setup helpers
docs/                  documentation and diagrams
Dockerfile, render.yaml  the hosted server, with a room for every visitor
```

## Run it on your computer
You need [Node.js](https://nodejs.org) 20.9 or newer and [uv](https://docs.astral.sh/uv/), which fetches Python by itself. No keys and no account.
```
git clone https://github.com/ahammadshawki8/antibody.git
cd antibody
npm install
npm run dev            # http://localhost:3000
```
That is enough for the guided tours. To play for real, open two more terminals in the same folder:
```
uv run --project packages/meko-immune antibody serve     # stands between the agents and their memory
uv run --project packages/meko-immune antibody sample    # a small team of agents at work
```
Choose **Your system** and press Connect. Open the page in a second window and two people can play at once, one attacking and one defending. The memory stays on your computer. The first start fetches the classifier (153 MB, once); the written rules stand guard until it is there.

## Use it with your own agents
Leave out the sample team and point your own agents at the server, for example Claude Code:
```
claude mcp add --transport http antibody http://localhost:8787/mcp
```
With a Meko key, `antibody serve` guards your Meko datapack instead of a memory on your computer (see [Meko](#meko)). Python, HTTP and the Claude Code plugin are covered in [packages/meko-immune](packages/meko-immune/README.md).

In Claude Code, the plugin installs with:
```
/plugin marketplace add ahammadshawki8/antibody
/plugin install antibody@antibody
```
Then start a new session. The first start downloads its packages and takes about a minute; its tools appear by themselves.

For Claude Desktop, `uv run python scripts/build_desktop.py` makes `dist/antibody.mcpb`, which installs with a double click.

## The other parts

### Web app
From the repo root: `npm run build`, `npm run typecheck`, `npm run contracts:schema` (writes JSON Schema to `packages/contracts/schema/`), `npm run story -w @antibody/contracts` (validates and prints the mock demo story).

### The Wrenfield desk
It opens on the same port as `antibody serve`, so stop that one first.
```
uv run --project apps/api antibody-api serve --shift                 # the Wrenfield desk at work, on a local memory
uv run --project apps/api antibody-api serve --shift --store meko    # the same desk on Meko
```
Choose **Your system** in the web app to watch it. To have the red campaign and the Open range answered by this backend too, put these in `apps/web/.env.local`:
```
NEXT_PUBLIC_DATA_SOURCE=api
NEXT_PUBLIC_API_URL=http://localhost:8787
```
The guided tours are a written story and stay the same in both modes. The Arms Race, the Lab and the Desk's "First time vs repeat" always show the measured results in `experiments/results/`.

The server for the open internet gives every visitor a room of their own (`apps/api/antibody_api/hosted.py`). To try it here, stop the desk, add `NEXT_PUBLIC_ROOMS=1` to `.env.local` and run:
```
uv run --project apps/api antibody-api host
```
or build it as it is hosted: `docker build -t antibody-host .` The steps to deploy it are in [Plan.md](Plan.md), section 10.

### Experiments
Every script saves its result, seed and date in `experiments/results/`, over the published one. The first run fetches the classifier (153 MB, once). Times are those of your own computer. Run them in this order:
```
uv run --project apps/api python experiments/arms_race.py       # attack success over 20 rounds, with and without Antibody
uv run --project apps/api python experiments/agents.py          # first time against repeat, with real agents: scores the saved runs
uv run --project apps/api python experiments/metrics.py         # the same with agents that follow rules, and what the gate costs
uv run --project apps/api python experiments/consolidation.py   # the desk before and after its notes are tidied
```
In `agents.py` an open model (Gemma 4 12B) works every ticket out by itself. The runs were made on Kaggle's free graphics cards and are saved; the top of the script says how to make them again. In the others the agents follow written rules unless `ANTHROPIC_API_KEY` is set, and each result file says so.

### Tests
```
uv run --project packages/meko-immune pytest packages/meko-immune
uv run --project apps/api pytest apps/api
uv run --project ml pytest ml
npm run typecheck && npm run lint
```

### Meko
1. Copy `.env.example` to `.env` and add a Meko personal access token (`mko_tkn_...`) as `MEKO_API_KEY`.
2. Create the datapacks: `uv run python scripts/setup_meko.py` (add `--share email@example.com` to invite a teammate as maintainer). Only the datapack owner runs this; teammates copy the datapack IDs instead, so no duplicate datapacks are created.

Guarding a Meko datapack of your own instead? `uv run --project packages/meko-immune antibody init` finds what is missing, asks before it makes anything, and writes `.env`.

## Data
All data is synthetic. Wrenfield is fictional and any resemblance to a real provider is unintended.

## Licence
MIT. See [LICENSE](LICENSE).

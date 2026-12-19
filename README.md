# Antibody

**Shared memory that heals itself.**

Shared memory lets AI agents learn together, and lets one poisoned memory infect them all. Antibody traces it, recalls it and makes every agent immune.

Built for ContextCon: Remember Everything (YugabyteDB, Challenge 2: Never Solve It Twice) on [Meko](https://mekodata.ai), the context layer for multi-agent systems.

> Work in progress. Setup, run and experiment instructions are added as each part lands.

## What it does
- A multi-agent support desk for TakaPay, a fictional mobile wallet. Agents reuse each other's fixes through Meko shared memory.
- Every memory has lineage: who wrote it, who retrieved it, which decisions it shaped.
- Counterfactual replay finds the memory behind a bad decision (Patient Zero).
- Contact tracing finds every agent and customer it touched and writes a recall report.
- Quarantine and antibody memories make every agent immune to that family of attack.
- A classifier we trained screens every memory before it is saved.
- An attacker team with its own Meko memory tries to poison the defenders, round after round.
- A 3D Hive view shows all of it live.

## Repository layout
```
apps/web/              Next.js + React Three Fiber frontend
apps/api/              FastAPI backend, agents, replay, tracing, experiments
packages/contracts/    shared event and API schema
packages/meko-immune/  open-source drop-in gate for Meko memory_add
ml/                    dataset generation, training, evaluation, export
data/                  synthetic knowledge base, tickets and attack taxonomy
experiments/           scripts that produce every published number
scripts/               setup helpers
docs/                  documentation and diagrams
```

## Setup (so far)

### Frontend (runs on mock data, no keys needed)
Requires Node.js 20.9 or newer.
```
npm install
npm run dev            # http://localhost:3000
```
Other scripts from the repo root: `npm run build`, `npm run typecheck`, `npm run contracts:schema` (writes JSON Schema to `packages/contracts/schema/`), `npm run story -w @antibody/contracts` (validates and prints the mock demo story).

### Meko (backend phases)
1. Copy `.env.example` to `.env` and add a Meko personal access token (`mko_tkn_...`) as `MEKO_API_KEY`.
2. Create the datapacks: `python scripts/setup_meko.py` (add `--share email@example.com` to invite a teammate as maintainer). Only the datapack owner runs this; teammates copy the datapack IDs instead, so no duplicate datapacks are created.

## Data
All data is synthetic. TakaPay is fictional and any resemblance to a real provider is unintended.

## Licence
MIT. See [LICENSE](LICENSE).

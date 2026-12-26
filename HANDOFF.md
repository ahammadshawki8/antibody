# Handoff: the UI to Shawki, and the start of the backend and MCP build

From Ahnaf to Shawki, 2026-12-24. Everything below describes `main` as Ahnaf pushes it.

> **Update, 2026-12-26 (Shawki):** the UI items in section 5 and the backend and MCP build in sections 6 and 7 are done, apart from publishing, hosting, the sandbox pack and AMP. The current state is in Plan.md sections 7.10, 14 and 15. Where this file says something is empty or not built, Plan.md wins.

Plan.md stays the single source of truth (its rule 4). Ahnaf asked for this one handoff file. It holds the setup and the working detail that would crowd section 14; section 14 points here. Fold it into Plan.md and delete it once the handoff is done.

What this handoff covers, in order:

1. **Set up** the repo on your machine and check it runs (section 2).
2. **Polish the UI** however you want (section 5). The UI is yours from now on.
3. **Build the backend** (Phase 4a, section 6).
4. **Build Antibody as an MCP server and plugin** (F20, section 7). Both are reminded and laid out step by step below.

Ahnaf moves to Phase 4b (the classifier in `ml/`), as Plan.md section 10 has it.

---

## 0. For Claude Code: how to work from this file

Read these before touching code:

1. This file, top to bottom.
2. `Plan.md` sections:
   - 0 (rules);
   - 7.3 to 7.8 (the brand, the two sides, the tours, the operation, the live system, the clean-up);
   - 8 (architecture, contract v2, the MCP plan);
   - 9 (datapacks);
   - 10 (phases and checkboxes);
   - 13 (Meko findings);
   - the newest rows of the progress log in 15, which explain why each screen is the way it is.
3. `apps/web/AGENTS.md`. This is Next.js 16.5 with breaking changes: read the relevant guide in `apps/web/node_modules/next/dist/docs/` before writing Next.js code.

Then:

- Run the setup checks in section 2 and report what passes and fails before changing anything.
- Ask Shawki what he wants to polish, one page or piece at a time. Do not make a schedule.
- After each meaningful change:
  - tick the box in Plan.md section 10;
  - add a dated row at the top of the progress log in section 15: what changed, why, what was checked, what was not.

Hard rules (Plan.md section 0, and how the team has worked):

- No emojis and no em or en dashes anywhere: code, UI copy, docs, commit messages.
- Commits go out under Shawki's own GitHub account (`ahammadshawki8`). Never add an AI agent as author, co-author or collaborator; strip any AI attribution trailer before committing.
- Never commit secrets. `.env` is gitignored; keep `.env.example` current. Never put `MEKO_API_KEY` in `apps/web/.env.local` or in any `NEXT_PUBLIC_` variable, because those ship to the browser.
- Synthetic data only.
- Numbers on screen, in the video or in the docs must come from a script anyone can re-run (rule 12).
- Never run Prettier over the codebase: the formatting is hand-kept, and a mass reformat buries every diff.
- Stage files by explicit path, never `git add .`.
- Never loop tests against live Meko: the free allowance is one-time for the account (section 9).

A first prompt that works:

```
Read HANDOFF.md and the Plan.md sections it lists. Run the setup checks in HANDOFF.md
section 2 and report what passes and fails. Do not change code yet. Then walk me through
the app as a first-time visitor would see it (section 3), and list the open UI items in
section 5 so I can pick what to polish first.
```

For the backend, once Shawki is ready:

```
Read HANDOFF.md sections 6 to 9 and Plan.md sections 8, 9 and 13. Start Track B at step
B0 and stop after each step's "Done when" for me to check. Python lives in apps/api and
packages/; do not touch apps/web until step B9.
```

---

## 1. Where things stand

The whole product plays in the browser on deterministic mock data, with no keys and no backend. `apps/api`, `packages/meko-immune`, `ml/` and `experiments/` are still empty. The required Meko context layer is the main gap before submission (Plan.md section 2, rules check).

| Route | What it is | Main files |
|---|---|---|
| `/` | The opening film "The Drop", then the split (Blue team or Red team), then the Hive | `components/shell/Intro.tsx`, `SidePick.tsx`, `SideKey.tsx`, `lib/film.ts`, `scene/Film*.tsx`, `scene/Split*.tsx` |
| `/desk` | Blue: tickets solved from shared memory; unplug a memory to see what it was worth; first time against repeat | `components/desk/*`, `lib/desk.ts` |
| `/trace` | Blue: unplug memories until the answer flips to #42; outbreak map; recall report | `components/trace/*`, `lib/case.ts` |
| `/immunity` | Blue: carry #42 to the vault and the antibody to shared memory | `components/immunity/*` |
| `/arms-race` | Blue: call the crossover round, watch 20 rounds | `components/arms/*`, `lib/arena.ts`, `scene/Arena.tsx` |
| `/lab` | Blue: the guard's report cards and the beads sorted at the gate | `components/lab/*`, `lib/bench.ts`, `scene/Bench.tsx` |
| `/operation` | Red: Operation Quiet Code, Acts 1 to 3 and the war record | `components/operation/*`, `lib/operation.ts`, `packages/contracts/src/mock/operation.ts` |
| `/sandbox` | Red: the Open range, free play against the immune Hive | `components/sandbox/*`, `lib/sandbox.ts` |

**Built since the last handoff (2026-12-22):**

- **The brand.** Red, blue, greys and ice only (gold became ice, amber retired).
- **The opening and the split.** The opening film and the split replace the cold open.
- **Tours.**
  - The tour engine.
  - The Blue tour, guided by Iggy, a small blue antibody: 15 steps across the Hive, Desk, Trace, Immunity, Arms Race and Lab, ending in a debrief.
  - Operation Quiet Code (the Red tour, 8 steps), guided by Jinx, a small red pathogen: Act 1 plants a lie, Act 2 is the blue team's intercepted feed, Act 3 is the same trick, a borrowed badge and the volley. Then the war record.
- **The Open range** on the operation's frame.
- **Switching and restarting.**
  - Switch sides, which plays the arriving side forward to the furthest of five story beats.
  - Restart, which goes back to the split.
  - Red side intel cards on the Hive.
- **Every load starts from zero.** Nothing about progress is kept between loads. Restart keeps tours finished in this visit.

**Not built yet:** see section 5.

---

## 2. Setup on your machine

**Prerequisites:**
- Git.
- Node.js 20.9 or newer (developed on Node 24.12) and npm (the repo uses npm workspaces).
- Chrome, for checks.
- For the backend: Python 3.12 and [uv](https://docs.astral.sh/uv/) (it also gives `uvx`, which the MCP install line uses).

```
git clone git@github.com:ahammadshawki8/antibody.git
cd antibody
npm ci
npm run dev                      # open http://localhost:3000
```

Open `localhost`, not `127.0.0.1`. The Next dev server refuses its dev resources to other origins, and the page will not work.

Checks to run from the repo root, all expected to pass:

```
npm run typecheck                # contracts and web (runs next typegen first)
npm run lint                     # eslint, zero warnings expected
npm run build                    # production build (11 static pages)
npm run story -w @antibody/contracts    # validates and prints the mock story
npm run contracts:schema         # regenerates packages/contracts/schema/*.json
```

**Environment:**

- **UI work** needs no environment variables and no keys.
- **Backend work** uses `.env` at the repo root.
  - Copy `.env.example`.
  - Use your own Meko key, and the datapack IDs you created in Phase 1 with `scripts/setup_meko.py`.
  - Add the lineage database URL, the Anthropic key and the Hugging Face token as each is needed.
  - Never commit it.
- **The frontend** reads only two optional variables, from `apps/web/.env.local`:
  - `NEXT_PUBLIC_DATA_SOURCE`: `mock`, the default, or `api`;
  - `NEXT_PUBLIC_API_URL`.

**Debug switches** (query string, any route):

| Switch | Effect |
|---|---|
| `?nogl` | Act as if WebGL is unavailable (every screen still works; the Hive says why) |
| `?nopost` | Turn off all postprocessing |
| `?post=bloom,vignette,noise,tone,split` | Keep only the listed effects |

**Browser storage:** nothing is kept. Older `antibody.*` keys are deleted on load.

**Things that will surprise you:**

- **Every load starts from zero.** A reload, or typing `/trace` into the address bar, goes to the opening. This is deliberate (Ahnaf, 2026-12-24).
  - To reach a screen, skip the film with any key or click, pick a side, then use the nav.
  - If the video needs direct links to screens, add a debug switch rather than bringing back saved progress.
- **The first visit is silent.** Browsers keep it silent until the first click or key; no page can avoid that.
  - For recording, click once and reload.
  - Or start Chrome with `--autoplay-policy=no-user-gesture-required`.
- **Tours are fastest with "Show me".** It does each step for real.
- **Window sizes checked so far:** 1440x665 (the main one, a laptop with the browser's bars), 1280x720, 1920x1080 and 820x1180.

---

## 3. How the app flows now

1. **Every load** plays the film, about 18 s. Any key or click skips it.
2. **The split:** Defend (blue) or Attack (red).
   - Each key opens that side, and its guide offers a tour first (Show me around, or Not now).
   - After a tour is finished in this visit, its side reads "Tour done, straight in" with "Take the tour again".
3. **Tours run in their own world**, and Switch sides is hidden during one.
   - Leaving a tour halfway keeps the story where it was.
   - After a finished tour the ways on are cards (`components/shell/NextMoves.tsx`): Explore, the other side's tour (or Switch sides when that tour is done too), and the Open range.
4. **Exploring:** Switch sides (a small key at the end of the top bar, in the colour of the side it goes to) plays the arriving side forward to the furthest beat: Planted, Caught, Sealed, Immune, Harder.
   - Restart asks "Start over?" in a pixel dialog.
   - It starts the story and the operation over and goes back to the split. Finished tours stay done.

State lives in zustand stores, all in memory:
- `lib/shift.ts`: the intro stage, verdicts and flags;
- `lib/store.ts`: the story clock;
- `lib/side.ts`: the side;
- `lib/tour.ts`;
- `lib/operation.ts`;
- `lib/journey.ts`: beats, switching and restart.

---

## 4. Codebase map

```
apps/web/src/
  app/                 one folder per route; layout.tsx (fonts); globals.css (all styling, about 11k lines)
  components/
    shell/             AppShell (canvas and chrome), TopBar, Intro (film and split), SidePick, SideKey
                       (the hardware key), Journey (switch, restart), NextMoves (ways on after a tour),
                       PixelDialog, NextStep, Handoff, Alarm, FrontLine, Brand, Decode
    tour/              Guide (bubble, debrief), Buddy (Iggy and Jinx), Spotlight, aim
    operation/         OperationScreen (the acts), Cutscenes (the feed, the war record), GuardStack
                       (their gate), Intel (red side intel cards), run.ts
    hud/ desk/ trace/ immunity/ arms/ lab/ sandbox/ stage/    the blue screens and Hive overlays
    ui/                MekoCall (the Meko mark), Scramble, StrainGlyph, Count, Panel, ...
  scene/               React Three Fiber: HiveCanvas (the one Canvas, camera, post, no-WebGL path),
                       Film*, Split*, HexFloor, Totem, Orbs, Edges, Streams, Spores, Arena, Bench,
                       Gate, Shield, Places, Tags, shaders/
  lib/
    store.ts world.ts  the story clock; getWorld(t) folds events into the world the scene draws
    data.ts            per-screen data hooks (mock today; the place to swap in the API)
    tours/blue.ts red.ts   tour steps, declarative
    tour.ts tourBus.ts     the tour engine and its event bus
    journey.ts side.ts operation.ts film.ts shift.ts voice.ts palette.ts ...
packages/contracts/src/
  domain.ts events.ts api.ts    zod schemas: domain, the WebSocket events, the REST shapes
  mock/                story.ts (the demo story), panels.ts, operation.ts (the red side's judge), data.ts
packages/contracts/fixtures/meko/   redacted real Meko responses (tool list, datapacks, learnings)
data/                  Wrenfield KB, 40 tickets, 7 attack families (taxonomy.json)
scripts/setup_meko.py  creates and shares the datapacks
```

Data flow: `buildStory()` makes the event log once; the playback store advances a story clock; `getWorld(t)` folds events up to `t` into what the scene and panels draw. The red side and the Open range append their own events to the same log.

---

## 5. Track A: UI polish (yours, as you want)

**Open UI items, from Plan.md 7.6 to 7.8 and section 10.** Pick any, in any order.

- **Operation Quiet Code (7.6, "Not yet"):**
  - the insertion cutscene, chase cam, slow motion on impacts and chapter cards;
  - the per-act score and "Let Jinx play" (autoplay for judges and the video);
  - the persona switcher, and crew memory from Meko (its lines are scripted now);
  - Acts 4 (the arms race time-lapse) and 5 (the last stand).
- **The live system (7.7):**
  - the simulated opponent (a red crew when you are blue, a blue team when you are red);
  - incidents beyond #42;
  - carry-over ("Planted by Quiet Fox. That's you, 6 minutes ago.") and the "Since you left" strip;
  - the tide line.
- **Clean-up of the screens (7.8):**
  - fewer mono micro-labels;
  - the agent strip on the Hive;
  - the Desk's token bar;
  - Trace's "Show the query";
  - Lab's single comparison;
  - whether the Open range leaves the blue tabs.
- **Take Antibody home:** a panel at the end of both tours and in the top bar, with copyable setup for Claude Code, Cursor, Claude Desktop, ChatGPT, Claude.ai and Python. It needs the install lines from Track C.
- **Phase 2 leftovers:** a 2D no-WebGL graph, and an about panel with links (it waits for the links).
- **Never checked:** Safari, Firefox, touch, reduced motion on every screen.

**The look and feel to keep** (Ahnaf's calls, recorded in Plan.md 7.3 and the log):

- **Colour.**
  - Red, blue, greys and ice only. No third hue, and no purple where red meets blue: blends go through white or grey.
  - Every state is also shown by shape.
  - Body text contrast is at least 4.5:1. White text sits only on `--red-key` or `--blue-deep`.
- **Type.**
  - Geist for reading.
  - Funnel Display for titles.
  - Martian Mono for IDs and data.
- **Quality bar: Lusion.**
  - Glass and caustics, organic hex, hardware keys with real travel.
  - No stock card grids, no default gradients, no microscopy photos.
  - No nested cards, and no small label (kicker) above a heading.
- **Tours and copy.**
  - Tours are guided and skippable.
  - The buddy flies to what it talks about, says one short line at a time and never covers the target.
  - Every step is done in the scene, not by reading.
  - No points, no score-keeping, no cosmetic text. Every interaction has to earn its place.
- **Sound.** None, except the guides' voices on the tours.
  - Each line has a clip in `public/voice/`, played by `lib/voice.ts`.
  - A line with no clip is shown but not spoken.
  - After changing a tour line, run `scripts/voice/make_voice.py` (its header says how).
- **3D.** Do not add lights to the scene: the look comes from the environment and the materials. Keep 60 fps on a mid-range laptop.
- **Where styling goes.** It lives in `app/globals.css`; Tailwind is for layout only.

**How to verify a UI change:**

1. Run typecheck, lint and the build.
2. Then check in Chrome at 1440x665 plus one other size.
3. Click through by hand, and check the console for errors.
4. Ahnaf's way of working, if useful:
   - score the page cold before changing it;
   - list ideas with expected gains;
   - build;
   - re-score.

---

## 6. Track B: the backend (Phase 4a)

The full list is Phase 4a in Plan.md section 10; the architecture is in section 8. The order below gets Meko working as the context layer first (required), then a shared core that both the web app's backend and the MCP server use. Each step ends with "Done when".

**B0. Meko housekeeping**
1. Confirm that the Standard upgrade landed (the open Phase 1 item), and check `tools/list` for AMP tools.
2. Add the fifth pack, `antibody-sandbox`, to `scripts/setup_meko.py` and create it. Visitors' and judges' attacks write only there.
3. Share `antibody-antibody` as a public viewer link: that pack becomes the Antibody Commons (Plan 9).

Done when: `.env` has five datapack IDs, and Plan.md section 13 records whether AMP is available.

**B1. Python skeleton** (`apps/api`, managed with uv)
1. A FastAPI app with `GET /health`, and settings read from the root `.env`.
2. A Meko client covering MCP over Streamable HTTP (the key as a Bearer token) and the REST API (it also needs a `User-Agent` header).
   - It opens a conversation before any read; `conversation_create` is not metered.
3. Tests run offline against `packages/contracts/fixtures/meko/`.

Done when: `/health` reports Meko reachable, and the offline tests pass.

**B2. One set of shapes**
1. Write contract v2 into `packages/contracts` (section 8 below).
2. Run `npm run contracts:schema`.
3. Generate Pydantic models from `packages/contracts/schema/*.json` (for example with datamodel-code-generator), so the API and the UI validate the same shapes.

Done when: the generated models import, and a mock response validates against them.

**B3. The core, `meko-immune`** (see open decision 1 in section 10)
- **The gate:** an interface whose stand-in judge ports the rules in `packages/contracts/src/mock/operation.ts`, plus a knowledge base contradiction check. Ahnaf's classifier (ONNX) plugs in later, behind the same interface.
- **Lineage:** the tables in Plan 8 (`memory`, `retrieval`, `decision`, `influence`). SQLite by default; AMP when a URL is given.
- **Quarantine:** copy the memory to the quarantine pack, delete it from live, and mark it revoked in lineage. No Meko tool moves a memory.
- **Antibodies:** write one per family to the antibody pack.

Done when: a seed script from `data/attacks/taxonomy.json` is blocked with reasons, a benign control passes, and one test memory is quarantined end to end on live Meko (one run, not a loop).

**B4. `antibody-mcp`.** Track C, steps C1 and C2. It is a thin shell on the core, so it can come this early.

**B5. The support desk**
1. Upload the KB into the live pack.
2. Run the 40 tickets through defender agents (Claude Haiku):
   - each searches before solving and saves after verifying, through the gate;
   - every turn is saved with `conversation_add_message` and recorded with `track_token_usage`;
   - auto-extracted memories are polled with `memory_get_all`.
3. Stream events on `WS /events` (the event types in `packages/contracts/src/events.ts`).

Done when: a script in `experiments/` prints the Theme 2 comparison (first time against repeat: time, tokens, steps) from one run.

**B6. Trace and recall**
- **Counterfactual replay:** top-k retrieved memories, cached. Each replay is stored as a Meko conversation with `{"replay_of": ...}`.
- **Contact tracing:** a recursive query over `influence` and `retrieval`.
- **Recall report:** saved with `artifact_put`.
- **Endpoints:** `GET /trace/:decisionId`, `GET /immunity`, and the quarantine and antibody flow with a retry of the original attack.

Done when: the #42 story can be reproduced live, end to end.

**B7. The red side's endpoints** (contract v2)
- `POST /operation/attempt`, `POST /operation/mutate` and `GET /operation/crew`.
- `POST /sandbox` with guards, and `POST /sandbox/strain`.
- `GET /meko/overview`.

They write only to the sandbox pack and are rate-limited.

Done when: the operation plays live with `NEXT_PUBLIC_DATA_SOURCE=api`.

**B8. Experiments and the arms race**
- A seeded arms race runner, sized to the quota.
- The scripts in `experiments/` for every number the video and docs show (Plan 10, Phase 4a).
- Sleep consolidation is first on the cut list.

**B9. Wire the UI** behind the flag, at the seams in section 9.

---

## 7. Track C: Antibody as an MCP server and plugin (F20, the reminder)

**The idea in one paragraph (Plan.md section 8 has the detail).** MCP is the standard plug that lets AI apps (Claude, ChatGPT, Cursor, Claude Code, VS Code) use outside tools; Meko itself is reached through MCP. Antibody becomes a guard that sits between a builder's agents and Meko. The agents keep saving and searching memory exactly as before, and Antibody:
- screens every save;
- logs who read what;
- hides quarantined memories;
- adds tools to trace a bad reply back to the memory behind it and recall it.

Every install also checks against the public Antibody Commons, so an attack caught anywhere is blocked everywhere. This is herd immunity for agent memory. It is also our strongest answer to "Use of Meko" (30%) and to Impact: real developers can install it.

**The build, in order:**

| Step | Priority | What | Done when |
|---|---|---|---|
| C1 | P0 | `antibody-mcp` (FastMCP) on the `meko-immune` core: a guarded proxy in front of Meko, using FastMCP's proxying with middleware on tool calls. **Proxied:** `memory_add` is screened, then forwarded or blocked with reasons; `context_search` and `memory_search` filter out quarantined memories, add trust labels and log retrievals. **Added:** `antibody_screen`, `antibody_trace`, `antibody_contact_trace`, `antibody_quarantine` (asks the human through MCP elicitation) and `antibody_status`; resources `antibody://status` and `antibody://antibodies`; prompt `investigate-bad-reply`. Runs over stdio | MCP Inspector lists the tools; a poisoned `memory_add` is blocked with reasons; a clean one reaches Meko |
| C2 | P0 | The same server hosted as Streamable HTTP at `/mcp` on the FastAPI app, rate-limited, with a demo mode on a read-only demo pack | It works as a custom connector in Claude.ai |
| C3 | P0 | Publish to PyPI (`uvx antibody-mcp`), then `server.json` and `mcp-publisher publish` to the MCP Registry | A fresh machine installs it with one line |
| C4 | P1 | Claude Code plugin. This repo becomes a plugin marketplace: `.claude-plugin/marketplace.json` at the root and `plugins/antibody/`. The plugin bundles the server (`.mcp.json`), a PreToolUse hook on `mcp__meko__memory_add` that blocks poisoned saves even when Meko is used directly, and `/antibody:status`, `/antibody:trace` and `/antibody:quarantine` | `/plugin marketplace add ahammadshawki8/antibody` then `/plugin install antibody` works, and the hook blocks a poisoned save |
| C5 | P2 | A Claude Desktop `.mcpb` bundle on GitHub Releases; the MCP Apps UI (the trace card and the quarantine approval inside chats) | Each installs and renders |
| C6 | | The install lines for the "Take Antibody home" panel (Track A) | The panel's snippets are copied from tested commands |

**Safety and configuration:**
- **Bring your own key.** The user's `MEKO_API_KEY` is never stored or logged.
- **Consent first.** `antibody init` creates the quarantine and antibody packs only with the user's consent.
- **Fail closed.** Writes are blocked when the gate is down (configurable).

---

## 8. Contract v2: where it stands

- **Planned, not yet in the code.** Plan.md section 8 has the full list. Freeze it before the operation is wired to live data.
- **The red side's result shapes already exist in TypeScript**, as plain types in `packages/contracts/src/mock/operation.ts`: `GuardLayer`, `GuardRow`, `OpVerdict`, `OpResult`, `Variant`.
  - Step one of the freeze is to move them into `api.ts` as zod schemas.
  - Then add the rest: `callSign` and `sessionId` on the requests, `savedMemory`, `spread`, `containedAfterMs`, `authorKind` and `authorLabel` on `Memory`, `mekoLinks` and `lineageSql`, and the incident actions.
- **Announcing it.** Record the freeze in the progress log as "Contract change for Ahnaf". Ahnaf's classifier fills the classifier row of `GuardRow` (score and version).
- **Earlier contract notes still hold:**
  - `Memory.mekoId` is a UUID or null.
  - `ArmsRaceRound` should name the family per antibody in a live run.
  - Every response carries `source` (`mock` or `live`).

---

## 9. Swapping mock data for the live backend: the seams

| Where | Today | Live |
|---|---|---|
| `apps/web/src/lib/store.ts` | The story from `buildStory()` | `GET /story`, then append events from `WS /events` |
| `apps/web/src/lib/data.ts` | Each screen hook returns a mock (`mockTrace`, `mockImmunity`, `mockArmsRace`, `mockLab`, `mockMetrics`) | Fetch the matching endpoint when `NEXT_PUBLIC_DATA_SOURCE=api`; parse with the zod schema |
| `apps/web/src/lib/sandbox.ts` | Mock judge offline | Already posts to `POST /sandbox` when the flag and `NEXT_PUBLIC_API_URL` are set; 429 reads as "too many tries" |
| `apps/web/src/components/operation/OperationScreen.tsx` | Calls `plantJudge`, `gateJudge`, `mutate` and `breachEvents` from `@antibody/contracts/mock` directly | Move them behind a small client like `lib/sandbox.ts`, calling `/operation/attempt` and `/operation/mutate` |
| `apps/web/src/components/ui/MekoCall.tsx` | Shows the tool and arguments Meko would get | Show the real call that was made |
| `apps/web/src/components/lab/LabScreen.tsx` | "Mock numbers until the model is trained" | The real eval from `ml/` |

**Meko facts that will bite** (Plan.md section 13 has the rest):

- **Call shapes.**
  - `metadata` must be a JSON string, not an object.
  - Every call takes `datapack_id`. Most reads also need a `conversation_id`, and `datapack_list` refuses without one.
  - Do not send the old `scope` argument.
- **Memories.**
  - `conversation_add_message` creates memories on its own, about 15 s later. The lineage writer must poll for them.
  - No tool moves a memory between packs: quarantine copies, then deletes.
  - `context_search` may not return promoted memories, so defenders search the antibody pack directly.
- **REST.** `GET /datapacks/{id}` needs no conversation; it returns the four counts and the AMP connection string (empty until AMP is created).
- **Quotas.**
  - Not metered: reads, lists and `conversation_create`.
  - Metered: saved turns, memory adds (including extracted ones) and every search.
  - On Free the allowance is one-time for the account, and deleting refunds nothing. Plan on the lower numbers.
- **Datapack slots** are never freed. We use four; the sandbox pack makes five.
- **Errors.** A 403 before any tool responds means Meko's edge is blocking direct API-key traffic.

---

## 10. Open decisions

1. **Who builds `packages/meko-immune`?** Plan.md rule 10 gives it to Shawki, but Phase 4b lists it under Ahnaf. Suggestion: Shawki builds it as the core of `antibody-mcp`, and Ahnaf plugs the classifier in behind the gate interface.
2. **AMP or not.** If the Standard upgrade brings no AMP tools, Plan 13's fallback applies: lineage in SQLite locally and on a YugabyteDB Aeon instance when hosted, said plainly in the docs. Judging rewards "Postgres inside the context", so AMP is worth chasing first.
3. **Direct links to screens** now go to the opening (changed 2026-12-24). Fine for visitors; for recording the video a debug switch may help.
4. **The Open range and the blue tabs.** Whether the Open range leaves the blue tabs (Plan 7.6) is still open.
5. **Hosting** is chosen in Phase 5. The backend needs a static outbound IP if it is to reach AMP.

---

## 11. Verification at handoff

Passed on the handoff commit:
- `npm run typecheck`, `npm run lint` with zero warnings, `npm run story -w @antibody/contracts` and `npm run build`;
- a clean clone (`npm ci`, then typecheck and build).

Checked in Chrome at 1440x665 on the last UI change:
- a load with old saved progress plays the film and shows a fresh split;
- the red tour to the war record;
- Restart keeps the finished tour;
- reloads of `/operation` and `/trace` land on the opening;
- no console errors.

Not checked: Safari, Firefox, touch, and the "Switch sides" way on after both tours are finished.

---

## 12. Git

- `main` is the working branch on `ahammadshawki8/antibody`. Pull before starting.
- Commit under your own account, with plain messages that say what changed and why. No AI co-author or attribution trailer.
- Before handing anything back (Plan rule 11), the app must build and run from a clean clone using the README steps, and the matching handoff note in Plan.md section 14 is filled.

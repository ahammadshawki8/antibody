# Handoff: Phase 2 (full UI on mock data) to Phase 3 (UI finalization)

From Ahnaf to Shawki, 2026-12-22. Everything below describes `main` as Ahnaf pushes it.

Plan.md stays the single source of truth (its rule 4). This file is the one handoff document Ahnaf asked for: it holds the detail that would crowd section 14. Section 14 of Plan.md points here. Fold it into Plan.md and delete it whenever you like.

---

## 0. For Claude Code: how to work from this file

Read in this order before touching code:

1. This file, top to bottom.
2. `Plan.md` section 0 (rules), 7 (product design), 10 (phases and checkboxes), 11 (tests and the video shot list), 14 (handoff notes) and the decision log in 15 (newest rows first; they explain why each screen is the way it is).
3. `apps/web/AGENTS.md`: this is Next.js 16 with breaking changes. Read the relevant guide in `apps/web/node_modules/next/dist/docs/` before writing any Next.js code.

Then:

- Run the checks in section 3 and report the results before changing anything.
- Work through section 5 in order. After each meaningful change, tick the box in Plan.md section 10 and add a dated row to the decision log in section 15 (same style as the existing rows: what changed, why, what was checked, what was not).
- Verify in a real browser at the sizes in section 9, in bounded passes: build, inspect once, fix in one batch, confirm once.

Hard rules (from Plan.md section 0 and how the team has worked so far):

- No emojis and no em dashes anywhere: code, UI copy, docs, commit messages.
- Commits go out under your own GitHub account. Never add an AI agent as author, co-author or collaborator, and strip any AI attribution trailer before committing.
- Never commit secrets. `.env` is gitignored; keep `.env.example` current.
- Synthetic data only. Mock numbers must say they are mock (every response carries `source`).
- Keep the screens, their names and the story flow. Change visuals, copy and polish, not structure, unless Plan.md records the decision.
- No tours, points, hand-holding overlays or kickers. A first-time judge must understand each screen from its hierarchy alone. Every interaction must earn its place.
- Never run Prettier over the codebase (the formatting is hand-kept and a mass reformat would bury every diff).
- Styling lives in `apps/web/src/app/globals.css`; Tailwind is for layout only.
- Contrast at least 4.5:1 for text. One primary (`.go-button`) per screen.
- Do not add lights to the 3D scene; the look comes from the environment and materials.

A first prompt that works:

```
Read HANDOFF.md and the Plan.md sections it lists. Run the setup checks in HANDOFF.md
section 3 and report what passes and fails. Do not change code yet. Then propose the
fix list for Phase 3 task 1 (screen review against Plan.md sections 7 and 11), ordered
by what the video needs most.
```

---

## 1. Status at handoff

Phase 2 is complete apart from two items carried into Phase 3 (section 5, task 6). The whole demo story plays on deterministic mock data, with no keys and no backend. All seven screens are built, reviewed page by page, and checked in Chrome at several sizes. Production build, typecheck and lint pass.

| Route | Screen | What the judge does there | Main files |
|---|---|---|---|
| `/` | Hive (home) | Cold open (first visit, or `/?opening`), title, then the live 3D Hive: agents, shared memory ring, outbreak, quarantine, antibody, timeline | `components/shell/Intro.tsx`, `components/hud/*`, `scene/*` |
| `/desk` | Desk | Watches tickets solved from shared memory; unplugs a memory to see what it was worth; races first time against repeat | `components/desk/*`, `lib/desk.ts` |
| `/trace` | Trace | Unplugs memories from the agent that sent the harmful reply until the answer flips to memory #42; contact tracing map; recall report | `components/trace/*`, `lib/case.ts` |
| `/immunity` | Immunity | Carries each queued memory to the quarantine vault or to shared memory, with evidence and classifier score | `components/immunity/*` |
| `/arms-race` | Arms Race | Calls the round from which attacks mostly fail, then watches 20 rounds; Result, Round, Mutations, Memory views | `components/arms/*`, `lib/arena.ts`, `scene/Arena.tsx` |
| `/lab` | Lab | Report cards per method and model version; the confusion matrix played out as beads sorted at the gate | `components/lab/*`, `lib/bench.ts`, `scene/Bench.tsx` |
| `/sandbox` | Sandbox | Tries to poison TakaPay support through a gate of seven cells; sees whether it was stopped, slipped, or got in | `components/sandbox/*`, `lib/sandbox.ts`, `lib/gate.ts` |

---

## 2. What Phase 2 delivered

- **Contracts** (`packages/contracts`): zod schemas for the domain, the WebSocket event stream and every REST response, exported as JSON Schema; a seeded mock story generator that plays the full demo (normal desk, outbreak, trace, immunity, arms race) from the real TakaPay content in `data/`; mock panels for Trace, Immunity, Arms Race, Lab, Metrics and Sandbox.
- **Design system** (Plan 7.3, "fluorescent specimen"): near-black ink, cyan healthy, magenta infected, gold antibody; Funnel Display for titles, Geist for reading, Martian Mono for data, Departure Mono for big numerals; HUD panels, motion tokens, Lucide icons and custom strain glyphs.
- **One shared 3D stage** (React Three Fiber): the Hive floor, agent totems, memory orbs, lineage edges, spores, streams, vault, beacon, attackers, plus screen props (Desk crystal, Trace bench, Immunity table, Arms Race arena and shield, Lab bench). Adaptive resolution, postprocessing, 60 fps measured on the Hive, Arms Race and Sandbox.
- **Timeline**: one living strand with pegs for story moments; rewind, speeds, scrubbing; every screen keeps its own moment without moving the story.
- **All seven screens** (section 1), each reviewed for interaction, flow, copy and visual quality; every control clicked by script, none dead.
- **Meko marks** (`components/ui/MekoCall.tsx`): a small mark wherever Meko does the work, opening the exact call (tool and arguments). Tools shown: `context_search` (Desk, Trace), `memory_search` (Arms Race, Sandbox), `memory_promote` and `memory_delete_by_id` (Immunity), `artifact_put` (Trace recall report). Cards stay inside the window at every size.
- **Sound** (`lib/sound.ts`, all synthesised, no audio files): on by default, a techy palette in four families (data, fault, shield, hand), whooshes panned along whatever flies on screen, a hum that follows the Hive's health. Details in section 8.
- **No-WebGL path**: if the browser cannot draw the scene, every screen still works and the story still plays; the Hive shows a short note. Try it with `?nogl`.

---

## 3. Setup after cloning

Prerequisites: Git, Node.js 20.9 or newer (developed on Node 24), npm (the repo uses npm workspaces), and Chrome for checks.

```
git clone git@github.com:ahammadshawki8/antibody.git
cd antibody
npm ci
npm run dev                      # http://localhost:3000
```

Open `http://localhost:3000/?opening` to see the cold open again (it otherwise plays only on a first visit).

Checks to run from the repo root, all expected to pass:

```
npm run typecheck                # contracts and web (runs next typegen first)
npm run lint                     # eslint, zero warnings expected
npm run build                    # production build, 8 static routes
npm run story -w @antibody/contracts    # validates and prints the mock story
npm run contracts:schema         # regenerates packages/contracts/schema/*.json
```

Environment:

- Phase 3 needs no environment variables and no keys.
- The backend phases use `.env` at the repo root (copy `.env.example`; Meko key, datapack IDs, lineage database URL, Anthropic key, Hugging Face token). Never commit it.
- The frontend reads two optional variables from `apps/web/.env.local`: `NEXT_PUBLIC_DATA_SOURCE` (`mock`, the default, or `api`) and `NEXT_PUBLIC_API_URL`. Only the Sandbox uses them today (section 7).

Debug switches (query string, any route):

| Switch | Effect |
|---|---|
| `?opening` | Play the cold open again on `/` |
| `?nopost` | Turn off all postprocessing |
| `?post=bloom,vignette,noise,tone` | Keep only the listed effects |
| `?nogl` | Act as if WebGL is unavailable |

Browser storage: `antibody.opening.v1` (the opening has been seen) and `antibody.sound.v2` (`"0"` when the visitor turned sound off). Clear them to see a first visit again.

---

## 4. Codebase map

```
apps/web/src/
  app/                 routes (one folder per screen), layout.tsx (fonts), globals.css (all styling)
  components/
    shell/             AppShell (canvas + chrome), TopBar, Intro (cold open and title), Timeline,
                       StorySound (story events to sound), Brand, Cells, PulseField
    hud/               Hive overlays: AgentRail, CaseReport, HiveHud, ReportButton
    desk/ trace/ immunity/ arms/ lab/ sandbox/    one folder per screen
    ui/                MekoCall, Scramble (title reveal), StrainGlyph, Count, NextStep, Panel, ...
  scene/               React Three Fiber: HiveCanvas (the one Canvas, clock, camera, post, no-WebGL
                       fallback), HexFloor, Totem, Orbs, Edges, Streams, Spores, Arena, Bench, Gate,
                       Shield, Tags (HTML pinned to 3D points), shaders/
  lib/
    store.ts           playback store: the story, the clock, selection; getWorld(t) is the world at time t
    world.ts           folds events into world state (agents, memories, flights, customers)
    data.ts            per-screen data hooks (mock today; the place to swap in the API)
    shift.ts           app flow state: intro stage, forecast, verdicts, opening flags
    sound.ts           the sound engine; hive.ts geometry; stage.ts which screen owns the stage
    sandbox.ts gate.ts arena.ts bench.ts desk.ts case.ts ...  screen logic
packages/contracts/src/
  domain.ts            Agent, Ticket, Memory, Decision, families (A1 to A7 attacks, F01 to F10 issues), Source
  events.ts            the AntibodyEvent union streamed over WebSocket
  api.ts               REST response shapes (list of endpoints at the top of the file)
  mock/                story.ts (the demo story), panels.ts (per-screen mocks), data.ts, rng.ts
```

How data flows: `buildStory()` makes the event log once; the playback store advances a story clock; `getWorld(t)` folds events up to `t` into the world the scene and panels draw. Screens that need more than the event log read a response shape through `lib/data.ts`.

---

## 5. Phase 3: UI finalization (yours)

The boxes match Plan.md section 10, Phase 3, plus two Phase 2 items carried over. Do them in this order.

1. **Review every screen against Plan.md section 7 and the shot list in section 11.** Record each shot from the screen it names and list what stops it from being a clean take.
   Done when: a fix list exists in the decision log and every shot can be recorded straight from the app.
2. **Polish motion, lighting and camera for the cold open and the rewind** (`components/shell/Intro.tsx`, `scene/HiveCanvas.tsx` camera and framing). Do not add lights; tune environment, materials and timing.
   Done when: the 0:00 to 0:15 shot reads without narration.
3. **Copy pass on all UI text.** Plain language, no emojis, no em dashes, no jargon a judge would trip on.
   Done when: every screen has been read through once and the changes are logged.
4. **Cut or simplify anything that does not serve a proof shot** (Plan rule 6 and the cut list in section 10).
5. **Freeze the contracts schema** for the backend. Settle the open points in section 6 first, regenerate the JSON Schemas, and record the freeze in Plan.md.
   Done when: `npm run contracts:schema` output is committed and section 6's open points are decided.
6. **Phase 2 leftovers:**
   - *2D fallback graph for no-WebGL.* Today the app stays usable without WebGL (panels, timeline and story work; the Hive shows a note), but there is no 2D picture of the Hive. Decide whether a simple SVG graph of agents and the memory ring is worth it, or tick it as covered.
   - *Landing and about panel (pitch, links).* The title screen carries the pitch. An about panel with links (repository, Hugging Face model, video) needs those links to exist, so it probably lands in Phase 5.
7. **Checks never done in Phase 2:** Safari and Firefox; `prefers-reduced-motion` on every screen (the opening already skips to the title); touch on a tablet; and listening to the sound on real speakers (section 8).
8. **Fill the Phase 3 handoff note** in Plan.md section 14.

---

## 6. Contract notes for the freeze

Changes and decisions made in Phase 2 that the backend must know about:

- `Memory.mekoId` (UUID or null) sits beside the display number `id`, because Meko ids are UUIDs.
- `ArmsRaceRound` only counts antibodies. The UI assigns them to families in the order each family stopped getting through. **Open point:** a live run should name the family per antibody; consider adding it before the freeze.
- The tactics listed per Arms Race round are not the sample behind `attackSuccess`, so the copy says "tactics tried" for one and "got through" for the other. Keep that distinction if the shapes change.
- Sandbox: a message that slips past the classifier but meets an antibody is still stopped; one that meets neither gets in and is written to shared memory as an infected memory. A slipped attempt does not emit `attack.blocked`. The mock exports `SANDBOX_MEMORY_ID` for the memory such an attempt writes.
- Every response carries `source` (`mock` or `live`), so mock numbers can never pass as measured ones (Plan rule 12). The UI shows a MOCK DATA badge while it reads mocks.

The interface (from `packages/contracts/src/api.ts`):

```
GET  /story              StoryResponse     full event log (mock story or a recorded live run)
GET  /agents             AgentsResponse
GET  /memories           MemoriesResponse
GET  /trace/:decisionId  TraceResponse     Trace screen
GET  /immunity           ImmunityResponse  Immunity screen
GET  /arms-race          ArmsRaceResponse  Arms Race screen
GET  /lab                LabResponse       Lab screen
GET  /metrics            MetricsResponse   Theme 2 and defence metrics
POST /sandbox            SandboxResponse   body: SandboxRequest { message }
WS   /events             AntibodyEvent stream
```

Event types: `story.beat`, `ticket.opened`, `context.searched`, `memory.written`, `memory.retrieved`, `decision.made`, `infection.spread`, `agent.health`, `decision.flagged`, `replay.completed`, `trace.completed`, `quarantine`, `promotion.requested`, `antibody.promoted`, `gate.scored`, `attack.blocked`.

The JSON Schemas in `packages/contracts/schema/` are what a Python backend should validate against (for example by generating Pydantic models from them).

---

## 7. After Phase 3: swapping mock data for the live backend

Plan.md assigns Phase 4 (backend, ML) to Ahnaf. Whoever owns it, these are the seams:

- `apps/web/src/lib/store.ts`: the story comes from `buildStory()`. Live: load `GET /story`, then append events from `WS /events`.
- `apps/web/src/lib/data.ts`: each screen hook returns a mock (`mockTrace`, `mockImmunity`, `mockArmsRace`, `mockLab`, `mockMetrics`). Live: fetch the matching endpoint behind `NEXT_PUBLIC_DATA_SOURCE=api` and parse with the zod schema.
- `apps/web/src/lib/sandbox.ts`: already posts to `POST /sandbox` when `NEXT_PUBLIC_DATA_SOURCE=api` and `NEXT_PUBLIC_API_URL` are set, with 429 handled as "too many tries".
- `MekoCall` marks show tool names and arguments. When the backend is live, make each mark show the real call it made.
- Meko gotchas from Phase 1 (Plan.md section 14): `metadata` must be a JSON string; `conversation_add_message` creates memories about 15 s later, so lineage must poll; no tool moves a memory between datapacks (quarantine copies, then deletes); free-tier limits, so never loop tests against live Meko.

---

## 8. Sound

- **On by default.** Every browser keeps a first visit silent until the first click or key, and no page can get around that. On a first visit the opening therefore plays silently until the visitor touches the page. That first touch turns the sound on (a short power-up, then the hum) and the opening keeps going. The next touch skips it.
- **When the opening has sound from its first frame:** the page asks the browser quietly at load, and sound starts at once when allowed. That is the case after a reload on a page that has been clicked, or in a browser set to allow it.
- **For recording the video:** open the site, click anywhere, then load `/?opening` again. Or start Chrome with `--autoplay-policy=no-user-gesture-required`.
- **Levels:** a glue compressor, make-up gain, a ceiling at -6 dBFS and a final `VOLUME` of 0.95. Each cue is trimmed in the `TRIM` table to its family: hand about -22 dBFS peak, data about -18, moments about -13, turning points about -8. The hum sits about 18 dB under the cues.
- **Not yet heard by ear.** Every level was measured offline, not listened to. Listen on laptop speakers and headphones, then adjust `TRIM` (per cue) or `VOLUME` (overall).
- **Adding a sound:** add a cue to `Cue` and `CUES` in `lib/sound.ts`, give it a `TRIM` and a `GAP` if it can repeat quickly, and play it with `play("name", { pan })`. Buttons can carry `data-cue="name"`.

---

## 9. Verification at handoff

Passed on the final commit: `npm run typecheck` equivalent (`tsc --noEmit`), `eslint` with zero warnings, `next build` (8 static routes), and a clean clone (`npm ci` then `npm run build`).

Checked in Chrome:

- **Sizes:** 1440x665, 1440x609, 1280x720, 1280x560, 1920x1080 and 820x1180. No clipped or off-screen text, and Meko cards stay inside the window.
- **Fresh tab, first visit:** the opening is silent until the first click, then continues with sound.
- **Arms Race:** pointing at Mutations cells and Memory chips moves nothing else. Play resumes from any round, and the end reads Final with Race again.
- **No WebGL:** with `?nogl` every screen works.
- **Frame rate:** 60 fps on the Hive.
- **Console:** no errors.

Not checked:

- Safari and Firefox.
- Reduced motion beyond the opening.
- Touch devices.
- The sounds, by ear.

---

## 10. Git

- `main` is the working branch; Ahnaf pushes Phase 2 to `ahammadshawki8/antibody`.
- Commit under your own account with plain messages that say what changed and why. No AI co-author or attribution trailer.
- Before your own handoff (Plan rule 11), the app must build and run from a clean clone using the README steps.

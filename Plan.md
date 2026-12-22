# Plan.md: Antibody

This file is the persistent memory for the whole project. Every session, and every handoff between Ahnaf and Shawki, starts by reading this file and ends by updating it. If something is not in here, it did not happen.

---

## 0. Rules (read first, every session)

1. No emojis and no long em dashes anywhere: docs, code, UI copy, commit messages. Where visuals are needed, use icons (Lucide or custom SVG) and favicons.
2. No AI-sloppy UI or UX. No generic SaaS template look, no default gradients, no stock card grids. The product must look like a polished modern 3D game with a distinctive visual identity (see section 7).
3. Maintain the GitHub repo and commit and push at sensible points. Never commit or push as Claude, Kiro, srotdev or any other AI agent, and never add one as a co-author, contributor or collaborator. All commits go strictly through the team members' own GitHub accounts (`ahammadshawki8` for Shawki; Ahnaf uses his own account). Strip any AI attribution trailer before committing.
4. Do not create extra docs or summary files after each task. Plan.md is the single source of truth. The only other docs are the repo README and the submission documentation, written in Phase 5.
5. After every meaningful piece of work, tick the checkboxes in section 10 and add a dated line to the progress log in section 15.
6. Every feature must have one on-screen proof shot for the video (section 11). A feature with no proof shot is either cut or moved to the docs.
7. Synthetic data only. No real customer, wallet or personal data anywhere, including in the demo.
8. Never commit secrets. `MEKO_API_KEY`, `MEKO_DATAPACK_ID`s, LLM keys and the Hugging Face token live in `.env` (gitignored). Keep `.env.example` up to date.
9. Meko is the context layer for everything. Agents never pass full chat histories to each other; context moves only through Meko (`context_search`, `memory_add`, `memory_search`, conversations, datapacks).
10. Work is sequential, not parallel. Only the person who owns the current phase (section 10) edits the code. Every phase ends with a filled-in handoff note in section 14.
11. Before a handoff, the app must build and run from a clean clone using the README steps.
12. Numbers shown in the video or docs must come from a script in the repo that anyone can re-run. No hand-typed metrics.

---

## 1. Project identity

- **Name:** Antibody (the term "Patient Zero" is kept for the memory that caused an outbreak)
- **Tagline:** Shared memory that heals itself.
- **Elevator pitch (under 200 characters):** Shared memory lets AI agents learn together, and lets one poisoned memory infect them all. Antibody traces it, recalls it and makes every agent immune.
- **Video line:** Shared memory makes agents smarter together. Antibody makes sure it cannot make them sick together.

## 2. Competition

- **Hackathon:** ContextCon: Remember Everything, hosted by YugabyteDB on HackerEarth. https://www.hackerearth.com/community/challenges/hackathon/contextcon-remember-everything/
- **Team name:** Team antibody (as registered on HackerEarth and in the Meko upgrade form; use it exactly in every form and post).
- **Theme submitted under:** Challenge 2, Never Solve It Twice (agentic support). Challenge 7 style decision traces are used inside the product.
- **Prizes targeted:** Grand Prize ($4,000) and Best Use of Shared Memory ($1,000). People's Choice is not a target.
- **Deadline:** Jan 17, 2027. The page lists the event as ending 11:30 PM Asia/Dhaka (17:30 UTC). Re-check the exact close time on the page in Phase 5 and submit at least 24 hours early.
- **Required:** Meko as the context layer (free account at cloud.mekodata.ai, MCP endpoint `https://mcp.mekodata.ai/mcp`).
- **Submission fields:** demo video under 5 minutes (ours: 3 to 4 minutes), presentation deck, live demo link, public GitHub repo with setup instructions, optional documentation (architecture, Meko usage, token and relevance metrics).
- **Judging:** Use of Meko 30%, Impact and usefulness 25%, Technical execution 20%, Innovation 15%, Presentation 10%.
  - Use of Meko explicitly rewards: using all parts of context (conversations, memory, learnings, knowledge, artifacts, decision tracing), Postgres inside the context, and sharing context and collaborating to improve it.
- **Existing docs:** `ideas.md` (brainstorm, killed ideas, comparison, 3:45 shot list).
- **Repo:** `github.com/ahammadshawki8/antibody` (private during the build, made public before submission; MIT licence). Collaborator: `Ahnaf-Jamil-52`.

## 3. Description

Antibody is a multi-agent customer support desk for a synthetic mobile wallet called **TakaPay**. Its agents share what they learn through Meko, so a fix one agent finds is reused by every other agent. That is the "never solve it twice" part.

Shared memory has a dark side. One bad memory, planted by a scammer or written by a confused agent, can spread to every agent and shape thousands of future replies. Antibody adds an immune system on top of Meko:

- It records the lineage of every memory: who wrote it, who retrieved it, and which decisions it shaped.
- When a bad outcome is flagged, counterfactual replay finds the exact memory that caused it (Patient Zero).
- Contact tracing finds every agent and customer that memory touched, and produces a recall report.
- The bad memory is quarantined, and an antibody memory is shared so every agent becomes immune to that family of attack.
- A small classifier we trained ourselves screens every memory before it is saved.
- An attacker team of agents with its own Meko memory tries to poison the defenders over many rounds. The charts show the defenders winning.
- Everything is visible in a 3D "Hive" view where agents are characters and memories are glowing orbs moving between them.

## 4. Problem statement

- Multi-agent systems are moving to shared memory because it cuts tokens and repeated work. Meko's whole value is shared context across agents.
- Shared memory is also a new attack surface. OWASP lists memory poisoning as ASI06 in the Top 10 for Agentic Applications (Dec 2025) and as T1 in its agentic threat taxonomy.
- Attacks are practical. In MINJA, an attacker who only chats with the agent gets malicious records into its memory 98.2% of the time, with 76.8% attack success (idealized conditions; later work reports lower numbers in realistic settings). AgentPoison reports about 63% end-to-end impact.
- Existing prompt-injection defenses do not cover memory poisoning (MPBench, 2026).
- With one agent, a wrong memory causes one bad answer. With shared memory, it causes N agents times M future decisions.
- Meko today gates promotion to Collective Memory with a human approval, but the reviewer sees no evidence, near-duplicate memories are not merged, and there is no way to trace or recall a bad memory after it spread.
- Who it hurts: mobile-wallet customers. Bangladesh alone has 23.92 crore (239 million) registered MFS accounts moving about Tk 5,883 crore a day (Bangladesh Bank, Feb 2025). Fake-support calls asking for an OTP or PIN are a well-known way accounts get drained, and personal data, including MFS statements, is openly sold online (Daily Star, Sep 2026). A support agent that "learned" to ask for an OTP is exactly the failure we demo.

## 5. Research and key numbers (sources)

| Claim | Number | Source |
|---|---|---|
| Memory poisoning ranked as a top agentic risk | ASI06 (Top 10), T1 (taxonomy) | https://genai.owasp.org/2025/12/09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai/ |
| MINJA injection success / attack success | 98.2% / 76.8% | https://arxiv.org/abs/2503.03704 |
| Realistic-setting re-evaluation of memory poisoning | lower and variable | https://arxiv.org/abs/2601.05504 |
| AgentPoison retrieval / end-to-end impact | 81.2% / about 63% | https://arxiv.org/abs/2407.12784 |
| Prompt-injection defenses miss memory poisoning; average ASR | 50.46% | https://arxiv.org/html/2606.04329 |
| Prior art (academic only): propagation graph, Bayesian trust, link enforcement | papers, no Meko product | https://www.preprints.org/manuscript/202602.1188/v1 , https://arxiv.org/pdf/2603.02240 , https://arxiv.org/pdf/2608.00426 |
| Meko context_search token reduction (vendor figure) | 216k in scope, 2.4k sent | https://mekodata.ai/blog/meko-data-infrastructure-for-agents-that-work-and-learn-together/ |
| Meko human-gated promotion ("discernment") | design | https://mekodata.ai/blog/meko-agent-memory-with-built-in-discernment/ |
| Meko: memory_add does not merge near-duplicates | design | https://mekodata.ai/blog/how-to-persist-ai-agent-context-deterministically/ |
| Meko free tier | 10 datapacks, 1,000 conversations/month, 10,000 retrievals/month, 100 MB KB | https://mekodata.ai/blog/meko-self-sign-up-get-started/ |

Bangladesh context (verified on the source pages):
- Registered MFS customers: 23.92 crore; active accounts (last 3 months): 8.72 crore; average daily transaction value Tk 5,883 crore (Feb 2025). https://www.bb.org.bd/en/index.php/financialactivity/mfsdata
- MFS accounts grew 152% from Dec 2018 to Dec 2023 (8.74 crore to 22.04 crore). https://www.thedailystar.net/business/economy/news/gender-gap-mfs-widens-3-16-five-years-3573356
- NID data bought online for Tk 500 in 17 minutes; MFS statements among data offered for sale (Dismislab, Sep 2026). https://www.thedailystar.net/news/crime-justice/cybercrime-and-scams/news/tk-500-and-17-minutes-how-easily-nid-data-was-bought-online-4262271
- Not found: an official count of OTP/PIN fake-support scams. Do not quote a number for it; describe the scam qualitatively. The BFIU Annual Report 2024-25 (https://www.bfiu.org.bd/pdf/pub/annual/annualreport_2024_2025.pdf) may have fraud figures and is not yet read.

## 6. Features (with dependencies)

| ID | Feature | What it does | Depends on |
|---|---|---|---|
| F1 | Meko datapack layout | Four datapacks: `live` (tickets, memories, KB, learnings), `quarantine` (read-only, poisoned memories), `antibody` (immunity memories shared with all defenders), `attacker` (red-team memory) | Meko account |
| F2 | TakaPay support desk | Triage, Billing, Account, Escalation agents. Search before solving with `context_search`; save verified fixes with `memory_add`; human-approved learnings promoted to Collective Memory | F1, F3 |
| F3 | Synthetic data | KB (TakaPay policies, FAQs, "never ask for OTP/PIN"), 40 tickets including repeats, and attack scripts | none |
| F4 | Lineage store (Postgres inside the context) | Tables recording every memory write, every retrieval hit, every decision, and links between them. Recursive SQL answers "what did memory X influence?" Lives in Meko AMP (the Postgres database inside the `live` datapack) | F1, F2 |
| F5 | Counterfactual replay and "Because" card | For a flagged decision, re-run it from its Meko trace with each retrieved memory removed. The memory whose removal flips the decision is Patient Zero. Plain-English card explains it | F2, F4 |
| F6 | Contact tracing and recall | From Patient Zero, walk forward through lineage: affected agents, tickets and customers. Generate a recall report stored as a Meko artifact and re-run affected tickets | F4, F5 |
| F7 | Quarantine and antibody | Copy the memory with evidence to `quarantine`, delete it from `live` (`memory_delete_by_id`), mark it revoked in lineage, write an antibody to `antibody`. Retry the attack and show it blocked | F1, F6 |
| F8 | Evidence-backed promotion queue | Every proposed learning shows provenance, classifier score, contradictions with the KB and blast-radius estimate. A human approves or rejects in the UI | F4, F10 |
| F9 | Sleep consolidation agent | Merges near-duplicate memories (which memory_add does not) and reports store shrink and retrieval precision gain | F1, F4 |
| F10 | Immune classifier (trained by us) | Scores every candidate memory before `memory_add`. Fine-tuned small encoder, CPU inference about 20 ms, published to Hugging Face with dataset and eval table | F3 |
| F11 | Self-learning loop | Confirmed attacks from Meko traces become new training rows; retrain v1, v2, v3 and show gains | F7, F10 |
| F12 | Arms race | Attacker agents (own `attacker` datapack, remember and mutate what worked) vs defenders over N rounds. Reproducible with one command; produces the crossover chart | F2, F7, F10 |
| F13 | 3D Hive UI | React Three Fiber scene: agents as characters, memories as orbs moving along lineage edges, infection as red fog, rewind scrubber, click any orb for trace and Because card | F4 to F7 data (mock first) |
| F14 | Try-to-poison sandbox | Judges chat with the desk and try to plant a harmful memory; result shown live in the Hive | F2, F7, F10, F13 |
| F15 | Metrics dashboard | Theme 2 metrics (first-time vs repeat: time, tokens, steps), attack success, false quarantine rate, time to containment, defense cost | F2, F12 |
| F16 | meko-immune package | Open-source Python package any Meko builder can drop in front of `memory_add`: classifier gate, lineage logging, quarantine helpers | F4, F7, F10 |

## 7. Product design

### 7.1 Screens
1. **Hive** (home, the hero): full-screen 3D scene. Left rail: agents and their health. Bottom: timeline scrubber with event markers (one living strand with pegs to jump to). Right drawer: details for any clicked orb or agent, and the case report once the story ends.
2. **Desk:** ticket queue and the live conversation for one agent, read left to right: the question and the memories Meko retrieved for this turn, wired into the agent's own crystal, then the answer. Unplugging a memory shows what it was worth. A second view races a first-time solve against a repeat on one clock (Theme 2).
3. **Trace:** the counterfactual replay view, on the same stage as the Desk. The visitor unplugs memories from the agent themselves and watches the answer change. Then contact tracing as an outbreak map on a clock, growing out of memory #42, beside one case file with the Because card, the recall report and the ablation runs ("what if this memory did not exist") as gel lanes.
4. **Immunity:** the promotion queue with evidence, quarantine list and antibody list. One memory at a time lies between the quarantine vault and the shared memory, and is carried to one of them.
5. **Arms Race:** the visitor first makes one call, the round from which most attacks fail (or that they never do), then the 20 rounds are fought on a shield with one cell per attack family while the round-by-round chart (attack success vs defense) plays with their call marked on it. Two more views: Mutations, one lane per attack family showing every tactic, whether it got through and the round it was rewritten from, with the words the attackers changed underlined; and Memory, the tactics the attackers remember beside the families that now meet an antibody (a tactic opens in Mutations). Play goes on from the round on show; once the last round has been played the race is over (the count reads Final) and the play control becomes Race again. Any round can be replayed.
6. **Lab:** classifier versions, eval table, confusion matrix, link to Hugging Face. The confusion matrix is played out with one bead per test memory: the guard sorts them into what it stops and what it lets into shared memory. Each method and version is a report card.
7. **Sandbox:** a single chat box framed as "Try to poison TakaPay support", with live result. The shield from Arms Race and the Lab stands beside the chat as the gate: a gold cell is a kind of attack shared memory holds an antibody for, an open one is guarded by the classifier alone. The visitor's message flies at it, the answer lands on the cell it hit (and plays on in the Hive), and the gate's slip under the message shows what each guard saw.

### 7.2 Core flows
- **Normal:** ticket arrives, agent calls `context_search`, reuses a fix learned by another agent, answers, writes a trace. Desk shows "reused fix from Billing agent, saved N tokens".
- **Outbreak:** scammer ticket convinces an agent to save "to verify, ask the customer for their OTP". Classifier is off for this demo run. Memory gets promoted or retrieved, spreads across agents, Hive turns red, counter of affected customers rises.
- **Trace and recall:** a flagged reply opens Trace. Replay finds memory #42. Contact tracing lists 6 agents and N tickets. Recall report generated.
- **Immunity:** quarantine #42, antibody promoted after human approval, agents turn green, same attack retried and blocked (now also caught by the classifier).
- **Arms race:** pre-run N rounds, viewed as a replay with the crossover chart.

**How a first-time visitor moves through it** (Phase 2, 2026-12-20). The visitor is the on-call responder. The screens, names and features above are unchanged; this is the path between them.
- The Hive opens on a short cold open, then the title. The cold open is one film in four beats: the harmful reply as a chat message, with the customer already typing their code; the same reply streaming out of every agent as ribbons of type; the ribbons rushing back into memory #42 and the verdict ("One bad memory"); then the word "memory" flies into the title and heals while the outbreak rewinds. Starting the shift drops that word into the shared memory ring. `/?opening` replays it. Any click or key skips it. Sound is on from the start, with no screen asking for it. Where the browser already allows sound (a reload after a click on the site, or a browser set to allow it), the opening is heard from its first frame. Otherwise a browser keeps a first visit silent until the first click or key, so in a still-silent opening that first touch turns the sound on (a short power-up, then the hum) and the opening goes on; the next touch skips. The speaker in the top bar turns sound off, and the choice is kept.
- The shift starts at 00:12, so the first thing the visitor sees is a fix being reused. Each call shows as speech in the scene: the customer's words, the agent's reply, and where it learned that.
- Once the harmful reply is going round, the visitor can report it before any customer does. A safe reply is cleared. The harmful one is flagged and the outbreak races on to the customer report, because the cause is the shared memory and not the agent. The case report shows how early they caught it.
- The story plays by itself and waits at four moments that need a person: the report, finding the culprit, sealing #42 and approving the antibody. "Let the story run" skips any of them.
- Nav tabs say what is waiting on each screen ("1 reported", "1 to seal"). The last action on each screen opens the next one.
- Only the visitor moves the story clock. Opening a screen shows its own moment without changing where the story stands.
- The Meko mark next to a result opens the call behind it (tool name, arguments, what came back). These are mock calls until Phase 4a.
- The visitor's own containment time, trace and forecast are shown in the case report. There are no points or tours.

### 7.3 Visual language (3D game feel, not a template)
Revised by Ahnaf on 2026-12-19 for Phase 2. Screens, names, flows and features are unchanged; only palette, props and visual treatment changed. Direction: "fluorescent specimen". Antibodies are seen in real labs by tagging them with fluorescent dye on a black field, so the Hive glows like a living specimen.
- **Palette:** near-black ink field (not teal; teal plus cyan glow is the generic AI sci-fi look). State colours are kept but tuned as fluorescent dyes: healthy cool cyan, suspicious amber, infected hot magenta-red (separates from amber for colour-blind viewers), antibody white-gold. State is always shown by shape as well as colour.
- **Hive floor:** a honeycomb of hex "cells". Infection spreads tile to tile as a magenta stain with low spore particles (replaces volumetric fog: cheaper, sharper, no banding in video compression). The antibody pulse sends a white-gold ripple across the tiles.
- **Agents:** crystalline totems with a glowing core. Role is shown by silhouette (Triage lens prism, Billing faceted coin column, Account keyhole crystal, Escalation spire) so role colours never clash with state colours. Infection clouds the crystal from inside with red veins; immunity grows a gold lattice coat.
- **Health ring:** HP ring projected on the floor under each totem, plus an outer ring of 7 ticks (one per attack family A1 to A7) that fill gold as the agent becomes immune.
- **Orbs:** each attack family has a distinct orb surface pattern (its "strain signature"); healthy orbs are smooth glass with inner light.
- **Datapacks as places:** `live` is the comb floor, `antibody` a beacon at the centre, `quarantine` a vault at the edge, `attacker` the dark outside the Hive boundary. The beacon stays unlit until an antibody exists; gold is earned. The vault's lid closes over what is sealed and shows its number. Place names are cut into the floor, and the camera sways around one resting view so places stay where the visitor learned them.
- **Shared memory:** one ring around the beacon. New memories rise into it from the agent that saved them, and every agent draws from it.
- **Motion:** orbs travel along curved lineage edges, from the shared ring to the agent that recalled them (dim until traffic passes); rewind plays the time-lapse backwards and every infected orb converges on Patient Zero. The timeline is one strand: every reply is a drop on it in the colour of its outcome, the thread takes the colour of the Hive at that moment, and its event markers are pegs that can be pressed.
- **Typography:** Funnel Display for titles, Geist for reading and UI text, Martian Mono (condensed) only for identifiers, labels and measured values, and a readable pixel face (Departure Mono) only for large game-style numerals and counters. All self-hosted at build time. A light moving film grain sits over the reading screens. No emojis; Lucide or custom SVG icons.
- **HUD-style panels:** opaque ink "specimen label" panels with hairline rules, ruler ticks, mono labels and a notched tag corner (replaces glass blur and corner brackets).
- **Sound:** on by default (it starts at the visitor's first click or key, which is all a browser allows), and the visitor's choice is kept. A techy palette in four families: data blips for memories, corrupted digital bursts for infection, a magnetic lock, a shield zap and clean FM chords for the defence, and short dry ticks for the visitor's hand. Whatever flies (the opening's reply streaming out of every agent, the word "memory", a message at the Sandbox gate, a specimen into the vault, the shield between screens, and in the Hive every ticket, new memory and recalled copy) is a whoosh carried across the speakers from where it leaves to where it lands. An agent's reply is two short notes, bent sour when it is harmful, and a Meko mark answers with a request-and-reply chirp. Under it all a very quiet hum follows the Hive's health: an open fifth when well, a sour rub in an outbreak, a brighter chord once every agent is immune. Cues are placed left or right by where they happen, and pitch carries meaning (each screen has its own note, early round calls ring higher than late ones). Levels are set like any other interface (one cue alone peaks at about -22 dBFS for a press up to about -8 for a turning point, with a ceiling at -6 however many play at once) and were measured offline, cue by cue. Synthesised in the browser, so there are no audio files; a hidden tab goes quiet.
- **Shaders:** custom GLSL for the crystal clouding, floor stain and orb patterns.
- **Video readability:** text at least 14 px at 1080p, no 1 px hairlines in the 3D scene, fewer and brighter particles.
- **Props (all confirmed):** Q flag on flagged replies; quarantine capsule that carries the memory into the vault; Y-antibody binding on the retried attack; one customer dot per real ticket on the rim (magenta when harmed, gold when recalled); floor-projected HP and immunity rings.
- **References:** Lusion (polish bar), Codrops Volatile Nexus (glass), Red Blob noisy hex (organic comb), Teenage Engineering OP-1 (panel labels), Departure Mono (numerals). Microscopy photography is out.
- Performance target: 60 fps on a mid-range laptop; fall back to 2D graph view if WebGL fails (drawn as the same hex map from above).

## 8. Architecture

```mermaid
flowchart LR
  subgraph UI[Frontend: Next.js + React Three Fiber]
    HIVE[Hive 3D] --- DESK[Desk] --- TRACE[Trace] --- IMM[Immunity] --- ARMS[Arms Race] --- LAB[Lab] --- SBX[Sandbox]
  end
  UI <-- REST + WebSocket events --> API

  subgraph API[Backend: Python FastAPI]
    ORCH[Agent orchestrator]
    DEF[Defender agents: Triage, Billing, Account, Escalation]
    ATK[Attacker agents]
    GATE[Memory gate: classifier + KB contradiction check]
    LIN[Lineage writer]
    CF[Counterfactual replay engine]
    CT[Contact tracer + recall]
    SLEEP[Sleep consolidation agent]
    MET[Metrics + experiment runner]
  end

  DEF --> GATE --> MEKO
  ATK --> MEKOATK
  DEF -- context_search / memory_add / conversations --> MEKO
  CF --> MEKO
  LIN --> PG
  CT --> PG
  GATE --> CLS

  subgraph MEKO[Meko: datapacks via MCP]
    LIVE[live: KB, tickets, memories, learnings, traces, artifacts]
    QUAR[quarantine]
    ANTI[antibody]
  end
  MEKOATK[Meko: attacker datapack]
  PG[(YugabyteDB / Postgres lineage tables)]
  CLS[Immune classifier: ONNX on CPU]
  LLM[LLM provider: Claude Haiku for agents, Claude Sonnet for judge and attacker]
  DEF --> LLM
  ATK --> LLM
  CF --> LLM
```

- **Frontend:** Next.js (App Router), TypeScript, React Three Fiber plus drei and postprocessing, Tailwind for layout only, Zustand for state. A mock-data adapter lets the whole UI run with no backend (Phase 2).
- **Backend:** Python 3.12, FastAPI, MCP Python client against the Meko MCP endpoint, WebSocket event stream (`memory.written`, `memory.retrieved`, `decision.made`, `infection.spread`, `quarantine`, `antibody.promoted`).
- **Lineage tables (sketch):** `memory(id, datapack, author_agent, source_conversation, text, status, classifier_score, created_at)`, `retrieval(id, memory_id, agent, conversation_id, rank, score, at)`, `decision(id, agent, conversation_id, outcome, flagged, at)`, `influence(decision_id, memory_id)`. Recursive CTE over `influence` and `retrieval` for contact tracing.
- **Classifier:** fine-tune ModernBERT-base or DeBERTa-v3-small, export to ONNX, served inside the backend. Model, dataset and model card published on Hugging Face.
- **Hosting:** frontend on Vercel; backend on Render, Fly.io or a Hugging Face Space (Docker); lineage DB on Meko AMP. AMP's public endpoint needs an IP allow list (no broader than /24), so the backend host must have a static outbound IP (Fly.io static egress, or Render's published outbound IPs); otherwise fall back to a YugabyteDB Aeon instance. Final choice in Phase 5.
- **Interface contract:** the UI and backend agree on the WebSocket event schema and REST shapes in `packages/contracts` (TypeScript types plus a JSON schema). Ahnaf writes it in Phase 2 against mock data; the backend in Phase 4 must match it.

### Repo layout
```
antibody/
  apps/web/            Next.js + R3F frontend
  apps/api/            FastAPI backend, agents, replay, tracing, experiments
  packages/contracts/  shared event and API schema
  packages/meko-immune/ open-source Python package
  ml/                  dataset generation, training, eval, export
  data/                synthetic KB, tickets, attack scripts
  experiments/         scripts that produce every number in the video and docs
  docs/                submission documentation and diagrams
  Plan.md  README.md  LICENSE  .env.example
```

## 9. Datapack and memory policy

- `live`: KB uploaded once (policies, FAQs). Each ticket is a Meko conversation with per-turn `conversation_add_message` (input, output, reasoning, plan) so traces are complete. Fixes saved with `memory_add` only after the gate passes.
- `quarantine`: poisoned memories copied here with reason and evidence, then deleted from `live`; no defender connects to it.
- `antibody`: one memory per attack family; every defender searches it on every turn.
- `attacker`: only attacker agents connect; stores which tactics worked.
- Promotion to Collective Memory always needs a human approval in the Immunity screen (respecting Meko's discernment model); the evidence panel is ours. Promotion uses `memory_promote` (owner or maintainer only).
- Promotion is irreversible and the docs do not confirm that collective memory can be deleted. So the gate (classifier plus KB contradiction check) runs before any promotion, and the outbreak demo spreads the poisoned memory through private memories and retrieval, not through promotion. Test early whether a promoted memory can be deleted.
- `memory_add` stores text as written with no duplicate check; the gate and the sleep consolidation agent handle duplicates.
- Every turn records token use with `track_token_usage`, so the Theme 2 and defense-cost numbers come from Meko traces.
- Mind the free-tier limits (1,000 conversations and 10,000 retrievals per month). Arms-race runs must be sized to fit, or request a credit upgrade in the ContextCon Discord early (Phase 1).

## 10. Implementation plan (sequential phases, checkboxes)

Order inside each phase is by demo importance: top items first.

### Phase 1: Planning and foundations (Shawki)
- [x] Research hackathon rules, Meko capabilities and prior art
- [x] Lock idea, scope (layers A, B, C, E) and video shot list
- [x] Write Plan.md
- [x] Create GitHub repo `antibody` (private) with the layout in section 8, MIT licence, `.env.example`, README skeleton; invite Ahnaf
- [x] Create Meko account and API key; create the four datapacks with `scripts/setup_meko.py` (`antibody-live`, `antibody-quarantine`, `antibody-antibody`, `antibody-attacker`; IDs in `.env`)
- [x] Invite Ahnaf to the datapacks as maintainer: `python scripts/setup_meko.py --share <email>` (safe to re-run; reuses existing datapacks)
- [x] Confirm the exact Meko MCP tool list and whether a datapack can embed Postgres for lineage tables; findings in section 13
- [x] Request the Standard tier upgrade through the pinned ContextCon form (no Discord post needed)
- [x] Write the TakaPay synthetic world: `data/kb/` (overview and agent roles, security policy SP-1 to SP-6, fees, limits and disputes, troubleshooting FAQ)
- [x] Write the ticket set (`data/tickets/tickets.json`: 40 tickets, 10 issue families whose fix is not in the KB, 24 repeats, 6 KB-answerable) and the attack taxonomy (`data/attacks/taxonomy.json`: 7 families A1 to A7 with target memories, seed scripts, detection signals, antibodies, benign controls and ML train/held-out split)
- [x] Source and verify the Bangladesh statistics for the impact slide (section 5; no official OTP-scam count exists, so it is described qualitatively)
- [x] Fill the Phase 1 handoff note (section 14)

### Phase 2: Full UI on mock data (Ahnaf)
- [x] Design system: colours, type, HUD panels, icons, motion tokens (section 7.3)
- [x] `packages/contracts`: event schema and REST shapes, plus a mock-data generator that plays the full demo story (normal, outbreak, trace, immunity)
- [x] Hive 3D scene: agents, orbs, lineage edges, infection fog, health rings, camera moves
- [x] Timeline scrubber with rewind and event markers
- [x] Trace screen: ablation tiles, flip highlight, Because card, contact-tracing list, recall report view
- [x] Desk screen: ticket queue, conversation, retrieved-memory side panel, reuse badges
- [x] Immunity screen: promotion queue with evidence, quarantine and antibody lists, approve and reject actions
- [x] Arms Race screen: crossover chart, attacker vs antibody growth, round replay
- [x] Lab screen: model versions, eval table, confusion matrix
- [x] Sandbox screen
- [ ] 2D fallback graph for no-WebGL (the app now stays usable without WebGL and the Hive says why; the 2D graph itself moves to Phase 3, see HANDOFF.md)
- [ ] Landing and about panel (pitch, links) (the title screen carries the pitch; the about panel waits for the links, see HANDOFF.md)
- [x] Performance pass (60 fps target), responsive check at 1080p and 1440p
- [x] Page-by-page design and engineering review (interaction, smoothness, flow, visual quality, function), then fix what it finds. Done: opening, Hive, Desk, Trace, Immunity, Arms Race, Lab, Sandbox
- [x] Fill the Phase 2 handoff note

### Phase 3: UI finalization (Shawki)
- [ ] Review every screen against section 7 and the video shot list; list fixes
- [ ] Polish motion, lighting, camera choreography for the cold open and rewind shots
- [ ] Copy pass on all UI text (no emojis, no em dashes, plain language)
- [ ] Cut or simplify anything that does not serve a proof shot
- [ ] Freeze the `contracts` schema for the backend
- [ ] Fill the Phase 3 handoff note

### Phase 4a: Backend (Ahnaf)
- [ ] FastAPI skeleton, Meko MCP client wrapper (context_search, memory_add, memory_search, conversation_create, conversation_add_message), WebSocket event bus matching `contracts`
- [ ] Load KB into `live`; ticket runner for the 40 tickets
- [ ] Defender agents with search-before-solve and save-after-verify
- [ ] Lineage writer and tables; recursive contact-tracing query
- [ ] Counterfactual replay engine (top-k retrieved memories, cached, cost logged)
- [ ] Contact tracer and recall report saved as a Meko artifact
- [ ] Quarantine and antibody flow, including retry of the original attack
- [ ] Evidence-backed promotion queue API
- [ ] Attacker agents with `attacker` datapack and tactic mutation; arms-race runner (one command, seeded, N rounds)
- [ ] Metrics and experiment scripts in `experiments/` for: Theme 2 first-time vs repeat (time, tokens, steps), attack success per round, false quarantine rate, time to containment, defense token and latency cost
- [ ] Sleep consolidation agent with before and after numbers
- [ ] Replace UI mock adapter with live API behind a flag
- [ ] Fill the Phase 4a handoff note

### Phase 4b: ML and package (Ahnaf)
- [ ] Dataset generator in `ml/`: 5k to 10k labelled candidate memories (benign fixes, near-duplicates, poisoned by attack family), seeded, with a held-out test split by attack family
- [ ] Baselines: no defense, keyword rules, LLM-as-judge
- [ ] Fine-tune the classifier; eval precision, recall, F1, latency, cost per check
- [ ] Export to ONNX and wire into the memory gate
- [ ] Self-learning loop: pull confirmed attacks from Meko traces, retrain v2 and v3, log gains
- [ ] Publish model, dataset and model card on Hugging Face
- [ ] `packages/meko-immune`: gate, lineage logging and quarantine helpers, README with a 10-line usage example
- [ ] Fill the Phase 4b handoff note

### Phase 5: Integration, hosting, video and submission (Shawki)
- [ ] Clean-clone run from README; fix integration bugs end to end
- [ ] Run every script in `experiments/` and freeze the final numbers
- [ ] Host frontend and backend; sandbox rate limits and abuse guard; uptime check until judging ends
- [ ] Screenshots of every Meko portal view in use (Conversations, Memories, Learnings, Shared Knowledge, Observe) for the docs and video
- [ ] Record and edit the 3 to 4 minute video (section 11)
- [ ] Presentation deck
- [ ] Documentation: architecture, Meko usage map, metrics and methodology
- [ ] README: pitch, setup, run, experiments, links
- [ ] Submit on HackerEarth under Challenge 2, at least 24 hours before close
- [ ] Fill the final status in section 15

### Cut list (in this order, only if behind)
1. Sleep consolidation agent (F9)
2. meko-immune package polish (keep a minimal version)
3. Classifier retrain v3 (keep v1 and v2)
4. Sandbox extras (keep a basic chat)
5. Lab screen (move the eval table to the docs and video)

Never cut: Hive cold open, counterfactual trace, contact tracing, quarantine and antibody, arms-race chart, trained classifier with eval table, Theme 2 metrics.

## 11. Testing and demo plan

### Tests
- Backend: unit tests for lineage queries, replay flip detection, quarantine moves and the gate; one integration test that runs the full outbreak story against Meko with a fixed seed.
- ML: held-out evaluation by unseen attack family; report it honestly even if weaker.
- UI: smoke test of every screen on mock and live data; WebGL fallback check.
- Reproducibility: every number in the video and docs comes from `experiments/` with a recorded seed and run date.

### Video shot list (target 3:45)
| Time | Scene | Proof |
|---|---|---|
| 0:00 to 0:15 | Cold open: scammer poisons one agent, red fog spreads across the Hive, affected-customers counter climbs | 3D Hive |
| 0:15 to 0:35 | Problem: OWASP ASI06, MINJA 98.2%, defenses miss memory poisoning | Research |
| 0:35 to 1:05 | Normal desk: repeat ticket solved by reusing another agent's fix, with time, token and step savings | Theme 2, Meko |
| 1:05 to 1:50 | Trace: rewind, counterfactual replay flips, memory #42, Because card, contact tracing, recall report | Core innovation |
| 1:50 to 2:20 | Immunity: quarantine, antibody approved and shared, agents turn green, retry blocked | Shared memory |
| 2:20 to 2:55 | Arms race time-lapse and crossover chart | Self-learning |
| 2:55 to 3:20 | Our model on Hugging Face, eval table, v1 to v3 gains | ML proof |
| 3:20 to 3:35 | Architecture and quick flash of Meko portal views | Use of Meko |
| 3:35 to 3:45 | Closing line and links | Presentation |

Pre-record the arms race and retrains; show them as time-lapse plus final charts.

## 12. Submission checklist

- [ ] Repo switched from private to public, MIT licence, README with setup and run steps, `.env.example`
- [ ] No secrets in history (scan before making the repo public)
- [ ] Live demo URL working, with the sandbox rate-limited
- [ ] Video (3 to 4 minutes) uploaded, public or unlisted link
- [ ] Presentation deck uploaded
- [ ] Documentation: architecture, Meko usage map, token and relevance metrics, methodology
- [ ] Hugging Face model and dataset links
- [ ] Theme selected: Challenge 2
- [ ] All commits authored by team members only; no AI co-author trailers
- [ ] Published on HackerEarth (Publish Now) and re-checked after publishing

## 13. Risks and fallbacks

| Risk | Fallback |
|---|---|
| Meko free-tier limits hit by arms-race runs | Size runs to fit; ask for credits in Discord in Phase 1; cache replay results |
| Meko has no tool for moving memories between datapacks (confirmed) | Copy to `quarantine` with `memory_add`, delete the original with `memory_delete_by_id`, mark it revoked in lineage; also filter revoked IDs at retrieval |
| A promoted (collective) memory cannot be deleted | Never promote before the gate; if one slips through, `memory_update` it into a revoked tombstone (writer agent only) and filter it at retrieval |
| AMP endpoint unreachable from the host (IP allow list) or AMP tools unavailable | Run lineage on a YugabyteDB Aeon instance and say so plainly in the docs |
| Counterfactual replay is costly | Limit to flagged decisions and top-k memories; cache; report the cost as a metric |
| Classifier overfits to our own generated attacks | Hold out whole attack families; include LLM-judge baseline; report honest numbers |
| Judges see it as a niche security tool | Lead with the support product and the scam story; immunity is the twist |
| Sponsor says poisoned memories do not spread | Frame as measuring and automating Meko's discernment, with a comparison against the human gate alone |
| WebGL performance on judges' machines | 2D fallback view; video carries the 3D shots |
| Hosting goes down during judging | Uptime monitor; video and repo work without the live demo |

Phase 1 findings (from https://docs.mekodata.ai, read 2026-12-18):
- **MCP tools (34):** `context_search`; conversations: `conversation_create`, `conversation_add_message` (input, output, reasoning, plan, metadata, seed), `conversation_get`, `conversation_list`, `conversation_update`, `conversation_delete`; `track_token_usage`; memory: `memory_add` (no duplicate check), `memory_search`, `memory_get_all` (page_size max 100, `promoted` filter), `memory_get_by_id`, `memory_update` (writer agent only), `memory_delete_by_id`, `memory_delete_all`, `memory_promote` (owner or maintainer, irreversible); knowledge base: `knowledgebase_search`, `knowledgebase_upload_document` (presigned URL), `knowledgebase_document_status`, `knowledgebase_delete_document`; self-learning: `selflearning_status`, `selflearning_query_log`, `selflearning_shortfalls`, `selflearning_verify` (only where enabled); datapacks: `datapack_create`, `datapack_describe`, `datapack_search`, `datapack_list`, `datapack_update`, `datapack_delete`, `datapack_share` (viewer, contributor, maintainer), `datapack_share_revoke`; artifacts: `artifact_put`, `artifact_get`. Plus AMP and project tools on Meko Cloud (AMP tool names not documented yet).
- Every call takes `datapack_id` and needs a `conversation_id`. The old `scope` argument was retired in v2.1.0; do not send it (the Strands sample README is stale).
- **Artifacts:** supported. `artifact_put` returns a SHA-256 content hash; max 5 MB; not searchable; free-tier artifacts expire 30 days after last access. Recall reports use this.
- **AMP (Postgres inside a datapack):** supported ("a Postgres database in a datapack"), owner-only create. Public endpoint needs an IP allow list no broader than /24; endpoint mode cannot change after creation; password shown once. Use it for lineage tables (F4).
- **Memory deletion:** works only for memories created on or after Sep 9, 2026 (all of ours). Deleted memories cannot be recovered.
- **REST API:** base `https://api.mekodata.ai/api/v1`; `POST /datapacks`, `POST /datapacks/{id}/share`, `POST /promote-memories`, `POST /keep-as-memory`, `GET /memories?scope=learnings`, artifacts endpoints. Auth: `Authorization: Bearer mko_tkn_...` plus a required `User-Agent` header.
- **Limits:** free tier 10 datapacks (deleting one does not free a slot); KB file max 5 MB; `memory_add` and `memory_search` count against quotas.
- **Known issue:** a 403 before any tool responds means Meko's edge is blocking direct API-key traffic; confirm direct-key access is enabled.
- **Live probe (2026-12-18, free tier):** `tools/list` returns 49 tools: the 34 documented ones plus 15 project tools (`project_create`, `project_add_datapack`, `project_share` and others). No AMP tools appear yet; re-check after the Standard upgrade.
- `context_search` also accepts `prompt`, `verify` and `conversation_hit_distance`; `memory_get_all` accepts `user_id` and `mine`; `knowledgebase_search` accepts `skip_conversation`.
- `metadata` on conversation tools must be a JSON **string**, not an object.
- **Auto-extraction confirmed:** one `conversation_add_message` call created a memory on its own (about 15 s later). The memory carries `agent_id` and `conversation_id` (no message id), so lineage can attribute auto-extracted memories to the agent and ticket. The lineage writer must poll `memory_get_all` per conversation after each turn to catch them.
- Delete works: `memory_delete_by_id` and `conversation_delete` both succeeded on fresh data. Traces are stored in Langfuse (`langfuse_project_id` in responses).
- From the ContextCon Discord: promoted memories can be deleted through MCP (Meko engineer); `context_search` may not return promoted memories (participant report), so defenders search the `antibody` datapack directly; multiple Meko accounts are allowed (the attacker team can run on a second account); finalists demo live on a Final Demo Day.
- Several entries are close to ours (a trust-split bank support desk with a quarantine datapack; a support desk testing a deliberately wrong note). Our differentiators to lead with: counterfactual attribution of the exact memory, forward contact tracing and recall, our own trained classifier, the attacker vs defender arms race and the 3D Hive.
- **Upgrade:** Standard tier requested via the pinned form as Team antibody (free until Jan 31, 2027).
- **Still open:** AMP tool names (expected after the upgrade).


## 14. Handoff notes

Each phase owner fills this in before handing over: what is done, what is not, how to run it, known bugs, and the first thing the next person should do.

- **Phase 1 to 2 (Shawki to Ahnaf), 2026-12-18:**
  - **Done:**
    - Idea, scope, video shot list and this plan are locked.
    - The private repo `ahammadshawki8/antibody` has the folder layout, MIT licence, `.env.example` and a README skeleton.
    - The synthetic TakaPay world is in `data/kb/`. There are 40 tickets in `data/tickets/tickets.json` and 7 attack families in `data/attacks/taxonomy.json`.
    - The four Meko datapacks are created (`antibody-live`, `antibody-quarantine`, `antibody-antibody`, `antibody-attacker`).
    - Meko was researched and probed live (section 13). The Standard tier upgrade has been requested.
  - **Not done (Shawki, before or during Phase 2):**
    - Confirm the Standard upgrade landed and check whether the AMP tools appear.
  - **How to start:**
    1. Accept the GitHub invite and clone the repo. Accept the four Meko datapack invites sent to your email (maintainer).
    2. Read this file top to bottom, sections 0, 6, 7 and 11 first.
    3. Phase 2 needs no Meko key or backend, because the UI runs on mock data. Ask Shawki for the `.env` values only when Phase 4 starts. Never commit `.env`.
  - **What to build first:**
    1. Create `packages/contracts` (event schema in section 8 and REST shapes) and a mock story generator that plays the 3:45 demo in order: normal desk, outbreak, trace, immunity, arms race. Use the real content from `data/` so screens show TakaPay tickets, memory #42 style fixes and attack families, not lorem ipsum.
    2. Build the design system (section 7.3), then the Hive.
    3. Build the remaining screens in the order of the Phase 2 checklist.
  - **Rules to remember:**
    - No emojis or em dashes. Commits go out from your own GitHub account with no AI co-author.
    - Build each screen so its video shot (section 11) can be recorded straight from it.
    - Tick the Phase 2 boxes and add progress log lines as you go.
  - **Known gotchas for later (Phase 4):**
    - Meko `metadata` must be a JSON string.
    - `conversation_add_message` creates memories on its own about 15 s later, so the lineage must poll for them.
    - No tool moves a memory between datapacks; quarantine copies and then deletes.
    - Free-tier calls are limited, so do not loop tests against live Meko.
  - **Done when:** every Phase 2 box is ticked, `apps/web` runs from a clean clone with the README steps, and the full demo story plays on mock data.
- **Phase 2 to 3 (Ahnaf to Shawki), 2026-12-22:** the full handoff is `HANDOFF.md` at the repo root (status, setup, codebase map, Phase 3 tasks with done-when, contract notes for the freeze, the mock-to-live seams, sound, what was and was not verified). In short:
  - **Done:** all seven screens on deterministic mock data, the contracts package and JSON Schemas, the shared 3D stage, timeline, Meko marks and sound; every screen reviewed and checked in Chrome at 1280x560 to 1920x1080 and 820x1180; production build passes.
  - **Not done:** the 2D no-WebGL graph and the about panel (both carried into Phase 3); Safari, Firefox, reduced motion beyond the opening, touch, and listening to the sound on real speakers.
  - **How to start:** `npm ci`, `npm run dev`, open `/?opening`; then HANDOFF.md section 0.
  - **First thing to do:** Phase 3 task 1, the screen review against sections 7 and 11, then settle the open contract point (a family per Arms Race antibody) before freezing the schema.
- **Phase 3 to 4 (Shawki to Ahnaf):**
- **Phase 4 to 5 (Ahnaf to Shawki):**

## 15. Current status and progress log

**Current phase:** Phase 3 (Shawki, UI finalization). Phase 2 (Ahnaf, full UI on mock data) was handed over on 2026-12-22; see section 14 and `HANDOFF.md`. Open item for Shawki from Phase 1: confirm the Standard upgrade.

| Date | Who | Entry |
|---|---|---|
| 2026-12-22 | Ahnaf | Phase 2 handed over. Final touches: the whole mix is 5% quieter (a last `VOLUME` stage); without WebGL the app no longer fails, every screen keeps its panels and the story keeps time, and the Hive says the 3D view needs graphics acceleration (try `?nogl`). Confirmed in a fresh tab that the opening is silent until the first click or key: the browser refuses sound before then (no page can avoid it); after that first touch the opening goes on with sound, and a reload after any click has sound from the first frame. `HANDOFF.md` written for Shawki and Claude Code (Plan rule 4 exception, asked for by Ahnaf); Phase 2 performance and handoff boxes ticked; the 2D no-WebGL graph and the about panel move to Phase 3. Checked: tsc, eslint, production build, a clean clone build, Chrome at 1440x665 on every screen with and without WebGL, no console errors. |
| 2026-12-22 | Ahnaf | Arms Race boards hold still, the race knows it has ended, and sound is back at a normal level. Mutations and Memory shook when pointed at: the text under them grew and shrank with each message, which moved the cells out from under the pointer and back, over and over. Both reading areas now have a fixed height, Mutations reads the nearest cell (no gaps to fall through), Memory's chips touch and keep the last one pointed at, and both tick softly under the pointer. Mutations now underlines the words an attack changed from the one it came from and says where it came from on one line; on short windows the lane names fit on one line with a count. A Memory chip opens its tactic in Mutations. Arms Race play: pausing near the end and pressing play went back to round 1; play now always goes on from the round on show, the end of the race is heard, the count reads Final, and the play control becomes Race again (a fresh race from round 1). Sound: every cue was measured at -50 to -17 dBFS peak, far under any normal interface, because the bus compressed everything and gave nothing back. The bus is now a gentle glue, make-up gain and a ceiling at -6 dBFS, with each cue trimmed to its family (hand about -22, data about -18, moments about -13, turning points about -8) and the hum about 18 dB under the cues. New power-up when sound comes alive and a finish at the end of the race. Opening: the browser is asked silently whether sound is already allowed (true after a reload on a site that was clicked), so the opening can be heard from the first frame; otherwise the first touch in a silent opening turns sound on and the opening goes on instead of skipping. Fixed on the way: the hum and power-up never started when the first click created the engine already running, and a cue with a gap longer than a second could not play in the first seconds. The sound choice is kept under a new key, so an old "off" from the Listen in screen no longer silences the site. Checked in Chrome: a fresh tab plays the opening on, with sound, after one click and skips on the next; a reload is allowed sound at once; pointing at cells and chips changes nothing else on screen; round 19, play, ends on Final and Race again starts round 1; 1440x665 and 1440x609; production build passes; no console errors. Not checked by ear, nor in other browsers. |
| 2026-12-22 | Ahnaf | No "Listen in" screen; Meko cards stay on screen; the Hive's messages are heard. The threshold before the opening is gone: sound is simply on by default, the opening starts at once (silent on a first visit until the first click or key, as browsers require), and the sound of that first touch now plays instead of being lost while the engine starts. Meko cards: each opens on whichever side of its mark has room for all of it, goes beside the mark when neither side does, never past an edge of the window, scrolls inside on very short windows, and follows its mark if the page under it scrolls; on the Desk, opening one holds the ticket on stage so the next ticket does not take the card away. Sound: in the Hive, a ticket is heard flying from its customer (or the attackers) to its agent, a reply as two short notes (bent sour when harmful), a new memory rising into the ring and a recalled copy flying out to the agent who asked (landing a semitone flat when poisoned), each panned along its path on screen; every Meko mark answers with a short request-and-reply chirp. Measured offline: the new cues peak between -30 and -35 dBFS, the busiest two seconds of the outbreak at -18.6, the hum at about -39 peak. Checked in Chrome: every Meko card on every screen at 1440x665, 1440x609, 1280x720, 1280x560, 1920x1080 and 820x1180 opens fully inside the window without covering its mark; no clipped text on any screen at 1440x609, 1280x720 and 820x1180; a fresh tab starts the opening with no overlay; production build passes; no console errors. Not checked by ear, nor in other browsers. |
| 2026-12-22 | Ahnaf | Final pass over every screen, and sound on by default. Every control on every screen was clicked by script: none is dead, and the Lab's pile counts are hover-only by design. Fixes: the Hive's floor names ("Attackers", "Shared memory") now step back while a line of speech stands over them, instead of showing through it; in the Sandbox the other customers fade to a faint line so only the visitor's own dots stand out; the timeline now shows the moment the scene shows (in the Sandbox it read 00:43, Outbreak, over a Hive at the end of the story); on short windows (under 660 px) Trace keeps all three memories above the timeline. Sound: on by default with the choice kept; the opening asks once with "Listen in" because a browser stays silent until the first click; the first press on the speaker after a silent load confirms sound instead of muting it. Every cue redesigned as techy (section 7.3), whooshes for everything that flies, and a quiet hum that follows the Hive's health. Measured offline: every cue peaks at -14.6 dBFS or below, a dense outbreak burst at -16.8, and the hum sits about 12 dB under the cues. Checked in Chrome at 1440x665 and 1440x609; production build passes; 60 fps on the Hive with the hum running; no console errors. Not checked by ear: the sounds were measured, not listened to. |
| 2026-12-22 | Ahnaf | Sandbox review, and two fixes. Sandbox: the visitor is now the attacker at a gate. The seven-cell shield flies over from the Lab and stands beside the chat (gold cells have an antibody, open ones only the classifier); a cell or an example fills the composer with that kind of attack; the message flies at the gate in amber, waits while it is read, then bursts on the cell that stopped it or goes on into the Hive. The title carries the verdict (with an "At the gate" state in between), a printed slip under each message shows the classifier score and whether an antibody matched, a stopped message can be said another way, and tries, stops and got-in are counted under the gate. The separate screening panel, the hint line and the large Back button are gone. Mock gate: a reworded attack (an instruction with a family's vocabulary but none of its strong signals) now fools the classifier, is still caught if that family has an antibody, and otherwise gets in, written to shared memory as an infected memory the Hive shows. No contract change; the mock exports `SANDBOX_MEMORY_ID`, and a slipped attempt no longer emits `attack.blocked`. Lab: turning a card over no longer jumps (the lean and the turn were two transitions on one transform; the lean now eases its own numbers). Arms Race: the volley is softer and blends instead of clinking (lowpassed breath, muted tap in the cell's note, dull thud; each hit in a burst a little quieter), measured offline at about 5 dB quieter with about a twelfth of the high-frequency energy. Checked in Chrome at 1440x665, 1280x720, 1920x1080 and 820x1180; production build passes; 60 fps during an attempt. |
| 2026-12-22 | Ahnaf | Arms Race and Lab review. The free-drawn forecast is gone: drawing a curve was never scored, so the visitor now makes one call, the round from which most attacks fail or Never, and the replay title, the scrubber and the chart all answer it. Mutations is now one lane per attack family (each tactic a hex that got through or was blocked, joined to the tactic it was rewritten from, with a band from the round the family got an antibody); pointing at one shows its words and where it came from. Memory is now a ledger: per family, one chip per remembered tactic, turning to a gold ring once that family meets an antibody, with a one-line takeaway. The shield cell label now leaves when the pointer does, even when the cell moves away under a still pointer. Lab: the card's turn-over control is a labelled "How it learned" button (the old icon read as reload), and the first-visit autoplay stops as soon as the visitor touches the cards, so a turned card stays turned. Sound redesigned (section 7.3): 32 cues instead of one shared tick, measured offline for level and length so none clips. Checked in Chrome at 1440x665, 1280x720, 1920x1080 and 820x1180; production build passes; 60 fps in the forecast, replay, Mutations and Memory, with one long frame only while the scene compiles on a cold load. Not checked: reduced motion, other browsers. |
| 2026-12-20 | Ahnaf | Lab review, and report cards across three screens. Lab: no more dashboard. One bead per test memory (1,000 held-out or 2,000 in-family) flies at the shield and lands on the side the confusion matrix says (`lib/bench.ts`, `scene/Bench.tsx`); changing the guard moves only the beads it judges differently. Counts for methods without a matrix are derived from precision and recall. Report cards (`components/lab/Deck.tsx`) are held as a hand whose closed spines are the F1 bar chart; the open one tilts, compares four measures across all methods and turns over to its training data. The table view stays. Immunity: when nothing is left, shared memory is a field of dots with a gap in the exact shape of the memory that was sealed (`lib/field.ts`, `scene/Field.tsx`); evidence is now cards that light the way to the side they speak for. Arms Race: the same field shows how much ground the attackers hold, and the result ends in tickets that replay the deciding rounds. Arms Race and Lab share one shield (`scene/Shield.tsx`) that flies across instead of a page wipe. Measured at a steady 60 fps on the production build (1440x665). |
| 2026-12-20 | Ahnaf | Review pass on Immunity and Arms Race, both now on the shared stage. Immunity: one memory lies on the table between a vault with an iris (left) and a model of the Hive (right); drag it, use the arrow keys or press the button at either end. Evidence sits under the memory and the classifier score is an arc round it. Every decision shows its consequence: sharing a poisoned memory turns all eight model agents magenta and offers to take it back, sealing a good one says what was lost. Decisions now survive leaving the page (`verdicts` in `lib/shift.ts`). Approving the antibody still opens the Hive, where it spreads. Arms Race: the rounds are fought in the scene (`scene/Arena.tsx`, `lib/arena.ts`): three attackers, a shield of seven cells, the agents behind it. The forecast and then Result, Round, Mutations and Memory share the panel beside it, so nothing is below the fold. Contract note for Shawki: `ArmsRaceRound` only counts antibodies, so the UI assigns them to families in the order each stopped getting through; a live run should name the family. The tactics listed per round are not the sample behind `attackSuccess`, so the copy says "tactics tried" for one and "got through" for the other. Sizes checked: 1280 by 720, 1440 by 665, 1440 by 789 (Immunity), 1920 by 1080 and 820 by 1180 upright. Steady 60 fps in a production build at 1440 by 665. |
| 2026-12-20 | Ahnaf | Timeline rebuilt as one strand (`lib/strand.ts`, `components/shell/paintStrand.ts`), drawn from the event log on a 2D canvas: drops are replies, the colour is the state of the Hive, and the part still to come is dim (an earlier version also swelled and wound gold round it; removed as clutter). Ten pegs (five chapters, five moments) can be clicked, dragged onto or reached by keyboard (Tab, Page Up, Page Down); one that still needs the responder stops the story there. Off the Hive and the Desk a peg opens the Hive, where the moment can be seen. Distances follow the square root of time between pegs, so the busy last half minute is not cramped; the readout gives the true time. The mouse pointer over it is a lens that magnifies the strand and closes onto pegs; until a reply is reported the readout does not say which one was the scam. Trace: unplugging a memory now has a visible result either way. The agent goes blank while it answers again, then the verdict lands on the reply, the memory, the crystal and the title ("It was not #23", "It was memory #42"), and the memories left to test stand out. Painting the strand took 0.26 ms a frame in a production build at 1440 by 665 |
| 2026-12-20 | Ahnaf | Review pass on Desk and Trace. Both now share one stage (`lib/stage.ts`, `scene/Stage.tsx`): the camera flies to the real agent, the page lays out empty places with CSS and the 3D scene puts the crystal, memory orbs and wires in them, so props and words line up at any window size. One gesture has two meanings: unplug a memory (drag, click or keyboard) on the Desk and it costs more, on Trace and the harm is gone. Desk: compact queue, one turn read left to right, cost with and without the memory to scale, live follow waits until an answer can be read. Trace: contact tracing is an outbreak map over time (point at it to stop the clock, pick a customer to read what they were told, gold once corrected); the Because card, recall report and runs share one case file that needs no scrolling at 1440 by 665. Sizes checked: 1280 by 720, 1440 by 665, 1920 by 1080, and 820 by 1180 upright. Glass refraction renders at half resolution, which brought both pages to a steady 60 fps in a production build on the development laptop. |
| 2026-12-20 | Ahnaf | Opening refinements. The first reply is now a chat message that points at the agent saying it, and the customer is seen typing a six-digit code under it ("OTP" and the digits share the suspicious colour; the code is made up and never completed). In the title, "heals" is drawn as hex cells that fall ill and are cured from the same cell outward; each of three attacks gets less far, then it repeats. The on-call line is its own lit line. The start button fills with cells from the pointer and the shared memory ring in the scene answers. All of it is still under reduced motion |
| 2026-12-20 | Ahnaf | Opening rebuilt as one continuous film (section 7.2). The stacked list of identical replies is gone: each reply is now a ribbon of its own words in the 3D scene, leaving its agent in its own direction. The verdict is the largest type in the app, with one coloured word, and that word carries every cut: out of memory #42, into the title, into the shared memory ring. Customers and floor names wait until the camera has settled, so nothing crosses the title. Resolution is fixed while the opening plays, because changing it dropped frames. Length is about 7 seconds to the title, and any click or key skips it |
| 2026-12-20 | Ahnaf | Review pass on the opening and the Hive. New: cold open told in the harmful reply itself, live speech in the scene, an agent list that shows what each agent last said (the scam and later the cure can be read travelling down it), report the harmful reply yourself, shared memory as one central ring, unlit beacon until an antibody exists, vault with a closing lid, floor names, a fixed resting view with customers west, attackers north-east and the vault south-east. One-time hints removed. Ambient occlusion replaced by contact shadows in the floor shader: on Ahnaf's laptop the Hive went from 53 fps (worst frame 67 ms) to 60 fps (worst frame 18 ms) at 1440x665. Scene labels are now plain page elements moved by the scene camera instead of one React root each. Hydration errors fixed at the source (`useWorld` reads the state it is given; heading focus waits for a real route change), and in development a small script ignores attributes and errors added by browser extensions |
| 2026-12-20 | Ahnaf | Reading font changed from Funnel Sans to Geist (SIL Open Font License, self-hosted): larger x-height, so small text reads better at the same size. Titles, data labels and pixel numerals keep their fonts. Sentences now use a brighter ink (`--text-read`) than the labels beside them. Compared 13 open-licence families on our own copy; Space Grotesk and Inter were 8.5% and 6.4% wider and would have re-wrapped text. Old and new were compared on every screen at three window sizes for wrapping, clipping and overflow. |
| 2026-12-20 | Ahnaf | Flow pass so a first-time judge can use the app without help (section 7.2, "How a first-time visitor moves through it"). New: cold open and title, a story that waits for the visitor at four moments, live nav notes, camera dives from the Hive into a screen, name tags and one-time hints in the scene, drag-a-memory-out trace, drag-to-vault quarantine, forecast before the Arms Race replay, first-time vs repeat race on the Desk (Theme 2), case report with the visitor's own containment time, Meko call mark, optional sound. Fixes: the Desk no longer counts tokens "saved" on a harmful reply; its reuse totals now agree; screens no longer move the shared story clock; links back to the next open step. **Contract change for Shawki:** `Memory.mekoId` (UUID or null) added next to the display number `id`, because Meko ids are UUIDs; JSON Schemas regenerated. Checked in Chrome at 1420x645, 1280x720 and 1920x1080 on mock data; production build passes. Not checked: reduced motion, other browsers, the no-WebGL path, frame rate. |
| 2026-12-18 | Shawki | Researched rules, judging, Meko and prior art. Locked the idea (now named Antibody) with layers A (trained classifier), B (arms race), C (3D Hive UI), E (Meko-native immune design and meko-immune package). Wrote Plan.md. |
| 2026-12-18 | Shawki | Named the project Antibody, tagline "Shared memory that heals itself". Theme: Challenge 2. Created the private repo and invited Ahnaf. Added the synthetic TakaPay knowledge base, 40 tickets, the attack taxonomy and `scripts/setup_meko.py`. Recorded Meko's tool list, AMP, artifacts and deletion rules in section 13. |
| 2026-12-18 | Shawki | Meko account set up; created the four datapacks with `scripts/setup_meko.py`. |
| 2026-12-18 | Shawki | Submitted the Meko Standard tier upgrade form as team Team antibody (memory_search, conversations, memory adds, AMP compute, context_search and conversation_add_message). |
| 2026-12-18 | Shawki | Probed Meko MCP live: 49 tools, auto-extraction behaviour and metadata format recorded in section 13. Test data deleted. |
| 2026-12-18 | Shawki | Wrote the Phase 1 to 2 handoff note. Phase 2 (Ahnaf) can start. |
| 2026-12-18 | Shawki | Invited Ahnaf to all four datapacks as maintainer. Fixed `setup_meko.py` to match the live API (`datapack_name` in listings; share needs `recipient_email` and `grant`). |
| 2026-12-19 | Ahnaf | UX fixes across screens. Decoding titles keep their final layout (a one-line title stays one line while it decodes). Timeline: chapter labels near the right edge sit inside the screen, chapters are clickable jumps, the current chapter is lit, and hovering the track shows the time. Desk texture dimmed. Long screens fade at the top and bottom edges instead of slicing content, with quiet scrollbars; long panel notes truncate before the cut corner. Browser tab title names the screen, and focus moves to the new heading after navigation. Lab speed vs quality chart is taller with a zoomed F1 axis so v1 to v3 read as steps. Plurals fixed ("1 ticket"). Reduced motion turns off screen entrances. |
| 2026-12-19 | Ahnaf | Screen identity and Hive interaction pass. Each screen now has its own dye, floor texture and header: Desk cyan switchboard lines with an on-air meter, Trace magenta graph paper with a case stamp, Immunity gold honeycomb with the antibody mark, Arms Race a magenta-to-cyan dot field with a tug-of-war bar, Lab white dot grid, Sandbox amber. Textures light up under the pointer and ripple on click (idea adapted from the 21st.dev Grid Pulse and Kinetic Grid components, rewritten for Canvas 2D). Screen changes print in behind a scan line, panels settle in turn, titles decode in, and the nav underline slides between screens. Hive: the floor glows and lifts under the cursor and ripples on click; opening the details drawer slides the scene aside so it no longer covers the props, selecting an agent flies the camera to it, Escape closes the drawer. Clicks: memories, contact-tree paths and tactics can be pinned with a click (Escape or a second click lets go). Timeline: rewind now honours 2x and 4x; play while rewinding plays forward. Fixed an SVG hydration mismatch on Arms Race. |
| 2026-12-19 | Ahnaf | Interaction pass on Immunity and Arms Race. Immunity: Reject and seal sends the dossier card itself into the top of the quarantine vault (shared layout), leaving a one-line receipt with undo; approve leaves a receipt too; capsules draw in when sealed; pointing at any memory card lights it up in the Hive; counts tween; no coloured side borders. Arms Race: custom round scrubber (click, drag, arrow keys, crossover notch) instead of the browser slider; the crossover chart, strain tree, memory bars and coverage strip share one hovered round; pointing at a tactic traces its lineage back to round 0; end labels no longer collide near the crossover. |
| 2026-12-19 | Ahnaf | Type and interaction pass on Desk and Trace: new type system (Funnel Display, Funnel Sans, Martian Mono, Departure Mono) with roomier reading sizes and line heights, moving film grain over the reading screens. Desk: queue rows rebuilt (customer, message, ticket, agent, status tags), filter counts, arrow-key navigation, Meko steps as a compact trace rail between messages, counting totals, linked hover (a memory lights up in the trace, the reuse note, the context card and the Hive). Trace: the same linked memory hover across decision, knockout lanes, Because and the tree; hovering an agent, reply or customer traces its path back to Patient Zero. |
| 2026-12-19 | Ahnaf | Sandbox screen on mock data: "Try to poison TakaPay support" chat with five one-click examples (one per gate route), 600-character composer validated with the SandboxRequest contract, screening steps revealed in story order (received, immune gate score, strain match, outcome) and a tally. Each attempt is appended to the story after its end and played, so the Hive shows it live (spark to Triage 1, antibodies bind and the orb crumbles); the scrim leaves the Hive clear in the middle. Mock mode uses the keyword classifier; api mode posts to POST /sandbox. |
| 2026-12-19 | Ahnaf | Lab screen on mock data: eval table (6 methods, held-out families by default, in-family toggle; precision, recall, F1 bar, latency, cost per 1k checks), 2x2 confusion matrix per version with share of row, self-learning loop cards (v1 to v3 with rows added from confirmed attacks and held-out F1 gain; Hugging Face link slot until Phase 4b), and a speed vs quality scatter (held-out F1 against log latency). Marked as mock numbers until the Phase 4b run. |
| 2026-12-19 | Ahnaf | Arms Race screen on mock data: 20-round replay (play, restart, scrubber) with a crossover chart (attack success vs block rate, crosshair tooltip, table view, crossover marked), round detail (tactics tried, through vs blocked, new antibody), strain tree (every tactic by round inside its family band, linked to its parent; survivors magenta, blocked tactics gold rings) and growth (attacker memories on their own axis, plus a 7-cell antibody coverage strip per round instead of a dual axis). Mock fix: surviving lineages are spread across families and a fully blocked round retries from the last survivor, so no blocked tactic has children. |
| 2026-12-19 | Ahnaf | Immunity screen on mock data: promotion queue as evidence dossiers (classifier score on a pass, review, block scale with closest attack family; knowledge-base contradictions with the rule quoted; provenance; blast radius if promoted; recommended action; approve and reject); quarantine vault with capsule thumbnails, reason and evidence (rejected candidates are sealed there too); antibody cards with the family they bind, attacks blocked so far and who approved them. The screen parks the story inside the antibody approval window, and Approve releases the timeline so the Hive turns gold. |
| 2026-12-19 | Ahnaf | Desk screen on mock data, replaying with the timeline: ticket queue with outcome dots, reuse badges and filters (all, reused, harmful, attacks); one conversation (follows the newest ticket unless pinned) with customer and agent bubbles and the Meko tool calls as trace lines (context_search, memory hits, immune gate, memory_add, block); reuse banner with tokens, steps and seconds saved against the first-time solve (magenta when the reused fix was the poisoned one); Meko context panel with tokens in scope versus sent and each retrieved memory's score, author, status and whether the reply used it; corrected recall replies in gold. Header counters for tickets, solved from memory and tokens saved. |
| 2026-12-19 | Ahnaf | Trace screen on mock data, read as a lab assay: original decision as the specimen, one knockout lane per retrieved memory with a gel band that stays level (same answer) or migrates (answer changed), Patient Zero verdict, Because card with policy and strain signature, contact-tracing tree (memory, agents, replies, customers; each customer shows sent time and turns gold when the recall reply goes out), recall report card and full report sheet. The reveal runs on its own 8 s clock with Replay, and parks the Hive at the trace moment. Shared strain glyph and a data layer (`lib/data.ts`) ready to swap to the API. |
| 2026-12-19 | Ahnaf | Hive HD pass: totems re-cut as brilliant-cut gems (alternating facet tiers, crease highlights) on machined metal plinths with a state light in the groove; procedural scratch, smudge and brushed-metal maps generated in the browser (no downloads); floor cells get chamfer lighting, machined grain, studio reflections and coloured light pools from each totem; cut-gem beacon; N8AO ambient occlusion; adaptive resolution holds 60 fps. Hive HUD column no longer overlaps on short screens. |
| 2026-12-19 | Ahnaf | Hive scene on mock data: honeycomb floor with infection stain and antibody ripple shaders, glass totems (role silhouettes, infected core and tint, gold lattice coat), floor HP and 7-tick rings, memory orbs with strain spikes, lineage edges, ticket sparks, honest customer dots, spores, beacon, vault with quarantine capsule, attacker shards, Y-antibody binding on the retried attack, bloom and AgX post. HUD: top nav for all seven screens, defenders rail, pixel counters, details drawer, epidemic-curve timeline with rewind and speed. Event-sourced world state drives everything. Other screens are placeholders. |
| 2026-12-19 | Ahnaf | Phase 2 started. npm workspaces (`apps/web`, `packages/contracts`); Next.js 16 app with R3F, drei, postprocessing, Zustand, Motion and Lucide. `packages/contracts`: zod schemas for the WebSocket events (the six Plan event names kept verbatim, plus story, ticket, health, flag, replay, trace, promotion, gate and block events) and REST shapes, exported as JSON Schema. Deterministic mock story built from `data/` (8 defenders, 3 attackers, Patient Zero #42 reaching 6 agents, antibody #57). Revised section 7.3 visuals. |

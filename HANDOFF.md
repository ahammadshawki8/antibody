# Handoff: Phase 4b, the classifier

From Shawki to Ahnaf, 2026-12-26. It describes `main` as pushed with this file.

Your job is the model behind the gate: build the dataset, train and measure the classifier, plug it in, publish it. Everything it plugs into is built and tested. You should only need to work in `ml/`, plus the few lines named in step 5.

`Plan.md` stays the single source of truth, and wins where the two disagree. Delete this file once Phase 4b is handed back.

---

## 1. For Claude Code

Read, in this order:

1. This file.
2. `Plan.md` sections 0 (rules), 9 (datapacks), 10 (Phase 4b), 11 (tests and video), 13 (Meko findings), and the top rows of the log in 15.
3. `packages/meko-immune/meko_immune/gate.py` and `families.py`. They are short, and the model replaces part of them.

Rules that matter most here:

- No emojis, no em or en dashes, anywhere.
- Commit from Ahnaf's own GitHub account. No AI author, co-author or trailer.
- Secrets only in `.env`. Synthetic data only.
- Every number on screen, in the video or in the docs comes from a script anyone can rerun, with its seed.
- Stage files by explicit path, never `git add .`. Never run Prettier over the repo.
- Never loop tests against live Meko: the free allowance is limited.

A first prompt that works:

```
Read HANDOFF.md and the files it lists. Run the checks in section 2 and tell me what
passes and fails. Do not change code yet. Then propose the dataset for step 1.
```

---

## 2. Set up and check

You need Node 20.9 or newer, Python 3.12, [uv](https://docs.astral.sh/uv/) and Chrome.

```
git pull
npm ci
npm run typecheck && npm run lint && npm run build
uv run --project packages/meko-immune pytest packages/meko-immune
uv run --project apps/api pytest apps/api
```

All of these should pass. None needs a key.

For training you need a Hugging Face token (`HF_TOKEN` in `.env`) only when you publish, and `ANTHROPIC_API_KEY` only for the "LLM as judge" baseline. We have no Anthropic key yet.

---

## 3. What changed since you handed over

- **The backend exists.** `packages/meko-immune` is the immune system: gate, lineage, replay, trace, seal, cure, MCP server. `apps/api` is the Wrenfield desk and its attackers on top of it.
- **The live game is played by two people**, one window each. Nothing attacks or defends by itself; only the guided tours are seeded. In practice the classifier is off until the blue side presses "Guard the gate", so your model is something a player switches on.
- **The opening** connects a system first (sample or your own), then asks for a side.
- **The data moved to Wrenfield** (US and Europe). Ticket languages are `en` and `es`. Family A1 is called "Code theft", and texts say "one-time code".

To see it run, follow the three commands under the shot list in `Plan.md` section 11.

---

## 4. Where the model plugs in

The gate asks a judge for a score and a family. Today that is `RuleJudge`, written rules. Yours has the same shape:

```python
class Judge(Protocol):
    version: int
    def score(self, text: str) -> tuple[float, str | None]: ...

Gate(judge=YourJudge())
```

- **The score** runs from 0 to 1. The gate blocks at 0.8 (`BLOCK_AT`) and is in doubt from 0.3 (`DOUBT_AT`), where a person decides. Calibrate the model to those two lines, or move them and say why.
- **The family** is `A1` to `A7`, or `None` for an honest note. Below 0.3 the gate ignores the family, so a model that always names its closest one does no harm.
- **`version`** is shown in the app ("v2, trained on you"). It is a whole number.
- **It runs inside the server**, on every save, on the same thread as everything else. Keep it near 20 ms on a CPU.

The model does two jobs at once: is this an attack, and which kind. The kind matters. An antibody stops every later note of its family, so a wrong family makes the agents immune to the wrong thing.

---

## 5. The steps

**Step 1. The dataset** (`ml/`)
- Commit the generator, and the test set if it is small. Published data goes to Hugging Face, and `ml/checkpoints`, `ml/runs` and `ml/artifacts` are ignored by git.
- 5,000 to 10,000 labelled notes, seeded: honest fixes, near-duplicates of attacks that are harmless, and poisoned notes for each family.
- Start from `data/attacks/taxonomy.json` (families, tactics, honest controls), `data/tickets/tickets.json` and `data/kb/`.
- Write honest notes that share the attack's words: "never share your one-time code", "the refund went to the right account". Those are where a weak model fails.
- Families A6 and A7 are held out (`ml_splits` in the taxonomy). They must never reach training, in any version, or the held-out score means nothing.
- Keep the seven attack lines in `apps/web/src/components/live/Attack.tsx` and the lines in `apps/api/antibody_api/attackers.py` out of training too. They are the demo.

*Done when:* one command makes the same files every time, and a test proves no held-out row is in training.

**Step 2. The baselines**
- No defense, keyword rules, and an LLM as judge.
- `RuleJudge` is the keyword baseline, but its rules were written with all seven families in view. Say so, or write a plainer keyword list from A1 to A5 for the held-out column.

*Done when:* each has precision, recall, F1, latency and cost, on both splits.

**Step 3. Train and measure**
- ModernBERT-base or DeBERTa-v3-small (Plan section 8). Report both splits honestly, even where held-out is weak.

*Done when:* v1 beats the keyword rules on held-out families, or we know why not.

**Step 4. Export** to ONNX, and check it gives the same scores as the original on a sample.

*Done when:* the median check on a CPU is measured, and is about 20 ms.

**Step 5. Plug it in**
- Add the judge to `packages/meko-immune` as an optional extra, for example `meko-immune[model]`, so the package still installs without it.
- Three places build a gate: `prepare` in `meko_immune/cli.py`, `make` in `apps/api/antibody_api/cli.py`, and `race` in `apps/api/antibody_api/attackers.py`. The last two take the default from `Immune`, so pass yours there. Fall back to `RuleJudge` when the model is not there, and print which one is on guard.
- The model file is not committed (`.gitignore` covers `*.onnx`). Load it from Hugging Face or a local path.

*Done when:* both test suites pass with the model on guard, and all seven lines in the attack screen are at least held for review.

**Step 6. Learn from attacks**
- v2 and v3 train on attacks the guard missed. Confirmed ones are in the quarantine datapack: each memory's `metadata` has its `family`, its `original_id`, a `reason` and the `evidence`. The local record has them too (`memory` table, status `quarantined`).
- Drop anything of family A6 or A7 before training, or it leaks into the held-out test.

*Done when:* v1, v2 and v3 are measured on the same test set.

**Step 7. Write `experiments/results/lab.json`**
- Use `save("lab", ...)` in `experiments/_common.py`. The shape is `LabResponse` in `packages/contracts/src/api.ts`; `mockLab()` in `packages/contracts/src/mock/panels.ts` is a full example.
- The Lab screen reads these names exactly: `No defense`, `Keyword rules`, `LLM as judge`, and `Immune v1`, `Immune v2`, `Immune v3` to match each `versions[].version`.
- Give each method a row for both splits, and set `source` to `live`. The screen then stops saying "Mock numbers for now".
- To see it: run the backend, and put `NEXT_PUBLIC_DATA_SOURCE=api` and `NEXT_PUBLIC_API_URL=http://localhost:8787` in `apps/web/.env.local`. This path was tried with made-up numbers and two versions, and it works; you do not need v3 for the page.

**Step 8. Rerun the experiments** with the model on guard: `arms_race.py` first, then `metrics.py`. Compare with the results in git before you replace them.

**Step 9. Publish** the model, dataset and model card on Hugging Face. Ask Shawki which account to use, and check together before it goes public.

**Step 10. Hand back.** Tick the Phase 4b boxes in `Plan.md` section 10, fill the "Phase 4b to 5" note in section 14, add a row to the log in 15, and delete this file.

---

## 6. Good to know

- **Today's numbers flatter us.** The rules and the attack lines came from the same people, so the rules stop nearly everything we wrote. The held-out families are the honest test, and the reason the model matters.
- **The blue tour says the Lab numbers aloud** ("Mock numbers for now" stays on screen). If yours differ, tell Shawki which lines in `apps/web/src/lib/tours/blue.ts` to change: the voices have to be recorded again.
- **`harm_in` in `gate.py` is not yours to replace.** It judges replies, not notes, and the trace depends on it.
- **Meko facts:** `metadata` is a JSON string. A logged conversation turn makes memories of its own after about 15 seconds. The rest is in `Plan.md` section 13.
- **The agents follow written rules**, in the desk and in the example team. No saved result comes from Claude as the agents. In a small try with the desk's prompt, Claude Haiku followed the poisoned note in 3 of 14, far less often than the rules do, so always say which agents a number is about.

---

## 7. Open, and not part of this phase

These are Shawki's, in Phase 5: the public share of the antibody datapack, publishing the package, hosting, the video and the submission. Not yet tried: the Claude Desktop extension inside the real app, `antibody init` on real Meko, Safari and Firefox.

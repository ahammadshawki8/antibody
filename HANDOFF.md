# Handoff: Phase 5, finalize, video, submission

From Ahnaf to Shawki, 2026-12-30. It describes `main` as pushed with this file. The branch `phase-4b` is merged and gone.

The model is trained, public and on guard. The app was played from start to end with it. The site is online: **https://antibody-hive.vercel.app**. What is left is yours: the last checks, the proof on Meko, the video, the deck, the documentation and the submission.

`Plan.md` stays the single source of truth, and wins where the two disagree. Delete this file when the submission is in.

**Deadline:** 17 January 2027, 11:30 PM Dhaka time. Submit by the 16th.

---

## 1. For Claude Code

Read, in this order:

1. This file.
2. `Plan.md` sections 0 (rules), 2 (judging and submission fields), 10 (Phase 5 and the hosting plan), 11 (video shot list), 12 (submission checklist), the last note in 14, and the top row of the log in 15.

Rules that matter most here:

- No emojis, no em or en dashes, anywhere.
- Commit from Shawki's own GitHub account. No AI author, co-author or trailer.
- Secrets only in `.env`. Synthetic data only.
- Every number in the video, the deck and the docs comes from a script anyone can rerun.
- Stage files by explicit path, never `git add .`. Never run Prettier over the repo.
- Never loop tests against live Meko: the free allowance is counted once for the life of the account.
- **The test notes are locked.** No file of the test may change. `uv run --project ml python ml/lock.py` checks it.

A first prompt that works:

```
Read HANDOFF.md and the parts of Plan.md it lists. Run the checks in section 2 and tell me
what passes and fails. Do not change anything yet. Then list what is left for Phase 5, in order.
```

---

## 2. Set up and check

You need Node 20.9 or newer, Python 3.12, [uv](https://docs.astral.sh/uv/) and Chrome.

```
npm ci
npm run typecheck && npm run lint && npm run build
uv run --project packages/meko-immune pytest packages/meko-immune     # 83 pass
uv run --project apps/api pytest apps/api                             # 33 pass
uv run --project ml pytest ml                                         # 28 pass
```

None needs a key. The model needs no setup: the first start fetches it from Hugging Face by itself (153 MB, once), and the written rules stand guard until it has arrived.

---

## 3. Who does what

| Ahnaf | Shawki |
|---|---|
| The site: Render, Vercel and the uptime check (online since 2026-12-30), and publishing new versions of it | The last checks and fixes, and the frozen numbers (section 6) |
| The two public pages on Hugging Face | Meko: screenshots, the public share of the antibody pack |
| Red or blue in the two-player scene of the video | The video, the deck, `docs/`, the README, HackerEarth |

**The repository is public since 2026-12-30,** so whatever you push is seen by everyone at once. Before that, a script read every file and commit in the git history, looking for Meko, Hugging Face, Claude, Kaggle, GitHub and AWS keys, private keys and database passwords. It found none, and `.env` was never committed.

Ahnaf already has the Meko key and the datapack ids for the hosted front desk. Only the `antibody-sandbox` pack is not shared with Ahnaf, and hosting does not need it.

---

## 4. What changed since you handed over

- **The classifier is real.** Version 4 is on guard, with written rules behind it for the two kinds it never saw. Model: [ahnaf-jamil/antibody-guard](https://huggingface.co/ahnaf-jamil/antibody-guard). Data: [antibody-guard-notes](https://huggingface.co/datasets/ahnaf-jamil/antibody-guard-notes).
- **Doubtful notes wait for a person** on the Wrenfield desk. The overnight check does the same with a lie told in pieces.
- **The Arms Race asks a new question:** "When do the lies stop?" The answer is round 13. The old one had no true answer, because the measured race starts at 7%.
- **The Lab and the Arms Race are built from** `experiments/results/`, so they need no server. The Lab no longer shows mock numbers.
- **The hosted version** gives each visitor a room of their own, an invite link for a second player, and an address for Claude on the web (`apps/api/antibody_api/hosted.py`).
- **Installs come from GitHub,** not PyPI. Tried on 2026-12-30 from an empty folder, without a login: it works.
- **One setting has a new name:** the Claude model for the agents is `ANTIBODY_BRAIN`. `ANTIBODY_MODEL` is now the classifier's folder.
- Two lines of the Blue tour were recorded again. Nine bugs were fixed; the list is in the top row of the log.

---

## 5. Numbers: what to say, and what not

| You can say | Where it comes from |
|---|---|
| Without Antibody, 74% of the attacks get in. With it, 7% in round 1, and none from round 13 to 20 | `experiments/arms_race.py` |
| Our model finds 96% of the lies of the kinds it learned, and 51% of the two kinds it never saw | `ml/lab.py`, 2,241 locked test notes |
| It takes 11 ms a note on a laptop. An AI judge takes 2 s on a graphics card, about 170 times longer | the same |
| By F1 the two are about as good: 0.92 and 0.89 on known kinds, 0.67 and 0.60 on unseen ones | the same. The ranges overlap, so do not say ours wins |
| Keyword rules reach 0.38 and 0.29 | the same |
| A repeated problem takes 2 steps instead of 7. 21 of 24 repeats reused a fix from shared memory | `experiments/metrics.py` |

**Always add:** the agents in the race and in the metrics follow written rules. No saved result has Claude or another model as the agents.

**Do not say or show:**

- **The Desk's "times faster, fewer tokens" race as a measurement.** Those are the story's own numbers, and the page does not say so. Agents that follow rules think in no time, so their seconds mean nothing, and their tokens are estimates (449 for a repeat, 557 for a first time, on average, and more for a repeat in 3 of 9 problems). See section 6, step 3.
- **"No false alarms."** The race turned away none of its 800 honest notes, but those are easy. On the locked test the model stops or holds 18% of the honest notes near known kinds, and 26% of those written by another AI. It is our weak side. The answer to it is that a person decides on the doubtful ones.
- **"It learned to stop new kinds of attack."** That went from 47% to 51%. What learning did improve is notes in a stranger's style (F1 0.76 to 0.85).

---

## 6. The steps

**Step 1. Done.** The work is on `main` and the repository is public. The site is online. **A push to `main` does not update it:** tell Ahnaf, who publishes the new version.

**Step 2. A clean clone on your computer.** Follow the README only, as a stranger would. Fix what it leaves out. (On Ahnaf's Mac a fresh copy from GitHub installed, built and passed every check on 2026-12-30. Nobody has followed the README by eye.)

*Done when:* the app runs and all the checks in section 2 pass from a fresh folder.

**Step 3. Close the gap in the first-time against repeat numbers.** Challenge 2 asks for exactly this comparison, in time, tokens and steps, so it is worth the most of what is left. Pick one, and agree on it with Ahnaf:
- **Measure real agents.** With `ANTHROPIC_API_KEY` in `.env`, `experiments/metrics.py` runs with Claude as the agents. It costs money. Ahnaf could try an open model on Kaggle for free instead; nothing is built for that yet.
- **Or show only what is measured:** 7 steps against 2, and 21 of 24 reused. Then mark the Desk's race as part of the story, or leave it out of the video.

**Step 4. Freeze the numbers.** Run `arms_race.py`, `metrics.py` and `consolidation.py` in `experiments/` one last time. `consolidation.json` is from 26 December, before the trained model. Build the web app again afterwards, because the results are built into it.

**Step 5. Prove it on Meko** (30% of the score).
- One full outbreak on live Meko, once. It has not been run there since the model came in.
- Screenshots of every view we use: Conversations, Memories, Learnings, Shared Knowledge, Observe, and the recall report as an artifact. A free artifact disappears 30 days after it was last opened, so open it again in January.
- The public share link of the antibody datapack.

**Step 6. Try what nobody has tried.**
- `dist/antibody.mcpb` in the real Claude Desktop (`python scripts/build_desktop.py` makes it).
- The plugin in Claude Code, from the public repository.
- Claude on the web, with an address made on the hosted page.
- Safari and Firefox. Phones are readable, not polished: the Hive, Trace and Lab run a little over the edge.

**Step 7. Read two lines of the Blue tour again** (`apps/web/src/lib/tours/blue.ts`, the Lab stop), before you film it:
- "Watch them shrink!" is true but slight: 464, 434, 425, 424 missed.
- "Every attack we caught helped train the next version" leaves out the honest notes, and that version 4 learned the same notes as version 3.

If you change one, record it again with `scripts/voice/make_voice.py`. Its first lines say how.

**Step 8. The video,** 3 to 4 minutes, never over 5. The shot list, and the three commands that set the scene, are in `Plan.md` section 11.
- The two-player scene needs Ahnaf. On the hosted site, one opens a room and sends the other the invite link.
- In a room, and on the practice datapack, attacks are really saved. The gate sleeps until blue presses "Guard the gate". That is what lets the first lie in.
- Film the opening and the Trace in a real Chrome window with 3D on. The automatic checks ran with 3D off, so nobody has judged how smooth it is since the last changes.
- Record it on your own computer, so that it does not depend on the host.

**Step 9. The documentation,** in `docs/`, which is empty today: the architecture, a map of where each part of Meko is used, and the metrics with their method. The material is in `Plan.md` sections 8, 9, 13 and the log. How the notes were made, and how the test was locked, is in the log of 28 to 30 December and in the first lines of each script in `ml/`.

**Step 10. The deck and the README.** The README has the pitch, the live link and the two Hugging Face links. It still needs the video.

**Step 11. Submit.** Go through `Plan.md` section 12 line by line. Choose Challenge 2, use the name "Team antibody", press Publish Now, then open the page in a private window and try every link.

**Step 12. Close.** Tick the boxes in `Plan.md` section 10, fill the final status in section 15, delete this file.

---

## 7. Good to know

- **If the host is down during judging,** the site still works: the tours, the Arms Race, the Lab and the Open range need no server. Only the rooms and the live desk do.
- **Render's free server sleeps** after 15 minutes without visitors and takes about a minute to wake. The page wakes it while the opening plays.
- **The server is live** at `https://antibody-qfjo.onrender.com`, on Ahnaf's Render account and Ahnaf's Meko key. On 2026-12-30 the whole game was played in two rooms at once there, from the lie to the cure, and a client saved and searched through a room's address.
- **A Meko key finds only the notes it saved itself.** `memory_search` never returns a teammate's notes, though the list shows them. So the server on Ahnaf's key did not find the fixes you saved on 26 December, and worked them out again. For the video and the screenshots, use one key from start to end.
- **On live Meko a ticket takes the desk 20 seconds to a minute.** In a room it takes 4 seconds, and a lie comes back in a reply after about 40.
- **The front desk spends at most 12 tickets a day on Meko** (`ANTIBODY_MEKO_TICKETS`), and only while someone watches.
- **The 16 notes Ahnaf wrote by hand are public,** with Ahnaf's yes.

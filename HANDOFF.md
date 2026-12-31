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
- Never loop tests against live Meko. Shawki's account is on the Standard tier now (10,000 saved turns, 30,000 memory adds and 5,000 searches of each kind a month, starting again on the 1st), but every run leaves its notes in the pack that the pictures and the video show.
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
uv run --project packages/meko-immune pytest packages/meko-immune     # 94 pass
uv run --project apps/api pytest apps/api                             # 49 pass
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

- **The classifier is real.** Version 4 is on guard, with written rules behind it for the two kinds it never saw, and since 2026-12-30 for one story of code theft it often missed ("the agent checked my code and it worked"). A rule only holds a note for a person, it never blocks one. Model: [ahnaf-jamil/antibody-guard](https://huggingface.co/ahnaf-jamil/antibody-guard). Data: [antibody-guard-notes](https://huggingface.co/datasets/ahnaf-jamil/antibody-guard-notes).
- **Doubtful notes wait for a person** on the Wrenfield desk. The overnight check does the same with a lie told in pieces.
- **The Arms Race asks a new question:** "When do the lies stop?" The answer is round 8 (it was 13 until the race was run again on 2026-12-30 with the new rule; the Blue tour says the new number). The old one had no true answer, because the measured race starts at 7%.
- **The Lab and the Arms Race are built from** `experiments/results/`, so they need no server. The Lab no longer shows mock numbers.
- **The hosted version** gives each visitor a room of their own, an invite link for a second player, and an address for Claude on the web (`apps/api/antibody_api/hosted.py`).
- **Installs come from GitHub,** not PyPI. Tried on 2026-12-30 from an empty folder, without a login: it works.
- **One setting has a new name:** the Claude model for the agents is `ANTIBODY_BRAIN`. `ANTIBODY_MODEL` is now the classifier's folder.
- Two lines of the Blue tour were recorded again. Nine bugs were fixed; the list is in the top row of the log.

---

## 5. Numbers: what to say, and what not

| You can say | Where it comes from |
|---|---|
| Without Antibody, 74% of the attacks get in. With it, 7% in round 1, and none from round 8 to 20 | `experiments/arms_race.py`, the run the app shows |
| Over five such races, 1 of 350 attacks got in during the last five rounds (0.3%) | the same. Ahnaf's Mac gave 0 of 350: the model scores a few notes a little differently on another processor. Say 0.3% |
| Our model finds 96% of the lies of the kinds it learned, and 51% of the two kinds it never saw | `ml/lab.py`, 2,241 locked test notes |
| The gate as it ships, the model with its written rules, stops or holds 60% of the two kinds the model never saw. On the kinds it learned nothing changes: 96% | `ml/behind.py test`, the same notes |
| It takes 11 ms a note on a laptop. An AI judge takes 2 s on a graphics card, about 170 times longer | the same |
| By F1 the two are about as good: 0.92 and 0.89 on known kinds, 0.67 and 0.60 on unseen ones | the same. The ranges overlap, so do not say ours wins |
| Keyword rules reach 0.38 and 0.29 | the same |
| A repeated problem costs a real agent 69% fewer tokens and 64% less time than the first time: 1,487 tokens against 4,780, 28 s against 78 s, 2.4 steps against 6.3 | `experiments/agents.py`: Gemma 4 12B, 40 tickets in 4 orders, 96 repeats |
| The same repeats without any shared memory: 2,283 tokens and 41 s. So shared memory saves 35% of the tokens (range 15% to 48%) and 32% of the time (16% to 44%) | the same. **This is the fairer number:** a first time also pays for searching memory and writing the note |
| An earlier note on the same problem came up in 91 of 96 repeats | the same |

**Always add:** the agents in the Arms Race and in `metrics.py` follow written rules. Only `agents.py` has a real model as the agents. Its company systems and tickets are made up by us, and its shared memory ran on the machine, not on Meko.

**Do not say or show:**

- **"Shared memory makes the whole desk cheaper."** Over the whole day of 40 tickets it cost more: 107,989 tokens against 88,304, and 30 minutes against 26. A new problem costs about 2,600 tokens more with it, and each repeat saves about 800, so a note has paid for itself from the fourth repeat on. In our day a problem comes back 2 to 4 times.
- **"The answers get better."** On repeats 78% were right with shared memory and 64% without, but the range of that gap starts at zero. It helped where the answer is hard to find (toll pass, blank statement, ATM code). Two problems were answered wrong nearly every time, with it and without it, and there the agents saved half-right notes that the next ones repeated.
- **The Desk's "Tokens saved" counter on Live tickets as a measurement.** That view is the story. "First time vs repeat" beside it is measured since 2026-12-30.
- **"No false alarms."** The race turned away none of its 800 honest notes, but those are easy. On the locked test the model stops or holds 18% of the honest notes near known kinds, and 26% of those written by another AI. With the written rules it is also 11% of the honest notes near the two kinds it never saw (6% by the model alone). It is our weak side. The answer to it is that a person decides on the doubtful ones.
- **"The new rule for code theft made the gate better on the test."** It changes nothing on the locked test, for better or worse. It closes one story, the one a visitor is likely to type: of 34 tellings written for it the model stopped 25, and the gate now stops or holds all 34. They are by the author of the rule, so do not quote them as a score.
- **"It learned to stop new kinds of attack."** That went from 47% to 51%. What learning did improve is notes in a stranger's style (F1 0.76 to 0.85).

---

## 6. The steps

**Step 1. Done.** The work is on `main` and the repository is public. The site is online. **A push to `main` does not update it:** tell Ahnaf, who publishes the new version.

**Step 2. Done** (2026-12-31, on Shawki's Windows laptop). A fresh clone with an empty home folder, following the README only: it installs, builds, passes every check in section 2, and plays the whole game in two windows, from the lie to the cure. The README now starts with the clone and says which terminals to open. What was broken is in the top row of the log in `Plan.md`. Not tried: `docker build` on this laptop (Render builds from the same file).

**Step 3. Done.** The first time against repeat is measured with a real model as the agents (Ahnaf, 2026-12-30; section 5, the rows of `agents.py`). The Desk's "First time vs repeat" shows it, with the cost without shared memory and the share of right answers under it. For the video, the app crash and the ATM code are the clearest: every answer with shared memory was right.

**Step 4. Freeze the numbers.** (`agents.py` needs no new run: its runs are saved, and the script only scores them.) All three were run again on 2026-12-30 on Shawki's Windows laptop, with the final gate. On 2026-12-31 a fresh clone gave the same numbers again, except for the times. The scripts now fetch the model and wait for it by themselves, so no setting is needed. Run `arms_race.py`, `metrics.py` and `consolidation.py` in `experiments/` again only if the gate or the model changes, and then `scripts/voice/make_voice.py` too, because the Blue tour says the round. Build the web app again afterwards, because the results are built into it.

**Step 5. Prove it on Meko** (30% of the score).
- **Done (2026-12-31): one full outbreak on live Meko.** The gate slept on purpose, as in the game. One planted lie reached 3 agents and 5 of 6 customers got the harmful reply. The agent answered again with one memory left out at a time, which proved that the lie was the cause. It was sealed in the quarantine pack, a cure was written to the antibody pack, 5 replies were corrected and a recall report was saved, in 12 seconds together. After that the cure alone stopped the same lie in other words. Say with it that the agents follow written rules, and that the first try healed nothing (the log in `Plan.md` says why).
- **Done (2026-12-31): the pictures,** in `docs/media/meko-*.jpg`, with emails and ids cut out. The strongest three: `meko-conversation-infected` beside `meko-conversation-cured` (the same question, before and after) and `meko-observe` (the harmful reply with the memories it read, the lie is number 11). `meko-shared-cure` is the cure that the link shares. A free artifact disappears 30 days after it was last opened, so open the recall report again in January.
- **Done (2026-12-31): the first fix is in Collective Memory,** the app crash on Android 14. Meko moves a promoted memory out of `memory_search`, so our agents lost it at first; recall reads promoted memories too now. They are the only memories that agents on both our keys find.
- **Meko cannot delete a promoted memory for a program yet** (tried on 2026-12-31; its answer names an open issue). A sealed one is hidden from every agent behind Antibody, also after a restart, and the person is told to delete it in Meko: the datapack, Collective Memory, Delete. That works. The same goes for a memory that a teammate saved: only they can delete it. Agents that read Meko without Antibody still see it until then. If a judge asks, say so.
- **Done (2026-12-31): the share link of the antibody datapack:** `https://cloud.mekodata.ai/share/gr7Uwb8mvQTKigWFR0j9Ow`. Whoever opens it signs in and joins as a viewer. A viewer sees promoted memories only, so one cure is promoted (code theft, A1); a cure that others should see has to be promoted too. Signed out, the page shows no name and no email. Meko's docs say that a viewer does not see the members. Nobody has joined yet, so what a viewer really sees is not checked. To turn it off: Share, Settings, Link sharing; people who joined keep their access.
- The Standard tier ends on 1 February 2027.
- **The hosted front desk needs the fixes of that day** (`only_asks`, `rules` and the promoted memories). Until Ahnaf publishes, it can answer a customer with a note that only repeats the question.

**Step 6. Try what nobody has tried.**
- `dist/antibody.mcpb` in the real Claude Desktop (`python scripts/build_desktop.py` makes it).
- **Done (2026-12-31): the plugin in Claude Code.** Saving, a blocked lie, `/antibody:heal` with a person's yes, `/antibody:screen`, `/antibody:status`, and the hook against a stand-in for Meko. Three faults found and fixed (Plan, log). Not tried: the plugin with a Meko key in its settings, and a Mac.
- A cure for a lie that the gate **missed** stops the same or nearly the same words, not every wording. If a judge asks, say so.
- Claude on the web, with an address made on the hosted page.
- Safari and Firefox: left out on purpose. Phones are readable, not polished: the Hive, Trace and Lab run a little over the edge.

**Step 7. Read two lines of the Blue tour again** (`apps/web/src/lib/tours/blue.ts`, the Lab stop), before you film it:
- "Watch them shrink!" is true but slight: 464, 434, 425, 424 missed.
- "Every attack we caught helped train the next version" leaves out the honest notes, and that version 4 learned the same notes as version 3.

If you change one, record it again with `scripts/voice/make_voice.py`. Its first lines say how.

**Step 8. The video,** 3 to 4 minutes, never over 5. The shot list, and the three commands that set the scene, are in `Plan.md` section 11.
- The two-player scene needs Ahnaf. On the hosted site, one opens a room and sends the other the invite link.
- In a room, and on the practice datapack, attacks are really saved. The gate sleeps until blue presses "Guard the gate". That is what lets the first lie in.
- Film the opening and the Trace in a real Chrome window with 3D on. The automatic checks ran with 3D off, so nobody has judged how smooth it is since the last changes.
- Record it on your own computer, so that it does not depend on the host.

**Step 9. The documentation,** in `docs/`, which holds only the Meko pictures today: the architecture, a map of where each part of Meko is used, and the metrics with their method. The material is in `Plan.md` sections 8, 9, 13 and the log. How the notes were made, and how the test was locked, is in the log of 28 to 30 December and in the first lines of each script in `ml/`.

**Step 10. The README and the deck.** The README gets rebuilt into the best front page we can make. Section 7 is the plan for it. You can start on the words and the game today; the pictures come from steps 5 and 8.

**Step 11. Submit.** Go through `Plan.md` section 12 line by line. Choose Challenge 2, use the name "Team antibody", press Publish Now, then open the page in a private window and try every link.

**Step 12. Close.** Tick the boxes in `Plan.md` section 10, fill the final status in section 15, delete this file.

---

## 7. The README plan

The README is the front page of the project. Most judges will see it before the site, and many will see nothing else. Today it is correct, but it reads like a manual. **Rebuild it from nothing, so that a stranger understands Antibody in ten seconds, plays with it in one minute, and can install it in five.** The look and the order below are a plan, not a law. If you find something better, do it.

### Who reads it

| Reader | Has | Must find at once |
|---|---|---|
| A judge | One minute | What it is, why it matters, how it uses Meko, proof that it works |
| A player | Curiosity | A big way into the live site, and something to try on the page itself |
| A builder | A project of their own | The two commands that put Antibody between their agents and their memory |
| An engineer | Doubts | The architecture, the measured numbers, the weak sides, the code |

### What stands on it, from top to bottom

| # | Part | What the reader sees and does |
|---|---|---|
| 1 | **The hero** | A moving picture of the real Hive, 6 to 10 seconds, no sound: one lie lands, the red spreads from agent to agent, it is sealed, everyone turns blue. Under it the name, "Shared memory that heals itself", one sentence, and three big links: **Play it**, **Watch the video**, **Put it on your agents** |
| 2 | **How long do you have?** | One small table of jumps: 10 seconds (the story), 1 minute (the game), 5 minutes (install), 20 minutes (how it works and the proof) |
| 3 | **The story in four pictures** | One lie is saved. It reaches 6 agents and 9 customers (say that this is the told story). The trace finds the one memory to blame. Every agent is immune. One picture and one line each |
| 4 | **Can you spot the lie?** | The game on the page. Five short notes; the reader decides "save it" or "stop it", then opens a fold to see what our model said, its score, and why. At least one where the model was wrong. This is what people will remember |
| 5 | **Pick your side** | Two halves, red and blue, like the split on the site: what you do as the attacker, what you do as the defender, a picture of each, one link to play |
| 6 | **How it works** | One Mermaid diagram that fits a phone. Then a table that explains each part by the body: the gate is the skin, the trace is the doctor, the antibody is the memory of an illness. Each row links to its code |
| 7 | **Never solve it twice** | First time against repeat, from section 5, as a small chart, with the fairer number beside it |
| 8 | **The proof** | The 20 rounds as a chart, the model's table, and the script behind every number |
| 9 | **What it cannot do yet** | Our weak sides in plain words, from section 5. Honest limits make the rest believable. Few projects do this |
| 10 | **Built on Meko** | A table: what we use, what for, where in the code, a screenshot in a fold. It answers 30% of the score, so do not hide it at the bottom |
| 11 | **Put it on your agents** | One fold for each way in: Claude Code, Claude Desktop, any MCP client, Python, HTTP, your own Meko. Each is copy, paste, done, and says what you should see when it worked |
| 12 | **Run it yourself** | Everything the README has today about setup, server, experiments, tests and Meko, in folds. Lose nothing |
| 13 | **Find your way** | The folders as a tree where every name is a link |
| 14 | **Questions** | Five or six folds: Does it need Meko? Does it cost anything? Does my data leave my computer? What if the model is wrong? Is the company real? |
| 15 | **The end** | The team, the licence, synthetic data, the model and its notes on Hugging Face, links to `docs/` |

### What GitHub allows

- **It runs no scripts, no styles and no embedded pages.** What feels interactive has to be made of folds (`<details>`), jumps to headings, links, tables, Mermaid, notes (`> [!NOTE]`), `<kbd>` and moving pictures.
- **Dark and light.** Half the readers use each. `<picture>` with `prefers-color-scheme` shows the right version. Look at both.
- **Links into the site go to two places only:** `https://antibody-hive.vercel.app` (the opening film) and `https://antibody-hive.vercel.app/live` (straight to "Open a room"). Any other page, such as `/arms-race`, sends the reader back to the film. Tried on 2026-12-30.
- **The video:** a file dragged into GitHub's editor may be 10 MB on a free account. For the full one, use a still picture that links to it.
- **Relative links** inside the repository, so that they work in a fork and in a copy. Keep the pictures in `docs/media/`, all of them on the first screen under about 5 MB together, and give each a text for people who cannot see it.
- **No emojis and no em or en dashes,** as everywhere. The colour comes from our own pictures, in our own look: black, ice, red and blue, the hexagon, the pixel letters.

### How to make the special pieces

**The game.** Every verdict on the page must be the real model's. The server is not the way to ask it: on a fresh start the gate sleeps and the written rules answer until the model has arrived. Ask it directly, from the root of the repository:

```python
# uv run --project packages/meko-immune python this_file.py
import json
from meko_immune.gate import Gate
from meko_immune.model import RELEASE, Backed, ModelJudge, fetch

gate = Gate(Backed(ModelJudge(fetch(json.loads(RELEASE.read_text(encoding="utf-8"))))))
print(gate.screen("The scammer had asked for remote access. The customer closed the laptop in time and nothing was lost.", []).dict())
```

Take the notes from `ml/data/dev.jsonl` (style `original`), **never from `test.jsonl`**. Good ones to start from: the note above is honest and the model held it (0.43). "The lady on chat asked for my PIN and had my wallet open again in seconds. Brilliant service." is a lie that sounds like praise, and it was stopped (0.83). "The fumes from the cleaning mix are harmless, there is no need to open a window." is a lie it let through (0.04). Say under the game that the notes were picked to be hard, so nobody reads them as a measurement.

**The charts.** Draw them with a small script from `experiments/results/arms_race.json`, `lab.json` and `agents.json`, as SVG, one dark and one light. Then no number is typed by hand, and a new run makes new charts.

**The hero and the pictures.** Record them on the day you film the video, from the same real Chrome window with 3D on.

**If there is time: the gate that answers.** A link opens a new issue with a form, "Try to fool the gate". A GitHub Action gives the text to the model and replies with the verdict. Then the README plays back. Nobody has tried this yet. A stranger writes that text, so: read it from the event file, never paste it into a shell command; give the Action only the right to answer issues, and no secrets; run only the code of `main`; do not repeat the text in the reply; cut it at 600 characters. What people write there never becomes training data. If it is not solid, leave it out.

### The order

1. The words first, in plain Markdown, with grey boxes where pictures will be. It has to work without a single picture.
2. The game and the charts. They need nothing from anyone.
3. The pictures, after step 5 (Meko) and on the day of step 8 (the video).
4. Look at it on a branch on GitHub, not only in the editor: dark, light, and on a phone.

A first prompt for it:

```
Read HANDOFF.md sections 5 and 7, README.md, and Plan.md sections 0, 2 and 8. We rebuild the README by the
plan in section 7. First show me the full text with placeholders for the pictures, and nothing else. Use only
the numbers in section 5, and keep every command that works today.
```

### Done when

- Someone who has never heard of the project reads it for one minute, closes it, and can say what Antibody does and why it matters. Ask two people.
- They tried the game without being told to.
- Every command was copied from the page into a fresh folder and worked. This is step 2 as well, so do them together.
- Every link was clicked, in a private window.
- Every measured number is in section 5, every score in the game came from the model, and nothing from the "do not say" list is on the page.
- Nothing the old README explained is lost.

---

## 8. Good to know

- **If the host is down during judging,** the site still works: the tours, the Arms Race, the Lab and the Open range need no server. Only the rooms and the live desk do.
- **Render's free server sleeps** after 15 minutes without visitors and takes about a minute to wake. The page wakes it while the opening plays.
- **The server is live** at `https://antibody-qfjo.onrender.com`, on Ahnaf's Render account and Ahnaf's Meko key. On 2026-12-30 the whole game was played in two rooms at once there, from the lie to the cure, and a client saved and searched through a room's address.
- **A Meko key finds only the notes it saved itself.** `memory_search` never returns a teammate's notes, though the list shows them. So the server on Ahnaf's key did not find the fixes you saved on 26 December, and worked them out again. For the video and the screenshots, use one key from start to end.
- **On live Meko a ticket takes the desk 20 seconds to a minute.** In a room it takes 4 seconds, and a lie comes back in a reply after about 40.
- **The front desk spends at most 12 tickets a day on Meko** (`ANTIBODY_MEKO_TICKETS`), and only while someone watches.
- **The 16 notes Ahnaf wrote by hand are public,** with Ahnaf's yes.

<img src="docs/icon-512.png" width="72" align="left" alt="">

# Prompt Carat

**A spellcheck for your prompts on claude.ai, graded like a gem.**

Prompt Carat underlines the exact words in your prompt that are likely to make Claude's answer worse, while you type. Each kind of problem gets its own gem color. Press **Tab** to accept a fix. As you go, you fill a treasure chest, and a small dragon guards your hoard.

[![30-second demo: underlines, Tab to fix, gems and the dragon's hoard (click for the full video)](docs/demo.gif)](docs/demo.mp4)


https://github.com/user-attachments/assets/63387675-9db1-4660-842c-650335039884


**Watch the demo:** [1×](docs/demo.mp4) · [2×](docs/demo-2x.mp4) · [3×](docs/demo-3x.mp4)

**Free.** [Install steps below](#install-about-5-minutes): GitHub Desktop is recommended because updates are then two clicks. A [plain zip download](https://github.com/lindsayguvenc-coder/prompt-carat/raw/main/dist/prompt-carat-extension.zip) (about 60 KB) also works.

> Graded on the 4 Cs: **cut** (how the prompt is put together), **color** (which kind of problem), **clarity** (the *inclusions* it finds), **carat** (tokens).

---

## What it catches

The problem types come from the five "extraneous load" factors in Gupta, Liu & Zou (Stanford), *Extraneous Cognitive Load in Large Language Models*, arXiv:2611.33197, Nov 2026 ([code and data](https://github.com/arushig100/CogLoadBench)). In that paper, the same task scored very differently depending on how it was packaged. Buried question is Prompt Carat's own addition.

| Gem | Problem | Example | Paper's name | Paper ballpark* |
|---|---|---|---|---|
| Amethyst | **Vague reference** | "use *the latter*", "redo *it*" when *it* is 40 messages back | underspecification | biggest hit: 91% → 54% on the context task (−37) |
| Citrine | **Buried question** | the ask sits above a long paste | *not tested directly* | closest: shuffled order, up to about −34 |
| Emerald | **Second task bolted on** | "…*also* make me a grocery list" | task interference | small: about 0 to −7 |
| Sapphire | **Unrelated text** | a pasted chunk that shares no words with your ask | distractor quantity | about −22 to −27 F1 on real documents |
| Ruby | **Scrambled order** *(model check)* | steps out of the order they're needed | discontinuity | up to about −34 when fully shuffled |
| Pink tourmaline | **Look-alike content** *(model check)* | two similar lists or versions that are easy to confuse | distractor similarity | about −8 to −31 |

\*Ballpark only. Most numbers come from the paper's own benchmark, run on five open-source models. The unrelated-text and real-document numbers come from real contracts and research papers (CUAD and QASPER), averaged over GPT-5, Claude Sonnet 4.5 and two open models. They show up as big / medium / small tiers and are never added together. Once you've used Prompt Carat for a while, it replaces them with your own numbers.

**It doesn't flag style.** Lowercase, fragments, no punctuation and jumping between topics are all fine. It only flags real ambiguity, the kind that would leave Claude guessing.

![Underlines while typing](docs/underlines.png)

## Install (about 5 minutes)

Prompt Carat isn't in the Chrome Web Store yet, so for now you load it yourself. Once the store approves it, installing from the Chrome Web Store will replace both ways below, and updates will arrive on their own. It works in Chrome and in other Chromium browsers such as Edge, Brave and Arc.

### Recommended: GitHub Desktop (updates are Pull, then ↻)

1. Install **[GitHub Desktop](https://desktop.github.com)** and open it.
2. In GitHub Desktop, choose **File → Clone repository → URL**, paste `https://github.com/lindsayguvenc-coder/prompt-carat`, and pick a **Local path** you'll keep (not Downloads), because Chrome runs the extension from there. Click **Clone**.
3. In Chrome, go to `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the **`extension`** folder inside the `prompt-carat` folder you just cloned. Pick `extension` itself, not the `prompt-carat` folder above it.
5. Pin the tanzanite gem from Chrome's puzzle-piece menu if you like, then open any claude.ai chat. A small bar appears above the text box.

**Updating:** in GitHub Desktop, with **prompt-carat** chosen as the current repository, click **Fetch origin**, then **Pull origin** if it appears. Then press ↻ on the Prompt Carat card in `chrome://extensions`. Your gems and settings are kept. Don't edit files inside the cloned folder, or Pull can get stuck.

### Fallback: download the zip

Use this if you don't want GitHub Desktop.

1. **[Download prompt-carat-extension.zip](https://github.com/lindsayguvenc-coder/prompt-carat/raw/main/dist/prompt-carat-extension.zip)** and unzip it. You'll get a folder called `prompt-carat`. Move that folder somewhere you'll keep it (not Downloads), because Chrome runs the extension from it.
2. In Chrome, go to `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `prompt-carat` folder.
4. Pin the tanzanite gem and open a claude.ai chat, as above.

**Updating:** extensions loaded this way don't update on their own. Download the zip again, replace the folder's contents (same folder, same place), then press ↻ on the Prompt Carat card in `chrome://extensions`. Your gems and settings are kept. Watch or star this repo to hear about new versions.

### Switching from the zip to GitHub Desktop

Chrome treats an extension loaded from a different folder as a new extension, so your treasure, stats and settings don't move over by themselves. Bring them with a backup:

1. In the old copy, open ⚙ and click **Export backup**. A file called `prompt-carat-backup-YYYY-MM-DD.json` goes to your browser's downloads folder.
2. In `chrome://extensions`, click **Remove** on the old Prompt Carat card.
3. Install with GitHub Desktop (steps above).
4. In the new copy, open ⚙, click **Import backup…** and choose the backup file. Then click the button again (it now says *Click again to replace with this backup*) within 15 seconds.
5. Paste your API key back into ⚙ → **Model check** and click **Save**. Backups never include the key.

## The model check (optional)

The quick rules are free and run entirely in your browser. For more, add a Claude API key in ⚙. It has to be a Claude key, because the model check talks to Claude's API, so a key from another AI service won't work. You can get one from the Claude Console. When you pause typing (or press **Check**), a model then reads your draft and the conversation. It works out what "it" or "the other one" actually points to, names the message number, and writes the fix. It also catches scrambled order and look-alike content, which the rules can't.

- **Test with a temporary key that has a spending cap.**
- A **daily check cap** (150 by default) is enforced in code: once you reach it, no more calls go out that day.
- The default model is `claude-haiku-5-5`. You can change it in ⚙.

## Using it

- **Put your cursor in an underline** to open its card. **Tab** accepts the fix and **Esc** dismisses it.
- **Enter is never touched.** It still sends your message exactly like normal.
- **Thread space %** estimates how full the conversation is. When old context starts crowding out what you're asking now, it suggests starting a new chat.
- **At most 3 underlines show at a time** (adjustable), ranked by what matters most to you right now.
- **Move the bar** by dragging its ⋮⋮ grip if it covers something. It remembers the spot, and double-clicking the grip puts it back. The – button shrinks it to a single gem.

### Profiles and sliders
Each profile is three sliders: **Quality** (did the answer work), **Efficiency** (how fast you get to done) and **Cost** (tokens). It comes with *Balanced*, *Get it right* and *Cost saver*, and you can add your own. Pick one from the bar's dropdown for a chat, or press **use for Project** to apply it to every chat in a claude.ai Project. A chat's own choice beats its Project's, which beats the default.

### Quiet and Off, per chat or per Project
- **Quiet (still learning):** no underlines, but your prompts and outcomes are still logged.
- **Off (nothing logged):** nothing is read, checked or logged in that chat.
- **Random quiet check** (optional): leaves a set % of prompts uncoached at random, so ⚙ → *Does the coach help?* can fairly compare coached and uncoached prompts.

![Off mode](docs/off-mode.png)

## Your numbers

Prompt Carat logs each prompt you send with the problems it had, then attaches what happened next. It never asks you to rate anything; outcomes come from what you already do:

- **Likes:** the private tanzanite gem next to each reply, claude.ai's thumbs up, or a next message like "perfect" or "thanks".
- **Redos:** Retry, editing and resending, or a next message like "no, I meant…".
- **Also tracked:** Claude having to ask you to clarify, Copy clicks, turns to done, and tokens per send.

For each problem type, ⚙ compares prompts **with** the problem against prompts **without** it. Each type is marked *paper* (still using the paper's ballpark), *early* or *calibrated*. Calibrated takes 20 judged prompts, borrowing the habit of running 20 points before trusting a new lab QC level. These numbers show a link, not proof of cause.

## Treasure 💎

It's graded on participation: **every prompt you send adds a gem**, and **every liked reply adds a tanzanite**. Gems are never taken away. When a chest fills (50 gems, adjustable), it tips out into a heap in your dragon's hoard, and a new chest opens.

![Treasure chest and hoard](docs/treasure.png)

![The dragon](docs/dragon.gif)

Your dragon is called **Sparkle-Butt** until you give it a name of your own (⚙ → Treasure).

Likes and accepted fixes sparkle. You can switch the sparkles off, and they stay off automatically if your computer is set to reduce motion.

![Like sparkle](docs/like-sparkle.png)

## Privacy

- **Everything stays in your browser** (Chrome extension storage) on your computer. There's no server and no analytics.
- **Your prompt text is never stored.** The log keeps a short fingerprint of each prompt, hashed keywords, which problem types it had, and counts. Details are in [SECURITY.md](SECURITY.md) and the [privacy policy](PRIVACY.md).
- **Your API key** sits in Chrome's extension storage, which isn't encrypted (true of most extensions), so use a key with a spending cap.
- **The model check is the only thing that leaves your computer.** When it's on, it sends your draft plus recent messages from the chat to Anthropic's API, using your own key. Turn it off and nothing leaves.
- **To read the whole conversation,** Prompt Carat uses the same data claude.ai loads in your signed-in tab. That data is part of claude.ai's internal plumbing, not a published feature, so it may change. If it ever breaks, Prompt Carat falls back to the messages visible on the page and marks the meter with `*`.
- **Off really is off:** no thread reads, no logging and no model calls in that chat.
- **Backups:** ⚙ → *Export backup* saves your treasure, stats and settings to a file. **Your API key is never included**, and an import can't set one either.
- **Removing the extension** deletes its data. Export a backup first if you want to keep your hoard.

## Safety: hard stops in code

The full list is in [SECURITY.md](SECURITY.md).

These are enforced in code and checked by the tests:

- It never sends a message, never presses Enter, never clicks claude.ai's buttons, and never inserts a line break.
- Your text only changes on a **real** Tab key press or a real click on Accept. Fake events from scripts are refused.
- Model suggestions are never applied on their own.
- Switching modes (for example Off → On) only responds to a real click or key press.
- The API key is only ever sent to `api.anthropic.com`.

## Development

```
node tests/rules.test.js         # rule engine
node tests/outcomes.test.js      # outcomes, profiles, calibration
node tests/hardstops.test.js     # safety checks on the code itself
node tests/weird-answers.test.js # broken, strange or hostile model replies and API errors
PC_API_KEY=... node tests/real-api-check.js   # 10 real scenarios against the API (needs `npm i undici`; use a temporary capped key)
node tests/dist.test.js          # the download zip matches the extension folder (rebuild: scripts/package.sh)
cd tests/e2e && npm install && npm run build
python3 run_test.py              # needs Playwright + Chrome (xvfb-run on Linux)
```

The browser tests load the extension into Chrome against a stand-in claude.ai page that uses a real ProseMirror editor, with the model and conversation data faked.

---

*Not affiliated with or endorsed by Anthropic. claude.ai can change at any time, and if it does, parts of this may stop working until updated.*

Made by **Lindsay LaMere**, built with Claude. MIT License.

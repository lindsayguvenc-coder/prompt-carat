# Chrome Web Store: ready-to-paste listing

Everything needed to publish Prompt Carat on the Chrome Web Store. Copy each field into the Developer Dashboard as written.

## One-time setup (you)
1. Go to **https://chrome.google.com/webstore/devconsole** and sign in with the Google account you want listed as the publisher.
2. Pay the one-time **$5** registration fee and accept the developer agreement.
3. Verify your contact email when asked.

## Upload
1. Click **New item** and upload **`store/prompt-carat-webstore.zip`**. It's in this folder, and `manifest.json` is at the top level, the way the store wants it.
2. Fill in the tabs below, then click **Submit for review**. Reviews usually take a few days. You'll get an email.

---

## Store listing tab

**Name** (comes from the extension): Prompt Carat

**Summary** (132 characters max):
> A spellcheck for your prompts on claude.ai, graded like a gem. Gem-colored underlines, Tab to fix, and a dragon guarding your hoard.

**Description:**
> Prompt Carat underlines the exact words in your claude.ai prompt that are likely to make the answer worse, while you type. Each kind of problem gets its own gem color, and Tab accepts the fix.
>
> What it catches (based on research on how prompt packaging affects model accuracy, Gupta, Liu & Zou, arXiv:2611.33197):
> • Amethyst: vague references ("redo it", "the latter")
> • Citrine: the question buried under a long paste
> • Emerald: a second task bolted on
> • Sapphire: pasted text that's unrelated to your ask
> • Ruby: steps out of order (optional model check)
> • Pink tourmaline: look-alike content that's easy to confuse (optional model check)
>
> It doesn't flag style: lowercase, fragments and jumping between topics are all fine.
>
> Also included:
> • A thread-space meter, and a nudge when a new chat would help
> • Profiles with sliders for quality, speed and cost, per chat or per claude.ai Project
> • Quiet or Off for any chat or Project
> • Your own numbers: which habits actually lead to redos or likes, from your own use
> • A treasure chest that fills with gems as you use it, and a small dragon who guards the full chests
>
> Privacy: everything stays in your browser. Your prompt text isn't stored. The optional model check uses your own Claude API key and sends the draft and recent messages only to Anthropic's API. There are no analytics and no server.
>
> Free and open source: https://github.com/lindsayguvenc-coder/prompt-carat
> Not affiliated with or endorsed by Anthropic.

**Category:** Productivity (if offered, the "Tools" subcategory)

**Language:** English

**Graphic assets** (all in this folder):
- Store icon (128×128): `../extension/icons/icon128.png`
- Screenshots (1280×800), in this order: `screenshot-1-fix-card.png`, `screenshot-2-gem-underlines.png`, `screenshot-3-tanzanite-like.png`, `screenshot-4-quiet-off.png`, `screenshot-5-treasure.png`
- Small promo tile (440×280): `promo-tile-440x280.png`

**Official URL / homepage:** https://github.com/lindsayguvenc-coder/prompt-carat
**Support URL:** https://github.com/lindsayguvenc-coder/prompt-carat/issues

---

## Privacy tab

**Single purpose description:**
> Prompt Carat helps people write clearer prompts on claude.ai by underlining likely problems in the message box as they type, offering fixes, and showing their own prompt habits over time.

**Permission justifications:**
- **storage:** Saves the user's settings, profiles, treasure and a prompt log on their device. The log keeps fingerprints and counts only, never prompt text.
- **Host permission claude.ai:** Needed to read the message box as the user types, draw underlines over it, and read the current conversation (read-only) so references like "it" can be resolved.
- **Host permission api.anthropic.com:** Used only for the optional model check, with the user's own API key.

**Are you using remote code?** No. All code is included in the package.

**Data usage**, what to tick:
- ☑ **Website content:** reads the prompt being typed and the current claude.ai conversation, to check the prompt.
- ☑ **Authentication information:** the user's own Claude API key, if they choose to add one. It's stored only in their browser and sent only to api.anthropic.com.
- Leave everything else unticked.

**Certify all three:**
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes

(Sending the draft to Anthropic's API is part of the single purpose and only happens when the user adds their own key, which fits the "approved use cases" wording.)

**Privacy policy URL:** https://github.com/lindsayguvenc-coder/prompt-carat/blob/main/PRIVACY.md

---

## Distribution tab
- **Visibility:** Public. Pick **Unlisted** if you'd rather only people with the link can find it at first.
- **Regions:** All regions.
- **Pricing:** Free.

## After it's approved
- Add the store link to the top of the README (I can do this; just send me the link).
- **Updating:** run `scripts/package.sh`, bump the version in `extension/manifest.json`, then upload the new `store/prompt-carat-webstore.zip` under **Package → Upload new package**. People who installed from the store get it automatically.

# Prompt Carat privacy policy

*Last updated: December 2, 2026*

Prompt Carat is a free, open-source browser extension made by Lindsay LaMere. It has no server, no accounts, no analytics and no ads.

## What it reads
- **On claude.ai only:** the text you're typing in the message box, and the conversation you're in (read-only, from the same data claude.ai already loads in your tab). It uses these to underline likely problems in your prompt.
- **Nothing else:** it doesn't read other websites, your browsing history or your tabs.
- **In chats or Projects you set to Off,** it reads nothing.

## What it stores
Everything is stored in your browser's extension storage, on your device:
- For each prompt you send: a short fingerprint, hashed keywords, which problem types were present, and counts (such as length and estimated tokens). **Your prompt text isn't stored.**
- Your likes and redos, your treasure, your profiles and settings.
- Your Claude API key, if you add one.

Removing the extension deletes all of it. You can export a backup at any time, and it never includes your API key.

## What it sends, and to whom
- **Only if you add your own Claude API key and the chat is coached:** your draft and recent messages from the current chat are sent to Anthropic's API (`api.anthropic.com`) so a model can check the prompt. Anthropic's handling of API data is covered by Anthropic's own terms and privacy policy.
- **Nothing is sent to the developer** or to anyone else. There is no tracking.

## Data sale and use
Prompt Carat doesn't sell or transfer your data, doesn't use it for advertising or credit decisions, and uses it for nothing beyond what's described above.

## Contact
Questions or concerns: open an issue at https://github.com/lindsayguvenc-coder/prompt-carat/issues, or report privately under the repo's **Security** tab.

*Prompt Carat is not affiliated with or endorsed by Anthropic.*

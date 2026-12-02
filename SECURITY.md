# Security and privacy

Prompt Carat is a small hobby project, but it runs on a page where people type private things, so it's built to be careful. This page lists what it does and doesn't do. The tests in `tests/` check most of it.

## What it can access
- **Permissions:** `storage` only, plus two sites: `claude.ai` (to read the text box and the conversation you're in) and `api.anthropic.com` (for the optional model check). Nothing else: it doesn't read your tabs, your browsing history or other sites.
- **On claude.ai it only reads.** Every request it makes there is a read (GET) of the same conversation data claude.ai already loads in your tab. It never posts, sends, edits or deletes anything on claude.ai.
- **Off means off.** In a chat or Project set to Off, it doesn't read the conversation, call the model or log anything. It works out which Project a chat is in from the page and the chat list, never from your messages.

## What it stores (in your browser only)
- **Prompt log:** for each prompt you send, a short *fingerprint* (used to match a like to the prompt it answered), *hashed* keywords (used to tell when you've changed topics), which problem types were present, and counts such as length and estimated tokens. **Your prompt text isn't stored.**
- **Treasure, profiles and settings.**
- **Your API key,** if you add one. It's kept in Chrome's extension storage, which (like most extension data) is not encrypted. Use a key with a spending cap, and delete it in the Claude Console when you're done.
- **Removing the extension** deletes all of it. *Export backup* saves everything except your API key.

## What leaves your computer
- **Only the model check,** and only if you've added a key and the chat is coached (not Quiet or Off). It sends your draft and recent messages from the current chat to `api.anthropic.com` using your key. A daily cap (150 by default) blocks further calls once reached.
- **No analytics, no tracking and no server of ours.**

## Safety rules in the code
- It never sends a message, never touches Enter, never clicks claude.ai's buttons and never inserts line breaks.
- Text only changes on a real Tab press or a real click on Accept. Fake key presses or clicks from scripts are refused.
- Anything the model returns is treated as untrusted. It's trimmed, type-checked, shown as plain text and never applied automatically.
- Imported backups are treated as untrusted too. Every value is rebuilt with the right type, and an API key inside an import is ignored.
- It loads no remote code.

## Reporting a problem
If you find a security or privacy issue, please open a GitHub issue. If it's sensitive, use **Security → Report a vulnerability** on the repo page instead, which keeps the report private.

*Not affiliated with or endorsed by Anthropic.*

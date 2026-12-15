# Perchance API findings

Checked on 2026-12-15. Sources: perchance.org pages and the Perchance Terms of Service (last updated July 18, 2026), as indexed by search. Re-check before relying on any of this.

## Conclusion

**No official, documented Perchance API for text or story generation was found, so Storyloom does not integrate with Perchance.**

- Perchance's only documented developer-facing API found is the **Image API v1** (perchance.org/perchance-ai-api). It generates images, not text. It is designed to run in the browser through a hidden iframe and `postMessage`, so it cannot be called from this app's server, and it does not cover story writing. Its page content could not be fully fetched during this check, so details come from search snippets.
- Third-party sites and repositories that call Perchance's internal endpoints are **unofficial reverse engineering**. They are not Perchance-supported and are not used here.
- The Terms of Service (§3, user representations) say users will not "access the Services through automated or non-human means, whether through a bot, script or otherwise." Building a server-side story generator on Perchance's web endpoints would conflict with that term, so it is not implemented.

## What this app does instead

Storyloom has a provider interface (`src/lib/story/providers/`). The server chooses a writer from environment variables:

1. **Demo writer** (default, no credentials). A deterministic template generator. It is not a language model. Its output is labelled "Demo" in the UI, in proposals, and on stories that contain demo text.
2. **OpenAI-compatible writer** (optional). Calls `POST {STORY_API_BASE_URL}/chat/completions` with a bearer key from the server environment. See `README.md`.

If a Perchance API is ever documented for this use, a new file in `src/lib/story/providers/` plus a branch in `resolveWriter` is the only integration point needed. Its terms would need to permit this use first.

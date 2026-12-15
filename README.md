# Storyloom

Storyloom is a responsive story-writing studio. You describe a story, generate a draft, then continue it, rewrite single paragraphs, regenerate, edit, undo, copy, and download. Your library is saved in this browser.

It is **not affiliated with Perchance**. See `docs/PERCHANCE-API.md` for why no Perchance integration is included.

## Quick start (no credentials needed)

Requirements: Node.js 20.9+ and npm.

```bash
npm install
npm run build
npm run start      # http://localhost:3000  (or npm run dev for development)
```

The app runs in **demo mode** by default. A banner says so, and every demo draft is labelled. Demo mode uses a deterministic template writer, not a language model.

## Using the app

1. **Create story**: enter an optional premise, then pick genre, tone, point of view, tense, audience, length, and optional character and setting notes. Defaults are filled in for anything you skip.
2. Review the **proposal**. Nothing changes until you choose **Use this draft**, **Add to end of story**, or **Replace paragraph**.
3. **Continue story** adds new paragraphs at the end. An optional direction field steers the next part.
4. **Rewrite** on any paragraph opens a small form with an optional direction. The rewrite is shown as a proposal first.
5. **Regenerate** proposes a new version of the whole story.
6. **Edit text** for manual changes. **Undo** restores the previous version of the story, including before an accepted proposal or a manual edit.
7. **Copy**, **Download .md**, and **Download .txt** export the story. **Save now** forces a save, but changes also save automatically.

Drafts and settings survive reloads. Generation can be cancelled while it runs, and errors keep your text unchanged.

## Configuration

All configuration is server-side environment variables. None of them are read by the browser, and none are prefixed with `NEXT_PUBLIC_`. Copy `.env.example` to `.env.local` (git-ignored) and fill in values.

| Variable                   | Purpose                                                                |
| -------------------------- | ---------------------------------------------------------------------- |
| `STORY_PROVIDER`           | `demo` (default) or `openai-compatible`.                               |
| `STORY_API_BASE_URL`       | Base URL including the version path, e.g. `https://api.openai.com/v1`. |
| `STORY_API_KEY`            | Secret key. Server-side only.                                          |
| `STORY_MODEL`              | Model name your provider lists for chat models.                        |
| `STORY_REQUEST_TIMEOUT_MS` | Timeout per provider call (default `60000`).                           |

If `openai-compatible` is selected but a value is missing, the app says which setting is missing and generation returns a "not configured" error. It does **not** silently fall back to demo mode, so you never mistake demo text for live output.

Any service that implements `POST /chat/completions` in the OpenAI format can be used. Check your provider's terms and billing before using a live key. The server sends story text to that provider, and nothing is stored by Storyloom itself.

## Architecture

- **Next.js (App Router) + TypeScript.** Server routes hold all provider secrets.
- `POST /api/story`: validates the request (size limit 200 KB, field types and lengths, enum values), calls the selected writer with a timeout and cancellation, normalises the output, and maps provider errors to safe messages (rate limits return `Retry-After`).
- `GET /api/status`: reports which writer is active, without credentials or configuration values.
- `src/lib/story/`: shared types, validation, prompt building, providers, and text helpers. Pure TypeScript with unit tests.
- `src/lib/client/`: localStorage library (with quota and corruption handling), API client, and export helpers.
- `src/components/studio/`: UI components.
- Story text is always rendered as plain text. Model output is never interpreted as HTML.

## Scripts

```bash
npm run dev         # development server on 0.0.0.0:3000
npm run build       # production build
npm run start       # serve the production build on 0.0.0.0:3000
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint (Next.js rules)
npm run format:check
npm test            # Vitest unit and route-handler tests (60 tests)
```

## Testing

Automated tests cover: settings and request validation, deterministic demo output with tense and point-of-view agreement, output normalisation, the OpenAI-compatible adapter (with mocked HTTP for success, 401, 429, 5xx, timeouts, cancellation, and empty replies), configuration resolution, the request handler's status mapping, prompt construction (including tag-injection neutralising), library persistence, and paragraph editing helpers.

The UI was also exercised end to end in headless Chromium against both the demo configuration and a local stand-in for an OpenAI-compatible endpoint. The run covered create, accept, continue, rewrite, regenerate, discard, undo, manual edit, reload persistence, library open and delete, a simulated rate limit with the draft kept, cancel, offline state, and a 390 px mobile layout.

## Limitations

- **No live model is included.** Without configuration, all text comes from the demo template writer. Its output is repetitive and formulaic by design.
- **Library is per browser.** It lives in localStorage (about 5 MB in most browsers). Clearing site data deletes it. Export important stories.
- **No accounts, sync, or sharing.**
- **No server-side rate limiting** on `/api/story`. Put it behind your own gateway if the app is exposed publicly.
- Live-model behaviour (quality, speed, content safety) depends on the provider you configure. The app only checks that responses are non-empty text.
- Only the demo path and a mocked OpenAI-compatible endpoint were tested. No real third-party provider account was used.

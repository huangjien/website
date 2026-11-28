# AI Model Failover Design

**Status:** Designed and implemented, then parked. The AI tab was removed from this
repository in Phase 36 (`352b624`, tag `lastAiTab`), so the feature has no home in
`main`. The code survives in git history and this document.

**Created:** 2026-11-28
**Related commits:** `5174103` (implementation, in `main`'s history),
`3e81b71` (locale keys), `352b624` (removes the AI tree again)

---

## 1. Problem

A blog visitor sends a chat message. The AI provider rejects the request because
the model hit its usage limit. Today the visitor sees an error and the answer is
lost, even though the account has other usable models.

**Goal:** when a model hits a usage limit, another healthy model answers the same
request, and the visitor is told which model actually answered.

## 2. Mechanism

```text
POST /api/chat { model: "gpt-4o" }
  │
  ├─ resolveChain("gpt-4o", catalog, cooldowns)      → ["gpt-4o", "gpt-4.1", "gpt-4o-mini"]
  │
  └─ for each candidate (max 3):
       ├─ streamText({ model, maxRetries: 0 })
       ├─ probe the UI chunk stream                     ← commit point
       │    ├─ content chunk  → COMMIT: write headers, flush buffered chunks, stream on
       │    └─ error chunk    → classify → cooldown → next candidate
       └─ all candidates exhausted → 429 to the client
```

**Cooldown registry:** an in-memory `Map` in `src/lib/ai/failover.js`
(`modelId → { kind, openUntil }`). Same trade-off as `src/lib/rateLimit.js`:
per-instance state, not shared between serverless instances.

**Chain order:** the requested model, then same-tier models from the curated
catalog, then the rest — capped at `FAILOVER_POLICY.maxCandidates` (3) to bound
added latency.

**Client signal:** the response carries `X-AI-Model` and, when a swap happened,
`X-AI-Fallback-From`. The chat transport reads both and raises a toast
("AI limit reached on {{from}} — continuing with {{to}}", in all 12 locales).

## 3. Error classification

Only structured fields are read — never error messages.

| Provider error                        | Signal                           | Class        | Cooldown | Failover |
| ------------------------------------- | -------------------------------- | ------------ | -------- | -------- |
| Model rate limit                      | 429                              | `rate_limit` | 60 s     | yes      |
| Billing quota exhausted               | 429 + `type: insufficient_quota` | `quota`      | 30 min   | yes      |
| Provider overloaded                   | 5xx                              | `overloaded` | 30 s     | yes      |
| Anything else (validation, auth, 4xx) | —                                | `other`      | none     | no       |

`retry-after` is honored, capped at 5 minutes. Quota exhaustion is key-level
(the whole catalog shares one API key), so it cools every model at once.

## 4. The part that is easy to get wrong

**The commit point cannot be the first chunk.** Verified against the real AI SDK
v7 (`ai@7.0.183`), not assumed:

1. `toUIMessageStream()` emits `start` and `start-step` **before** the provider
   request is sent. Committing on the first chunk commits to a model that has
   not answered yet.
2. A provider error arrives as an `{"type":"error"}` **chunk**. The stream then
   closes normally — `reader.read()` does **not** reject.
3. The structured error (`statusCode`, `data.error.type`, `retry-after`) is only
   reachable through `toUIMessageStream({ onError })`.

So the commit point is the first **content** chunk (`text-delta`, `reasoning-delta`,
tool calls). Chunks before it are buffered and flushed to the client at commit
time. An error chunk before any content is the failover signal.

The first implementation (`5174103`) probed with `await reader.read()` inside a
`try/catch`, assuming the provider error would reject the read. Because it does
not, that version committed on the `start` chunk and **the failover never fired**.
`docs/design/ai-model-failover-fix.patch` is the correction.

## 5. Files

Implemented in `5174103` (+ locale keys in `3e81b71`):

| File                            | Role                                              |
| ------------------------------- | ------------------------------------------------- |
| `src/lib/ai/failover.js`        | chain resolution, error classification, cooldowns |
| `src/lib/ai/uiStreamProbe.js`   | commit-point probe (in the fix patch)             |
| `src/pages/api/chat.js`         | candidate loop, headers, failover logging         |
| `src/lib/ai/chatTransport.js`   | reads the fallback headers, triggers the toast    |
| `src/pages/ai.js`               | shows the toast                                   |
| `src/config/ai-models.js`       | `FAILOVER_POLICY.maxCandidates`                   |
| `src/locales/*.json` (12 files) | `ai.fallback_toast`                               |

Tests: `src/lib/ai/__tests__/failover.test.js` (14),
`src/lib/ai/__tests__/uiStreamProbe.test.js` (8),
`src/__tests__/api/chat.test.js` (handler paths).

## 6. Verification

- Algorithm verified against the **real AI SDK** with `MockProviderV4`
  (`ai/test`): a 429 yields `failover` with the structured error captured
  (`statusCode: 429`, `type: rate_limit_exceeded`, `retry-after: 30`); a healthy
  model yields `commit` at the content chunk; an empty response yields `commit`
  at stream end.
- Jest: 1275 tests pass across 102 suites in the AI-era tree. One suite
  (`src/__tests__/api/transcribe.test.js`) cannot load because `http-proxy` is
  no longer installed — an artifact of the Phase 36 dependency prune, not a
  regression.

## 7. How to bring it back

The AI-era tree is intact in history, so the cheapest path is to restore the
feature and take the failover with it:

```bash
git checkout lastAiTab -- src/lib/ai src/pages/ai.js src/pages/api/chat.js \
  src/config/ai-models.js src/pages/api/auth src/components/Chat.js \
  src/locales src/__tests__
# then apply the correction (the first implementation has the bug in §4):
git apply docs/design/ai-model-failover-fix.patch
```

If the AI tab is rebuilt from scratch instead, re-apply the failover on top of
the new `/api/chat`: take `src/lib/ai/failover.js` and `src/lib/ai/uiStreamProbe.js`
from `5174103`, and copy the candidate loop from `src/pages/api/chat.js` in the
same commit.

The AI SDK packages are still in the local pnpm store
(`ai@7.0.183`, `@ai-sdk/openai@4.0.125`, `@ai-sdk/react@4.0.188`), so an offline
install of the AI-era `package.json` is possible.

## 8. Open decisions (if it returns)

- **Cross-provider tail.** A key-level quota (`insufficient_quota`) only clears
  with a different provider or key. The chain is same-provider today; adding an
  Anthropic tail needs `@ai-sdk/anthropic` and a second key.
- **Consent.** Failover is always on with a toast. A user-level opt-out
  (`allowFallback` in `ai:settings`) would need a header or body flag.
- **Scope.** Only chat. `/api/tts` and `/api/transcribe` had the same gap.

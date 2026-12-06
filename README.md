# Personal Website

> A modern, full-featured personal website and blog built with Next.js

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38BDF8?style=flat-square&logo=tailwind-css)

[![Renovate](https://img.shields.io/badge/Renovate-enabled-brightgreen?style=flat-square&logo=renovatebot)](https://renovatebot.com)
[![Dependabot](https://img.shields.io/badge/Dependabot-enabled-025E8C?style=flat-square&logo=dependabot)](https://github.com/dependabot)
![Node >=20.19](https://img.shields.io/badge/node-%3E%3D20.19-339933?style=flat-square&logo=node.js)

A production-ready personal website featuring multilingual support, authentication, and dark mode. Deployed on Cloudflare Workers.

## 🚀 Features

| Category    | Features                                                          |
| ----------- | ----------------------------------------------------------------- |
| **Core**    | Multi-language support (i18n), Dark/Light theme                   |
| **Auth**    | GitHub & Google OAuth authentication via NextAuth.js              |
| **Content** | Blog posts, Comments system, Issue tracking, YouTube video embeds |
| **PWA**     | Progressive Web App with service worker                           |
| **Testing** | 900+ unit tests with Jest                                         |

## 🛠 Tech Stack

```
┌─────────────────────────────────────────────────────────────┐
│  Frontend          │  Backend           │  Infrastructure  │
├────────────────────┼────────────────────┼──────────────────┤
│  Next.js 16        │  Next.js API       │  Google Cloud    │
│  React 19          │  Node.js           │  Cloud Run       │
│  TypeScript        │  NextAuth.js       │  Docker          │
│  Tailwind CSS      │  Jest              │  GitHub Actions  │
└─────────────────────────────────────────────────────────────┘
```

## 📦 Installation

```bash
# Clone the repository
git clone https://github.com/huangjien/website.git

# Install dependencies
pnpm install

# Start development server
pnpm dev
```

## 🔧 Configuration

Configure environment variables:

```bash
# Authentication
NEXTAUTH_URL=https://your-domain.com
NEXTAUTH_SECRET=your-secret-key
GITHUB_CLIENT_ID=your-github-client-id
GITHUB_CLIENT_SECRET=your-github-client-secret

# GitHub API (for blog content)
GITHUB_TOKEN=your-github-token
GITHUB_REPO=https://api.github.com/repos/username/repo

# Blog owner allowlist. Every signed-in user can create a blog Issue.
# This list only decides who may inject a local dev session.
BLOG_AUTHOR_EMAILS=your-email@example.com

```

## 🗂 Admin tabs

`/admin` hosts the tabbed admin hub (Settings, Backlog, Projects, Assets, Tokens). The Backlog/Projects/Assets/Tokens tabs are fed by the Cloudflare data-api worker through session-guarded server proxy routes (`/api/data-api/*`), so worker tokens never reach the browser. See [the implementation plan](docs/plans/2026-12-06-admin-tabs-implementation-plan.md) for details.

Required environment variables (see `.env.local.example`):

- `DATA_API_BASE_URL` — worker base, default `https://data.huangjien.com/api/v1/`
- `DATA_API_TOKEN` — business token (read scope); create with `node services/data-api/token.mjs --local create website read 30`
- `DATA_API_ADMIN_KEY` — the worker's `TOKEN_ADMIN_SECRET`, powers the Tokens tab

Without these the tabs show a "not configured" error state instead of data.

## 📺 Embedding YouTube videos

In any article, comment, or editor preview body:

1. **Paste a YouTube link** — `youtube.com/watch?v=…`, `youtu.be/…`, `youtube.com/shorts/…`, `youtube.com/live/…`, or an `/embed/` URL. Bare links and `[link text](url)` both render as a responsive, lazy-loaded player served from `youtube-nocookie.com`. With `[link text](url)` the link text becomes the video title.
2. **Or paste the standard `<iframe>` embed snippet.** Only YouTube iframes are kept; any other iframe in raw markdown is dropped for safety.

For a thumbnail instead of a player:

```markdown
![](https://img.youtube.com/vi/VIDEO_ID/maxresdefault.jpg)
```

## 🚢 Deployment Topology

Production uses a Cloud Run edge topology:

- Cloud Run custom domain and HTTPS termination
- Nginx edge runtime container
- Tailscale sidecar container
- Home-hosted Next.js container as upstream over tailnet route
- Static maintenance fallback page (`503`) if home upstream is unavailable

Required deployment secrets for CI/CD:

- `GCP_PROJECT_ID`
- `GCP_SA_KEY`
- `DOCKER_PASSWORD`
- `HOME_UPSTREAM_HOST`
- `HOME_UPSTREAM_PORT`
- Secret Manager secret named `TS_AUTHKEY`

Least-privilege IAM baseline:

- Deploy service account:
  - `roles/run.admin`
  - `roles/iam.serviceAccountUser` (runtime service account only)
  - `roles/secretmanager.secretAccessor` (only for `TS_AUTHKEY`)
- Runtime service account:
  - `roles/secretmanager.secretAccessor` (only for `TS_AUTHKEY`)

Deployment guardrails in CI:

- Required secret/value assertions before deploy
- Numeric validation for `HOME_UPSTREAM_PORT`
- Rendered manifest placeholder resolution check

Tailscale setup checklist:

1. Create tag `tag:cloud-run-edge` in Tailscale ACL policy.
2. Allow `tag:cloud-run-edge` to reach home app node on fixed app port.
3. Create ephemeral auth key scoped to the tag.
4. Store key in GCP Secret Manager as `TS_AUTHKEY`.
5. Grant Cloud Run service account Secret Manager access.
6. Set `HOME_UPSTREAM_HOST` and `HOME_UPSTREAM_PORT` in GitHub secrets.

Rollback command sequence:

```bash
gcloud run revisions list --service=blog --region=europe-west1
gcloud run services update-traffic blog --region=europe-west1 --to-revisions <previous-revision>=100
```

Proxy reliability baseline:

- Retries: 2 (3 total attempts)
- Retry statuses: 502/503/504
- Connect timeout: 3s
- Send/read timeout: 30s

Reliability simulation check:

```bash
./scripts/phase32-verify.sh
```

## 🤖 Dependency Automation

This repo runs **two** dependency bots in parallel so updates keep flowing even if one is disabled:

| Bot                       | Scope                                                                    | Config                                             |
| ------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------- |
| **Renovate** (primary)    | npm (pnpm), devcontainer images/features, GitHub Actions, OSV advisories | [`.github/renovate.json`](.github/renovate.json)   |
| **Dependabot** (fallback) | Same scope, narrower grouping                                            | [`.github/dependabot.yml`](.github/dependabot.yml) |

Schedule: weekly on Mondays, 06:00 UTC. PRs auto-request review from `@huangjien` via [`CODEOWNERS`](.github/CODEOWNERS).

### Auto-issue on Renovate failure

If Renovate itself fails (rate limit, bad config, repo-access error, etc.), it auto-opens a GitHub issue labeled `renovate` + `bot-failure`, assigned to `@huangjien`. The issue auto-closes on the next successful run, so this only surfaces during actual outages. Configured under `repositoryIssues` in `renovate.json`.

### Bot-silence detector (catches the "quietly died" case)

[`.github/workflows/bot-silence-detector.yaml`](.github/workflows/bot-silence-detector.yaml) runs every **Monday at 12:00 UTC** (6 h after Renovate's scheduled run). If neither Renovate nor Dependabot has opened or updated a PR in the last 7 days, it auto-opens a `bot-silence` issue assigned to `@huangjien`. The issue auto-closes once bot activity resumes, so it only fires during actual outages.

> Why an Issue and not an auto-PR? "The bot is silent" isn't a code change — an auto-PR would be empty content with a misleading diff. An Issue is the right primitive.

### Renovate notifications (Slack / Discord)

Renovate POSTs a JSON payload to a webhook on every PR opened/merged/closed and on errors. Setup instructions for Slack, Discord, MS Teams, and generic webhooks: [`.github/renovate-notifications.md`](.github/renovate-notifications.md).

The webhook URL is read from the `RENOVATE_WEBHOOK_URL` GitHub secret, so the endpoint never lands in the repo.

### Manual guard: `engines.node` floor

A separate CI workflow ([`.github/workflows/engines-node-guard.yaml`](.github/workflows/engines-node-guard.yaml)) blocks any PR that lowers `engines.node` below Node 20. The current floor is `>=20.19.0`.

## 📝 License

Copyright © 2025 [Jien Huang](https://github.com/huangjien). All rights reserved.

---

<div align="center">

[![GitHub](https://img.shields.io/badge/GitHub-huangjien-181717?style=flat-square&logo=github)](https://github.com/huangjien)
[![Email](https://img.shields.io/badge/Email-huangjien@gmail.com-D14836?style=flat-square&logo=gmail)](mailto:huangjien@gmail.com)
[![Website](https://img.shields.io/badge/Website-www.huangjien.com-4285F4?style=flat-square&logo=google-chrome)](https://www.huangjien.com)

</div>

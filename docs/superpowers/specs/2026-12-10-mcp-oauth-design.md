# MCP: sign in with Google instead of a personal token — design (2026-12-10)

Status: **approved 2026-12-10** (redirect allowlist, 90-day idle grant, personal tokens kept as Advanced — all as recommended) · branch `feat/mcp-skills-server` · builds on `2026-12-09-skills-mcp-server-design.md`

## Intent
Connecting an AI tool today means: create a token on `/connect`, copy it, run a terminal command with the token in it,
and press Renew every 90 days. That is hard for non-developers, and the token has already leaked into chat twice during
testing. The MCP standard has a built-in login flow (OAuth 2.1) that Claude Code and Claude Desktop both support:
the user adds the server by URL only, a browser opens, they sign in with their company Google account and click Allow.
The tool then keeps itself signed in.

Success looks like:
- Setup is one line with no secret in it: `claude mcp add --transport http ai-lib https://wolfy-ai-library.web.app/mcp`
  (Claude Desktop: Settings → Connectors → Add custom connector → paste the URL).
- No Renew button for normal users; no token ever passes through a person's hands or a chat window.
- Claude Desktop works (today it cannot: its connector UI expects OAuth).

## Goals / non-goals / anti-goals
- **Goals:** OAuth login for the existing `/mcp` server; same company gate as the web (`@arise.tech`, `@infinitaskt.com`,
  verified email, a role in `/users`); a list of connected apps on `/connect` with Revoke.
- **Non-goals:** changing the four MCP tools; scopes per tool (one scope covers search + install); SSO with the intranet.
- **Anti-goals:** anything that lets a non-company account get a working token; a login that an attacker can trick a
  user into granting to the attacker's app (see "Redirect allowlist"); breaking people already using personal tokens.

## Approaches
1. **Own minimal OAuth authorization server in Cloud Functions (picked).** Endpoints for metadata, client registration,
   authorize, token. Login itself reuses the web app's Google sign-in. Fits the standard exactly, so every MCP client
   that supports OAuth works with no per-client setup.
2. Google as the authorization server directly. Rejected: Google does not support dynamic client registration, so each
   AI tool would need a pre-registered Google client id, and the MCP server would have to trust Google ID tokens issued
   to other apps. Claude Desktop's connector UI cannot be given a client id.
3. Firebase Auth / Identity Platform as the authorization server. Rejected: it is not a general OAuth server for
   third-party clients (no authorization-code + PKCE + registration endpoints).

## How it works (the flow)
```
AI tool ──POST /mcp (no token)──────────────▶ 401 + WWW-Authenticate: resource_metadata=…/.well-known/oauth-protected-resource
AI tool ──GET  /.well-known/oauth-protected-resource ─▶ { resource: <site>/mcp, authorization_servers: [<site>] }
AI tool ──GET  /.well-known/oauth-authorization-server ─▶ endpoints, S256, grant types
AI tool ──POST /oauth/register {redirect_uris, client_name} ─▶ client_id (public client, no secret)
browser ──GET  /oauth/authorize?client_id&redirect_uri&code_challenge&state&resource
        └─302─▶ /oauth/consent (SPA page) → Google sign-in (company gate) → "Allow <client> to search and install
                skills as <email>?" → Allow → callable oauthApprove → redirect_uri?code=…&state=…
AI tool ──POST /oauth/token (code + code_verifier) ─▶ access token (1 h) + refresh token
AI tool ──POST /mcp  Authorization: Bearer <access> ─▶ works as today
AI tool ──POST /oauth/token (refresh_token) ─▶ new access + NEW refresh (rotation), silently, forever while used
```

## Parts decided (my calls unless marked "theirs")
- **Where:** the same `skillsMcp` function serves `/.well-known/oauth-protected-resource[/mcp]`,
  `/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/authorize`, `/oauth/token` (routing by path, like
  `/mcp/download/`). Hosting rewrites for those paths in `firebase.json` + `firebase.test.json`. `/oauth/consent` is a
  SPA route (`main.jsx`) — must not be rewritten to the function. Pure rules in `functions/skillsMcp/oauthRules.js`.
- **Clients** `/mcpOAuthClients/{clientId}` = `{ name, redirectUris[], createdAt, lastUsedAt }`. Registration is open
  (the standard needs it) but rate-limited per IP and **redirect URIs must be on the allowlist** (below).
- **Redirect allowlist (approved):** loopback only (`http://localhost:*`, `http://127.0.0.1:*`, any port, per
  RFC 8252 — Claude Code, Codex and other CLIs) and `https://claude.ai/api/mcp/auth_callback` +
  `https://claude.com/api/mcp/auth_callback` (Claude Desktop / claude.ai). Without an allowlist, anyone can register an
  app that sends the code to their own website and phish a colleague into clicking Allow.
- **Authorize:** requires `response_type=code`, `code_challenge_method=S256`, a registered exact `redirect_uri`,
  `resource` = our `/mcp` URL when given. Bad client or redirect → error page, never a redirect.
- **Consent page:** company gate exactly as the web (`useAuth`, verified email, role). Shows the app name, the host it
  returns to (`localhost` / `claude.ai`), the signed-in email and what it can do. Allow → callable `oauthApprove`
  re-checks everything server-side and issues the code.
- **Codes** `/mcpOAuthCodes/{sha256}` = `{ clientId, uid, email, redirectUri, codeChallenge, resource, expiresAt (60 s),
  usedAt }`, single use (transaction).
- **Tokens:** access token = 1 hour, stored like today in `/mcpTokens/{sha256}` with `kind:'oauth'`, `clientId`,
  `grantId`; prefix `ailibo_` (`looksLikeToken` accepts both prefixes). Refresh token = rotated on every use, stored in
  `/mcpOAuthRefresh/{sha256}` with `grantId`; replaying a used refresh token revokes the whole grant (theft detection).
- **Session length (approved):** a grant stays alive while used and dies after **90 days without use**
  (same number as personal tokens). Every refresh re-checks role + company email, so removing someone's role cuts
  them off within an hour.
- **Grants** `/mcpOAuthGrants/{grantId}` = `{ uid, email, clientId, clientName, createdAt, lastUsedAt, revokedAt }` —
  this is what `/connect` lists as "Connected apps" with Revoke (revokes refresh + live access tokens).
- **Download links:** the ticket stores `grantId` (OAuth) or `tokenHash` (personal token); the re-check uses the grant,
  so a link issued in the last minutes of a 1-hour access token still works.
- **Personal tokens stay (approved)** as "Advanced" on `/connect` for tools without OAuth support. Expiry
  reminders keep applying to them only; OAuth needs none (it renews itself; after 90 idle days the tool just opens the
  browser again).
- **`/connect` page:** main path becomes "Add the server by URL" (per tool: command / Desktop steps), then "Connected
  apps"; tokens move under "Advanced: personal token".
- **Tests:** `verify-mcp-oauth.cjs` — metadata shape, registration allowlist, PKCE (wrong verifier, plain method,
  missing), code single use + 60 s expiry, redirect mismatch, refresh rotation + replay revokes grant, role removal stops
  refresh, company-domain gate, revoke from `/connect`. Then end-to-end on the test site with real Claude Code
  (`claude mcp add` without header → browser login) and Claude Desktop custom connector.

## Left to the builder
Exact error-page wording; registration rate-limit number; cleanup of expired codes/tokens (TTL policy or a sweep);
whether `/oauth/authorize` is a function 302 or served by the SPA directly.

## Security notes
- New public endpoints in `wolfy-481609` (still the open security-team topic, CLAUDE.md §10).
- Everything stored hashed; codes 60 s single use; PKCE S256 only; exact redirect match; allowlisted redirect hosts.
- The consent page is the only place a human grants access; it always shows who and where.

## Deploy (later, test first)
Test: functions + hosting via `scripts/deploy-test.sh`. Prod (ask first): rules unaffected (new collections are
server-only and default-deny), scoped functions `skillsMcp,oauthApprove` + hosting.

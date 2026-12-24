# Security fixes after the 2026-12-23 scan — 5 rounds (approved 2026-12-24)

Each round: attack test first, fix, emulator + offline tests, test site, then ask before production.

1. **Forged data at registration** (F6, F8, F10, F20, F28–F30, F37, F38, F61, F75, F82): create rule accepts only the
   fields the forms write, in their starting state; stored file must belong to the item; download name/type from a fixed
   list; mail/Teams only to company domains; document id always wins over a stored `id`.
2. **Site-wide breakage and chat** (F7, F11, F12, F17, F25, F32, F33, F43, F51, F57).
3. **Approval** (F13, F15, F16, F21, F46, F18): decisions checked server-side by Area; only admin approves own item;
   show cascaded items before approving.
4. **Leavers** (F41, F52, F59): admin Deactivate button that cuts the web session and MCP tokens.
5. **Low severity** (CSV, markdown links, prompt injection, the rest).

Owner actions outside code: ConfigRadar secrets (creator told), staff roster Google Sheet sharing (F62).

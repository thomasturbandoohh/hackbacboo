<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Signal rules, Telegram copy and the Lynxmetrics payload reader live in `src/lib/bacbo.ts` as pure functions with tests in `src/test/bacbo.test.ts`. Why: the betting rules must be testable without network or database.
- All Telegram and Lynxmetrics calls run in `src/lib/bot.server.ts`, reached through `src/lib/bot.functions.ts` (auth-protected). Why: tokens never travel to third parties from the browser and never get logged.
- The engine runs on the dashboard heartbeat (`syncBot`, every 5s) and claims each step with the `version` column on `bot_configs` before sending. Why: round cadence is faster than scheduled jobs allow, and two open panels must not double-send.
- Each account owns one `bot_configs` row and its `bot_logs`; RLS scopes both to the owner. Results that count for the daily score are log rows with `kind` set to `green` or `red`. `clearLogs` deletes every log row, results included, and `restoreDefaults` empties the config and the logs. Why: the owner wants "limpar" and "restaurar" to leave nothing behind.
- Single administrator: the login form is the only entry; `claimAccess` (`src/lib/access.functions.ts`) creates the account only while no auth user exists, public sign-up is disabled, and there is no Google sign-in, sign-up tab, email confirmation or password reset. Why: the owner is the only user and wants the first Gmail + password fixed. No default or hardcoded credentials.
- Field rules live in `src/lib/config-rules.ts` and run both in the form and on the server; `runFullCheck` (`bot.server.ts`) is the single connection test and also gates `setPower` before going online. Why: the owner wants one test that covers everything and a robot that cannot start misconfigured.
- Chat IDs pass through `normalizeChatId` (`config-rules.ts`) on blur and on save; Telegram's refusal reason is translated by `channelProblem` (`bacbo.ts`). Why: a pasted ID must never be rejected for stray characters, and "chat not found" must point at the bot's membership, not the format.

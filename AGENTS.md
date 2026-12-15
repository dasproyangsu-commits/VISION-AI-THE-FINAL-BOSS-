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

- Keep the decorative galaxy in the shared shell as a fixed, non-interactive layer with deterministic stars and CSS-only animation; this avoids hydration mismatches and respects reduced motion.
- Keep touch feedback in a browser-only effect using gesture-initiated Web Audio, with a persistent mute control and speech suppression; sound must never block navigation or spoken assistance.
- Keep camera detection browser-only with dynamically imported TensorFlow and explicit media controls; release tracks and detection resources when stopped or unmounted.
- Keep profile speech preferences in the account profile, and use them for automatic narration while keeping explicit Read aloud actions available.
- SOS saves fresh device coordinates through authenticated server functions with server-derived ownership and private same-account Realtime subscriptions; movement monitoring needs explicit sensor/location consent, runs only in the visible browser, and never claims confirmed receipt, fall detection, background monitoring, or native power-button access.
- Render first-visit onboarding as an unframed full-screen view in the shared shell with its own acknowledgement key; keep normal navigation hidden until it is dismissed.
- Keep Arduino distance sensing on the supplied L/C/R serial protocol; use Web Serial in browsers and the native Android USB-serial bridge in the APK. Present readings as informational, never as safe-route, approach-speed, or emergency detection.


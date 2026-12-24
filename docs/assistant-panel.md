# Assistant panel

Majed's personal assistant inside Kagu OS: a chat, an approvals inbox and urgent
pushes. The assistant itself (the "brain") runs on Majed's Mac and lives in the
`majed-assistant` repo. This repo only holds the panel.

## Who sees what

| Who | Sees |
| --- | --- |
| Majed (the owner) | Chat, Approvals, Urgent (his marks and every urgent push), "Mark urgent" buttons on debug tasks, projects and ideas |
| Other admins (Parsa) | Chat with the Kagu-work tools only, Urgent (send Majed an alert, see the ones they sent). No approvals, no private sources |
| Team members without admin | No panel (the pages 404). An **Urgent** item in the sidebar to send Majed an alert |
| Clients | Nothing. The (app) layout sends them away and the database refuses them |

The brain makes the same checks again on every request. It verifies the Kagu OS
login token with Supabase and reads `profiles.is_admin` as that user.

An empty chat shows a few example questions once the Mac has answered
(`src/components/assistant/start-examples.tsx`). Tapping a question sends it; "Write an email…" only starts the
message in the box. The other admins only see the ones the Mac answers for them.

## How a message travels

```
phone / browser ──▶ Kagu OS on Vercel ──▶ Tailscale Funnel ──▶ gate (127.0.0.1:8789) ──▶ brain (127.0.0.1:8787)
      useChat         /api/assistant/chat     https *.ts.net      checks the gate key,     checks the Kagu OS login
                      forwards the user's                         only /health and /v1/
                      own access token
```

The chat takes a shorter way once the page is open, about 2 seconds less per message:

```
browser ──▶ POST /api/assistant/socket (admin check) ──▶ gate ──▶ brain: a ticket
browser ──▶ wss://*.ts.net/v1/socket, with the ticket ──▶ Funnel ──▶ gate ──▶ brain
```

- `src/lib/assistant/socket.ts` keeps that WebSocket open while an assistant
  screen is in front, and is `useChat`'s transport. When it isn't open the chat
  goes through `/api/assistant/chat` as above. A message is never sent both
  ways: before sending, the line is checked, and only a message the brain says
  it did not start goes the other way.
- The ticket is random, for one admin, works once and only for 30 seconds. The
  browser never gets the gate key. A socket ends after 10 minutes and asks for a
  new ticket, so the admin check is made again. It can chat, stop an answer and
  hear how many drafts wait. Approve, edit and cancel stay server actions.
- The page and the tabs don't wait for the Mac: they get promises
  (`getBrainView`, `loadConversation`) and fill in.
- `src/lib/assistant/brain.ts` is the only server code that calls the brain. It sends
  the signed-in user's own Supabase access token plus the gate key, and never
  the service role key.
- `scripts/assistant-tunnel/gate.ts` is the gate on Majed's Mac. Tailscale
  Funnel makes the Mac reachable from the internet, so the gate refuses any
  request without the key (403), except a WebSocket at exactly `/v1/socket`
  that comes from a Kagu OS page (`GATE_ORIGINS`) with a ticket, and any path other than `/health` and `/v1/`
  (404). The brain's MCP port is never reachable. Why Tailscale and not
  Cloudflare Tunnel: a Cloudflare hostname needs the domain's DNS on
  Cloudflare, and kagusoftware.com stays on Vercel.
- `src/lib/assistant/brain-api.ts` is a copy of the brain's v1 API schemas. The
  brain owns that API. Change it there first (that needs Majed's OK), then here.
- `src/lib/assistant/translate.ts` turns the brain's events into the Vercel AI
  SDK stream that `useChat` reads. When a turn finishes, its final answer
  replaces whatever text streamed before it.
- The mobile app is the website inside a WebView, so the panel works in the app
  as it is. A push's `data.url` opens the right page when tapped.

## Urgent pushes

Pushes only ever go to Majed's devices, and the database sends them
(`supabase/migrations/20261206084520_assistant_panel.sql`):

- **Mark urgent.** Majed marks a debug task, milestone, project, test case,
  reminder or idea. A trigger watches its status columns. When someone else
  changes one, Majed gets a push like "Parsa changed state: open → done". His
  own changes don't push.
- **From a coworker.** `assistant_send_urgent` lets any member send one.
  There's a limit of 5 per sender every 10 minutes, and links can only point
  inside Kagu OS.
- **From Majed's Mac.** `assistant_push_to_owner` is for the brain, signed in as
  Majed: the WhatsApp watcher, the health check and finished coding tasks. The
  alert text goes to Expo and is never stored.

A coworker's session can't read Majed's push tokens, and the panel must not use
the service role key. So `assistant.deliver()` (SECURITY DEFINER) reads only
the owner's tokens and gives the request to `pg_net`, which sends it after the
transaction commits. If Expo's enhanced push security is on, put its access
token in Vault as `expo_access_token`.

## Live talk

Majed only: a "Talk live" button above the chat input starts a hands-free conversation with the assistant through LiveKit on his Mac. Other admins never see it, and the brain refuses them (403).

1. The button calls `POST /api/assistant/live` with `{}`. The route checks the admin gate and asks the brain for a room (`POST /v1/voice/live/token`) with the caller's own Kagu OS token, never the service role key.
2. The brain answers with `{ url, token, room, identity, expiresAt }`: one new room, for 15 minutes, at `wss://<mac>.<tailnet>.ts.net:7443`. The phone connects to it directly, so **Tailscale must be on on the phone**. The audio never goes through Kagu OS or Vercel.
3. The page joins with `livekit-client` (microphone on, echo cancellation) and shows the agent's state with a particle orb and a label in the same colour: red while connecting or waiting for the assistant, green listening (the particles move with the microphone level), orange thinking, blue speaking. With reduced motion the orb is a still frame.
4. The conversation writes itself into the chat as it is said. The agent publishes both sides on LiveKit's `lk.transcription` text streams (on by default in the worker; nothing to change in majed-assistant): Majed's words once Whisper has them, and the answer in step with the voice. When the conversation ends, the chat loads the saved voice chat from the brain (`loadVoiceChat`) in place of those lines, so it has the model badges and ratings, the next typed message continues it, and it is under History like any other.

On iOS, Safari plays audio and opens the microphone only from inside a tap, and the token request takes longer than it waits. So the tap creates the room and calls `startAudio()` and `createLocalAudioTrack()` before anything is awaited; the microphone is published once the room is joined. If audio is still blocked, a "Tap to hear the assistant" button appears.

It ends by itself, and says why, if the assistant doesn't join within 12 seconds, leaves, or the connection drops, after 5 minutes of listening without speech, or when the app goes to the background. If the Mac's live voice isn't running, the brain's 503 message is shown as it is (for example "Worker is not running on the Mac").

### "Hey Siri, Kagu"

`/assistant?talk=1` starts a live conversation by itself (Majed only; the flag is removed from the URL straight away). A Siri shortcut opens it:

1. Shortcuts app → **+** → add the action **Open URLs** with `kaguos://assistant?talk=1`.
2. Name the shortcut **Kagu**. "Hey Siri, Kagu" now opens the app on the assistant and starts talking. The same shortcut can go on the Action Button.

iOS has no way for an app to listen for its own wake word while closed, which is why this goes through Siri. Up to app 1.1.0 the first answer may need a tap on "Tap to hear the assistant", because the WebView holds sound back until a tap; the next build sets `mediaPlaybackRequiresUserAction={false}` (mobile/App.tsx) so it is hands-free. App Lock, if on, still asks for Face ID first.

### Interrupted answers

Talking over an answer stops it. The brain then keeps only the part that was said, with the stop reason `interrupted`, so the next turn's context holds only that. The panel opts in to it (`X-Assistant-Stop-Reasons: interrupted` on every brain call, `src/lib/assistant/brain.ts`) and shows such an answer as it is, with a small "interrupted" label, not as an error. The same goes for the panel's own Stop button: the turn keeps the text streamed so far instead of "Stopped.". A live conversation is a conversation like any other, so `/assistant?c=<conversation id>` shows its turns.

In the iOS/Android app it needs version 1.1.0 or newer, which adds the microphone permission. Older versions show "Update the Kagu OS app for live talk, or open Kagu OS in Safari or Chrome". The logic is in `src/lib/assistant/live-talk.ts`, the button in `src/components/assistant/live-talk-button.tsx`, and the Mac side in majed-assistant's `packages/voice-live/README.md`.

## Going live

1. **Apply the migration** to the KaguOs Supabase project. Done on 2026-12-06:
   `supabase/migrations/20261206084520_assistant_panel.sql` turned on `pg_net`
   and set Majed's user id as the owner. `20261205122753_assistant_schema.sql`
   was applied earlier from majed-assistant; it's here so the repo matches the
   database.
2. **The gate key.** A random 48-character key in Majed's Keychain:
   ```sh
   security add-generic-password -s assistant-gate -a "$USER" -w "$(openssl rand -base64 48 | tr -d '\n/+=' | cut -c1-48)"
   ```
3. **Run the gate** as a launchd agent, from a copy outside the repo so it
   keeps running whatever branch is checked out:
   ```sh
   mkdir -p ~/.assistant-gate
   cp scripts/assistant-tunnel/gate.ts ~/.assistant-gate/gate.ts
   cp scripts/assistant-tunnel/com.majed.assistant.gate.plist ~/Library/LaunchAgents/
   launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.majed.assistant.gate.plist
   ```
   Its log is `/tmp/com.majed.assistant.gate.log`.
4. **Tailscale Funnel.** Install the Tailscale app and sign in, then:
   ```sh
   tailscale funnel --bg 8789
   ```
   The first time, it prints a link to allow Funnel for the tailnet. The public
   address is `https://<mac-name>.<tailnet>.ts.net` (`tailscale funnel status`
   shows it). Funnel's setting survives restarts.
5. **Set the env vars** in Vercel (project `kagu-os`, Production and Preview):
   - `ASSISTANT_BRAIN_URL`: the ts.net address
   - `ASSISTANT_BRAIN_KEY`: the gate key. To copy it without showing it:
     `security find-generic-password -s assistant-gate -w | tr -d '\n' | pbcopy`
6. **Check from outside:** `bash scripts/assistant-tunnel/check.sh` with both
   variables set. All six lines should say ok.
   After changing `gate.ts`, copy it again (step 3) and restart it:
   `launchctl kickstart -k gui/$(id -u)/com.majed.assistant.gate`.
7. **Deploy**, then on the phone open Kagu OS → Assistant, ask for something
   that needs a write (such as "remind me to buy milk tomorrow") and approve
   the draft.

## Tests

- `npm test` runs the Vitest suite: the brain client, the SSE reader, the
  translator, and the safety tests (admin gate, chat route, no service role key
  in panel code).
- `npm run test:assistant-db` runs the database safety tests in a throwaway
  Docker Postgres. It never touches the hosted project. They check that alerts
  reach only the owner's tokens, that clients and anonymous callers are
  refused, the rate limit, that the owner's own changes don't push, and that
  self-alerts store no text.

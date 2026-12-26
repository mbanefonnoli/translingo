@AGENTS.md

# Translingo

## Purpose

Translingo is a live interpretation service built on Google's
`gemini-live-translate-livekit` example. One **organizer** broadcasts speech from
their microphone (and optionally tab audio) into a LiveKit room. Each
**attendee** opens a link on their own phone, picks a language, and hears a
real-time spoken translation plus live subtitles. Attendees are members of the
public, so clarity, consent, and accessibility matter as much as latency.

Upstream origin: https://github.com/google-gemini/gemini-live-translate-livekit
(Apache 2.0 — the LICENSE file and Google copyright headers must be retained.)

## Architecture

Three parties meet in a LiveKit room named after the session id. The Next.js
server is the control plane and also hosts the translator bots in-process.

```
  ORGANIZER (browser)                                ATTENDEE (phone browser)
  src/app/session/[id]/broadcast                     src/app/session/[id]/watch
         |                                                      |
         | WebAudio: mic + tab audio -> GainNodes               | picks language
         |        -> MediaStreamDestination                     |
         | publishes ONE mixed track "broadcast-audio"          | POST /api/translate
         |                                                      |
         v                                                      v
  +---------------------------- LiveKit Cloud room ----------------------------+
  |  organizer-<name>        publishes mixed audio                            |
  |  translator-<lang>       publishes translated audio + data msgs           |
  |  attendee-<rand>         subscribes to exactly one audio track            |
  +---------------------------------------------------------------------------+
         ^                                                      ^
         | joins as bot, autoSubscribe:false                    | subtitles via
         |                                                      | publishData
  +------+---------------------------------------------------------------+
  | TranslationBridge          src/lib/translation-bridge.ts             |
  |  - one instance per (session, language)                              |
  |  - subscribes to the organizer's audio only                          |
  |  - AudioStream(48kHz, 100ms frames) -> base64 PCM -> Gemini WS       |
  |  - Gemini returns 24kHz PCM -> AudioSource.captureFrame -> published |
  |  - outputTranscription -> publishData(topic "transcription")         |
  +------+---------------------------------------------------------------+
         | WebSocket
         v
  Gemini Live API   models/gemini-3.5-live-translate-preview
  wss://generativelanguage.googleapis.com/ws/...BidiGenerateContent

  +----------------------------------------------------------------------+
  | TranslationSessionManager   src/lib/translation-session-manager.ts   |
  |  in-memory singleton on `global`                                     |
  |  sessions:     Map<sessionId, SessionInfo>                           |
  |  translations: Map<sessionId, Map<langCode, TranslationBridge>>      |
  |  enforces: at most ONE Gemini session per language per room          |
  +----------------------------------------------------------------------+
```

### Routes

| Route | Purpose |
| :--- | :--- |
| `/` | Create a session (organizer name, optional event id, password, allowed languages) |
| `/session/[id]/broadcast` | Organizer console: mic/tab toggles, QR code, per-language listener counts |
| `/session/[id]/watch` | Attendee: tap-to-start, shortlist language picker (+ full list), live subtitles, font size, wake lock, headphones hint |
| `POST /api/sessions` | Password-checked. Creates `SessionInfo`, returns join + broadcast URLs |
| `GET /api/sessions` | List all in-memory sessions |
| `GET/DELETE /api/sessions/[sessionId]` | Session info + active translations / tear everything down |
| `GET /api/token` | Mints a LiveKit JWT. Attendees are rejected if the session is not in memory |
| `POST/DELETE /api/translate` | Get-or-create a bridge for a language / unsubscribe |
| `GET /api/translate/status` | Per-language status + `subscriberCount` (organizer polls every 3s) |
| `POST /api/translate/unsubscribe` | POST-only so `navigator.sendBeacon` can call it on unload |
| `GET /api/auth/status` | Whether `BROADCAST_PASSWORD` is set |
| `GET /api/network` | Server's LAN IPv4, so the QR code can point somewhere a phone can reach |
| `/privacy` | What is processed, by whom, and what is kept. Linked from every page |

## Session lifecycle

1. Organizer submits the form on `/`. `POST /api/sessions` checks
   `BROADCAST_PASSWORD`, derives a session id (sanitized event id, else an
   8-char uuid slice), and calls `manager.createSession`. Re-using an existing
   id tears down the previous session's bridges first.
2. The broadcast page fetches an organizer token (`role=organizer`, 4h TTL,
   `canPublish` + `canPublishData`) and joins the room.
3. On mount it builds an `AudioContext`, publishes a **single** mixed track and
   immediately mutes it. `getUserMedia` is only called when the organizer taps
   the mic button; the track unmutes whenever mic or tab audio is on.
4. Attendee opens `/session/[id]/watch`. A token is fetched immediately, but the
   room is **not** joined until they tap "Start listening" — browsers block
   autoplay before a gesture. `autoSubscribe: false`, so nothing plays yet.
5. Attendee picks a language. `POST /api/translate` validates it against
   `allowedLanguages`, then `manager.getOrCreate(sessionId, lang)`.
6. The attendee sets a LiveKit participant attribute `language: <code>`, and the
   client subscribes to only that translator's audio track.
7. Ending: the organizer's "End broadcast" calls
   `DELETE /api/sessions/[sessionId]` -> `removeAllTranslations` -> every bridge
   stops and the `SessionInfo` is deleted. Attendee tokens still work but
   `/api/token` will reject *new* attendees with 404.

## Language bridge lifecycle

1. **Create.** `getOrCreate` returns the existing bridge and increments
   `subscriberCount` if one is already `active`. A bridge in `error`/`closed`
   state is stopped and replaced. The bridge is stored in the map *before*
   `start()` to close the race where two attendees pick the same language at
   once.
2. **Start.** `joinLiveKitRoom()` mints a bot token for identity
   `translator-<lang>`, joins with `autoSubscribe: false`, then creates a 24kHz
   mono `AudioSource` and publishes `translated-audio-<lang>`.
   `connectGemini()` opens the WebSocket and sends `setup`; it resolves only
   after `setupComplete` arrives (polled every 100ms, 15s timeout).
   `subscribeToOrganizer()` subscribes to the organizer's audio and pipes it.
3. **Steady state.** Organizer audio -> `AudioStream` (48kHz, 100ms frames) ->
   base64 -> `realtimeInput.audio`. Gemini replies with 24kHz PCM in
   `serverContent.modelTurn.parts[].inlineData`, queued through a single
   `captureChain` promise so frames are captured strictly in order.
   `outputTranscription` is buffered, interim text flushed on a 150ms throttle,
   and published as data messages **only** to participants whose `language`
   attribute matches — zero listeners means zero bandwidth.
4. **Last listener leaves.** Every exit path calls `manager.unsubscribe`, which
   decrements `subscriberCount`. At zero the bridge is removed from the map,
   `onStop` is cleared (so the callback cannot re-enter), and `stop()` closes
   the Gemini socket and disconnects from LiveKit. The next listener for that
   language pays full cold-start cost again. All decrements originate in
   `LanguageSelector` — see the subscriber-counting invariant under Known
   limits.
5. **Gemini session drops.** Two triggers converge on `reconnectGemini()`:
   a `goAway` message (Gemini warning of planned termination) and the socket's
   `close` event while `status === "active"`. Reconnection is guarded by
   `isReconnecting`, opens a *second* socket, and only swaps
   `this.geminiWs` once the new one reports `setupComplete` — so audio keeps
   flowing on the old socket until the new one is live. `sessionResumptionUpdate`
   handles are stored and replayed in the next `setup` to preserve context.
   Retry backoff is fixed: 1s / 2s / 5s depending on which path failed, with no
   cap on attempts.
6. **Organizer leaves.** `ParticipantDisconnected` for the organizer identity
   stops the bridge immediately, regardless of listener count.

## Environment variables

All five live in `.env.local` at the repo root (git-ignored via `.env*`):

| Variable | Notes |
| :--- | :--- |
| `LIVEKIT_URL` | `wss://<project>.livekit.cloud`. Falls back to `ws://localhost:7880` |
| `LIVEKIT_API_KEY` | LiveKit Cloud -> Settings -> Keys |
| `LIVEKIT_API_SECRET` | Shown once at key creation |
| `GEMINI_API_KEY` | Google AI Studio. Sent as a `?key=` query param on the WS URL |
| `BROADCAST_PASSWORD` | Gates session creation and organizer tokens. **If unset, both checks are skipped entirely and anyone can broadcast.** |

## Running locally (Windows)

```powershell
npm install
npm run dev          # http://localhost:3000
npm run lint
npm run build
```

To test from a phone on the same Wi-Fi, use the machine's LAN address
(`ipconfig` -> IPv4) rather than `localhost`, and allow Node.js on **Private**
networks if Windows Firewall prompts. Attendees must open the `/watch` link
*after* the organizer has started the session, or `/api/token` returns 404.

**If a phone shows the page but it never progresses past the spinner**, the
dev server is refusing `/_next/*` assets to that origin: the HTML is served
but the JavaScript is not, so the page renders its server-side state and never
hydrates. `allowedDevOrigins` in `next.config.ts` lists the private IPv4
ranges and `*.trycloudflare.com` for this reason. Matching is on hostname
alone, and `*` is exactly one label (one octet in an IP). Adding an origin
requires a dev-server restart, which clears all in-memory sessions.
`next build` / `next start` are unaffected by this setting -- and production
bundles are far smaller, which matters over a phone hotspot (the dev
react-dom chunk alone is ~1 MB).

### The localhost / LAN split

These two requirements pull in opposite directions:

- The **organizer** needs a *secure context* for `navigator.mediaDevices`.
  Browsers grant that only on HTTPS or `localhost`. On plain
  `http://192.168.x.x` the object is `undefined` and the microphone cannot be
  opened at all.
- The **attendee** needs an address their phone can actually reach, which
  `localhost` never is -- there it means the phone itself.

So for LAN testing: run the console on `http://localhost:3000` and let
attendees use `http://<LAN-IP>:3000`. This is safe because the watch page
renders `<LiveKitRoom audio={false} video={false} />` and never calls
`getUserMedia`; listeners do not need a secure context.

`GET /api/network` exists for this: the browser cannot see the machine's
interfaces, so the server reports its LAN IPv4 (private ranges preferred over
VPN or virtual adapters) and the broadcast page builds the QR code from that
while staying on localhost itself.

A Cloudflare tunnel collapses the split -- one HTTPS origin satisfies both --
which is the reason `*.trycloudflare.com` is in `allowedDevOrigins`.

## Deploying to Cloud Run

A Cloudflare tunnel cannot keep the app reachable with the laptop closed --
it only forwards traffic to a process running on this machine. Hosting is
the only answer, and Cloud Run is the one the stack fits: the app needs a
long-lived Node process with native modules and hour-long WebSockets, which
rules out Workers, Pages and Vercel (see Known limits).

```powershell
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
.\scripts\deploy-cloud-run.ps1
```

`scripts/deploy-cloud-run.ps1` reads `.env.local`, puts the four secret
values in Secret Manager (never in the image or in git), grants the runtime
service account access, and deploys. Re-run it to ship a new version.

The deploy flags are not optional:

| Flag | Why |
| :--- | :--- |
| `--max-instances 1` | `TranslationSessionManager` is an in-memory singleton. A second instance cannot see the first's sessions, and attendees get "session not found" |
| `--no-cpu-throttling` | Keeps CPU allocated between WebRTC packets; without it the bridges stall between requests |
| `--timeout 3600` | Sessions are long-lived, not request-shaped |
| `--min-instances 0` | Scales to zero, so an idle service costs nothing |

`LIVEKIT_URL` is passed as a plain env var; the other four go through
Secret Manager. Cloud Run requires a billing account even to stay inside the
free tier.

## Known limits

**State and scale**

- `TranslationSessionManager` is an in-memory singleton pinned to `global`.
  **Single instance only** — no horizontal scaling, no serverless, no Vercel
  multi-lambda. Every bridge holds a live WebSocket and a LiveKit connection in
  the Next.js process.
- **A server restart silently destroys every session.** Attendees keep valid
  4h tokens and stay in the LiveKit room, but the translator bots are gone and
  `/api/token` 404s new arrivals. `next dev` hot-reload can trigger this.
- No database, so nothing survives a restart and nothing is auditable.
- No user accounts. A single shared `BROADCAST_PASSWORD` is the only auth, and
  it is passed as a **URL query parameter** to `/api/token` (so it can land in
  server logs) and cached in `sessionStorage`.
- Attendee identities are `attendee-` + 6 random base36 chars, generated
  client-side with `Math.random()`. Collisions are possible and a collision
  evicts the earlier participant from the LiveKit room.
- Session ids derived from an event name are guessable, and any `/api/sessions`
  caller can enumerate every active session — there is no authorization on that
  route.

**Correctness**

- *Subscriber counting — invariant to preserve.* `LanguageSelector` is the
  **single owner** of every server-side `subscriberCount` change. Fixed in
  Phase 2: previously `watch/page.tsx` also unsubscribed, so switching language
  decremented twice and could tear down a bridge other attendees were still
  listening to. Two rules keep it correct:
  (a) `POST /api/translate` with `previousLanguage` already releases the old
  language server-side, so the client must **not** release it as well;
  (b) departure is released through the idempotent `release()` helper, guarded
  by `releasedRef`, because unmount and `beforeunload` can both fire for one
  departure. Do not add unsubscribe calls outside `LanguageSelector`.
- *Input sample rate — fixed, do not regress.* Audio is sent at **16kHz**, the
  rate Live Translate specifies. The upstream example sent 48kHz and declared
  it in the `mimeType`; translations then came back unrelated to the speech,
  which is what a 3x playback-rate error sounds like to the model.
  `AudioStream` resamples natively when given a `sampleRate`, so ask it for
  16000 rather than resampling by hand or sending the track rate.
  `inputAudioTranscription` is enabled and logged as `Heard (xx): ...` — if
  translations look wrong again, read that line first: garbled input means an
  audio problem, clean input means a translation problem.
- *Translator feedback loop — fixed, do not regress.* The broadcast page MUST
  connect with `autoSubscribe: false`. LiveKit defaults it to **true**, which
  made the organizer subscribe to every `translator-<lang>` track; the browser
  played those translations through the laptop speakers, the open microphone
  picked them up, and the loop re-entered the published mix. Symptom: with no
  language selected the audio is clean, but as soon as attendees pick
  languages the translations degenerate into filler ("So, like, right? Like,
  right?"), and `Heard (en):` lines on one bridge show words from *another*
  bridge's target language. That cross-language evidence in the input
  transcript is the signature — look for it first. The broadcast page renders
  no remote audio and only counts remote participants, so it must subscribe to
  nothing. `getUserMedia` also requests `echoCancellation`, `noiseSuppression`
  and `autoGainControl` explicitly as a second line of defence, which matters
  when a listener's phone is near the speaker's microphone — the reason the
  watch page insists on headphones.
- *Playout latency — tuned, do not regress.* `AudioSource` defaults to a
  **1000ms** playout queue and `captureFrame` only resolves once there is room
  in it, so during continuous speech the queue sits near full and listeners
  hear everything up to a second late on top of the model's own latency. The
  bridge defaults to **400ms**, overridable with the `PLAYOUT_QUEUE_MS`
  environment variable (clamped 100-2000) so a deployed service can be tuned
  without a rebuild. The two failure modes are opposite and are diagnosed by
  ear, not by the same fix:
  **smooth but late** -> lower it; **stop-start with silences and catch-up**
  -> raise it, because the queue is underrunning. 250ms was tried and proved
  too tight for a phone on an intercontinental path. A warning is logged once
  when the queue exceeds 90% of its size, meaning the bridge is running
  behind real time; **absence** of that warning alongside choppy audio points
  at underrun, not overrun.

  On Cloud Run, choppiness has a second and more likely cause: CPU allocation
  set to "only during request processing". The bridges do their work between
  HTTP requests, over WebSockets, so a throttled container is frozen
  mid-sentence and thaws in bursts. `--no-cpu-throttling` / "CPU is always
  allocated" is mandatory, and no amount of extra vCPU substitutes for it.
- `reconnectGemini` retries forever with a fixed 1–5s delay and no attempt
  cap, so a persistent Gemini outage becomes an unbounded reconnect loop.
- `npm run lint` reports **20 pre-existing problems** (16 errors, 4 warnings)
  inherited from the upstream example: 13 x `no-explicit-any`, 3 x
  `next/no-location-assign-relative-destination`, 1 unused variable, and a
  `react-hooks/set-state-in-effect` error in `watch/page.tsx:314`.
  `npx tsc --noEmit` is clean. Treat 20 as the baseline; do not let it grow.
- Bridges are only reaped when listeners leave or the organizer disconnects.
  An abandoned session whose organizer's tab was force-killed can leak bridges
  until the LiveKit participant timeout fires.

**Product and compliance**

- `inputAudioTranscription` is enabled and logged server-side, but is not yet
  surfaced to attendees, so there are still no original-language subtitles in
  the UI — only translated ones.
- `echoTargetLanguage` is hardcoded `true`, so a listener whose language matches
  the speaker hears a parroted copy rather than silence. Docs warn this can
  introduce artifacts from background noise.
- Nothing is recorded or persisted by this app, but organizer audio **is** sent
  to Google's Gemini API, and Google's docs put the burden of obtaining consent
  from all parties on the developer. Phase 3 added a consent notice above the
  microphone control (shown *before* it can be enabled, which is while the
  speaker still has a choice) and a `/privacy` page linked from every footer.
  **The contact address on `/privacy` is still `privacy@example.com`** —
  replace it with a monitored inbox before any public event.
- Known model limits: voice identity can drift after long pauses or across rapid
  speaker changes; language detection struggles with heavy accents and with
  similar language pairs (e.g. Spanish vs. Portuguese).

## Design system

Set in `src/app/globals.css`. Fonts: Instrument Serif (display), DM Sans
(body), DM Mono (meta). The palette is a warm paper ground with a teal accent.

| Token | Value | Notes |
| :--- | :--- | :--- |
| `--bg` / `--bg-elevated` / `--bg-inset` | `#F6F4F0` / `#EDEAE4` / `#E5E2DB` | Warm paper |
| `--fg` / `--fg-secondary` / `--fg-tertiary` | `#1A1917` / `#63605A` / `#8A867E` | |
| `--accent` / `--accent-hover` | `#156661` / `#0F5049` | Translingo teal |
| `--success` / `--warning` / `--error` | `#22663A` / `#7A5A10` / `#A8352A` | |
| `--focus-ring` | `#156661` | Used by the global `:focus-visible` rule |

**Every semantic colour is verified at WCAG AA (>= 4.5:1) against all three
background tones.** The upstream example's `success`, `warning` and accent all
failed AA; they were corrected in Phase 2. If you change a colour, re-check the
ratio against `--bg`, `--bg-elevated` *and* `--bg-inset` before committing.

Tap targets on the attendee path are >= 44px (`.lang-card` is 64px tall).
`viewport` in `layout.tsx` deliberately omits `maximum-scale`/`user-scalable`
so attendees can still pinch-zoom.

Branding: the wordmark renders as `Trans<em>lingo</em>` — the italic second
half is the mark. `src/app/icon.svg` is a **placeholder**; replace it with the
real logo when one exists.

### Accessibility commitments

These were established in Phase 3 and should not be quietly dropped:

- A global `:focus-visible` outline using `--focus-ring`, so keyboard users
  can always see where they are.
- Every control is a real `<button>`, `<select>` or `<input>` with a label or
  `aria-label`. There are no click handlers on `div`s.
- Language choices are `aria-pressed` toggles in a labelled `role="group"`.
- Subtitles live in a `role="log"` + `aria-live="polite"` region that is
  focusable, so it can be scrolled from the keyboard.
- The organizer's translations list and the language status line are
  `aria-live`, so counts and state changes are announced.
- The QR code carries a `title`, and the same URL is always rendered as
  selectable text beside it — nobody has to scan an image to take part.
- `prefers-reduced-motion` is honoured.
- No tracking or advertising scripts, and no dark patterns. The only browser
  storage is the chosen subtitle size and language, both local to the device.

## Project rules

- Model stays `gemini-3.5-live-translate-preview`. Do not switch to
  `gemini-3.8-live` or any conversational model.
- Stack stays Next.js + TypeScript + `@livekit/rtc-node`. No Python, no LiveKit
  Agents framework, no additional backend service.
- Live Translate takes **audio input only** and supports **no tools**. It is
  configured through `translationConfig` (`targetLanguageCode`,
  `echoTargetLanguage`) plus an optional `systemInstruction`, which may only be
  set in the initial `setup` message and must only guide translation behaviour.
- Use the `gemini-docs` and `livekit-docs` MCP servers and the
  `gemini-live-api-dev` skill for API details. Do not guess API shapes.
- This repo pins a Next.js version with breaking changes; read
  `node_modules/next/dist/docs/` before writing Next.js code.

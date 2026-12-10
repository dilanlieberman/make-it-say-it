# Frontend handoff (session B), 10 Dec 2026

Owner folders: `src/game/`, `src/App.tsx`, `src/main.tsx`, `src/index.css`. Live: https://make-it-say-it-tau.vercel.app (every push to main deploys in about 1–2 min).

## File map
- `App.tsx`: view router: home | rules | game | board | live | room. URL params: `?play=1` (straight into solo, rules card first if unseen), `?room=CODE` (join E's room), `?live=1`, `?board=1`, `?screen=1` (projector: board + big QR + Supabase panel). `home()` clears `?room=`/`?play=`. Calls `startSession()` and `api.warmup?.()` on load.
- `game/deps.ts`: typed `api` facade over `src/lib/api.ts` plus optional extra types (AskExtra, ClueStats, MatchReport, RatingExtra, RowExtra). Optional functions are called with `?.`.
- `game/Home.tsx`: one-screen Clash-style home (stat bars, AuthChip, pitch, flexing mascot arena, 2×2 rules, #1 ribbon, "Beat the AI", Live 1v1 / Host a room (only shown if E exports HostRoom) / QR, Built-on-Supabase strip).
- `game/Game.tsx`: solo match (3 targets, `SCORING.roundSeconds`), reward chips/meter/ghost, MatchEnd report card, RatingDelta, ScoreMeter, `finishOnce()`.
- `game/RulesCard.tsx`: one-tap rules before a player's first game (text in `src/data/rules.ts`, flag `misi_rules_seen`).
- `game/Leaderboard.tsx` (+ LiveFeed): realtime board, rating/ratingTier when present, card thumbnails.
- `game/ResultCard.tsx`: canvas share card → `uploadCard` (Storage) → Share.
- `game/auth.tsx`: AuthChip + popover. Email-only "sign in" = `setEmail()` only (NO updateUser/OTP: shared project email quota).
- `game/SupabasePanel.tsx`: 6 live indicators (Postgres count, Auth, Storage card, Edge ms, Vector, Realtime).
- `game/session.ts` (useMe, usePresence → E's useLobby), `stats.ts` (local stats + history), `telemetry.ts`, `Rarity.tsx`, `QR.tsx` (PLAY_URL), `site.ts` (SITE_URL), `MascotView.tsx`.

## api.ts functions used
ask, startMatch, finishMatch(matchId, name?), getLeaderboard, signIn, claimName, setEmail, uploadCard, subscribeLeaderboard, subscribeFeed, warmup, logTimeout, plus `supabase` (count query + auth.getUser). E's `./live`: LiveMatch(onExit,onSolo), HostRoom(code?,onExit), useLobby.

## Flows
- Home → Beat the AI → (rules card once) → round screen shows instantly while startMatch loads → clock starts on first keystroke, pauses while asking.
- Clue: hit = explosion + banner chips (×mult + `describe()` chips from `src/data/feedback.ts`; "First to score" under 3 plays) + meter. Miss = reason + nudge + "Try a sharper clue (×N left)". Cheat/false/degraded have their own messages; degraded doesn't use up an attempt. Timeout = `logTimeout`.
- End: `finishMatch` runs automatically once (rating can't be dodged) → report card (band headline / per-word rows / vs your best and last-5 / NEW PERSONAL BEST / 🏆 delta) → Claim name (claimName only) → card + board.

## Conventions
- Links: always `SITE_URL` (`site.ts`), never `location.origin`.
- Round length: `SCORING.roundSeconds` (`src/data/scoring.ts`). Copy and labels: `src/data/feedback.ts`, `rules.ts`.
- New backend fields: add them as optional in `deps.ts` so the build passes before they land.
- Test locally only with no `.env` (mock, no presence); close tabs after. Check layout at 390×617 (iPhone with Safari bars); home and report must not scroll.

## Known issues / TODO
- Untested live: claimName "taken" path, setEmail errors, Storage upload/thumbnail, Postgres count under RLS (row may stay "connecting…").
- Report-card percentile pills are hidden when avg is 0; no per-target play count in the report.
- Ghost mark semantics assume percentile = % of plays strictly below yours (confirmed by C).
- Home mascot size is a heuristic (`innerHeight * 0.145`); recheck if the header grows.

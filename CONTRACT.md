# Make It Say It — shared contract (every session reads this first)

Built live at Supabase Builder Day London, 10 Dec 2026. Public repo. Push small commits often.

## The game (locked, do not change)
- A **target word** is shown. The player types a clue. The **mascot** (Claude Sonnet) answers with ONE word.
- Round won the instant the mascot's word IS the target.
- **Mascot fights back:** if the clue fits more than one answer, it deliberately gives a DIFFERENT valid answer. Vague = fail. Precise = win.
- **Score** = rarity of your clue (vs everyone who has played that target) × precision (fewer words) × questions-used multiplier (1st try ×3, 2nd ×2, 3rd+ ×1). Gated by a **truth check**: a false clue scores 0.
- **No banned words.** Difficulty comes from rarer targets: tiers `bronze` → `silver` → `gold` → `diamond`.
- **Match** = 3 targets. Each round up to 45 s. Solo match is vs the mascot. Opening the app shows a one-tap home screen (Dilan, 10 Dec: Clash-style stat bars, how-to-win tiles, Battle button) -> one tap = instant match vs the mascot; `?play=1` skips straight into a match. No waiting for other players, ever.
- **Leaderboard** is core. Live 1v1 vs humans comes in phase 2 (bot fallback if nobody free).
- **Mascot** = the Supabase logo (green bolt) as a character with emotions, a moving mouth, and it EXPLODES when you land the word.

All numbers below are placeholders, tuned after go-live. Keep them in `src/data/scoring.ts` only.

## Folders (one owner each — never edit another owner's folder)
| Folder | Owner session |
|---|---|
| `src/mascot/` | A Mascot |
| `src/game/`, `src/App.tsx`, `src/index.css`, `src/main.tsx` | B Frontend |
| `supabase/`, `src/lib/api.ts` | C Backend |
| `src/data/` | D Data |
| `CONTRACT.md`, `README.md` | Coordinator |

## Shared types (`src/types.ts`, owned by coordinator — ask before changing)
See file.

## Interfaces
### Mascot (A) — `src/mascot/Mascot.tsx`
`export function Mascot(props: { state: MascotState; line?: string; size?: number }): JSX.Element`

### API (C) — `src/lib/api.ts`
```ts
ask(input: { targetId: string; clue: string; attempt: number; matchId: string }): Promise<AskResult>
startMatch(playerName: string): Promise<{ matchId: string; targets: Target[] }>
finishMatch(matchId: string, playerName?: string): Promise<{ total: number; rank: number }>
getLeaderboard(limit?: number): Promise<LeaderboardRow[]>
// all-Supabase additions (C implements, B consumes)
signIn(): Promise<{ uid: string; name: string | null }>          // anon auth
claimName(name: string): Promise<void>                            // unique username -> misi_players
uploadCard(matchId: string, png: Blob): Promise<string>           // Storage misi-cards/{uid}/{matchId}.png -> public URL
subscribeLeaderboard(onChange: () => void): () => void            // Realtime, returns unsubscribe
subscribeFeed(onEvent: (e: { name: string; clue: string; target: string; rarity: number }) => void): () => void
```
Presence ("N playing now") and live 1v1 come from E: `import { LiveMatch, useLobby } from './live'`.
Until the backend is live, `api.ts` exports a **mock** with the same signatures so B can build against it.

### Data (D) — `src/data/`
- `targets.ts`: `export const TARGETS: Target[]` (≥ 15 per tier)
- `mascotLines.ts`: `export const LINES: Record<MascotState, string[]>`
- `scoring.ts`: `export const SCORING = {...}` and `export function scoreClue(...)`
- `testClues.ts`: vague vs precise clues per target to test the mascot prompt

## Rules for every session
- Read this file + `src/types.ts` first. Stay inside your folder.
- `git pull --rebase` then commit + push to `main` every ~5 minutes. Small commits.
- No secrets in the repo. The Anthropic key lives only as a Supabase secret.
- Deadline: first live version at minute 24 from start. Ship rough, then improve.

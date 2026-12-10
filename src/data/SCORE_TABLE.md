# Score table (generated from `scoreClue` in scoring.ts; every number is a placeholder, tune live)

**Formula:** points = rarity × attempt multiplier × precision bonus × tier multiplier, rounded. False clue (truth check fails) = **0**. Miss or timeout = **0**.

Rarity: unique 100, uncommon 60, common 10. Attempt multiplier: 1st ×3, 2nd ×2, 3rd+ ×1. Round 45s, 3 targets per match.

## Precision bonus by clue length

| Words | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|
| Bonus | ×1.50 | ×1.50 | ×1.50 | ×1.45 | ×1.40 | ×1.35 | ×1.25 | ×1.15 | ×1.05 | ×1.00 |

## Tier multiplier

| Tier | bronze | silver | gold | diamond |
|---|---|---|---|---|
| Multiplier | ×1 | ×1.5 | ×2 | ×3 |

## Every round outcome (truthful clue that lands the word), bronze ×1

For silver/gold/diamond multiply by the tier multiplier above (see the per-tier table below).

### Attempt 1 (×3)

| Rarity \ words | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|
| unique (100) | 450 | 450 | 450 | 435 | 420 | 405 | 375 | 345 | 315 | 300 |
| uncommon (60) | 270 | 270 | 270 | 261 | 252 | 243 | 225 | 207 | 189 | 180 |
| common (10) | 45 | 45 | 45 | 44 | 42 | 41 | 38 | 35 | 32 | 30 |

### Attempt 2 (×2)

| Rarity \ words | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|
| unique (100) | 300 | 300 | 300 | 290 | 280 | 270 | 250 | 230 | 210 | 200 |
| uncommon (60) | 180 | 180 | 180 | 174 | 168 | 162 | 150 | 138 | 126 | 120 |
| common (10) | 30 | 30 | 30 | 29 | 28 | 27 | 25 | 23 | 21 | 20 |

### Attempt 3+ (×1)

| Rarity \ words | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|
| unique (100) | 150 | 150 | 150 | 145 | 140 | 135 | 125 | 115 | 105 | 100 |
| uncommon (60) | 90 | 90 | 90 | 87 | 84 | 81 | 75 | 69 | 63 | 60 |
| common (10) | 15 | 15 | 15 | 15 | 14 | 14 | 13 | 12 | 11 | 10 |

## Per tier, per round

| Tier | Best round (unique, 1st try, ≤3 words) | Lowest winning round (common, 3rd+ try, 15 words) |
|---|---|---|
| bronze | 450 | 10 |
| silver | 675 | 15 |
| gold | 900 | 20 |
| diamond | 1350 | 30 |

## Per match

| Case | Per round | Match of 3 |
|---|---|---|
| Ceiling: 3 diamond targets, unique, 1st try, ≤3 words | 1350 | 4050 |
| Lowest that still wins every round: 3 bronze, common, 3rd+ try, 15 words | 10 | 30 |
| Miss, timeout or false clue | 0 | 0 |

Every possible match total is a sum of 3 values from the tables above, or 0.

## No-limit play

Pool: 100 targets, 25 per tier. At 3 per match that is 33 matches before a target has to repeat. Which tiers you get is set by your rank (ranks.ts): first game = 2 bronze + 1 silver.

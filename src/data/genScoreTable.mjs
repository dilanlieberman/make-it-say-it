// Regenerate after tuning: node src/data/genScoreTable.mjs > src/data/SCORE_TABLE.md (Node 22.6+)
import { SCORING, scoreClue, precisionBonus, attemptMultiplier } from './scoring.ts';
const R = SCORING.rarity, rar = [['unique',R.unique],['uncommon',R.uncommon],['common',R.common]];
const words = [1,2,3,4,5,6,8,10,12,15];
const L = [];
L.push('# Score table (generated from `scoreClue` in scoring.ts; every number is a placeholder, tune live)','');
L.push('**Formula:** points = rarity × attempt multiplier × precision bonus × tier multiplier, rounded. False clue (truth check fails) = **0**. Miss or timeout = **0**.','');
L.push(`Rarity: unique ${R.unique}, uncommon ${R.uncommon}, common ${R.common}. Attempt multiplier: 1st ×${attemptMultiplier(1)}, 2nd ×${attemptMultiplier(2)}, 3rd+ ×${attemptMultiplier(3)}. Round ${SCORING.roundSeconds}s, ${SCORING.targetsPerMatch} targets per match.`,'');
L.push('## Precision bonus by clue length','','| Words | '+words.join(' | ')+' |','|---|'+words.map(()=>'---').join('|')+'|','| Bonus | '+words.map(w=>'×'+precisionBonus(w).toFixed(2)).join(' | ')+' |','');
const T=SCORING.tierMultiplier;L.push('## Tier multiplier','','| Tier | '+Object.keys(T).join(' | ')+' |','|---|'+Object.keys(T).map(()=>'---').join('|')+'|','| Multiplier | '+Object.values(T).map(v=>'×'+v).join(' | ')+' |','');
L.push('## Every round outcome (truthful clue that lands the word), bronze ×1','','For silver/gold/diamond multiply by the tier multiplier above (see the per-tier table below).','');
for (const a of [1,2,3]) {
  L.push(`### Attempt ${a}${a===3?'+':''} (×${attemptMultiplier(a)})`,'','| Rarity \\ words | '+words.join(' | ')+' |','|---|'+words.map(()=>'---').join('|')+'|');
  for (const [n,v] of rar) L.push(`| ${n} (${v}) | `+words.map(w=>scoreClue({rarity:v,attempt:a,wordCount:w,truthful:true})).join(' | ')+' |');
  L.push('');
}
const best = scoreClue({rarity:R.unique,attempt:1,wordCount:1,truthful:true,tier:'diamond'});
const worstWin = scoreClue({rarity:R.common,attempt:3,wordCount:15,truthful:true,tier:'bronze'});
const n = SCORING.targetsPerMatch;
L.push('## Per tier, per round','','| Tier | Best round (unique, 1st try, ≤3 words) | Lowest winning round (common, 3rd+ try, 15 words) |','|---|---|---|');
for (const t of Object.keys(T)) L.push(`| ${t} | ${scoreClue({rarity:R.unique,attempt:1,wordCount:1,truthful:true,tier:t})} | ${scoreClue({rarity:R.common,attempt:3,wordCount:15,truthful:true,tier:t})} |`);
L.push('');
L.push('## Per match','',`| Case | Per round | Match of ${n} |`,'|---|---|---|');
L.push(`| Ceiling: 3 diamond targets, unique, 1st try, ≤3 words | ${best} | ${best*n} |`);
L.push(`| Lowest that still wins every round: 3 bronze, common, 3rd+ try, 15 words | ${worstWin} | ${worstWin*n} |`);
L.push(`| Miss, timeout or false clue | 0 | 0 |`,'');
L.push('Every possible match total is a sum of 3 values from the tables above, or 0.','');
L.push('## No-limit play','',`Pool: 100 targets, 25 per tier. At ${n} per match that is ${Math.floor(100/n)} matches before a target has to repeat. Tier weights for picking: ${Object.entries(SCORING.tierWeights).map(([k,v])=>k+' '+v).join(', ')}.`,'');
process.stdout.write(L.join('\n'));

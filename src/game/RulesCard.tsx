import { RULES } from '../data/rules';
import { MascotView } from './MascotView';

// One-tap rules card before a player's first game (text owned by data session in src/data/rules.ts)
const SEEN_KEY = 'misi_rules_seen';
export const rulesSeen = () => localStorage.getItem(SEEN_KEY) === '1';

export function RulesCard({ onGo }: { onGo: () => void }) {
  const go = () => { localStorage.setItem(SEEN_KEY, '1'); onGo(); };
  return (
    <div className="rules-card" onClick={go}>
      <div className="rc-head">
        <MascotView state="smug" size={70} />
        <h1>{RULES.title}</h1>
      </div>
      <ol className="rc-lines">
        {RULES.lines.map((l, i) => <li key={i}><span className="rc-n">{i + 1}</span><span>{l}</span></li>)}
      </ol>
      <button className="h2-cta rc-go" onClick={(e) => { e.stopPropagation(); go(); }}>
        <span className="h2-cta-main">{RULES.button}</span>
      </button>
    </div>
  );
}

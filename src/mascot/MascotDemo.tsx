// Test harness: cycles every mascot state. Click a state to pin it.
import { useEffect, useState } from 'react';
import type { MascotState } from '../types';
import { Mascot } from './Mascot';

const STATES: MascotState[] = ['idle', 'thinking', 'talking', 'dodging', 'smug', 'exploding', 'sad'];
// Index 7 = the rare "One in a Krillion" explosion.
const DEMO_LINES: Partial<Record<MascotState, string>> = {
  talking: 'Banana.',
  dodging: 'Plantain! Too vague.',
  smug: 'Nice try.',
  exploding: 'NOOO!',
  sad: 'You beat me...',
};

export function MascotDemo() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setI((n) => (n + 1) % (STATES.length + 1)), 2500);
    return () => clearInterval(t);
  }, [auto]);

  const rare = i === STATES.length;
  const state: MascotState = rare ? 'exploding' : STATES[i];
  return (
    <div style={{ minHeight: '100vh', background: '#0b1410', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24, fontFamily: 'system-ui' }}>
      <Mascot state={state} rare={rare} line={rare ? 'Ouagadougou!!' : DEMO_LINES[state]} size={340} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        {STATES.map((s, n) => (
          <button
            key={s}
            onClick={() => {
              setAuto(false);
              setI(n);
            }}
            style={{ padding: '6px 12px', borderRadius: 8, border: 0, cursor: 'pointer', background: s === state && !rare ? '#3ECF8E' : '#1f2d27', color: s === state && !rare ? '#0b1410' : '#fff', fontWeight: 700 }}
          >
            {s}
          </button>
        ))}
        <button
          onClick={() => {
            setAuto(false);
            setI(STATES.length);
          }}
          style={{ padding: '6px 12px', borderRadius: 8, border: 0, cursor: 'pointer', background: rare ? '#E879F9' : '#1f2d27', color: rare ? '#0b1410' : '#fff', fontWeight: 700 }}
        >
          krillion
        </button>
        <button onClick={() => setAuto((a) => !a)} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #3ECF8E', background: 'transparent', color: '#3ECF8E', cursor: 'pointer' }}>
          {auto ? 'pause' : 'auto'}
        </button>
      </div>
    </div>
  );
}

export default MascotDemo;

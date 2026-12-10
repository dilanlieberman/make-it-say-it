// The mascot: the Supabase bolt as a character. Pure SVG + CSS, no deps.
import type { CSSProperties } from 'react';
import type { MascotState } from '../types';
import './mascot.css';

// Official Supabase logo halves (viewBox 0 0 109 113). Bottom-right half, top-left half.
const BOLT_BR =
  'M63.7076 110.284C60.8481 113.885 55.0502 111.912 54.9813 107.314L53.9738 40.0627L99.1935 40.0627C107.384 40.0627 111.952 49.5228 106.859 55.9374L63.7076 110.284Z';
const BOLT_TL =
  'M45.317 2.07103C48.1765 -1.53037 53.9745 0.442937 54.0434 5.041L54.4849 72.2922H9.83113C1.64038 72.2922 -2.92775 62.8321 2.1655 56.4175L45.317 2.07103Z';

const GREEN = '#3ECF8E';
const DARK = '#0b1410';
const PARTICLES = 18;

// Eye positions inside the bolt's wide middle band.
const EYE_L = { x: 40, y: 50 };
const EYE_R = { x: 70, y: 50 };

function Eyes({ state }: { state: MascotState }) {
  if (state === 'exploding') {
    // Starry, ecstatic eyes: little X-bursts.
    return (
      <g className="mm-eyes-star" stroke={DARK} strokeWidth={3.2} strokeLinecap="round">
        {[EYE_L, EYE_R].map((e, i) => (
          <g key={i}>
            <line x1={e.x - 5} y1={e.y - 5} x2={e.x + 5} y2={e.y + 5} />
            <line x1={e.x + 5} y1={e.y - 5} x2={e.x - 5} y2={e.y + 5} />
          </g>
        ))}
      </g>
    );
  }
  // Pupil offset per mood.
  const look: Record<string, [number, number]> = {
    thinking: [2.5, -3],
    dodging: [-3.5, 0],
    smug: [2, 1],
    sad: [0, 2.5],
  };
  const [px, py] = look[state] ?? [0, 0];
  return (
    <g className={`mm-eyes mm-eyes-${state}`}>
      {[EYE_L, EYE_R].map((e, i) => (
        <g key={i}>
          <ellipse cx={e.x} cy={e.y} rx={7.5} ry={8.5} fill="#fff" stroke={DARK} strokeWidth={1.8} />
          <circle className="mm-pupil" cx={e.x + px} cy={e.y + py} r={3.6} fill={DARK} />
          <circle cx={e.x + px + 1.3} cy={e.y + py - 1.4} r={1.1} fill="#fff" />
        </g>
      ))}
      {/* Eyelids for smug (half-closed) */}
      {state === 'smug' && (
        <g fill={GREEN} stroke={DARK} strokeWidth={1.8}>
          <path d={`M${EYE_L.x - 8.5} ${EYE_L.y - 9.5} H${EYE_L.x + 8.5} V${EYE_L.y - 0.5} H${EYE_L.x - 8.5} Z`} />
          <path d={`M${EYE_R.x - 8.5} ${EYE_R.y - 9.5} H${EYE_R.x + 8.5} V${EYE_R.y - 0.5} H${EYE_R.x - 8.5} Z`} />
        </g>
      )}
      {/* Brows */}
      <g stroke={DARK} strokeWidth={2.6} strokeLinecap="round" fill="none">
        {state === 'sad' && (
          <>
            <line x1={EYE_L.x - 7} y1={EYE_L.y - 10} x2={EYE_L.x + 5} y2={EYE_L.y - 14} />
            <line x1={EYE_R.x + 7} y1={EYE_R.y - 10} x2={EYE_R.x - 5} y2={EYE_R.y - 14} />
          </>
        )}
        {state === 'smug' && (
          <>
            <line x1={EYE_L.x - 7} y1={EYE_L.y - 14} x2={EYE_L.x + 6} y2={EYE_L.y - 12} />
            <line x1={EYE_R.x - 6} y1={EYE_R.y - 15} x2={EYE_R.x + 7} y2={EYE_R.y - 17} />
          </>
        )}
        {state === 'thinking' && (
          <line x1={EYE_R.x - 6} y1={EYE_R.y - 15} x2={EYE_R.x + 6} y2={EYE_R.y - 17} />
        )}
        {state === 'dodging' && (
          <>
            <line x1={EYE_L.x - 6} y1={EYE_L.y - 13} x2={EYE_L.x + 6} y2={EYE_L.y - 15} />
            <line x1={EYE_R.x - 6} y1={EYE_R.y - 15} x2={EYE_R.x + 6} y2={EYE_R.y - 13} />
          </>
        )}
      </g>
    </g>
  );
}

function Mouth({ state }: { state: MascotState }) {
  const mx = 55;
  const my = 66;
  switch (state) {
    case 'talking':
      // Flapping mouth: an open ellipse whose height animates.
      return (
        <g className="mm-mouth-talk">
          <ellipse cx={mx} cy={my} rx={7} ry={5} fill={DARK} />
          <ellipse cx={mx} cy={my + 2.5} rx={4} ry={2} fill="#e2557a" />
        </g>
      );
    case 'thinking':
      return <path d={`M${mx - 5} ${my} Q${mx} ${my - 2} ${mx + 6} ${my + 1}`} stroke={DARK} strokeWidth={2.6} fill="none" strokeLinecap="round" />;
    case 'dodging':
      // Nervous wobbly grin.
      return <path d={`M${mx - 9} ${my} q3 -3 6 0 t6 0 t6 0`} stroke={DARK} strokeWidth={2.6} fill="none" strokeLinecap="round" />;
    case 'smug':
      return <path d={`M${mx - 8} ${my} Q${mx + 2} ${my + 4} ${mx + 9} ${my - 4}`} stroke={DARK} strokeWidth={2.8} fill="none" strokeLinecap="round" />;
    case 'sad':
      return <path d={`M${mx - 8} ${my + 4} Q${mx} ${my - 4} ${mx + 8} ${my + 4}`} stroke={DARK} strokeWidth={2.8} fill="none" strokeLinecap="round" />;
    case 'exploding':
      return <ellipse cx={mx} cy={my} rx={8} ry={8} fill={DARK} className="mm-mouth-o" />;
    default:
      return <path d={`M${mx - 7} ${my - 1} Q${mx} ${my + 6} ${mx + 7} ${my - 1}`} stroke={DARK} strokeWidth={2.8} fill="none" strokeLinecap="round" />;
  }
}

export function Mascot({ state, line, size = 220 }: { state: MascotState; line?: string; size?: number }) {
  return (
    // key on state remounts animations each time the state changes (so explode replays).
    <div key={state} className={`mm-root mm-${state}`} style={{ width: size, '--mm-size': `${size}px` } as CSSProperties}>
      {line && (
        <div className="mm-bubble" role="status" aria-live="polite">
          {line}
        </div>
      )}
      <div className="mm-stage">
        {state === 'exploding' && (
          <>
            <div className="mm-flash" />
            <div className="mm-ring" />
            <div className="mm-ring mm-ring2" />
            {Array.from({ length: PARTICLES }).map((_, i) => (
              <span
                key={i}
                className={`mm-particle ${i % 3 === 0 ? 'mm-particle-bolt' : ''}`}
                style={
                  {
                    '--a': `${(360 / PARTICLES) * i + (i % 2 ? 7 : -7)}deg`,
                    '--d': `${size * (0.55 + ((i * 37) % 30) / 100)}px`,
                    '--delay': `${0.32 + (i % 4) * 0.025}s`,
                  } as CSSProperties
                }
              />
            ))}
          </>
        )}
        <svg className="mm-svg" viewBox="-22 -22 153 158" width={size} height={size * (158 / 153)} aria-label={`mascot ${state}`}>
          <g className="mm-body">
            <g className="mm-bolt">
              <path d={BOLT_BR} fill={GREEN} />
              <path d={BOLT_TL} fill={GREEN} />
              <path d={BOLT_TL} fill="#fff" opacity={0.12} transform="translate(-1.5 -1.5) scale(1)" className="mm-shine" />
            </g>
            <g className="mm-face">
              <Eyes state={state} />
              <Mouth state={state} />
              {/* Cheeks */}
              {(state === 'idle' || state === 'talking' || state === 'exploding') && (
                <g fill="#ff7aa2" opacity={0.45}>
                  <ellipse cx={30} cy={62} rx={4} ry={2.4} />
                  <ellipse cx={80} cy={60} rx={4} ry={2.4} />
                </g>
              )}
              {/* Sweat drop when dodging */}
              {state === 'dodging' && <path className="mm-sweat" d="M86 34 q4 7 0 10 q-4 -3 0 -10Z" fill="#7fd3ff" stroke={DARK} strokeWidth={1} />}
              {/* Tear when sad */}
              {state === 'sad' && <path className="mm-tear" d="M36 59 q3.5 6 0 9 q-3.5 -3 0 -9Z" fill="#7fd3ff" />}
            </g>
            {/* Thinking dots */}
            {state === 'thinking' && (
              <g className="mm-dots" fill={GREEN}>
                <circle cx={96} cy={18} r={3} />
                <circle cx={106} cy={8} r={4} />
                <circle cx={119} cy={-4} r={5.5} />
              </g>
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}

export default Mascot;

// The mascot: the Supabase bolt remixed into a character. Pure SVG + CSS, no deps.
// Colour follows the game state (green idle, gold on a hit, orange dodge, red smug...).
import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { MascotState } from '../types';
import './mascot.css';

// Supabase logo halves (viewBox 0 0 109 113): bottom-right half, top-left half.
const BOLT_BR =
  'M63.7076 110.284C60.8481 113.885 55.0502 111.912 54.9813 107.314L53.9738 40.0627L99.1935 40.0627C107.384 40.0627 111.952 49.5228 106.859 55.9374L63.7076 110.284Z';
const BOLT_TL =
  'M45.317 2.07103C48.1765 -1.53037 53.9745 0.442937 54.0434 5.041L54.4849 72.2922H9.83113C1.64038 72.2922 -2.92775 62.8321 2.1655 56.4175L45.317 2.07103Z';

const INK = '#07110c';
const PARTICLES = 26;

// State -> body colour. "Good answer" = gold, vague dodge = orange, player failed = red.
export const MASCOT_COLORS: Record<MascotState, string> = {
  idle: '#3ECF8E',
  talking: '#3ECF8E',
  thinking: '#38BDF8',
  dodging: '#FB923C',
  smug: '#F43F5E',
  exploding: '#FACC15',
  sad: '#7C8BA1',
};

// Eye centres in logo coords; left eye sits on the top-left half, right eye on the bottom-right half.
const EYES = [
  { x: 39, y: 51, mirror: 1, half: 'tl' },
  { x: 71, y: 49, mirror: -1, half: 'br' },
] as const;

// Eyelid polygons per mood (eye-local coords, drawn for the LEFT eye; right eye is mirrored).
// The socket spans x -10..10, y -9..9. Lids are painted in the body colour over the socket.
const LIDS: Partial<Record<MascotState, string>> = {
  idle: '-13,-13 13,-13 13,-8 -13,-10',
  talking: '-13,-13 13,-13 13,-7 -13,-10',
  thinking: '-13,-13 13,-13 13,-11 -13,-6',
  dodging: '-13,-13 13,-13 13,-11 -13,-3', // worried: outer corner low
  smug: '-13,-13 13,-13 13,1 -13,-2', // half-closed, bored
  sad: '-13,-13 13,-13 13,-7 -13,1', // droopy
};

// Where the pupils look per mood.
const LOOK: Partial<Record<MascotState, [number, number]>> = {
  thinking: [3.5, -3],
  dodging: [-4, 1],
  smug: [3, 4],
  sad: [-1, 4],
};

// 5-point star path centred on (cx, cy).
function star(cx: number, cy: number, r: number) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
  });
  return `M${pts.join(' L')}Z`;
}

function Eye({ e, state, rare }: { e: (typeof EYES)[number]; state: MascotState; rare: boolean }) {
  const lidFill = e.half === 'tl' ? 'var(--mm-c)' : 'var(--mm-c2)';
  const [lx, ly] = LOOK[state] ?? [0, 0];
  if (state === 'exploding' && rare) {
    // Star-struck eyes for a One in a Krillion hit.
    return (
      <g className="mm-star-eye">
        <path d={star(e.x, e.y, 12)} fill={INK} />
        <path d={star(e.x, e.y, 7.5)} fill="#fff" />
      </g>
    );
  }
  if (state === 'exploding') {
    // Squeezed-shut "^" carved into the bolt.
    return (
      <path
        d={`M${e.x - 8} ${e.y + 4} L${e.x} ${e.y - 5} L${e.x + 8} ${e.y + 4}`}
        stroke={INK}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    );
  }
  return (
    <g className="mm-eye">
      {/* Carved socket: slanted to echo the bolt's angles. */}
      <path
        transform={`translate(${e.x} ${e.y}) scale(${e.mirror} 1)`}
        d="M-8 -9 L10 -8 L9 7 Q8 9 6 9 L-9 9 Q-10 9 -10 7 L-10 -7 Q-10 -9 -8 -9Z"
        fill={INK}
      />
      {/* Glowing pupil */}
      <g className="mm-pupil" style={{ transform: `translate(${lx}px, ${ly}px)` }}>
        <circle cx={e.x} cy={e.y + 1} r={5.6} fill="var(--mm-glow)" opacity={0.35} />
        <circle cx={e.x} cy={e.y + 1} r={3.8} fill="var(--mm-glow)" />
        <circle cx={e.x + 1.2} cy={e.y - 0.4} r={1.5} fill="#fff" />
      </g>
      {/* Eyelid sets the emotion */}
      {LIDS[state] && (
        <polygon
          transform={`translate(${e.x} ${e.y}) scale(${e.mirror} 1)`}
          points={LIDS[state]}
          style={{ fill: lidFill }}
          className="mm-lid"
        />
      )}
    </g>
  );
}

function Mouth({ state }: { state: MascotState }) {
  const mx = 55;
  const my = 66;
  const carved = { fill: INK } as const;
  switch (state) {
    case 'talking':
      return (
        <g className="mm-mouth-talk">
          <path d={`M${mx - 9} ${my - 3} L${mx + 9} ${my - 4} Q${mx + 8} ${my + 8} ${mx} ${my + 8} Q${mx - 8} ${my + 8} ${mx - 9} ${my - 3}Z`} {...carved} />
          <ellipse cx={mx} cy={my + 5} rx={4.5} ry={2.2} fill="#ff6b8b" />
        </g>
      );
    case 'thinking':
      return <path d={`M${mx - 6} ${my + 1} L${mx + 7} ${my - 1}`} stroke={INK} strokeWidth={4} strokeLinecap="round" />;
    case 'dodging':
      // Gritted-teeth grimace.
      return (
        <g>
          <rect x={mx - 10} y={my - 4} width={20} height={9} rx={2.5} {...carved} />
          <path d={`M${mx - 8} ${my + 0.5} H${mx + 8} M${mx - 4} ${my - 3} V${my + 4} M${mx} ${my - 3} V${my + 4} M${mx + 4} ${my - 3} V${my + 4}`} stroke="#fff" strokeWidth={1.4} />
        </g>
      );
    case 'smug':
      return <path d={`M${mx - 9} ${my + 1} Q${mx + 1} ${my + 7} ${mx + 10} ${my - 5}`} stroke={INK} strokeWidth={4.5} fill="none" strokeLinecap="round" />;
    case 'sad':
      return <path d={`M${mx - 9} ${my + 5} Q${mx} ${my - 4} ${mx + 9} ${my + 5}`} stroke={INK} strokeWidth={4.5} fill="none" strokeLinecap="round" />;
    case 'exploding':
      // Huge open grin.
      return (
        <g className="mm-mouth-o">
          <path d={`M${mx - 12} ${my - 4} L${mx + 12} ${my - 5} Q${mx + 10} ${my + 12} ${mx} ${my + 12} Q${mx - 10} ${my + 12} ${mx - 12} ${my - 4}Z`} {...carved} />
          <ellipse cx={mx} cy={my + 7} rx={6} ry={3} fill="#ff6b8b" />
        </g>
      );
    default:
      return <path d={`M${mx - 8} ${my - 2} Q${mx} ${my + 7} ${mx + 8} ${my - 2}`} stroke={INK} strokeWidth={4.5} fill="none" strokeLinecap="round" />;
  }
}

// Zigzag electric arcs crackling around the bolt (logo coords).
const ARCS = [
  'M-6 30 l-8 -4 l4 -6 l-9 -5',
  'M112 40 l9 -3 l-3 -7 l10 -4',
  'M118 70 l8 5 l-6 4 l9 6',
  'M-4 82 l-9 3 l5 6 l-10 4',
  'M60 -6 l3 -9 l5 4 l3 -10',
  'M50 120 l-3 9 l-5 -3 l-3 9',
];

export function Mascot({
  state,
  line,
  size = 340,
  rare = false,
}: {
  state: MascotState;
  line?: string;
  size?: number;
  /** "One in a Krillion" hit (rarity 100): only changes the 'exploding' reaction. */
  rare?: boolean;
}) {
  const krillion = rare && state === 'exploding';
  const particles = krillion ? PARTICLES * 2 : PARTICLES;
  const uid = useId().replace(/:/g, '');
  const color = krillion ? '#E879F9' : MASCOT_COLORS[state];
  const vars = {
    width: size,
    '--mm-size': `${size}px`,
    '--mm-c': color,
    // Derived from --mm-c so the rare rainbow cycle (which animates --mm-c) recolours everything.
    '--mm-c2': 'color-mix(in srgb, var(--mm-c) 72%, #000)',
    '--mm-glow': 'color-mix(in srgb, var(--mm-c) 45%, #fff)',
  } as CSSProperties;

  return (
    <div className={`mm-root mm-${state}${krillion ? ' mm-rare' : ''}`} style={vars}>
      {/* key replays the bubble pop for each new line */}
      {line && (
        <div key={`${state}-${line}`} className="mm-bubble" role="status" aria-live="polite">
          {line}
        </div>
      )}
      {/* key on state remounts the stage so the explosion replays every time */}
      <div key={`${state}-${krillion}`} className="mm-stage">
        {state === 'exploding' && (
          <>
            <div className="mm-flash" />
            <div className="mm-ring" />
            <div className="mm-ring mm-ring2" />
            <div className="mm-ring mm-ring3" />
            {krillion && <div className="mm-krillion">ONE IN A KRILLION!</div>}
            {Array.from({ length: particles }).map((_, i) => (
              <span
                key={i}
                className={`mm-particle ${i % 3 === 0 ? 'mm-particle-bolt' : ''}`}
                style={
                  {
                    '--a': `${(360 / particles) * i + (i % 2 ? 6 : -6)}deg`,
                    '--d': `${size * ((krillion ? 0.8 : 0.6) + ((i * 37) % 45) / 100)}px`,
                    ...(krillion ? { '--pc': `hsl(${(i * 47) % 360} 95% 62%)` } : {}),
                    '--delay': `${0.32 + (i % 4) * 0.03}s`,
                  } as CSSProperties
                }
              />
            ))}
          </>
        )}
        <svg className="mm-svg" viewBox="-32 -30 173 176" width={size} height={size * (176 / 173)} aria-label={`mascot ${state}`}>
          <defs>
            <linearGradient id={`mm-shine-${uid}`} x1="0" y1="0" x2="0.6" y2="1">
              <stop offset="0" stopColor="#fff" stopOpacity={0.55} />
              <stop offset="0.45" stopColor="#fff" stopOpacity={0} />
            </linearGradient>
          </defs>
          <g className="mm-body">
            {/* Electric arcs */}
            <g className="mm-arcs" fill="none" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
              {ARCS.map((d, i) => (
                <path key={i} d={d} style={{ animationDelay: `${i * 0.23}s` }} />
              ))}
            </g>
            {/* Sticker shadow */}
            <g transform="translate(5 6)" fill={INK} opacity={0.85}>
              <path d={BOLT_BR} />
              <path d={BOLT_TL} />
            </g>
            {/* Chunky outline + two-tone body */}
            <g className="mm-bolt" stroke={INK} strokeWidth={5} strokeLinejoin="round">
              <path d={BOLT_BR} className="mm-fill2" />
              <path d={BOLT_TL} className="mm-fill1" />
            </g>
            {/* Top half re-drawn without stroke so it laps cleanly over the bottom half */}
            <path d={BOLT_TL} className="mm-fill1" />
            <path d={BOLT_TL} fill={`url(#mm-shine-${uid})`} />
            {/* Inner highlight edge */}
            <path d="M43 11 L13 50" stroke="#fff" strokeOpacity={0.6} strokeWidth={3} strokeLinecap="round" />
            <g className="mm-face">
              {EYES.map((e, i) => (
                <Eye key={i} e={e} state={state} rare={rare} />
              ))}
              <Mouth state={state} />
              {(state === 'idle' || state === 'talking' || state === 'exploding') && (
                <g fill="#ff6b8b" opacity={0.55}>
                  <ellipse cx={26} cy={64} rx={4.5} ry={2.6} />
                  <ellipse cx={84} cy={59} rx={4.5} ry={2.6} />
                </g>
              )}
              {state === 'dodging' && <path className="mm-sweat" d="M90 30 q5 8 0 12 q-5 -4 0 -12Z" fill="#7fd3ff" stroke={INK} strokeWidth={1.5} />}
              {state === 'sad' && <path className="mm-tear" d="M33 60 q4 7 0 10 q-4 -3 0 -10Z" fill="#7fd3ff" stroke={INK} strokeWidth={1} />}
            </g>
            {state === 'thinking' && (
              <g className="mm-dots" stroke={INK} strokeWidth={1.5}>
                <circle cx={100} cy={16} r={3.5} />
                <circle cx={111} cy={5} r={5} />
                <circle cx={125} cy={-9} r={7} />
              </g>
            )}
          </g>
        </svg>
      </div>
    </div>
  );
}

export default Mascot;

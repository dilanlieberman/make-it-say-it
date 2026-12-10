// Dev-only: the 1200x630 social card. Open /src/mascot/og.html, screenshot at 1200x630 -> public/og.png.
import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { Mascot } from './Mascot';

// Freeze the explosion at a dramatic moment: body reformed, particles mid-flight, rings expanding.
const FREEZE: Record<string, number> = {
  'mm-boom': 1600,
  'mm-celebrate': 175,
  'mm-shake': 0,
  'mm-fly': 800,
  'mm-ring': 520,
  'mm-flash': 0,
  'mm-o': 350,
  'mm-pop': 400,
};

function Card() {
  useEffect(() => {
    const t = setTimeout(() => {
      for (const a of document.getAnimations()) {
        const name = (a as CSSAnimation).animationName;
        a.pause();
        a.currentTime = FREEZE[name] ?? 300;
      }
      document.body.dataset.ready = '1';
    }, 100);
    return () => clearTimeout(t);
  }, []);

  return (
    <div style={{ width: 1200, height: 630, position: 'relative', overflow: 'hidden', fontFamily: '"SF Pro Display", system-ui, -apple-system, sans-serif',
      background: 'radial-gradient(circle at 30% 55%, rgba(250,204,21,0.30), rgba(62,207,142,0.10) 35%, transparent 60%), #07110c' }}>
      {/* faint grid */}
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'linear-gradient(rgba(62,207,142,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(62,207,142,.07) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
      <div style={{ position: 'absolute', left: 40, top: 30, width: 480, height: 570, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Mascot state="exploding" line="Ouagadougou!" size={330} />
      </div>
      <div style={{ position: 'absolute', left: 580, top: 0, right: 60, height: 630, display: 'flex', flexDirection: 'column', justifyContent: 'center', color: '#fff' }}>
        <div style={{ fontSize: 104, fontWeight: 900, lineHeight: 0.9, letterSpacing: '-0.04em' }}>
          MAKE IT<br />
          <span style={{ color: '#3ECF8E', textShadow: '0 0 40px rgba(62,207,142,.55)' }}>SAY IT</span>
        </div>
        <div style={{ marginTop: 26, fontSize: 27, fontWeight: 600, color: '#cfe9dc', lineHeight: 1.3 }}>
          Make the AI say the word without saying it. Vague clues fail: it fights back.
        </div>
        <div style={{ marginTop: 30, display: 'flex', gap: 14, alignItems: 'center' }}>
          <div style={{ padding: '10px 18px', borderRadius: 14, border: '3px solid #FACC15', background: 'rgba(250,204,21,.12)' }}>
            <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: '.18em', color: '#FACC15' }}>GOLD TARGET</div>
            <div style={{ fontSize: 36, fontWeight: 900 }}>Ouagadougou</div>
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#9fbfb0', lineHeight: 1.3 }}>
            Your clue:<br /><span style={{ color: '#fff' }}>"Capital of Burkina Faso"</span>
          </div>
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Card />);

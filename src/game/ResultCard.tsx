import { useEffect, useState } from 'react';
import { api } from './deps';
import { rarityInfo } from './Rarity';
import { SITE_HOST, SITE_URL } from './site';
import { recordTelemetry } from './telemetry';
import type { BestClue } from './Game';

// Draws a 1080x1350 share card on a canvas → PNG → Supabase Storage (misi-cards/{uid}/{matchId}.png)
function drawCard(name: string, total: number, best: BestClue): Promise<Blob> {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const green = '#3ecf8e';
  g.fillStyle = '#0f0f0f'; g.fillRect(0, 0, W, H);
  // glow
  const grad = g.createRadialGradient(W / 2, 430, 40, W / 2, 430, 520);
  grad.addColorStop(0, 'rgba(62,207,142,.35)'); grad.addColorStop(1, 'rgba(62,207,142,0)');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);

  g.textAlign = 'center';
  g.font = '800 64px system-ui, sans-serif';
  g.fillStyle = '#ededed'; g.fillText('Make It', W / 2 - 110, 120);
  g.fillStyle = green; g.fillText('Say It', W / 2 + 140, 120);

  // Mascot: Supabase-style bolt
  g.save(); g.translate(W / 2, 430); g.scale(2.2, 2.2);
  g.beginPath();
  g.moveTo(15, -110); g.lineTo(-85, 20); g.lineTo(0, 20); g.lineTo(-15, 110); g.lineTo(85, -20); g.lineTo(0, -20); g.closePath();
  g.fillStyle = green; g.fill();
  g.fillStyle = '#0f0f0f';
  g.beginPath(); g.arc(-18, -5, 9, 0, Math.PI * 2); g.arc(18, -5, 9, 0, Math.PI * 2); g.fill();
  g.restore();

  g.fillStyle = '#8f8f8f'; g.font = '600 40px system-ui, sans-serif';
  g.fillText(name.toUpperCase(), W / 2, 770);
  g.fillStyle = green; g.font = '900 200px system-ui, sans-serif';
  g.fillText(String(total), W / 2, 960);
  g.fillStyle = '#8f8f8f'; g.font = '500 36px system-ui, sans-serif';
  g.fillText('points', W / 2, 1010);

  if (best) {
    const r = rarityInfo(best.rarity);
    g.fillStyle = '#ededed'; g.font = 'italic 600 44px system-ui, sans-serif';
    g.fillText(`“${best.clue.slice(0, 40)}”`, W / 2, 1120);
    g.fillStyle = '#8f8f8f'; g.font = '500 34px system-ui, sans-serif';
    g.fillText(`→ ${best.target}`, W / 2, 1170);
    g.fillStyle = green; g.font = '800 40px system-ui, sans-serif';
    g.fillText(`${r.icon} ${r.label}`, W / 2, 1250);
  }
  g.fillStyle = '#8f8f8f'; g.font = '600 32px system-ui, sans-serif';
  g.fillText(`Play at ${SITE_HOST}`, W / 2, H - 30);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
}

export function ResultCard({ matchId, name, total, best }: { matchId: string; name: string; total: number; best: BestClue }) {
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [uploading, setUploading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const b = await drawCard(name, total, best);
      if (!alive) return;
      setBlob(b);
      setUrl(URL.createObjectURL(b)); // local preview right away
      try {
        const publicUrl = await api.uploadCard?.(matchId, b);
        if (publicUrl) recordTelemetry({ cardUrl: publicUrl });
        if (alive && publicUrl) setUrl(publicUrl);
      } catch { /* keep local preview */ }
      if (alive) setUploading(false);
    })();
    return () => { alive = false; };
  }, [matchId, name, total, best]);

  async function share() {
    if (!url) return;
    const text = `I scored ${total} on Make It Say It. Beat me:`;
    const file = blob ? new File([blob], 'make-it-say-it.png', { type: 'image/png' }) : null;
    try {
      if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: `${text} ${SITE_URL}` });
      else if (navigator.share) await navigator.share({ text, url: SITE_URL });
      else { await navigator.clipboard?.writeText(`${text} ${SITE_URL}`); alert('Copied!'); }
    } catch { /* cancelled */ }
  }

  if (!url) return <p className="muted small">Drawing your card…</p>;
  return (
    <div className="card-wrap">
      <img className="card-img" src={url} alt="Your result card" />
      <button className="primary" onClick={share}>{uploading ? 'Saving card…' : 'Share card'}</button>
    </div>
  );
}

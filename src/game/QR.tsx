import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { SITE_URL } from './site';

// QR for the public play link (straight into a match). Rendered as inline SVG so it stays crisp on a projector.
export const PLAY_URL = `${SITE_URL}/?play=1`;

export function QR({ size = 160, className }: { size?: number; className?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(PLAY_URL, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0f0f0f', light: '#ffffff' } })
      .then(setSvg)
      .catch(() => setSvg(''));
  }, []);
  if (!svg) return null;
  // svg comes from the qrcode library from our own constant URL, not user input
  return <div className={`qr ${className ?? ''}`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

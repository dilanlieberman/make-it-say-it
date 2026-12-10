import type { MascotState } from '../types';
import { MascotImpl, type MascotProps } from './deps';

// Uses session A's Mascot once it exists; until then a simple bolt placeholder.
export function MascotView(props: MascotProps) {
  if (MascotImpl) return <MascotImpl {...props} />;
  const size = props.size ?? 160;
  const face: Record<MascotState, string> = {
    idle: '⚡', thinking: '🤔', talking: '🗣️', dodging: '😏', smug: '😎', exploding: '💥', sad: '😭',
  };
  return (
    <div className={`mascot-ph m-${props.state}`} style={{ width: size }}>
      <div className="mascot-ph-face" style={{ fontSize: size * 0.55 }}>{face[props.state]}</div>
      {props.line && <div className="bubble">{props.line}</div>}
    </div>
  );
}

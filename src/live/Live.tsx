// Default export mounted by App at ?live=1 (owner: live session).
import { LiveMatch } from './LiveMatch';

export default function Live() {
  return (
    <div className="app">
      <LiveMatch onExit={() => { location.href = location.pathname; }} />
    </div>
  );
}

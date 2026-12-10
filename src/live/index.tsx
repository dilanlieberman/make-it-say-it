// Public entry for live 1v1 (owner: live session).
// Default export = the full live screen (queue -> match -> result), mounted by App at ?live=1.
export { default } from './Live';
export { LiveMatch } from './LiveMatch';
export { HostRoom } from './HostRoom';
export { useLobby } from './lobby';
export type { LobbyPlayer, LiveSetup, LobbyState } from './lobby';

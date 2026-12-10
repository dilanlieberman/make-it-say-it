// Latest live readings for the "Built on Supabase" panel, kept on this device
export type Telemetry = {
  askMs?: number;        // last mascot reply, round trip to the Edge Function
  rarity?: number;       // last clue's rarity (pgvector)
  similar?: number;      // how many similar past clues came back
  cardUrl?: string;      // last result card in Storage
};
const KEY = 'misi_telemetry';

export function loadTelemetry(): Telemetry {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

export function recordTelemetry(patch: Telemetry) {
  localStorage.setItem(KEY, JSON.stringify({ ...loadTelemetry(), ...patch }));
}

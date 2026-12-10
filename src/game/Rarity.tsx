// Rarity badge from vector similarity (AskResult.rarity: 100 / 60 / 10)
export function rarityInfo(r: number) {
  if (r >= 100) return { label: 'One in a Krillion', cls: 'r-legend', icon: '💎' };
  if (r >= 60) return { label: 'Rare', cls: 'r-rare', icon: '✨' };
  return { label: 'Common', cls: 'r-common', icon: '·' };
}

export function RarityBadge({ rarity, similar }: { rarity: number; similar?: string[] }) {
  const i = rarityInfo(rarity);
  return (
    <div className={`rarity ${i.cls}`}>
      <span className="r-badge">{i.icon} {i.label} <small>+{rarity}</small></span>
      {similar && similar.length > 0 && (
        <span className="r-similar">others said: {similar.slice(0, 3).map((c) => `“${c}”`).join(', ')}</span>
      )}
    </div>
  );
}

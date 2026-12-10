import type { Target } from './types.ts';

// Game content. Tiers = how much knowledge a PRECISE clue needs.
// bronze: everyone knows a unique fact; silver: less common; gold: obscure; diamond: deep cuts.
// `accept` = lowercase spellings/variants that count as a hit.

const t = (word: string, tier: Target['tier'], field: string, extra: string[] = []): Target => ({
  id: word.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  word,
  accept: Array.from(new Set([word.toLowerCase(), ...extra])),
  tier,
  field,
});

export const TARGETS: Target[] = [
  // ── bronze ──
  t('Paris', 'bronze', 'geography'),
  t('Thames', 'bronze', 'geography', ['river thames']),
  t('Everest', 'bronze', 'geography', ['mount everest']),
  t('Einstein', 'bronze', 'science', ['albert einstein']),
  t('Moon', 'bronze', 'science', ['the moon']),
  t('Penguin', 'bronze', 'nature', ['penguins']),
  t('Banana', 'bronze', 'food', ['bananas']),
  t('Pizza', 'bronze', 'food'),
  t('Sushi', 'bronze', 'food'),
  t('Napoleon', 'bronze', 'history', ['napoleon bonaparte', 'bonaparte']),
  t('Titanic', 'bronze', 'history', ['rms titanic']),
  t('Shakespeare', 'bronze', 'art', ['william shakespeare']),
  t('Mozart', 'bronze', 'music', ['wolfgang amadeus mozart']),
  t('Beatles', 'bronze', 'music', ['the beatles']),
  t('Olympics', 'bronze', 'sport', ['olympic games', 'olympic']),
  t('Google', 'bronze', 'tech'),
  t('Bitcoin', 'bronze', 'tech'),
  t('Supabase', 'bronze', 'tech'),
  t('Postgres', 'bronze', 'tech', ['postgresql']),

  // ── silver ──
  t('Reykjavik', 'silver', 'geography', ['reykjavík']),
  t('Canberra', 'silver', 'geography'),
  t('Kilimanjaro', 'silver', 'geography', ['mount kilimanjaro']),
  t('Chernobyl', 'silver', 'history', ['chornobyl']),
  t('Cleopatra', 'silver', 'history'),
  t('Pluto', 'silver', 'science'),
  t('Helium', 'silver', 'science'),
  t('Mitochondria', 'silver', 'science', ['mitochondrion']),
  t('Octopus', 'silver', 'nature', ['octopuses', 'octopi']),
  t('Kimchi', 'silver', 'food'),
  t('Wimbledon', 'silver', 'sport'),
  t('Linux', 'silver', 'tech'),
  t('Picasso', 'silver', 'art', ['pablo picasso']),
  t('Tchaikovsky', 'silver', 'music', ['tchaikovski', 'chaikovsky']),
  t('Nirvana', 'silver', 'music'),
  t('Gandalf', 'silver', 'pop culture'),

  // ── gold ──
  t('Ouagadougou', 'gold', 'geography'),
  t('Ulaanbaatar', 'gold', 'geography', ['ulan bator', 'ulanbator', 'ulaanbaatar']),
  t('Zanzibar', 'gold', 'geography'),
  t('Hammurabi', 'gold', 'history', ['hammurapi']),
  t('Lovelace', 'gold', 'history', ['ada lovelace']),
  t('Tardigrade', 'gold', 'nature', ['tardigrades', 'water bear']),
  t('Axolotl', 'gold', 'nature', ['axolotls']),
  t('Okapi', 'gold', 'nature'),
  t('Tungsten', 'gold', 'science', ['wolfram']),
  t('Ramanujan', 'gold', 'science', ['srinivasa ramanujan']),
  t('Fermat', 'gold', 'science', ['pierre de fermat']),
  t('Saffron', 'gold', 'food'),
  t('Bauhaus', 'gold', 'art'),
  t('Kafka', 'gold', 'art', ['franz kafka']),
  t('Kurosawa', 'gold', 'pop culture', ['akira kurosawa']),
  t('Netscape', 'gold', 'tech'),

  // ── diamond ──
  t('Thimphu', 'diamond', 'geography'),
  t('Nauru', 'diamond', 'geography'),
  t('Tunguska', 'diamond', 'history'),
  t('Antikythera', 'diamond', 'history'),
  t('Lascaux', 'diamond', 'history'),
  t('Gilgamesh', 'diamond', 'art'),
  t('Zoroaster', 'diamond', 'history', ['zarathustra']),
  t('Ytterbium', 'diamond', 'science'),
  t('Noether', 'diamond', 'science', ['emmy noether']),
  t('Perelman', 'diamond', 'science', ['grigori perelman']),
  t('Gondwana', 'diamond', 'science', ['gondwanaland']),
  t('Coelacanth', 'diamond', 'nature'),
  t('Theremin', 'diamond', 'music'),
  t('Dijkstra', 'diamond', 'tech', ['edsger dijkstra']),
  t('Bletchley', 'diamond', 'tech', ['bletchley park']),
];

// Test set for the mascot prompt.
// vague: fits several answers, so the mascot should dodge (answer != target).
// precise: true and uniquely points to the target, so the mascot should say it.

export interface TestClueSet {
  targetId: string; // matches Target.id in targets.ts
  vague: string[];
  precise: string[];
}

export const TEST_CLUES: TestClueSet[] = [
  {
    targetId: 'paris',
    vague: ['European capital', 'City of romance', 'Famous city with a river'],
    precise: ['Capital of France', 'City of the Eiffel Tower', 'Home of the Louvre'],
  },
  {
    targetId: 'einstein',
    vague: ['Famous physicist', 'Genius scientist', 'Nobel Prize winner'],
    precise: ['E = mc² physicist', 'Theory of relativity author', 'Physicist who developed general relativity'],
  },
  {
    targetId: 'thames',
    vague: ['A river', 'English river', 'River through a capital'],
    precise: ['River through London', 'River under Tower Bridge', 'River the Houses of Parliament sit on'],
  },
  {
    targetId: 'supabase',
    vague: ['Database company', 'Open source backend', 'Tech startup'],
    precise: ['Open source Firebase alternative', 'Postgres platform with a green lightning bolt logo', 'Company hosting Builder Day London tonight'],
  },
  {
    targetId: 'reykjavik',
    vague: ['Cold capital city', 'Nordic capital', 'City near volcanoes'],
    precise: ['Capital of Iceland', "World's northernmost national capital", 'Icelandic city where Fischer beat Spassky in 1972'],
  },
  {
    targetId: 'pluto',
    vague: ['Something in space', 'Small planet', 'Disney character'],
    precise: ['Dwarf planet demoted in 2006', 'Dwarf planet New Horizons flew past in 2015', 'Largest Kuiper belt dwarf planet, discovered 1930'],
  },
  {
    targetId: 'pompeii',
    vague: ['Ancient city', 'Roman ruins', 'Italian tourist site'],
    precise: ['Roman city buried by Vesuvius in AD 79', 'City preserved under volcanic ash near Naples', 'Town where Vesuvius froze people in plaster casts'],
  },
  {
    targetId: 'tardigrade',
    vague: ['Tiny animal', 'Tough creature', 'Microscopic organism'],
    precise: ['Water bear', 'Eight-legged micro-animal that survives space vacuum', 'Phylum Tardigrada animal'],
  },
  {
    targetId: 'kathmandu',
    vague: ['Asian capital', 'Himalayan city', 'Mountain capital'],
    precise: ['Capital of Nepal', 'Nepalese capital city', 'City where Everest expeditions fly in, capital of Nepal'],
  },
  {
    targetId: 'platypus',
    vague: ['Australian animal', 'Strange mammal', 'Water animal'],
    precise: ['Egg-laying mammal with a duck bill', 'Venomous Australian monotreme with a beaver tail and duck bill', 'Duck-billed monotreme'],
  },
];

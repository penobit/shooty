export const SKIN_KEYS = [
  'soldier',
  'hello-kitty',
  'hello-kitty-bangs',
  'spider-man',
  'batman',
  'rick',
  'morty',
  'link',
  'pouria-vali',
] as const;
export type SkinKey = (typeof SKIN_KEYS)[number];
export const DEFAULT_SKIN: SkinKey = 'soldier';

export const SKINS: Record<SkinKey, { name: string; description: string; color: number }> = {
  soldier: { name: 'Soldier', description: 'The original tactical operator.', color: 0x798c62 },
  'hello-kitty': {
    name: 'Hello Kitty',
    description: 'A cheerful feline operator.',
    color: 0xf3a9c8,
  },
  'hello-kitty-bangs': {
    name: 'Hello Kitty Bangs',
    description: 'The cheerful feline operator with bangs.',
    color: 0xf3a9c8,
  },
  'spider-man': { name: 'Spider-Man', description: 'A web-slinging hero.', color: 0xd63038 },
  batman: { name: 'Batman', description: 'The dark knight.', color: 0x535862 },
  rick: { name: 'Rick', description: 'A scientist from another dimension.', color: 0x90d5db },
  morty: { name: 'Morty', description: 'An interdimensional adventurer.', color: 0xf3d34f },
  link: { name: 'Link', description: 'The hero of Hyrule.', color: 0x62a64a },
  'pouria-vali': {
    name: 'Pouria Vali',
    description: 'A legendary Persian champion.',
    color: 0x9b91bd,
  },
};

export function isSkinKey(value: unknown): value is SkinKey {
  return typeof value === 'string' && SKIN_KEYS.some((key) => key === value);
}

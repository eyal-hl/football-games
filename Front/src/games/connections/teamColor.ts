import teamColorsData from '../../data/teamColors.json';

const teamColors: Record<string, string[]> = teamColorsData;

/** Colours that read on Turf, for Teams without kit colours of their own. */
const FALLBACK = ['#E8B931', '#7FC8F8', '#FF8A7F', '#C4A1FF', '#9BE3A6', '#FFB570'];

const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);

const brightness = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255);
};

/** Near-white and near-black kit colours vanish against chalk and turf, so they aren't used for lines. */
const readable = (hex: string) => brightness(hex) <= 640 && brightness(hex) >= 120;

/** A Team's colour: its first readable kit colour, else a steady colour from its name. */
export const teamColor = (team: string): string => {
  const kit = (teamColors[team] ?? []).find(readable);
  return kit ?? FALLBACK[Math.abs(hash(team)) % FALLBACK.length];
};

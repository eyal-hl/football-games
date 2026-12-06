/** Easy mode's clubs line: a Player's history, one entry per spell at a Team. Pure. */
import { HistoryEntry } from '../../api/types';

const span = (years: string): [number, number] => {
  const [from, to] = years.split('-').map(Number);
  return [from, to ?? from];
};

/**
 * History splits a spell where the Team's League changed (Giggs: 1990-1991, 1992-2013).
 * The clubs line joins back-to-back spells at the same Team.
 */
export const spells = (history: HistoryEntry[]): HistoryEntry[] => {
  const out: HistoryEntry[] = [];
  history.forEach((h) => {
    const prev = out[out.length - 1];
    if (prev && prev.team_id === h.team_id) {
      const [a, b] = span(prev.years);
      const [c, d] = span(h.years);
      if (c <= b + 1) {
        const from = Math.min(a, c);
        const to = Math.max(b, d);
        out[out.length - 1] = { ...prev, years: from === to ? `${from}` : `${from}-${to}` };
        return;
      }
    }
    out.push(h);
  });
  return out;
};

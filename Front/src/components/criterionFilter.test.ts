import { describe, expect, it } from 'vitest';
import { filterCriteria, fold } from './criterionFilter';
import { Criterion } from '../api/types';

const c = (type: Criterion['type'], name: string): Criterion => ({ type, code: name, name, image: null });
const catalogue = [
  c('team', 'Manchester United'),
  c('team', 'Manchester City'),
  c('team', 'Real Madrid'),
  c('team', 'Atlético de Madrid'),
  c('manager', 'Zinedine Zidane'),
  c('nationality', 'Spain'),
];
const names = (found: Criterion[]) => found.map((x) => x.name);

describe('filterCriteria', () => {
  it('puts names that start with the text first, then a later word, then anywhere', () => {
    expect(names(filterCriteria(catalogue, 'madrid', ['team']))).toEqual(['Real Madrid', 'Atlético de Madrid']);
    expect(names(filterCriteria(catalogue, 'man', ['team']))).toEqual(['Manchester City', 'Manchester United']);
  });

  it('ignores accents and case', () => {
    expect(names(filterCriteria(catalogue, 'ATLETICO', ['team']))).toEqual(['Atlético de Madrid']);
    expect(fold(' Ölé ')).toBe('ole');
  });

  it('keeps only the asked-for kinds, and nothing for empty text', () => {
    expect(names(filterCriteria(catalogue, 'z', ['manager', 'nationality']))).toEqual(['Zinedine Zidane']);
    expect(filterCriteria(catalogue, '  ', ['team'])).toEqual([]);
  });
});

import { Criterion } from '../api/types';
import css from './CriterionBadge.module.css';

const KIND: Record<Criterion['type'], string> = {
  nationality: 'Nationality',
  team: 'Played for',
  league: 'Played in',
  title: 'Title:',
  manager: 'Played under',
  player: 'Played with',
  position: 'Played as',
  number: 'Wore',
  decade: 'Born in the',
  award: 'Won',
  national: 'Played for',
};

/** Kinds with no picture get a big glyph instead: the number, the position, the decade. */
const POSITION_SHORT: Record<string, string> = { Goalkeeper: 'GK', Defender: 'DEF', Midfielder: 'MID', Forward: 'FWD' };
const glyph = (c: Criterion): string | null => {
  if (c.type === 'number') return c.code;
  if (c.type === 'position') return POSITION_SHORT[c.code] ?? c.code.slice(0, 3).toUpperCase();
  if (c.type === 'decade') return `’${c.code.slice(2)}s`;
  return null;
};

/** How the name reads under a glyph, so the badge says what it asks for. */
const caption = (c: Criterion) =>
  c.type === 'number' ? `Wore #${c.code}` : c.type === 'decade' ? `Born in the ${c.name}` : c.name;

/** A national team reads as one, so it isn't taken for a Nationality. */
const title = (c: Criterion) => (c.type === 'national' ? `${c.name} cap` : c.name);

/** A Criterion as a foil badge: its crest, flag or face, and its name. */
const CriterionBadge = ({ criterion }: { criterion: Criterion }) => (
  <div className={css.badge} title={`${KIND[criterion.type]} ${criterion.name}`}>
    {criterion.image ? (
      <img src={criterion.image} alt="" className={`${css.image} ${css[criterion.type]}`} />
    ) : glyph(criterion) ? (
      <span className={css.glyph} aria-hidden="true">
        {glyph(criterion)}
      </span>
    ) : (
      <span className={css.placeholder} aria-hidden="true" />
    )}
    <span className={css.name}>
      {glyph(criterion) ? (
        caption(criterion)
      ) : (
        <>
          <span className="visually-hidden">{KIND[criterion.type]} </span>
          {title(criterion)}
        </>
      )}
    </span>
  </div>
);

export default CriterionBadge;

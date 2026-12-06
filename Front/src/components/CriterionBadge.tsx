import { Criterion } from '../api/types';
import css from './CriterionBadge.module.css';

const KIND: Record<Criterion['type'], string> = {
  nationality: 'Nationality',
  team: 'Played for',
  league: 'Played in',
  title: 'Title:',
  manager: 'Played under',
  player: 'Played with',
};

/** A Criterion as a foil badge: its crest, flag or face, and its name. */
const CriterionBadge = ({ criterion }: { criterion: Criterion }) => (
  <div className={css.badge} title={`${KIND[criterion.type]} ${criterion.name}`}>
    {criterion.image ? (
      <img src={criterion.image} alt="" className={`${css.image} ${css[criterion.type]}`} />
    ) : (
      <span className={css.placeholder} aria-hidden="true" />
    )}
    <span className={css.name}>
      <span className="visually-hidden">{KIND[criterion.type]} </span>
      {criterion.name}
    </span>
  </div>
);

export default CriterionBadge;

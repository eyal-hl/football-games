import { playerSchema } from '../../../utils/api.interfaces';
import css from './GridItem.module.css';
import { Tooltip } from '@mui/material';
import classNames from 'classnames';
import CloseIcon from '@mui/icons-material/Close';

interface GridItemProps {
  /** How many Answers the Cell has; null while loading. */
  answerCount: number | null;
  /** Players correctly guessed for this Cell, oldest first. */
  found: playerSchema[];
  complete: boolean;
  selected: boolean;
  onClick?: () => void;
}

/** One Cell of the Grid. Display only: the board decides what it shows. */
const GridItem = ({ answerCount, found, complete, selected, onClick }: GridItemProps) => {
  if (answerCount === null) return <div className={css.gridItem}>Loading...</div>;
  const latest = found[found.length - 1];
  return (
    <div
      className={classNames(css.gridItem, { [css.selected]: selected }, { [css.complete]: complete })}
      onClick={onClick}
    >
      {answerCount === 0 ? (
        <Tooltip title="No players exist">
          <CloseIcon className={css.noPlayers} />
        </Tooltip>
      ) : latest ? (
        <Tooltip title={latest.name}>
          <img src={latest.img_ref} className={css.image} />
        </Tooltip>
      ) : null}
      {found.length !== 0 && <div className={css.confirmedAmount}>{found.length}</div>}
    </div>
  );
};

export default GridItem;

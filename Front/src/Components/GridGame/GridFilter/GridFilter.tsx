import { Tooltip } from '@mui/material';
import css from './GridFilter.module.css';
import { Criterion } from '../../../utils/interfaces';

interface GridFilterProps extends Criterion {}
const GridFilter = ({ image, name }: GridFilterProps) => {
  return (
    <div className={css.gridFilter}>
      {/* increase font size in tooltip */}
      <Tooltip title={name}>
        <img className={css.image} src={image ?? undefined} />
      </Tooltip>
    </div>
  );
};

export default GridFilter;

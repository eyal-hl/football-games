import GridFilter from './GridFilter/GridFilter';
import css from './GridGame.module.css';
import { useEffect, useState } from 'react';
import { Criterion } from '../../utils/interfaces';

import { defaultPresets, top_left_image } from '../../utils/consts';
import { fetch_board, fetch_criteria } from '../../utils/api';
import GridItem from './GridItem/GridItem';
import SearchBox from '../SearchBox/SearchBox';
import GridSizeDropDown from './GridSizeDropDown/GridSizeDropDown';
import FiltersSelectorDropDown from './FiltersSelectorDropDown/FiltersSelectorDropDown';
import { Board, Target, cellKey, found, guess, isComplete, newBoard, withAnswers } from './gridBoard';

const GridGame = () => {
  // [rows, columns]
  const [gridSizeState, setGridSizeState] = useState<[number, number]>([5, 5]);
  const [pool, setPool] = useState<Criterion[]>([]);
  const [board, setBoard] = useState<Board | null>(null);
  const [focused, setFocused] = useState<Target>('all');

  useEffect(() => {
    (async () => setPool(await fetch_criteria(defaultPresets['default'])))();
  }, []);

  // A new Preset or grid size deals a new board, then loads every Cell's Answers in one request.
  useEffect(() => {
    if (pool.length === 0) return;
    const dealt = newBoard(pool, gridSizeState[0], gridSizeState[1]);
    setBoard(dealt);
    setFocused('all');
    let stale = false;
    fetch_board(dealt.rows, dealt.cols).then((answers) => {
      if (!stale) setBoard((current) => current && withAnswers(current, answers));
    });
    return () => {
      stale = true;
    };
  }, [gridSizeState, pool]);

  const getGrid = (board: Board) => (
    <div className={css.gridContainer}>
      <div className={css.row}>
        <div className={css.topLeft} onClick={() => setFocused('all')}>
          <img src={top_left_image} />
        </div>
        {board.cols.map((col) => (
          <GridFilter {...col} key={`col-${col.type}-${col.code}`} />
        ))}
      </div>
      {board.rows.map((row, r) => (
        <div className={css.row} key={`row-${row.type}-${row.code}`}>
          <GridFilter {...row} />
          {board.cols.map((_, c) => (
            <GridItem
              key={`${r}-${c}`}
              answerCount={board.answers?.[r]?.[c]?.length ?? null}
              found={found(board, r, c)}
              complete={isComplete(board, r, c)}
              selected={focused === cellKey(r, c)}
              onClick={() => setFocused(cellKey(r, c))}
            />
          ))}
        </div>
      ))}
    </div>
  );

  return (
    <div className={css.page}>
      <div className={css.gridGame}>
        <div className={css.topBar}>
          <SearchBox onSelectFullPlayer={(player) => setBoard((b) => b && guess(b, player, focused))} />
          <FiltersSelectorDropDown onChange={(criteria) => setPool(criteria)} />
          <GridSizeDropDown gridSizeState={gridSizeState} setGridSizeState={setGridSizeState} />
        </div>
        {board && getGrid(board)}
      </div>
    </div>
  );
};

export default GridGame;

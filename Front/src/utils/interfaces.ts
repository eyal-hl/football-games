/** How a Preset names a Criterion. The backend turns these into full Criteria. */
export interface CriterionRef {
  type: 'nationality' | 'team' | 'league' | 'title' | 'manager' | 'player';
  code: string;
}

/** A Grid Game Criterion, ready to display (see CONTEXT.md). Served by GET /games/grid/criteria. */
export interface Criterion extends CriterionRef {
  name: string;
  image: string | null;
}

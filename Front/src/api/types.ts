/** Shapes the backend returns. Names follow CONTEXT.md. */

export interface Player {
  player_id: number;
  name: string;
  name_unaccented: string;
  /** YYYY-MM-DD, or null when Transfermarkt doesn't know it. */
  birth_date: string | null;
  img_ref: string;
}

/** One shared Team between two Players, and the Seasons they were in its Squad together. */
export interface Connection {
  team_name: string;
  /** e.g. "2013-2016" */
  years: string;
}

export interface MassConnection {
  player_id: number;
  connections: Connection[];
}

/** One stretch of a Player's career at one Team (and League). */
export interface HistoryEntry {
  player_id: string;
  team_id: string;
  team: string;
  team_img: string;
  years: string;
  /** null when that Season's League wasn't scraped. */
  league_id: string | null;
  league: string | null;
  league_img: string | null;
}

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

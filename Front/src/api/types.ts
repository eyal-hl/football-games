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
  type:
    | 'nationality'
    | 'team'
    | 'league'
    | 'title'
    | 'manager'
    | 'player'
    | 'position'
    | 'number'
    | 'decade'
    | 'award'
    | 'national';
  code: string;
}

/** A Grid Game Criterion, ready to display (see CONTEXT.md). Served by GET /games/grid/criteria. */
export interface Criterion extends CriterionRef {
  name: string;
  image: string | null;
}

/** Players who satisfy every Criterion in a list (GET /games/grid/matching): how many, and the best-known. */
export interface Matching {
  total: number;
  players: Player[];
  /** How many of the Criteria players[i] meets. */
  met: number[];
  /** Which ones: indexes into the Criteria asked for. */
  which: number[][];
}

/** What a Squad search asks for. Every filter given must hold in the same Season. */
export interface SquadFilters {
  team_id?: string;
  league_id?: string;
  /** A Season, by its start year. */
  year?: number;
  nationality?: string;
  player_number?: number;
  age_at_club?: number;
  /** Goalkeeper, Defender, Midfielder or Forward (or one exact Transfermarkt position). */
  position?: string;
  /** Part of the name. */
  name?: string;
}

/** A Player's time at one Team, counting only the Seasons that matched a Squad search. */
export interface SquadMatch {
  player_id: number;
  name: string;
  img_ref: string;
  nationality: string | null;
  birth_date: string | null;
  team_id: string;
  team: string;
  team_img: string;
  /** e.g. "2010-2012, 2015" */
  years: string;
  numbers: number[];
  position: string | null;
}

export interface SquadSearch {
  total: number;
  results: SquadMatch[];
}

/** A title or manager one Player has, and the Seasons in which they did. */
export interface Held {
  criterion: Criterion;
  years: number[];
}

/** One Player's page (GET /players/{id}/profile). Their career is fetchHistory. */
export interface Profile {
  player: Player & { nationality: string | null };
  titles: Held[];
  /** Individual awards and international trophies. Their years aren't shown: Transfermarkt dates them unevenly. */
  awards: Held[];
  /** Their senior national team, if they were capped. */
  national: Criterion | null;
  caps: number | null;
  managers: Held[];
  teammates: Player[];
}

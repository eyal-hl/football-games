export interface teamSchema {
  name: string;
  league_id: string;
  ref: string;
  team_id: string;
  img_ref: string;
}

export interface leagueSchema {
  league_id: string;
  name: string;
  img_ref: string;
}

export interface playerSchema {
  player_id: number;
  name: string;
  name_unaccented: string;
  birth_date: string;
  img_ref: string;
}

export interface connection_details {
  team_name: string;
  years: string;
}

export interface mass_connection_details {
  player_id: number;
  connections: connection_details[];
}

export interface playerTeamHistory {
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

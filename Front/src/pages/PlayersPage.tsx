import { useEffect, useState } from 'react';
import { fetchCatalogue, searchSquads } from '../api/client';
import { Criterion, Player, SquadFilters, SquadSearch } from '../api/types';
import CriterionPicker from '../components/CriterionPicker';
import PlayerCareer from '../components/PlayerCareer';
import Sheet from '../components/Sheet';
import css from './Explore.module.css';

/** A Season by its start year, as fans write it: 2003 -> 2003/04. */
const seasonName = (year: number) => `${year}/${String((year + 1) % 100).padStart(2, '0')}`;

const LAST_SEASON = 2025;
const SEASONS = Array.from({ length: LAST_SEASON - 1900 + 1 }, (_, i) => LAST_SEASON - i);
const POSITIONS = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'];

interface Filters {
  team: Criterion | null;
  league: Criterion | null;
  nationality: Criterion | null;
  year: string;
  number: string;
  position: string;
  age: string;
  name: string;
}

const NONE: Filters = {
  team: null,
  league: null,
  nationality: null,
  year: '',
  number: '',
  position: '',
  age: '',
  name: '',
};

const toQuery = (f: Filters): SquadFilters => ({
  team_id: f.team?.code,
  league_id: f.league?.code,
  nationality: f.nationality?.code,
  year: f.year ? Number(f.year) : undefined,
  player_number: f.number ? Number(f.number) : undefined,
  age_at_club: f.age ? Number(f.age) : undefined,
  position: f.position || undefined,
  name: f.name.trim() || undefined,
});

const isEmpty = (f: Filters) => Object.values(toQuery(f)).every((v) => v === undefined);

/** The search read back as a sentence, so a fan can check it says what they meant. */
const sentence = (f: Filters) => {
  const parts = [
    f.position ? `${f.position.toLowerCase()}s` : 'players',
    f.name.trim() && `called “${f.name.trim()}”`,
    f.nationality && `from ${f.nationality.name}`,
    f.team && `at ${f.team.name}`,
    f.league && `in the ${f.league.name}`,
    f.year && `in ${seasonName(Number(f.year))}`,
    f.number && `wearing ${f.number}`,
    f.age && `aged ${f.age}`,
  ].filter(Boolean);
  const text = parts.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Ready-made searches for an empty page, by catalogue code. */
const EXAMPLES: {
  label: string;
  team?: string;
  league?: string;
  nationality?: string;
  year?: string;
  number?: string;
  position?: string;
}[] = [
  { label: "Real Madrid's number 7s", team: 'real_madrid', number: '7' },
  { label: 'Premier League keepers in 2003/04', league: 'premier_league_GB1', year: '2003', position: 'Goalkeeper' },
  { label: 'Israelis at Chelsea', team: 'fc_chelsea', nationality: 'Israel' },
  { label: 'Brazilian forwards in Serie A', league: 'serie_a_IT1', nationality: 'Brazil', position: 'Forward' },
];

type Load = { state: 'idle' } | { state: 'loading' } | { state: 'error' } | { state: 'done'; found: SquadSearch };

/** Players by the Squads they were in: every filter must hold in the same Season. */
const PlayersPage = () => {
  const [filters, setFilters] = useState<Filters>(NONE);
  const [more, setMore] = useState(false);
  const [load, setLoad] = useState<Load>({ state: 'idle' });
  const [career, setCareer] = useState<Pick<Player, 'player_id' | 'name' | 'img_ref'> | null>(null);
  const [catalogue, setCatalogue] = useState<Criterion[]>([]);

  useEffect(() => {
    fetchCatalogue().then(setCatalogue, () => undefined);
  }, []);

  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const query = JSON.stringify(toQuery(filters));

  useEffect(() => {
    const asked = JSON.parse(query) as SquadFilters;
    if (Object.keys(asked).length === 0) {
      setLoad({ state: 'idle' });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoad({ state: 'loading' });
      searchSquads(asked, controller.signal)
        .then((found) => setLoad({ state: 'done', found }))
        .catch((e) => e.name !== 'AbortError' && setLoad({ state: 'error' }));
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const find = (type: Criterion['type'], code?: string) =>
    (code && catalogue.find((c) => c.type === type && c.code === code)) || null;

  const tryExample = (e: (typeof EXAMPLES)[number]) => {
    setFilters({
      ...NONE,
      team: find('team', e.team),
      league: find('league', e.league),
      nationality: find('nationality', e.nationality),
      year: e.year ?? '',
      number: e.number ?? '',
      position: e.position ?? '',
    });
    setMore(!!(e.league || e.number || e.position));
  };

  const hidden = [filters.league, filters.number, filters.position, filters.age, filters.name.trim()].filter(
    Boolean
  ).length;

  return (
    <div className={css.page}>
      <header className={css.head}>
        <h1 className={css.title}>Players</h1>
        <p className={css.lede}>
          Find players by the squads they were in. Everything you set has to be true in the same season.
        </p>
      </header>

      <section className={css.filters} aria-label="Filters">
        <div className={css.fieldRow}>
          <CriterionPicker
            label="Club"
            placeholder="e.g. Ajax"
            kinds={['team']}
            value={filters.team}
            onPick={(team) => set({ team })}
            onClear={() => set({ team: null })}
          />
          <label className={css.field}>
            <span>Season</span>
            <select value={filters.year} onChange={(e) => set({ year: e.target.value })}>
              <option value="">Any season</option>
              {SEASONS.map((y) => (
                <option key={y} value={y}>
                  {seasonName(y)}
                </option>
              ))}
            </select>
          </label>
          <CriterionPicker
            label="Country"
            placeholder="e.g. Japan"
            kinds={['nationality']}
            value={filters.nationality}
            onPick={(nationality) => set({ nationality })}
            onClear={() => set({ nationality: null })}
          />
        </div>

        <button type="button" className={css.more} aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? 'Fewer filters' : 'More filters'}
          {!more && hidden > 0 && ` (${hidden} set)`}
        </button>

        {more && (
          <div className={css.fieldRow}>
            <CriterionPicker
              label="League"
              placeholder="e.g. Serie A"
              kinds={['league']}
              value={filters.league}
              onPick={(league) => set({ league })}
              onClear={() => set({ league: null })}
            />
            <label className={css.field}>
              <span>Position</span>
              <select value={filters.position} onChange={(e) => set({ position: e.target.value })}>
                <option value="">Any position</option>
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className={css.field}>
              <span>Shirt number</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={99}
                placeholder="e.g. 10"
                value={filters.number}
                onChange={(e) => set({ number: e.target.value })}
              />
            </label>
            <label className={css.field}>
              <span>Age that season</span>
              <input
                type="number"
                inputMode="numeric"
                min={14}
                max={50}
                placeholder="e.g. 19"
                value={filters.age}
                onChange={(e) => set({ age: e.target.value })}
              />
            </label>
            <label className={css.field}>
              <span>Name has</span>
              <input
                type="search"
                placeholder="e.g. Silva"
                value={filters.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </label>
          </div>
        )}
      </section>

      {isEmpty(filters) ? (
        <section className={css.examples} aria-label="Try one">
          <p>Not sure where to start? Try one:</p>
          <ul>
            {EXAMPLES.map((e) => (
              <li key={e.label}>
                <button type="button" className={css.example} onClick={() => tryExample(e)}>
                  {e.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className={css.results} aria-live="polite" aria-busy={load.state === 'loading'}>
          <div className={css.summary}>
            <h2 className={css.question}>{sentence(filters)}</h2>
            <button type="button" className={css.textButton} onClick={() => setFilters(NONE)}>
              Clear all
            </button>
          </div>
          {load.state === 'error' && <p className={css.bad}>Search isn't answering. Is the backend running?</p>}
          {load.state === 'loading' && <p className={css.muted}>Looking…</p>}
          {load.state === 'done' && (
            <>
              <p className={css.muted}>
                {load.found.total === 0
                  ? 'Nobody. Try fewer filters.'
                  : load.found.total > load.found.results.length
                    ? `${load.found.total.toLocaleString()} found. These are the ${load.found.results.length} most recent.`
                    : `${load.found.total} found, most recent first.`}
              </p>
              <ul className={css.rows}>
                {load.found.results.map((r) => (
                  <li key={`${r.player_id}-${r.team_id}`}>
                    <button type="button" className={css.row} onClick={() => setCareer(r)}>
                      <img src={r.img_ref} alt="" className={css.face} loading="lazy" />
                      <span className={css.who}>
                        <span className={css.name}>{r.name}</span>
                        <span className={css.detail}>
                          {[r.nationality, r.position, r.birth_date && `b. ${r.birth_date.slice(0, 4)}`]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      <span className={css.where}>
                        <span className={css.club}>
                          <img src={r.team_img} alt="" loading="lazy" />
                          {r.team}
                        </span>
                        <span className={css.detail}>
                          {r.years}
                          {r.numbers.length > 0 && ` · #${r.numbers.join(', #')}`}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <Sheet open={!!career} onClose={() => setCareer(null)} label="Career">
        {career && <PlayerCareer player={career} />}
      </Sheet>
    </div>
  );
};

export default PlayersPage;

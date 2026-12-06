import { useEffect, useId, useRef, useState } from 'react';
import { searchPlayers } from '../api/client';
import { Player } from '../api/types';
import css from './PlayerSearch.module.css';

interface PlayerSearchProps {
  label: string;
  placeholder?: string;
  onPick: (player: Player) => void;
  /** Shown under the field, e.g. where a guess will go. */
  hint?: React.ReactNode;
}

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

const birthYear = (p: Player) => (p.birth_date ? p.birth_date.slice(0, 4) : null);

/** A combobox that finds Players by name. Keyboard: arrows to move, Enter to pick, Escape to close. */
const PlayerSearch = ({ label, placeholder, onPick, hint }: PlayerSearchProps) => {
  const id = useId();
  const [text, setText] = useState('');
  const [results, setResults] = useState<Player[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const name = text.trim();
    if (name.length < MIN_CHARS) {
      setResults([]);
      setState('idle');
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState('loading');
      searchPlayers(name, controller.signal)
        .then((players) => {
          setResults(players.slice(0, 30));
          setActive(0);
          setState('done');
        })
        .catch((e) => {
          if (e.name !== 'AbortError') setState('error');
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  const pick = (player: Player) => {
    onPick(player);
    setText('');
    setResults([]);
    setOpen(false);
    input.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open && results[active]) {
      e.preventDefault();
      pick(results[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const showList = open && text.trim().length >= MIN_CHARS;
  const listId = `${id}-list`;

  return (
    <div className={css.search}>
      <label htmlFor={`${id}-input`} className={css.label}>
        {label}
      </label>
      <input
        id={`${id}-input`}
        ref={input}
        className={css.input}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {hint && <div className={css.hint}>{hint}</div>}
      {showList && (
        <ul id={listId} role="listbox" className={css.list} aria-label={label}>
          {state === 'loading' && results.length === 0 && <li className={css.status}>Searching…</li>}
          {state === 'error' && <li className={css.status}>Search isn't answering. Is the backend running?</li>}
          {state === 'done' && results.length === 0 && (
            <li className={css.status}>No player called “{text.trim()}”. Try the surname alone.</li>
          )}
          {results.map((p, i) => (
            <li
              key={p.player_id}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={css.option}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(p)}
            >
              <img src={p.img_ref} alt="" className={css.face} loading="lazy" />
              <span className={css.name}>{p.name}</span>
              {birthYear(p) && <span className={css.born}>b. {birthYear(p)}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default PlayerSearch;

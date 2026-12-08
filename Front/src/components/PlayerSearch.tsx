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
  /**
   * Where results appear on wide screens: over what's below (`dropdown`) or pushing it down (`inline`).
   * On phones results always open in a full-screen search sheet instead, so they never cover the game.
   */
  results?: 'dropdown' | 'inline';
  /** What the search is for, at the top of the phone sheet, where the game itself is out of sight. */
  context?: React.ReactNode;
  /** When this changes, the field takes the focus (wide screens only), e.g. after picking a Grid slot. */
  focusOn?: unknown;
}

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;
const PHONE = '(max-width: 40rem)';

const birthYear = (p: Player) => (p.birth_date ? p.birth_date.slice(0, 4) : null);

const usePhone = () => {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const update = () => setPhone(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
};

interface FieldProps {
  label: string;
  placeholder?: string;
  onPick: (player: Player) => void;
  layout: 'dropdown' | 'inline';
  inputRef?: React.RefObject<HTMLInputElement>;
  /** Keep focus in the field after a pick (false in the phone sheet, which closes). */
  refocus?: boolean;
  hideLabel?: boolean;
}

/** The combobox itself. Keyboard: arrows to move, Enter to pick, Escape to close. */
const Field = ({ label, placeholder, onPick, layout, inputRef, refocus = true, hideLabel = false }: FieldProps) => {
  const id = useId();
  const [text, setText] = useState('');
  const [results, setResults] = useState<Player[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [open, setOpen] = useState(layout === 'inline');
  const [active, setActive] = useState(0);
  const ownRef = useRef<HTMLInputElement>(null);
  const input = inputRef ?? ownRef;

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
    if (layout === 'dropdown') setOpen(false);
    if (refocus) input.current?.focus();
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
    } else if (e.key === 'Escape' && layout === 'dropdown') {
      setOpen(false);
    }
  };

  const showList = open && text.trim().length >= MIN_CHARS;
  const listId = `${id}-list`;

  return (
    <div className={css.field}>
      <label htmlFor={`${id}-input`} className={hideLabel ? css.hidden : css.label}>
        {label}
      </label>
      <input
        id={`${id}-input`}
        ref={input}
        className={css.input}
        type="search"
        enterKeyHint="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="words"
        spellCheck={false}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => layout === 'dropdown' && setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          className={`${css.list} ${layout === 'inline' ? css.inline : css.dropdown}`}
          aria-label={label}
        >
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
              // Move, not enter: a list opening under a still pointer mustn't steal the keyboard's choice.
              onMouseMove={() => i !== active && setActive(i)}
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

/**
 * Finds Players by name. On wide screens: a combobox. On phones: a field-shaped button that opens a
 * full-screen search sheet, field at the top and results below it, so the keyboard and the results
 * never cover the game; picking closes the sheet so the result can be seen landing.
 */
const PlayerSearch = ({
  label,
  placeholder,
  onPick,
  hint,
  results = 'dropdown',
  context,
  focusOn,
}: PlayerSearchProps) => {
  const phone = usePhone();
  const dialog = useRef<HTMLDialogElement>(null);
  const sheetInput = useRef<HTMLInputElement>(null);
  const deskInput = useRef<HTMLInputElement>(null);
  const firstFocus = useRef(true);
  useEffect(() => {
    // Not on the first render: the page shouldn't grab the focus as it loads.
    if (firstFocus.current) firstFocus.current = false;
    else if (!phone) deskInput.current?.focus();
  }, [focusOn]); // eslint-disable-line react-hooks/exhaustive-deps
  // Remounting the field after the sheet closes clears it; not on open, which would drop the focus.
  const [closes, setCloses] = useState(0);

  if (!phone) {
    return (
      <div className={css.search}>
        <Field label={label} placeholder={placeholder} onPick={onPick} layout={results} inputRef={deskInput} />
        {hint && <div className={css.hint}>{hint}</div>}
      </div>
    );
  }

  const openSheet = () => {
    dialog.current?.showModal();
    // Focus inside the tap itself: iOS only raises the keyboard for focus in a user gesture.
    sheetInput.current?.focus();
  };

  return (
    <div className={css.search}>
      <span className={css.label} aria-hidden="true">
        {label}
      </span>
      <button type="button" className={css.trigger} onClick={openSheet} aria-label={label}>
        {placeholder ?? 'Type a name'}
      </button>
      {hint && <div className={css.hint}>{hint}</div>}
      <dialog ref={dialog} className={css.sheet} aria-label={label} onClose={() => setCloses((n) => n + 1)}>
        <div className={css.sheetHead}>
          <div className={css.context}>{context ?? hint ?? label}</div>
          <button type="button" className={css.cancel} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
        <Field
          key={closes}
          label={label}
          placeholder={placeholder}
          layout="inline"
          inputRef={sheetInput}
          refocus={false}
          hideLabel
          onPick={(p) => {
            dialog.current?.close();
            onPick(p);
          }}
        />
      </dialog>
    </div>
  );
};

export default PlayerSearch;

import { useEffect, useId, useState } from 'react';
import { fetchCatalogue } from '../api/client';
import { Criterion } from '../api/types';
import { filterCriteria } from './criterionFilter';
import look from './PlayerSearch.module.css';
import css from './CriterionPicker.module.css';

/** How a fan names each kind in a list of options. */
const KIND_NAME: Record<Criterion['type'], string> = {
  team: 'Club',
  league: 'League',
  title: 'Title',
  manager: 'Manager',
  nationality: 'Country',
  player: 'Teammate',
  position: 'Position',
  number: 'Shirt number',
  decade: 'Born',
  award: 'Award',
  national: 'National team',
};

interface CriterionPickerProps {
  label: string;
  placeholder?: string;
  kinds: Criterion['type'][];
  onPick: (criterion: Criterion) => void;
  /** A one-value field: shows the chosen Criterion in place of the text box, with a way to clear it. */
  value?: Criterion | null;
  onClear?: () => void;
}

/** Picks a club, League, title, manager or Nationality by name. Keyboard: arrows, Enter, Escape. */
const CriterionPicker = ({ label, placeholder, kinds, onPick, value, onClear }: CriterionPickerProps) => {
  const id = useId();
  const [catalogue, setCatalogue] = useState<Criterion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    fetchCatalogue()
      .then(setCatalogue)
      .catch(() => setFailed(true));
  }, []);

  const options = catalogue ? filterCriteria(catalogue, text, kinds) : [];
  const showList = open && text.trim().length > 0;

  const pick = (c: Criterion) => {
    onPick(c);
    setText('');
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && showList && options[active]) {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  if (value) {
    return (
      <div className={css.picker}>
        <span className={look.label}>{label}</span>
        <div className={css.chosen}>
          {value.image ? <img src={value.image} alt="" className={css[value.type]} /> : <span />}
          <span className={css.chosenName}>{value.name}</span>
          <button type="button" className={css.clear} onClick={onClear} aria-label={`Clear ${label}`}>
            ×
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`${look.field} ${css.picker}`}>
      <label htmlFor={`${id}-input`} className={look.label}>
        {label}
      </label>
      <input
        id={`${id}-input`}
        className={`${look.input} ${css.input}`}
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={showList && options[active] ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder={failed ? "Couldn't load the list" : placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul id={`${id}-list`} role="listbox" className={`${look.list} ${look.dropdown}`} aria-label={label}>
          {!catalogue && <li className={look.status}>Loading…</li>}
          {catalogue && options.length === 0 && <li className={look.status}>Nothing called “{text.trim()}”.</li>}
          {options.map((c, i) => (
            <li
              key={`${c.type}:${c.code}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className={look.option}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => i !== active && setActive(i)}
              onClick={() => pick(c)}
            >
              {c.image ? (
                <img src={c.image} alt="" className={`${css.optionImage} ${css[c.type]}`} />
              ) : (
                <span className={css.optionGlyph}>
                  {c.type === 'decade' ? c.code.slice(2) : c.type === 'number' ? '#' : ''}
                </span>
              )}
              <span className={look.name}>{c.name}</span>
              {kinds.length > 1 && <span className={look.born}>{KIND_NAME[c.type]}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default CriterionPicker;

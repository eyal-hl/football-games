import { useEffect, useRef } from 'react';
import css from './Sheet.module.css';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  children: React.ReactNode;
}

/** A modal panel that slides in from the right (from the bottom on phones). Escape or the backdrop closes it. */
const Sheet = ({ open, onClose, label, children }: SheetProps) => {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className={css.sheet}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className={css.body}>
        <button type="button" className={css.close} onClick={onClose}>
          Close
        </button>
        {open && children}
      </div>
    </dialog>
  );
};

export default Sheet;

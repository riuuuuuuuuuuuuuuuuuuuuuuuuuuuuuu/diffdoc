// The Export Report button and its menu (Stage 9 Part B, plan decisions 2 and 9): in the result
// head, at the right, as the mockup draws it. One button opens a short disclosure list of the
// exports that are built; each is a real button (Tab reaches it, Enter and Space choose it), and Esc
// closes the list and gives the focus back to the button. At the menu's foot, one privacy line, and
// the location line when the export holds a "GPS position" Metadata changed card. While the files
// are compared again, or a PDF's pages are still drawn, the button is off and says why in words.
import { useEffect, useRef, useState } from 'react';
import { MESSAGES } from '@diffdoc/engine';
import { DownloadIcon } from './icons.tsx';

/** One export in the menu. */
export interface ExportChoice {
  readonly id: 'json' | 'html' | 'png' | 'pdf';
  readonly name: string;
  readonly hint: string;
  readonly run: () => void;
}

export function ExportMenu({ choices, offReason, gps, error, onCancel }: {
  choices: readonly ExportChoice[];
  /** Why the button is off, in words; undefined when it is on. */
  offReason?: string | undefined;
  /** Whether the export would hold location data (plan decision 9, decision 14 (b)). */
  gps: boolean;
  /**
   * Why the last export failed, in words (Stage 10 Part B, decision 186). Nothing may fail
   * silently: an export that could not be made says so under the button.
   */
  error?: string | undefined;
  /** Stops a slow export (plan decision 10): the button appears while the export is made. */
  onCancel?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // The button goes off while the menu is open (a comparison again starts): the menu closes with it.
  useEffect(() => { if (offReason !== undefined) setOpen(false); }, [offReason]);
  // A click anywhere else closes the menu.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  const close = () => { setOpen(false); button.current?.focus(); };
  return (
    <div className="export" ref={box}
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close(); } }}>
      <button ref={button} type="button" className="pill pill--icon export__button" aria-expanded={open} aria-controls="export-menu"
        disabled={offReason !== undefined} aria-describedby={offReason !== undefined ? 'export-off' : undefined}
        onClick={() => setOpen((was) => !was)}>
        <DownloadIcon /> {MESSAGES.exportReport}
      </button>
      {offReason !== undefined && (
        <div className="export__off-row">
          <p id="export-off" className="export__off" role="status">{offReason}</p>
          {onCancel && <button type="button" className="export__cancel" onClick={onCancel}>{MESSAGES.exportCancel}</button>}
        </div>
      )}
      {error !== undefined && <p className="export__error" role="alert">{error}</p>}
      <div id="export-menu" className="export__menu" hidden={!open}>
        <ul className="export__list" aria-label={MESSAGES.exportReport}>
          {choices.map((choice) => (
            <li key={choice.id}>
              <button type="button" className="export__choice" data-export={choice.id}
                onClick={() => { close(); choice.run(); }}>
                <span className="export__name">{choice.name}</span>
                <span className="export__hint">{choice.hint}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="export__privacy">{MESSAGES.exportPrivacy}</p>
        {gps && <p className="export__privacy export__gps">{MESSAGES.exportGps}</p>}
      </div>
    </div>
  );
}

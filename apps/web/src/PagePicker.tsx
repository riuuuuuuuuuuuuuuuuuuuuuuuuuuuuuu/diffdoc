// The page picker of a PDF result's page views (Stage 6 Part F, VIEW-13, SPEC decision 148): Previous page, a list of
// every page with its number of changes in words, and Next page. Nothing is drawn until a page is chosen, so a
// 300-page file is a list of 300 entries.
import type { PageRow } from '@diffdoc/engine';
import { ChevronDownIcon, ChevronUpIcon } from './icons.tsx';
import { rowName } from './pdfPages.ts';

const changesText = (n: number) => (n === 0 ? '' : ` · ${n} ${n === 1 ? 'change' : 'changes'}`);

export function PagePicker({ rows, counts, at, onPick }: {
  rows: readonly PageRow[]; counts: readonly number[]; at: number; onPick: (row: number) => void;
}) {
  return (
    <div className="page-picker" role="group" aria-label="Page">
      <button type="button" className="pill" onClick={() => onPick(at - 1)} disabled={at <= 0}><ChevronUpIcon /> Previous page</button>
      <label className="page-picker__label">
        <span>Page</span>
        <select value={at} onChange={(e) => onPick(Number(e.target.value))} aria-label={`Page, ${rows.length} in all`}>
          {rows.map((row, k) => <option key={k} value={k}>{rowName(row)}{changesText(counts[k] ?? 0)}</option>)}
        </select>
      </label>
      <span className="page-picker__of">{at + 1} of {rows.length}</span>
      <button type="button" className="pill" onClick={() => onPick(at + 1)} disabled={at >= rows.length - 1}>Next page <ChevronDownIcon /></button>
    </div>
  );
}

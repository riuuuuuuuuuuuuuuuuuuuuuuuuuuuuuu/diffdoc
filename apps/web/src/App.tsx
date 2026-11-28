// The two screens from docs/mockup.jpg: home and results.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Home, NO_PASTED, type ChosenFiles, type PastedTexts, type Stopped } from './Home.tsx';
import { Result, type Shown } from './Result.tsx';
import { usePictureSources } from './pictureSources.ts';
import { comparer } from './comparer.ts';
import { FileIcon, HomeIcon, MoonIcon, RefreshIcon, SunIcon } from './icons.tsx';

type Theme = 'light' | 'dark';

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('diffdoc-theme', next); } catch { /* storage blocked: still switch */ }
    setTheme(next);
  };
  return [theme, toggle];
}

/**
 * The top bar. `themeFirst` puts the theme button before the other controls, as the mockup draws
 * it on the home screen (the moon, then About). The order on screen is the order in the page, so it
 * is also the order the keyboard walks (Stage 11 Part G3, SPEC decision 204).
 */
function Topbar({ children, onHome, wide = false, themeFirst = false }: {
  children: ReactNode; onHome: () => void; wide?: boolean; themeFirst?: boolean;
}) {
  const [theme, toggleTheme] = useTheme();
  const themeButton = (
    <button type="button" className="icon-button" onClick={toggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  );
  return (
    <header className={`topbar${wide ? ' topbar--wide' : ''}`}>
      <a className="brand" href="/" aria-label="DiffDoc home" onClick={(e) => { e.preventDefault(); onHome(); }}>
        <span className="brand__icon"><FileIcon size={26} /></span>
        <span className="brand__name">Diff<span>Doc</span></span>
      </a>
      <nav className="topbar__actions" aria-label="Site">
        {themeFirst && themeButton}
        {children}
        {!themeFirst && themeButton}
      </nav>
    </header>
  );
}

const NO_FILES: ChosenFiles = { old: undefined, new: undefined };

export function App() {
  const [files, setFiles] = useState<ChosenFiles>(NO_FILES);
  /**
   * The two pasted texts (Stage 12 Part F). They live in the page, not in the home screen, so Back
   * keeps them in their boxes and New Comparison empties them, as it releases the chosen files
   * (PRV-6). Nothing is sent anywhere: the texts live in this page and in the comparison worker.
   */
  const [pasted, setPasted] = useState<PastedTexts>(NO_PASTED);
  const [result, setResult] = useState<Shown | undefined>(undefined);
  /** The comparison the result on screen belongs to: a new comparison starts a new one (Stage 9 Part F). */
  const [comparison, setComparison] = useState(0);
  /** Why a comparison stopped after its result screen was shown (a PDF failing while its pages were drawn). */
  const [stopped, setStopped] = useState<Stopped | undefined>(undefined);
  const shownNow = useRef(result);
  shownNow.current = result;
  const pictures = usePictureSources(result, files);
  // A PDF pair: the Files themselves (not their bytes), from which the page views draw the page shown (Part F, decision 148).
  const pdfFiles = useMemo(() => (files.old && files.new && files.old.type === 'PDF' && files.new.type === 'PDF' ? { old: files.old.file, new: files.new.file } : undefined), [files]);

  // PRV-6: closing the result lets go of what the image slider kept in the worker. A PDF whose pages are still
  // drawn (Stage 6 Part E) is stopped: the user left its result.
  useEffect(() => {
    if (result) return;
    comparer.cancel();
    comparer.release();
  }, [result]);

  /**
   * Shows a result. `replaces`: the result it updates (a PDF's result so far, Stage 6 Part E), shown only while that
   * one still is, so a result the user has left never comes back.
   */
  const show = (next: Shown, replaces?: Shown) => {
    setStopped(undefined);
    // The comparison a result belongs to (Stage 9 Part F): a PDF's result is replaced when its pages are drawn, and
    // that is the same comparison. The switches and the slider belong to a comparison, not to a result object.
    if (replaces === undefined) setComparison((n) => n + 1);
    setResult((now) => (replaces === undefined || now === replaces ? next : now));
  };
  const stop = (why: Stopped, replaces: Shown) => {
    if (shownNow.current !== replaces) return;
    setStopped(why);
    setResult(undefined);
  };

  // A file dropped beside the upload boxes must not make the browser open it and lose the page.
  useEffect(() => {
    const block = (e: DragEvent) => e.preventDefault();
    window.addEventListener('dragover', block);
    window.addEventListener('drop', block);
    return () => {
      window.removeEventListener('dragover', block);
      window.removeEventListener('drop', block);
    };
  }, []);

  const newComparison = () => {
    setResult(undefined);
    setFiles(NO_FILES);
    // The pasted texts are released too (PRV-6): the page lets go of what it held.
    setPasted(NO_PASTED);
  };

  if (!result) {
    return (
      <>
        <Topbar onHome={newComparison} themeFirst>
          <a className="pill" href="#about">About</a>
          <a className="pill" href="#privacy">Privacy</a>
        </Topbar>
        <Home files={files} setFiles={(update) => setFiles(update)}
          pasted={pasted} setPasted={(update) => setPasted(update)}
          onResult={show} onStopped={stop} stopped={stopped} />
      </>
    );
  }

  return (
    <>
      <Topbar onHome={newComparison} wide>
        <button type="button" className="icon-button topbar__home" onClick={newComparison} aria-label="Home"><HomeIcon /></button>
        <button type="button" className="pill pill--icon" onClick={newComparison}><RefreshIcon /> New Comparison</button>
      </Topbar>
      {/* Back keeps the two files chosen; Home and New Comparison start again. */}
      <Result shown={result} comparison={comparison} onBack={() => setResult(undefined)} pictures={pictures} pdfFiles={pdfFiles}
        regroup={(sensitivity) => comparer.regroup(sensitivity)}
        // The switches (Stage 8 Part D): the worker compares the same files again, from what it kept.
        recompare={(options) => comparer.recompare(options)}
        // Cancel a comparison again (Stage 8 Part D2): the worker stops waiting for it, the files it
        // kept stay, and the result on screen stays.
        onCancel={() => comparer.cancel()} />
    </>
  );
}

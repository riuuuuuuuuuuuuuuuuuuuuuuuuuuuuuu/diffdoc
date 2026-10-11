// The two screens from docs/mockup.jpg: home and results.
import { useEffect, useState, type ReactNode } from 'react';
import { summarize, summaryLine, type ComparisonResult } from '@diffdoc/engine';
import { Home, type ChosenFiles } from './Home.tsx';
import { FileIcon, MoonIcon, SunIcon } from './icons.tsx';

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

function Topbar({ children, onHome }: { children: ReactNode; onHome: () => void }) {
  const [theme, toggleTheme] = useTheme();
  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="DiffDoc home" onClick={(e) => { e.preventDefault(); onHome(); }}>
        <span className="brand__icon"><FileIcon size={26} /></span>
        <span className="brand__name">Diff<span>Doc</span></span>
      </a>
      <nav className="topbar__actions" aria-label="Site">
        {children}
        <button type="button" className="icon-button" onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      </nav>
    </header>
  );
}

const NO_FILES: ChosenFiles = { old: undefined, new: undefined };

export function App() {
  const [files, setFiles] = useState<ChosenFiles>(NO_FILES);
  const [result, setResult] = useState<ComparisonResult | undefined>(undefined);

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
  };

  if (!result) {
    return (
      <>
        <Topbar onHome={newComparison}>
          <a className="pill" href="#about">About</a>
          <a className="pill" href="#privacy">Privacy</a>
        </Topbar>
        <Home files={files} setFiles={(update) => setFiles(update)} onResult={setResult} />
      </>
    );
  }

  return (
    <>
      <Topbar onHome={newComparison}>
        <button type="button" className="pill" onClick={newComparison}>New Comparison</button>
      </Topbar>
      <main className="results" id="main">
        <p>{summaryLine(summarize(result.changes))}</p>
      </main>
    </>
  );
}

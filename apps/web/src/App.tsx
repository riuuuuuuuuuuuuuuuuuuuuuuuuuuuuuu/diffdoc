// The two screens from docs/mockup.jpg: home and results.
import { useEffect, useState, type ReactNode } from 'react';
import { RASTER_FORMATS, type FileDetails, type Raster, type RasterFormat, type Size } from '@diffdoc/engine';
import type { PictureSource } from './PictureView.tsx';
import { Home, type ChosenFiles } from './Home.tsx';
import { Result, type PictureSources, type Shown } from './Result.tsx';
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

function Topbar({ children, onHome, wide = false }: { children: ReactNode; onHome: () => void; wide?: boolean }) {
  const [theme, toggleTheme] = useTheme();
  return (
    <header className={`topbar${wide ? ' topbar--wide' : ''}`}>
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

const MIME: Record<RasterFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const isPicture = (format: string): format is RasterFormat => (RASTER_FORMATS as readonly string[]).includes(format);

/**
 * The two picture files as blob URLs for the picture views (Part F1). The URLs live only while this result is
 * open: closing it, starting another comparison or cancelling revokes them (PRV-6).
 */
function usePictureSources(result: Shown | undefined, files: ChosenFiles): PictureSources | undefined {
  const [sources, setSources] = useState<PictureSources | undefined>(undefined);
  useEffect(() => {
    const oldFile = files.old, newFile = files.new;
    const { old: o, new: n } = result?.fileDetails ?? {};
    if (!o || !n || !oldFile || !newFile || !isPicture(o.format) || !isPicture(n.format) || !o.dimensions || !n.dimensions) { setSources(undefined); return; }
    // A file with an orientation tag is drawn from the upright pixels the worker made, not from the file (no URL then).
    const upright = result?.pictures?.upright;
    const urls: string[] = [];
    const source = (bytes: Uint8Array, d: FileDetails, size: Size, raster: Raster | undefined): PictureSource => {
      if (raster) return { name: d.name, size, raster };
      const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: MIME[d.format as RasterFormat] }));
      urls.push(url);
      return { name: d.name, size, url };
    };
    setSources({ old: source(oldFile.input.bytes, o, o.dimensions, upright?.old), new: source(newFile.input.bytes, n, n.dimensions, upright?.new) });
    return () => { urls.forEach((url) => URL.revokeObjectURL(url)); setSources(undefined); };
  }, [result, files]);
  return sources;
}

const NO_FILES: ChosenFiles = { old: undefined, new: undefined };

export function App() {
  const [files, setFiles] = useState<ChosenFiles>(NO_FILES);
  const [result, setResult] = useState<Shown | undefined>(undefined);
  const pictures = usePictureSources(result, files);

  // PRV-6: closing the result lets go of what the image slider kept in the worker.
  useEffect(() => {
    if (!result) comparer.release();
  }, [result]);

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
      <Topbar onHome={newComparison} wide>
        <button type="button" className="icon-button topbar__home" onClick={newComparison} aria-label="Home"><HomeIcon /></button>
        <button type="button" className="pill pill--icon" onClick={newComparison}><RefreshIcon /> New Comparison</button>
      </Topbar>
      {/* Back keeps the two files chosen; Home and New Comparison start again. */}
      <Result shown={result} onBack={() => setResult(undefined)} pictures={pictures}
        regroup={(sensitivity) => comparer.regroup(sensitivity)} />
    </>
  );
}

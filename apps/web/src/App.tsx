// The home screen from docs/mockup.jpg. Stage 2 shell: nothing is wired up yet.
import { useState, type ReactNode } from 'react';
import { FileIcon, ImageIcon, MoonIcon, PenIcon, SunIcon, SwapIcon, UploadIcon } from './icons.tsx';

type Theme = 'light' | 'dark';

// UI-1: the mockup's format cards cut down to the eight V1 formats (locked decision 2).
const FORMAT_CARDS: { title: string; formats: string[]; icon: ReactNode; tone: string }[] = [
  { title: 'Documents', formats: ['PDF', 'DOCX', 'TXT', 'MD'], icon: <FileIcon />, tone: 'red' },
  { title: 'Images', formats: ['PNG', 'JPG', 'JPEG', 'WEBP'], icon: <ImageIcon />, tone: 'blue' },
  { title: 'Vector', formats: ['SVG'], icon: <PenIcon />, tone: 'blue' },
];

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

function UploadBox({ side }: { side: 'old' | 'new' }) {
  const isOld = side === 'old';
  return (
    <section className="upload-card" aria-labelledby={`${side}-title`}>
      <header className="upload-card__head">
        <span className={`badge badge--${isOld ? 'red' : 'green'}`}><FileIcon /></span>
        <h2 id={`${side}-title`}>{isOld ? 'Old version' : 'New version'}</h2>
      </header>
      <div className="dropzone">
        <UploadIcon />
        <p className="dropzone__main">Click to upload or drag and drop</p>
        <p className="dropzone__hint">{isOld ? 'Old file (previous version)' : 'New file (current version)'}</p>
      </div>
    </section>
  );
}

export function App() {
  const [theme, toggleTheme] = useTheme();
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/" aria-label="DiffDoc home">
          <span className="brand__icon"><FileIcon size={26} /></span>
          <span className="brand__name">Diff<span>Doc</span></span>
        </a>
        <nav className="topbar__actions" aria-label="Site">
          <button type="button" className="icon-button" onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </button>
          <a className="pill" href="#about">About</a>
          <a className="pill" href="#privacy">Privacy</a>
        </nav>
      </header>

      <main className="home">
        <h1>Compare your files</h1>
        <p className="lead">Upload an old version and a new version to see exactly what changed.</p>

        <div className="uploads">
          <UploadBox side="old" />
          <UploadBox side="new" />
        </div>

        {/* IN-7: only active once both files are chosen. Choosing files arrives in Stage 3. */}
        <button type="button" className="compare-button" disabled>
          <SwapIcon /> Compare Files
        </button>

        <section className="formats" aria-labelledby="formats-title">
          <h2 id="formats-title">Supported formats:</h2>
          <ul className="formats__grid">
            {FORMAT_CARDS.map((card) => (
              <li key={card.title} className="format-card">
                <span className={`badge badge--${card.tone}`}>{card.icon}</span>
                <div>
                  <h3>{card.title}</h3>
                  <p>{card.formats.map((f) => <span key={f}>{f}</span>)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <p className="tagline">Fast. Private. Works with documents, images and SVG.</p>
      </main>
    </>
  );
}

// Line icons drawn inline, so nothing is fetched from another site (PRV-2).
import type { ReactNode } from 'react';

function Icon({ children, size = 20 }: { children: ReactNode; size?: number | undefined }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const FileIcon = ({ size }: { size?: number | undefined }) => (
  <Icon size={size}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" /><path d="M8 13h8M8 17h5" />
  </Icon>
);

export const UploadIcon = () => (
  <Icon size={26}>
    <path d="M16 16l-4-4-4 4" /><path d="M12 12v9" />
    <path d="M20.4 18.4A5 5 0 0 0 18 9h-1.3A8 8 0 1 0 3 16.3" />
  </Icon>
);

export const SwapIcon = () => (
  <Icon size={18}>
    <path d="M17 3l4 4-4 4" /><path d="M21 7H8" /><path d="M7 21l-4-4 4-4" /><path d="M3 17h13" />
  </Icon>
);

export const MoonIcon = () => (
  <Icon><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></Icon>
);

export const SunIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Icon>
);

export const ImageIcon = () => (
  <Icon>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" />
  </Icon>
);

export const PenIcon = () => (
  <Icon><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></Icon>
);

export const InfoIcon = () => (
  <Icon size={16}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></Icon>
);

export const ShieldIcon = () => (
  <Icon size={16}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></Icon>
);

export const ArrowLeftIcon = () => (
  <Icon><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></Icon>
);

export const HomeIcon = () => (
  <Icon><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></Icon>
);

export const RefreshIcon = () => (
  <Icon size={18}>
    <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" /><path d="M3 21v-5h5" />
    <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" /><path d="M21 3v5h-5" />
  </Icon>
);

export const ColumnsIcon = () => (
  <Icon size={18}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16" /><path d="M6 9h3M15 9h3M6 13h3M15 13h3" /></Icon>
);

export const RedlineIcon = () => (
  <Icon size={18}><path d="M4 6h16" /><path d="M4 12h7" /><path d="M14 12h6" /><path d="M4 18h10" /><path d="M13 9l-4 6" /></Icon>
);

export const ChevronUpIcon = () => (
  <Icon size={18}><path d="M18 15l-6-6-6 6" /></Icon>
);

export const ChevronDownIcon = () => (
  <Icon size={18}><path d="M6 9l6 6 6-6" /></Icon>
);

export const CheckIcon = () => (
  <Icon size={28}><circle cx="12" cy="12" r="9" /><path d="M8 12l3 3 5-6" /></Icon>
);

export const CloseIcon = () => (
  <Icon size={16}><path d="M18 6L6 18M6 6l12 12" /></Icon>
);

export const PlusIcon = () => <Icon size={16}><path d="M12 5v14M5 12h14" /></Icon>;
export const MinusIcon = () => <Icon size={16}><path d="M5 12h14" /></Icon>;
export const ResetIcon = () => <Icon size={16}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Icon>;

export const OverlayIcon = () => (
  <Icon><rect x="3" y="3" width="13" height="13" rx="2" /><rect x="8" y="8" width="13" height="13" rx="2" /></Icon>
);

export const SliderIcon = () => (
  <Icon><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16" /><path d="M9 10l-2 2 2 2" /><path d="M15 10l2 2-2 2" /></Icon>
);
export const ChevronsIcon = () => (
  <Icon size={16}><path d="M8 7l-5 5 5 5" /><path d="M16 7l5 5-5 5" /></Icon>
);

export const FadeIcon = () => (
  <Icon><path d="M12 3s6 6.2 6 10.5A6 6 0 0 1 6 13.5C6 9.2 12 3 12 3z" /><path d="M12 3v16.5" /></Icon>
);

export const FlickerIcon = () => (
  <Icon><path d="M17 2l4 4-4 4" /><path d="M3 11V9a3 3 0 0 1 3-3h15" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a3 3 0 0 1-3 3H3" /></Icon>
);
export const PauseIcon = () => (
  <Icon size={16}><path d="M8 5v14" /><path d="M16 5v14" /></Icon>
);
export const PlayIcon = () => (
  <Icon size={16}><path d="M7 4l13 8-13 8z" /></Icon>
);

/** Two pages, for the Pages tab of a PDF result (Stage 6 Part F). */
export const PagesIcon = () => (
  <Icon size={18}><rect x="7" y="3" width="13" height="16" rx="2" /><path d="M4 7v12a2 2 0 0 0 2 2h10" /></Icon>
);

/** The code of a file, for the Source tab of an SVG result (Stage 6 Part K2) and the Text & Code card (Stage 12 Part G). */
export const SourceIcon = ({ size = 18 }: { size?: number | undefined }) => (
  <Icon size={size}><path d="M9 7l-5 5 5 5M15 7l5 5-5 5" /></Icon>
);

/** A plain table, for the Raw Changes tab of a document result (Stage 8 Part E3, VIEW-4). */
export const TableIcon = () => (
  <Icon size={18}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M3 14h18M9 9v11" /></Icon>
);

/** Text View (Stage 8 Part F): lines of plain text. */
export const TextIcon = () => (
  <Icon size={18}><path d="M4 6h16M4 10h16M4 14h12M4 18h9" /></Icon>
);

/** The search box (Stage 8 Part F). */
export const SearchIcon = () => (
  <Icon size={16}><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></Icon>
);

/** The Export Report button (Stage 9 Part B), as the mockup draws it: an arrow down onto a line. */
export const DownloadIcon = () => (
  <Icon size={18}><path d="M12 4v11" /><path d="M7 10l5 5 5-5" /><path d="M5 20h14" /></Icon>
);

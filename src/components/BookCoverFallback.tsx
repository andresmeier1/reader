import type { CSSProperties } from 'react';

interface CoverPalette {
  bg: string;
  fg: string;
}

const COVER_PALETTES: CoverPalette[] = [
  { bg: '#1E2D3A', fg: '#F4F1EA' },
  { bg: '#6F261D', fg: '#FAF6EF' },
  { bg: '#27382B', fg: '#F2EFE8' },
  { bg: '#3B3026', fg: '#F5EFE4' },
  { bg: '#20201E', fg: '#EDE8DC' },
  { bg: '#EAE3D4', fg: '#1C1A17' },
];

function hashTitle(title: string): number {
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return hash;
}

interface BookCoverFallbackProps {
  title: string;
  author: string;
}

export function BookCoverFallback({ title, author }: BookCoverFallbackProps) {
  const palette = COVER_PALETTES[hashTitle(title) % COVER_PALETTES.length];
  const style = {
    '--cover-bg': palette.bg,
    '--cover-fg': palette.fg,
  } as CSSProperties;

  return (
    <div className="book-cover-fallback" style={style}>
      <span className="book-cover-fallback-badge">EPUB</span>
      <span className="book-cover-fallback-title">{title}</span>
      <span className="book-cover-fallback-author">{author}</span>
    </div>
  );
}

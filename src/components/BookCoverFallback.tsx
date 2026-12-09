import type { CSSProperties } from 'react';

interface CoverPalette {
  bg: string;
  fg: string;
  rule: string;
}

const COVER_PALETTES: CoverPalette[] = [
  {
    bg: '#F0EBE1',
    fg: '#1C1A17',
    rule: 'rgba(28, 26, 23, 0.2)',
  },
  {
    bg: '#1E2D3A',
    fg: '#F4F1EA',
    rule: 'rgba(244, 241, 234, 0.22)',
  },
  {
    bg: '#6F261D',
    fg: '#FAF6EF',
    rule: 'rgba(250, 246, 239, 0.24)',
  },
  {
    bg: '#27382B',
    fg: '#F2EFE8',
    rule: 'rgba(242, 239, 232, 0.22)',
  },
  {
    bg: '#3B3026',
    fg: '#F5EFE4',
    rule: 'rgba(245, 239, 228, 0.22)',
  },
  {
    bg: '#20201E',
    fg: '#EDE8DC',
    rule: 'rgba(237, 232, 220, 0.2)',
  },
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
    '--cover-rule': palette.rule,
  } as CSSProperties;

  return (
    <div className="book-cover-fallback" style={style}>
      <div className="book-cover-fallback-top">
        <span className="book-cover-fallback-badge">Folio · EPUB</span>
      </div>
      <span className="book-cover-fallback-title">{title}</span>
      <span className="book-cover-fallback-author">{author}</span>
    </div>
  );
}

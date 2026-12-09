import type { CSSProperties } from 'react';

const COVER_GRADIENTS = [
  'linear-gradient(155deg, #1db954 0%, #0d4b24 100%)',
  'linear-gradient(155deg, #e11d48 0%, #5b0c21 100%)',
  'linear-gradient(155deg, #2563eb 0%, #172554 100%)',
  'linear-gradient(155deg, #d97706 0%, #5c2808 100%)',
  'linear-gradient(155deg, #0d9488 0%, #0f3f3c 100%)',
  'linear-gradient(155deg, #9333ea 0%, #3b0764 100%)',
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
  const bg = COVER_GRADIENTS[hashTitle(title) % COVER_GRADIENTS.length];
  const style = { '--cover-bg': bg } as CSSProperties;

  return (
    <div className="book-cover-fallback" style={style}>
      <span className="book-cover-fallback-badge">EPUB</span>
      <span className="book-cover-fallback-title">{title}</span>
      <span className="book-cover-fallback-author">{author}</span>
    </div>
  );
}

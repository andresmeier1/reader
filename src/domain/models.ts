export interface BookSummary {
  id: string;
  title: string;
  author: string;
  coverDataUrl: string | null;
  fileName: string;
  fileSize: number;
  addedAt: number;
  lastOpenedAt: number | null;
  lastCfi: string | null;
  progress: number;
}

export interface BookFileRecord {
  id: string;
  data: ArrayBuffer;
}

export interface CatalogBook {
  id: string;
  title: string;
  authors: string[];
  languages: string[];
  downloadCount: number;
  coverUrl: string | null;
  detailsUrl: string;
}

export interface CatalogPage {
  count: number;
  nextPage: number | null;
  prevPage: number | null;
  books: CatalogBook[];
}

export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderFontFamily = 'serif' | 'sans' | 'mono';
export type ReaderFlow = 'paginated' | 'scrolled-doc';

export interface ReaderSettings {
  theme: ReaderTheme;
  fontSize: number;
  fontFamily: ReaderFontFamily;
  flow: ReaderFlow;
}

export interface TocItem {
  id: string;
  label: string;
  href: string;
  subitems: TocItem[];
}

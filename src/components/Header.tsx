import { BookOpen, Globe, Library, Moon, Sun, Upload } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';
import type { BookSummary } from '../domain/models';
import type { AppTheme } from '../services/settingsStorage';

export type ActiveTab = 'library' | 'catalog';

interface HeaderProps {
  activeTab: ActiveTab;
  books: BookSummary[];
  isImporting: boolean;
  appTheme: AppTheme;
  onToggleAppTheme: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenBook: (bookId: string) => void;
  onImportFiles: (files: FileList) => void;
}

export function Header({
  activeTab,
  books,
  isImporting,
  appTheme,
  onToggleAppTheme,
  onSelectTab,
  onOpenBook,
  onImportFiles,
}: HeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      onImportFiles(event.target.files);
      event.target.value = '';
    }
  };

  return (
    <aside className="sidebar" aria-label="Sidebar navigation">
      <div className="sidebar-panel">
        <button
          type="button"
          className="brand"
          onClick={() => onSelectTab('library')}
        >
          <span className="brand-mark" aria-hidden="true">
            <BookOpen size={18} strokeWidth={2.4} />
          </span>
          <span className="brand-title">Folio</span>
        </button>

        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'library' ? 'is-active' : ''}`}
            onClick={() => onSelectTab('library')}
          >
            <Library size={20} />
            <span>Your Library</span>
            <span className="nav-count">{books.length}</span>
          </button>

          <button
            type="button"
            className={`nav-tab ${activeTab === 'catalog' ? 'is-active' : ''}`}
            onClick={() => onSelectTab('catalog')}
          >
            <Globe size={20} />
            <span>Free Catalog</span>
          </button>
        </nav>

        <div className="sidebar-cta-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept=".epub,application/epub+zip"
            multiple
            className="hidden-file-input"
            onChange={handleFileChange}
            aria-label="Select EPUB files"
          />
          <button
            type="button"
            className="primary-btn sidebar-load-btn"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} strokeWidth={2.4} />
            <span>{isImporting ? 'Importing...' : 'Load EPUB'}</span>
          </button>
        </div>
      </div>

      <div className="sidebar-panel sidebar-library-panel">
        <div className="sidebar-section-head">
          <span>Quick Jump</span>
          <span>{books.length}</span>
        </div>

        <div className="recent-books-list">
          {books.length === 0 ? (
            <p className="sidebar-empty-hint">
              Your imported EPUB books will appear here for one-click reading.
            </p>
          ) : (
            books.map((book) => (
              <button
                key={book.id}
                type="button"
                className="recent-book-row"
                onClick={() => onOpenBook(book.id)}
                title={`Open ${book.title}`}
              >
                <div className="recent-book-thumb">
                  {book.coverDataUrl ? (
                    <img src={book.coverDataUrl} alt="" />
                  ) : (
                    <BookOpen size={17} />
                  )}
                </div>
                <div className="recent-book-info">
                  <div className="recent-book-title">{book.title}</div>
                  <div className="recent-book-sub">
                    {book.progress > 0
                      ? `${book.progress}% read`
                      : book.author}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={onToggleAppTheme}
            aria-label={
              appTheme === 'dark'
                ? 'Switch to light mode'
                : 'Switch to dark mode'
            }
          >
            {appTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            <span>{appTheme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

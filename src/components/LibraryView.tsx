import { BookOpen, Globe, Play, Trash2, Upload } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';
import type { BookSummary } from '../domain/models';
import { BookCoverFallback } from './BookCoverFallback';

interface LibraryViewProps {
  books: BookSummary[];
  isLoading: boolean;
  onOpenBook: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onImportFiles: (files: FileList) => void;
  onNavigateToCatalog: () => void;
}

export function LibraryView({
  books,
  isLoading,
  onOpenBook,
  onDeleteBook,
  onImportFiles,
  onNavigateToCatalog,
}: LibraryViewProps) {
  const emptyInputRef = useRef<HTMLInputElement | null>(null);

  const handleEmptyInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      onImportFiles(event.target.files);
      event.target.value = '';
    }
  };

  return (
    <section aria-labelledby="library-heading">
      <div className="section-header">
        <div>
          <h1 id="library-heading" className="section-title">
            Your Library
          </h1>
          <p className="section-subtitle">
            Pick up where you left off, or drag and drop any .epub file anywhere
            to add it.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="loading-grid" aria-busy="true">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      ) : books.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            <BookOpen size={28} strokeWidth={2.2} />
          </div>
          <h2>Build your reading queue</h2>
          <p>
            Load an EPUB from your computer to read offline with automatic
            progress tracking, or browse thousands of free books in Free
            Catalog.
          </p>
          <div className="empty-state-actions">
            <input
              ref={emptyInputRef}
              type="file"
              accept=".epub,application/epub+zip"
              multiple
              className="hidden-file-input"
              onChange={handleEmptyInputChange}
            />
            <button
              type="button"
              className="primary-btn"
              onClick={() => emptyInputRef.current?.click()}
            >
              <Upload size={16} strokeWidth={2.4} />
              <span>Load EPUB File</span>
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={onNavigateToCatalog}
            >
              <Globe size={16} />
              <span>Browse Free Catalog</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="book-grid">
          {books.map((book) => {
            const actionLabel = book.lastCfi ? 'Continue' : 'Read';
            return (
              <article key={book.id} className="book-card">
                <div className="cover-frame">
                  <button
                    type="button"
                    className="book-cover-btn"
                    onClick={() => onOpenBook(book.id)}
                    aria-label={`Open ${book.title}`}
                  >
                    {book.coverDataUrl ? (
                      <img
                        src={book.coverDataUrl}
                        alt={`Cover of ${book.title}`}
                        className="book-cover-img"
                      />
                    ) : (
                      <BookCoverFallback
                        title={book.title}
                        author={book.author}
                      />
                    )}
                  </button>

                  <button
                    type="button"
                    className="cover-fab"
                    onClick={() => onOpenBook(book.id)}
                    aria-label={`${actionLabel} ${book.title}`}
                    title={actionLabel}
                  >
                    <Play size={20} fill="currentColor" strokeWidth={0} />
                  </button>
                </div>

                <div className="book-card-body">
                  <h2 className="book-card-title" title={book.title}>
                    {book.title}
                  </h2>
                  <p className="book-card-author" title={book.author}>
                    {book.author}
                  </p>

                  <div className="progress-row">
                    <div className="progress-meta">
                      <span>Progress</span>
                      <span>{book.progress}%</span>
                    </div>
                    <div className="progress-track" aria-hidden="true">
                      <div
                        className="progress-fill"
                        style={{ width: `${book.progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="book-card-actions">
                    <button
                      type="button"
                      className="card-main-btn"
                      onClick={() => onOpenBook(book.id)}
                    >
                      <BookOpen size={15} />
                      <span>{actionLabel}</span>
                    </button>
                    <button
                      type="button"
                      className="quiet-icon-btn is-danger"
                      aria-label={`Delete ${book.title}`}
                      title="Remove from library"
                      onClick={() => onDeleteBook(book.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

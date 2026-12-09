import { Download, ExternalLink, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  CatalogBook,
  CatalogPage,
  CatalogSearchScope,
  CatalogSourceFilter,
} from '../domain/models';
import {
  CATALOG_SOURCE_LABELS,
  resolveBookDownloadUrl,
  searchCatalog,
} from '../services/catalogClient';
import { BookCoverFallback } from './BookCoverFallback';

const SOURCE_OPTIONS: Array<{ value: CatalogSourceFilter; label: string }> = [
  { value: 'all', label: 'All sources' },
  { value: 'archive', label: 'Internet Archive' },
  { value: 'openlibrary', label: 'Open Library' },
  { value: 'wikisource', label: 'Wikisource' },
  { value: 'gutenberg', label: 'Project Gutenberg' },
];

const LANGUAGE_OPTIONS = [
  { value: '', label: 'All languages' },
  { value: 'es', label: 'Spanish' },
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'pt', label: 'Portuguese' },
];

function triggerBrowserDownload(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.download = '';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function CatalogView() {
  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [searchTitle, setSearchTitle] = useState(true);
  const [searchAuthor, setSearchAuthor] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<CatalogSourceFilter>('all');
  const [language, setLanguage] = useState('');
  const [page, setPage] = useState(1);
  const [catalogPage, setCatalogPage] = useState<CatalogPage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [resolvingBookId, setResolvingBookId] = useState<string | null>(null);
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({});
  const [retryToken, setRetryToken] = useState(0);

  const downloadUrlCacheRef = useRef<Map<string, string>>(new Map());

  const searchScope: CatalogSearchScope =
    searchTitle && searchAuthor
      ? 'both'
      : searchAuthor
        ? 'author'
        : 'title';

  const searchPlaceholder =
    searchScope === 'author'
      ? 'Search by author (e.g. Bram Stoker, Cervantes, Verne)...'
      : searchScope === 'title'
        ? 'Search by book title (e.g. Dracula, Don Quijote)...'
        : 'Search by title or author (e.g. Quijote, Bram Stoker)...';

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);

    searchCatalog({
      search: submittedQuery,
      language,
      page,
      source: sourceFilter,
      searchScope,
      signal: controller.signal,
    })
      .then((result) => {
        setCatalogPage(result);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to reach the public-domain catalog right now.';
        setErrorMessage(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [submittedQuery, language, page, sourceFilter, searchScope, retryToken]);

  const handleToggleTitle = () => {
    setPage(1);
    if (searchTitle && !searchAuthor) {
      setSearchTitle(false);
      setSearchAuthor(true);
    } else {
      setSearchTitle((prev) => !prev);
    }
  };

  const handleToggleAuthor = () => {
    setPage(1);
    if (searchAuthor && !searchTitle) {
      setSearchAuthor(false);
      setSearchTitle(true);
    } else {
      setSearchAuthor((prev) => !prev);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSubmittedQuery(queryInput.trim());
  };

  const handleSourceChange = (nextSource: CatalogSourceFilter) => {
    setPage(1);
    setSourceFilter(nextSource);
  };

  const handleLanguageChange = (nextLanguage: string) => {
    setPage(1);
    setLanguage(nextLanguage);
  };

  const handleDownloadBook = async (book: CatalogBook) => {
    setDownloadNotice(null);

    const cachedUrl = downloadUrlCacheRef.current.get(book.id);
    if (cachedUrl) {
      triggerBrowserDownload(cachedUrl);
      return;
    }

    setResolvingBookId(book.id);
    try {
      const epubUrl = await resolveBookDownloadUrl(book);
      if (epubUrl) {
        downloadUrlCacheRef.current.set(book.id, epubUrl);
        triggerBrowserDownload(epubUrl);
      } else {
        setDownloadNotice(
          `No direct unencrypted EPUB file was found for "${book.title}". Opened its repository page in a new tab.`,
        );
        window.open(book.detailsUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not resolve the EPUB download URL.';
      setDownloadNotice(`Download error for "${book.title}": ${message}`);
    } finally {
      setResolvingBookId(null);
    }
  };

  const handleCoverError = (bookId: string) => {
    setFailedCovers((prev) =>
      prev[bookId] ? prev : { ...prev, [bookId]: true },
    );
  };

  const activeSourceNames = (catalogPage?.activeSources ?? [])
    .map((s) => CATALOG_SOURCE_LABELS[s])
    .join(', ');
  const failedSourceNames = (catalogPage?.failedSources ?? [])
    .map((s) => CATALOG_SOURCE_LABELS[s])
    .join(', ');

  return (
    <section aria-labelledby="catalog-heading">
      <div className="section-header">
        <div>
          <h1 id="catalog-heading" className="section-title">
            Free Public-Domain Catalog
          </h1>
          <p className="section-subtitle">
            Search across Internet Archive, Open Library, Wikisource, and
            Project Gutenberg — download an EPUB and drop it anywhere here to
            read.
          </p>
        </div>
      </div>

      <form className="catalog-controls" onSubmit={handleSubmit}>
        <div className="search-input-wrap">
          <Search size={18} className="search-input-icon" aria-hidden="true" />
          <input
            type="search"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder={searchPlaceholder}
            className="search-input"
            aria-label="Search free EPUB books"
          />
        </div>

        <div
          className="search-scope-group"
          role="group"
          aria-label="Search fields"
        >
          <label className={`scope-checkbox ${searchTitle ? 'is-checked' : ''}`}>
            <input
              type="checkbox"
              checked={searchTitle}
              onChange={handleToggleTitle}
            />
            <span>Title</span>
          </label>

          <label
            className={`scope-checkbox ${searchAuthor ? 'is-checked' : ''}`}
          >
            <input
              type="checkbox"
              checked={searchAuthor}
              onChange={handleToggleAuthor}
            />
            <span>Author</span>
          </label>
        </div>

        <button type="submit" className="primary-btn">
          Search
        </button>
      </form>

      <div className="filter-stack">
        <div
          className="language-chips"
          role="group"
          aria-label="Filter by repository"
        >
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`filter-chip ${sourceFilter === option.value ? 'is-active' : ''}`}
              onClick={() => handleSourceChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div
          className="language-chips"
          role="group"
          aria-label="Filter by language"
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <button
              key={option.value || 'all'}
              type="button"
              className={`filter-chip ${language === option.value ? 'is-active' : ''}`}
              onClick={() => handleLanguageChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <p className="catalog-footnote">
        Click <strong>Download EPUB</strong> on any edition, then drag the{' '}
        <code>.epub</code> file onto this window or use{' '}
        <strong>Load EPUB</strong>.
        {catalogPage && !isLoading && activeSourceNames ? (
          <>
            {' '}
            Showing results from <strong>{activeSourceNames}</strong>
            {failedSourceNames
              ? ` (${failedSourceNames} timed out or unavailable)`
              : ''}
            .
          </>
        ) : null}
      </p>

      {downloadNotice ? (
        <div className="status-banner is-error" role="status">
          <span>{downloadNotice}</span>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setDownloadNotice(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {errorMessage ? (
        <div className="status-banner is-error" role="alert">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => setRetryToken((prev) => prev + 1)}
          >
            Retry
          </button>
        </div>
      ) : null}

      {isLoading ? (
        <div className="loading-grid" aria-busy="true">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      ) : catalogPage && catalogPage.books.length === 0 ? (
        <div className="empty-state">
          <h2>No matching EPUBs found</h2>
          <p>
            Try another keyword, switch to <strong>All sources</strong>, or set
            the language filter to <strong>All languages</strong>.
          </p>
        </div>
      ) : catalogPage ? (
        <>
          <div className="book-grid">
            {catalogPage.books.map((book) => {
              const authorsLabel = book.authors.join(', ');
              const showCoverImage =
                Boolean(book.coverUrl) && !failedCovers[book.id];
              const isResolving = resolvingBookId === book.id;

              return (
                <article key={book.id} className="book-card">
                  <div className="cover-frame">
                    {showCoverImage ? (
                      <img
                        src={book.coverUrl!}
                        alt={`Cover of ${book.title}`}
                        className="book-cover-img"
                        loading="lazy"
                        onError={() => handleCoverError(book.id)}
                      />
                    ) : (
                      <BookCoverFallback
                        title={book.title}
                        author={authorsLabel}
                      />
                    )}

                    <button
                      type="button"
                      className="cover-fab"
                      disabled={isResolving}
                      onClick={() => void handleDownloadBook(book)}
                      aria-label={`Download ${book.title}`}
                      title="Download EPUB"
                    >
                      <Download size={20} strokeWidth={2.4} />
                    </button>
                  </div>

                  <div className="book-card-body">
                    <h2 className="book-card-title" title={book.title}>
                      {book.title}
                    </h2>
                    <p className="book-card-author" title={authorsLabel}>
                      {authorsLabel}
                    </p>

                    <div className="catalog-meta-row">
                      <span className="source-pill">{book.sourceLabel}</span>
                      {book.languages.slice(0, 1).map((lang) => (
                        <span key={lang} className="meta-pill">
                          {lang}
                        </span>
                      ))}
                      {book.downloadCount !== null ? (
                        <span className="download-count">
                          {book.downloadCount.toLocaleString()} dl
                        </span>
                      ) : null}
                    </div>

                    <div className="book-card-actions">
                      <button
                        type="button"
                        className="card-main-btn"
                        disabled={isResolving}
                        onClick={() => void handleDownloadBook(book)}
                      >
                        <Download size={15} />
                        <span>
                          {isResolving ? 'Preparing...' : 'Download EPUB'}
                        </span>
                      </button>

                      <a
                        href={book.detailsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="quiet-icon-btn"
                        title={`Open on ${book.sourceLabel}`}
                        aria-label={`View ${book.title} on ${book.sourceLabel}`}
                      >
                        <ExternalLink size={15} />
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="pagination-bar">
            <button
              type="button"
              className="secondary-btn"
              disabled={!catalogPage.prevPage}
              onClick={() => {
                if (catalogPage.prevPage) {
                  setPage(catalogPage.prevPage);
                }
              }}
            >
              Previous
            </button>
            <span className="pagination-label">Page {page}</span>
            <button
              type="button"
              className="secondary-btn"
              disabled={!catalogPage.nextPage}
              onClick={() => {
                if (catalogPage.nextPage) {
                  setPage(catalogPage.nextPage);
                }
              }}
            >
              Next
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}

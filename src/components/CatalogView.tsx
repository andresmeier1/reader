import { Download, ExternalLink, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CatalogBook, CatalogPage } from '../domain/models';
import {
  resolveEpubDownloadUrl,
  searchCatalog,
} from '../services/catalogClient';
import { BookCoverFallback } from './BookCoverFallback';

const LANGUAGE_OPTIONS = [
  { value: '', label: 'All languages' },
  { value: 'es', label: 'Spanish (es)' },
  { value: 'en', label: 'English (en)' },
  { value: 'fr', label: 'French (fr)' },
  { value: 'de', label: 'German (de)' },
  { value: 'pt', label: 'Portuguese (pt)' },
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

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);

    searchCatalog({
      search: submittedQuery,
      language,
      page,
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
  }, [submittedQuery, language, page, retryToken]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSubmittedQuery(queryInput.trim());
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
      const epubUrl = await resolveEpubDownloadUrl(book.id);
      if (epubUrl) {
        downloadUrlCacheRef.current.set(book.id, epubUrl);
        triggerBrowserDownload(epubUrl);
      } else {
        setDownloadNotice(
          `No direct unencrypted EPUB file was found for "${book.title}". Opened its Internet Archive page in a new tab.`,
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

  return (
    <section aria-labelledby="catalog-heading">
      <div className="section-header">
        <div>
          <h1 id="catalog-heading" className="section-title">
            Free Public-Domain Catalog
          </h1>
          <p className="section-subtitle">
            Internet Archive open EPUB collection — download a file and drop it
            anywhere here to read.
          </p>
        </div>
      </div>

      <form className="catalog-controls" onSubmit={handleSubmit}>
        <div className="search-input-wrap">
          <Search size={16} className="search-input-icon" aria-hidden="true" />
          <input
            type="search"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            placeholder="Search by title or author (e.g. Quijote, Austen, Verne)..."
            className="search-input"
            aria-label="Search free EPUB books"
          />
        </div>

        <select
          value={language}
          onChange={(event) => handleLanguageChange(event.target.value)}
          className="language-select"
          aria-label="Filter by language"
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <option key={option.value || 'all'} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>

        <button type="submit" className="catalog-search-btn">
          Search
        </button>
      </form>

      <p className="catalog-footnote">
        Downloads save directly to your device; drag the <code>.epub</code> onto
        this window or use <strong>Load EPUB</strong> to open it.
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
          <div className="empty-state-kicker">No Results</div>
          <h2>No matching EPUBs found.</h2>
          <p>
            Try another keyword, remove punctuation, or switch the language
            filter to All languages.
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
                <article key={book.id} className="book-item">
                  <div className="book-cover-btn" style={{ cursor: 'default' }}>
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
                  </div>

                  <div className="book-meta">
                    <h2 className="book-card-title" title={book.title}>
                      {book.title}
                    </h2>
                    <p className="book-card-author" title={authorsLabel}>
                      {authorsLabel}
                    </p>

                    <div className="catalog-meta-row">
                      {book.languages.slice(0, 2).map((lang) => (
                        <span key={lang} className="meta-pill">
                          {lang}
                        </span>
                      ))}
                      <span className="download-count">
                        {book.downloadCount.toLocaleString()} dl
                      </span>
                    </div>

                    <div className="book-actions-row">
                      <button
                        type="button"
                        className="book-action-btn"
                        disabled={isResolving}
                        onClick={() => void handleDownloadBook(book)}
                      >
                        <Download size={14} />
                        <span>
                          {isResolving ? 'Preparing...' : 'Download EPUB'}
                        </span>
                      </button>

                      <a
                        href={book.detailsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="quiet-icon-btn"
                        title="Open item page on Internet Archive"
                        aria-label={`View ${book.title} on Internet Archive`}
                      >
                        <ExternalLink size={14} />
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
                  window.scrollTo({ top: 0, behavior: 'smooth' });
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
                  window.scrollTo({ top: 0, behavior: 'smooth' });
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

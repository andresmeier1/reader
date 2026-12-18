import type { Book, Rendition } from 'epubjs';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  Settings,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EpubFormatError } from '../domain/epubDiagnostics';
import type {
  BookSummary,
  ReaderFontFamily,
  ReaderSettings,
  ReaderTheme,
  TocItem,
} from '../domain/models';
import {
  createEpubBook,
  destroyBookSafely,
  findFirstReadableSpineHref,
  findFirstValidSpineHref,
  inspectEpubArchive,
  isFixedLayoutBook,
  normalizeToc,
  sanitizeBookSpine,
} from '../services/epubService';

interface ReaderViewProps {
  bookSummary: BookSummary;
  bookBuffer: ArrayBuffer;
  isTemporary?: boolean;
  settings: ReaderSettings;
  onUpdateSettings: (next: ReaderSettings) => void;
  onProgressChange: (bookId: string, cfi: string, progress: number) => void;
  onClose: () => void;
}

const FONT_FAMILY_CSS: Record<ReaderFontFamily, string> = {
  serif: "'Literata', 'Iowan Old Style', Georgia, serif",
  sans: "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "ui-monospace, 'Cascadia Code', Consolas, monospace",
};

function registerThemes(rendition: Rendition, isFixedLayout: boolean): void {
  if (!isFixedLayout) {
    rendition.themes.default({
      body: {
        'text-align': 'justify !important',
      },
      'p, li, blockquote': {
        'text-align': 'justify !important',
      },
    });
  }

  rendition.themes.register('light', {
    body: {
      background: '#faf8f4',
      color: '#171614',
      'line-height': '1.68',
    },
    'a:link, a:visited': {
      color: '#b93824',
    },
  });

  rendition.themes.register('sepia', {
    body: {
      background: '#f3ead6',
      color: '#3a2d1d',
      'line-height': '1.68',
    },
    'a:link, a:visited': {
      color: '#8c3b20',
    },
  });

  rendition.themes.register('dark', {
    body: {
      background: '#141311',
      color: '#e6e1d6',
      'line-height': '1.68',
    },
    'a:link, a:visited': {
      color: '#df5d47',
    },
  });
}

function applyReaderTypography(
  rendition: Rendition,
  settings: ReaderSettings,
  isFixedLayout: boolean,
): void {
  rendition.themes.select(settings.theme);
  if (!isFixedLayout) {
    rendition.themes.fontSize(`${settings.fontSize}%`);
    rendition.themes.font(FONT_FAMILY_CSS[settings.fontFamily]);
  }
}

function findChapterLabel(toc: TocItem[], href: string | undefined): string {
  if (!href) return '';
  const baseHref = href.split('#')[0];
  for (const item of toc) {
    if (item.href === href || item.href.split('#')[0] === baseHref) {
      return item.label;
    }
    const nested = findChapterLabel(item.subitems, href);
    if (nested) {
      return nested;
    }
  }
  return '';
}

function TocBranch({
  items,
  onSelect,
}: {
  items: TocItem[];
  onSelect: (href: string) => void;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <ul className="toc-list">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="toc-item-btn"
            onClick={() => onSelect(item.href)}
          >
            {item.label}
          </button>
          <TocBranch items={item.subitems} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

export function ReaderView({
  bookSummary,
  bookBuffer,
  isTemporary = false,
  settings,
  onUpdateSettings,
  onProgressChange,
  onClose,
}: ReaderViewProps) {
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const bookRef = useRef<Book | null>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const currentCfiRef = useRef<string | null>(bookSummary.lastCfi);
  const tocRef = useRef<TocItem[]>([]);
  const settingsRef = useRef<ReaderSettings>(settings);
  settingsRef.current = settings;

  const isFixedLayoutRef = useRef(false);
  const onProgressRef = useRef(onProgressChange);
  onProgressRef.current = onProgressChange;

  const [toc, setToc] = useState<TocItem[]>([]);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isRendering, setIsRendering] = useState(true);
  const [isFixedLayout, setIsFixedLayout] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [navWarning, setNavWarning] = useState<string | null>(null);
  const [progress, setProgress] = useState(bookSummary.progress);
  const [chapterLabel, setChapterLabel] = useState('');

  const navigateSafely = useCallback(
    (action: (() => Promise<void>) | undefined, failureText: string) => {
      if (!action) return;
      setNavWarning(null);
      action().catch(() => {
        setNavWarning(failureText);
      });
    },
    [],
  );

  const handleNextPage = useCallback(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    navigateSafely(
      () => rendition.next(),
      'Unable to load the next page in this EPUB.',
    );
  }, [navigateSafely]);

  const handlePrevPage = useCallback(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    navigateSafely(
      () => rendition.prev(),
      'Unable to load the previous page in this EPUB.',
    );
  }, [navigateSafely]);

  useEffect(() => {
    const container = viewerRef.current;
    if (!container) return;

    let active = true;
    let progressTimer: number | undefined;
    let rejectPendingFailure: ((err: Error) => void) | null = null;
    let activeBook: Book | null = null;
    let activeRendition: Rendition | null = null;

    setIsRendering(true);
    setRenderError(null);
    setNavWarning(null);
    setIsFixedLayout(false);
    isFixedLayoutRef.current = false;
    container.innerHTML = '';

    const handleOpenFailed = (err: unknown) => {
      if (!active) return;
      rejectPendingFailure?.(
        err instanceof Error
          ? err
          : new Error('Failed to open this EPUB archive.'),
      );
    };

    const handleDisplayError = (err: unknown) => {
      if (!active) return;
      rejectPendingFailure?.(
        err instanceof Error ? err : new Error('Failed to render EPUB chapter.'),
      );
    };

    const handleRelocated = (location: {
      start?: { cfi?: string; href?: string; percentage?: number };
    }) => {
      if (!active || !activeBook) return;
      const cfi = location?.start?.cfi;
      if (!cfi) return;

      currentCfiRef.current = cfi;

      let pct = Math.round((location.start?.percentage ?? 0) * 100);
      if (activeBook.locations.length() > 0) {
        const computed = activeBook.locations.percentageFromCfi(cfi);
        if (Number.isFinite(computed)) {
          pct = Math.round(computed * 100);
        }
      }
      pct = Math.max(0, Math.min(100, pct));
      setProgress(pct);

      const matchedChapter = findChapterLabel(
        tocRef.current,
        location.start?.href,
      );
      if (matchedChapter) {
        setChapterLabel(matchedChapter);
      }

      if (progressTimer) {
        window.clearTimeout(progressTimer);
      }
      progressTimer = window.setTimeout(() => {
        if (active) {
          onProgressRef.current(bookSummary.id, cfi, pct);
        }
      }, 300);
    };

    const handleIframeKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNextPage();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handlePrevPage();
      } else if (event.key === 'Escape') {
        setIsTocOpen(false);
        setIsSettingsOpen(false);
      }
    };

    const raceWithFailureAndTimeout = <T,>(
      promise: Promise<T>,
      timeoutMessage: string,
    ): Promise<T> => {
      let timeoutId: number | undefined;
      const failurePromise = new Promise<never>((_, reject) => {
        rejectPendingFailure = reject;
        timeoutId = window.setTimeout(() => {
          reject(new Error(timeoutMessage));
        }, 15000);
      });

      return Promise.race([promise, failurePromise]).finally(() => {
        if (timeoutId !== undefined) {
          window.clearTimeout(timeoutId);
        }
        rejectPendingFailure = null;
      });
    };

    (async () => {
      try {
        await inspectEpubArchive(bookBuffer);
        if (!active) return;

        const book = createEpubBook(bookBuffer);
        activeBook = book;
        bookRef.current = book;
        book.on('openFailed', handleOpenFailed);

        await raceWithFailureAndTimeout(
          book.ready,
          'Timed out while reading this EPUB archive.',
        );
        if (!active) return;

        // Wait briefly for book.opened before creating a Rendition so React StrictMode
        // cleanup never destroys a queued rendition mid-start.
        await Promise.race([
          book.opened.catch(() => undefined),
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, 4000);
          }),
        ]);
        if (!active) return;

        const validSections = sanitizeBookSpine(book);
        if (validSections === 0) {
          throw new EpubFormatError(
            'NO_READABLE_CHAPTERS',
            'This EPUB file contains no readable chapters.',
          );
        }

        const fixed = isFixedLayoutBook(book);
        isFixedLayoutRef.current = fixed;
        setIsFixedLayout(fixed);

        const navigation = await book.loaded.navigation.catch(() => null);
        if (active && navigation?.toc) {
          const normalized = normalizeToc(navigation.toc);
          tocRef.current = normalized;
          setToc(normalized);
        }

        const effectiveFlow = fixed ? 'paginated' : settings.flow;
        const rendition = book.renderTo(container, {
          width: '100%',
          height: '100%',
          flow: effectiveFlow,
          spread: effectiveFlow === 'paginated' ? 'auto' : 'none',
        });
        activeRendition = rendition;
        renditionRef.current = rendition;

        rendition.on('displayError', handleDisplayError);
        rendition.on('relocated', handleRelocated);
        rendition.on('keydown', handleIframeKeyDown);

        registerThemes(rendition, fixed);
        applyReaderTypography(rendition, settingsRef.current, fixed);

        const firstReadableHref =
          (await findFirstReadableSpineHref(book)) ??
          findFirstValidSpineHref(book);
        if (!active) return;

        const initialTarget = currentCfiRef.current ?? firstReadableHref;

        try {
          await raceWithFailureAndTimeout(
            rendition.display(initialTarget),
            'Timed out while rendering the book content.',
          );
        } catch (displayErr) {
          if (currentCfiRef.current && firstReadableHref && active) {
            currentCfiRef.current = null;
            await raceWithFailureAndTimeout(
              rendition.display(firstReadableHref),
              'Timed out while rendering the book content.',
            );
          } else {
            throw displayErr;
          }
        }

        if (!active) return;
        setIsRendering(false);

        // Generate locations in the background for accurate percentage progress.
        await book.locations.generate(1600);
        if (active && currentCfiRef.current && book.locations.length() > 0) {
          const computed = book.locations.percentageFromCfi(
            currentCfiRef.current,
          );
          if (Number.isFinite(computed)) {
            const exactPct = Math.max(
              0,
              Math.min(100, Math.round(computed * 100)),
            );
            setProgress(exactPct);
          }
        }
      } catch (error: unknown) {
        if (!active) return;
        setRenderError(
          error instanceof Error
            ? error.message
            : 'Unable to render this EPUB file.',
        );
        setIsRendering(false);
      }
    })();

    return () => {
      active = false;
      rejectPendingFailure = null;
      if (progressTimer) {
        window.clearTimeout(progressTimer);
      }
      if (activeBook) {
        activeBook.off('openFailed', handleOpenFailed);
      }
      if (activeRendition) {
        activeRendition.off('displayError', handleDisplayError);
        activeRendition.off('relocated', handleRelocated);
        activeRendition.off('keydown', handleIframeKeyDown);
        try {
          activeRendition.destroy();
        } catch {
          // Ignore teardown errors if iframe was detached early.
        }
      }
      renditionRef.current = null;
      bookRef.current = null;
      container.innerHTML = '';
      if (activeBook) {
        destroyBookSafely(activeBook);
      }
    };
  }, [bookBuffer, bookSummary.id, settings.flow, handleNextPage, handlePrevPage]);

  // Apply theme, font size, and font family dynamically without reloading the book.
  useEffect(() => {
    if (renditionRef.current) {
      applyReaderTypography(
        renditionRef.current,
        settings,
        isFixedLayoutRef.current,
      );
    }
  }, [settings]);

  // Bind keyboard navigation on the main window as well as inside the book iframe.
  useEffect(() => {
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNextPage();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handlePrevPage();
      } else if (event.key === 'Escape') {
        setIsTocOpen(false);
        setIsSettingsOpen(false);
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => {
      window.removeEventListener('keydown', handleWindowKeyDown);
    };
  }, [handleNextPage, handlePrevPage]);

  const handleSelectTocItem = (href: string) => {
    const rendition = renditionRef.current;
    setIsTocOpen(false);
    if (!rendition) return;
    navigateSafely(
      () => rendition.display(href),
      'Unable to jump to that chapter inside this EPUB.',
    );
  };

  const updateTheme = (theme: ReaderTheme) => {
    onUpdateSettings({ ...settings, theme });
  };

  const updateFontSize = (delta: number) => {
    const nextSize = Math.max(70, Math.min(180, settings.fontSize + delta));
    onUpdateSettings({ ...settings, fontSize: nextSize });
  };

  const updateFontFamily = (fontFamily: ReaderFontFamily) => {
    onUpdateSettings({ ...settings, fontFamily });
  };

  const updateFlow = (flow: ReaderSettings['flow']) => {
    onUpdateSettings({ ...settings, flow });
  };

  const showPageArrows = isFixedLayout || settings.flow === 'paginated';

  return (
    <div
      className={`reader-shell theme-${settings.theme}`}
      role="region"
      aria-label={`Reading ${bookSummary.title}`}
    >
      <header className="reader-toolbar">
        <div className="reader-toolbar-group" style={{ flex: 1 }}>
          <button
            type="button"
            className="reader-icon-btn"
            onClick={onClose}
            aria-label="Back to library"
          >
            <ArrowLeft size={16} />
            <span>Library</span>
          </button>

          <button
            type="button"
            className="reader-icon-btn"
            onClick={() => setIsTocOpen((prev) => !prev)}
            aria-expanded={isTocOpen}
            aria-label="Toggle table of contents"
          >
            <List size={16} />
            <span>Chapters</span>
          </button>

          <span className="reader-book-title" title={bookSummary.title}>
            {bookSummary.title}
          </span>

          {isTemporary ? (
            <span className="meta-pill" title="Storage full — not persisted">
              Temporary
            </span>
          ) : null}
        </div>

        <div className="reader-toolbar-group">
          <button
            type="button"
            className="reader-icon-btn"
            onClick={() => setIsSettingsOpen((prev) => !prev)}
            aria-expanded={isSettingsOpen}
            aria-label="Reading appearance settings"
          >
            <Settings size={16} />
            <span>Appearance</span>
          </button>
        </div>
      </header>

      {navWarning ? (
        <div
          className="status-banner is-error"
          role="status"
          style={{ margin: '0.5rem 1rem 0' }}
        >
          <span>{navWarning}</span>
          <button
            type="button"
            className="banner-close"
            onClick={() => setNavWarning(null)}
            aria-label="Dismiss navigation warning"
          >
            <X size={16} />
          </button>
        </div>
      ) : null}

      {isSettingsOpen ? (
        <div
          className="reader-settings-popover"
          role="dialog"
          aria-label="Reader appearance"
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <strong style={{ fontSize: '0.92rem' }}>Appearance</strong>
            <button
              type="button"
              className="banner-close"
              onClick={() => setIsSettingsOpen(false)}
              aria-label="Close appearance settings"
            >
              <X size={16} />
            </button>
          </div>

          <div>
            <span className="settings-group-label">Theme</span>
            <div className="segmented-row">
              {(['light', 'sepia', 'dark'] as const).map((themeOption) => (
                <button
                  key={themeOption}
                  type="button"
                  className={`segmented-btn ${
                    settings.theme === themeOption ? 'is-active' : ''
                  }`}
                  onClick={() => updateTheme(themeOption)}
                >
                  {themeOption.charAt(0).toUpperCase() + themeOption.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {isFixedLayout ? (
            <p
              style={{
                margin: 0,
                fontSize: '0.8rem',
                color: 'var(--text-secondary)',
              }}
            >
              Fixed-layout EPUB: font size and layout overrides are disabled to
              preserve page formatting.
            </p>
          ) : (
            <>
              <div>
                <span className="settings-group-label">Font Size</span>
                <div className="font-size-row">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => updateFontSize(-10)}
                    disabled={settings.fontSize <= 70}
                  >
                    A-
                  </button>
                  <span>{settings.fontSize}%</span>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => updateFontSize(10)}
                    disabled={settings.fontSize >= 180}
                  >
                    A+
                  </button>
                </div>
              </div>

              <div>
                <span className="settings-group-label">Font Family</span>
                <div className="segmented-row">
                  {(['serif', 'sans', 'mono'] as const).map((family) => (
                    <button
                      key={family}
                      type="button"
                      className={`segmented-btn ${
                        settings.fontFamily === family ? 'is-active' : ''
                      }`}
                      onClick={() => updateFontFamily(family)}
                    >
                      {family.charAt(0).toUpperCase() + family.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="settings-group-label">Layout</span>
                <div className="segmented-row is-two">
                  <button
                    type="button"
                    className={`segmented-btn ${
                      settings.flow === 'paginated' ? 'is-active' : ''
                    }`}
                    onClick={() => updateFlow('paginated')}
                  >
                    Paginated
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${
                      settings.flow === 'scrolled-doc' ? 'is-active' : ''
                    }`}
                    onClick={() => updateFlow('scrolled-doc')}
                  >
                    Scrolled
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}

      <div className="reader-body">
        {isTocOpen ? (
          <aside
            className="reader-toc-drawer"
            aria-label="Table of contents"
          >
            <h2 className="reader-toc-heading">Table of Contents</h2>
            {toc.length === 0 ? (
              <p style={{ fontSize: '0.88rem', opacity: 0.75 }}>
                No chapters listed in this EPUB.
              </p>
            ) : (
              <TocBranch items={toc} onSelect={handleSelectTocItem} />
            )}
          </aside>
        ) : null}

        <div className="reader-stage">
          {showPageArrows ? (
            <button
              type="button"
              className="reader-nav-arrow is-prev"
              onClick={handlePrevPage}
              aria-label="Previous page"
            >
              <ChevronLeft size={20} />
            </button>
          ) : null}

          <div ref={viewerRef} className="reader-viewer-container" />

          {showPageArrows ? (
            <button
              type="button"
              className="reader-nav-arrow is-next"
              onClick={handleNextPage}
              aria-label="Next page"
            >
              <ChevronRight size={20} />
            </button>
          ) : null}

          {isRendering ? (
            <div className="reader-loading-overlay">
              <span>Opening book...</span>
            </div>
          ) : null}

          {renderError ? (
            <div className="reader-loading-overlay">
              <p>{renderError}</p>
              <button
                type="button"
                className="primary-btn"
                onClick={onClose}
              >
                Back to Library
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <footer className="reader-footer">
        <span className="reader-chapter-label">
          {chapterLabel || bookSummary.author}
        </span>
        <span>{progress}%</span>
      </footer>
    </div>
  );
}

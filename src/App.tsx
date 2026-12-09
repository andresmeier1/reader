import { X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CatalogView } from './components/CatalogView';
import { DropZoneOverlay } from './components/DropZoneOverlay';
import { Header, type ActiveTab } from './components/Header';
import { LibraryView } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { validateEpubFile } from './domain/epubValidation';
import type { BookSummary, ReaderSettings } from './domain/models';
import { extractEpubMetadata } from './services/epubService';
import {
  deleteBook,
  getBookFile,
  listBooks,
  saveBook,
  StorageQuotaError,
  updateReadingProgress,
} from './services/libraryRepository';
import {
  type AppTheme,
  loadAppTheme,
  loadReaderSettings,
  saveAppTheme,
  saveReaderSettings,
} from './services/settingsStorage';

interface BannerState {
  kind: 'error' | 'success' | 'info';
  message: string;
}

interface ActiveReaderState {
  summary: BookSummary;
  buffer: ArrayBuffer;
  isTemporary?: boolean;
}

function stripEpubExtension(fileName: string): string {
  return fileName.replace(/\.epub$/i, '').trim() || 'Untitled EPUB';
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('library');
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [activeReader, setActiveReader] = useState<ActiveReaderState | null>(
    null,
  );
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() =>
    loadReaderSettings(),
  );
  const [appTheme, setAppTheme] = useState<AppTheme>(() => loadAppTheme());

  useEffect(() => {
    document.documentElement.dataset.theme = appTheme;
  }, [appTheme]);

  const handleToggleAppTheme = useCallback(() => {
    setAppTheme((prev) => {
      const next: AppTheme = prev === 'light' ? 'dark' : 'light';
      saveAppTheme(next);
      return next;
    });
  }, []);

  const refreshLibrary = useCallback(async () => {
    const items = await listBooks();
    setBooks(items);
  }, []);

  useEffect(() => {
    let mounted = true;
    listBooks()
      .then((items) => {
        if (mounted) {
          setBooks(items);
        }
      })
      .catch(() => {
        if (mounted) {
          setBanner({
            kind: 'error',
            message: 'Unable to access local browser library storage.',
          });
        }
      })
      .finally(() => {
        if (mounted) {
          setIsLoadingLibrary(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleOpenBook = useCallback(async (bookId: string) => {
    setBanner(null);
    const summary = books.find((item) => item.id === bookId);
    const buffer = await getBookFile(bookId);
    if (!summary || !buffer) {
      setBanner({
        kind: 'error',
        message: 'This book file could not be loaded from local storage.',
      });
      return;
    }
    setActiveReader({ summary, buffer });
  }, [books]);

  const handleImportFiles = useCallback(
    async (fileList: FileList) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsImporting(true);
      setBanner(null);

      const importedEntries: Array<{
        summary: BookSummary;
        buffer: ArrayBuffer;
        isTemporary: boolean;
      }> = [];
      const errors: string[] = [];
      let quotaWarning: string | null = null;

      for (const file of files) {
        try {
          const headerSlice = file.slice(0, 4);
          const headerBytes = new Uint8Array(await headerSlice.arrayBuffer());
          const validation = validateEpubFile(
            { name: file.name, size: file.size },
            headerBytes,
          );
          if (!validation.valid) {
            errors.push(validation.reason);
            continue;
          }

          const buffer = await file.arrayBuffer();
          const metadata = await extractEpubMetadata(
            buffer,
            stripEpubExtension(file.name),
          );

          const summary: BookSummary = {
            id: crypto.randomUUID(),
            title: metadata.title,
            author: metadata.author,
            coverDataUrl: metadata.coverDataUrl,
            fileName: file.name,
            fileSize: file.size,
            addedAt: Date.now(),
            lastOpenedAt: null,
            lastCfi: null,
            progress: 0,
          };

          try {
            await saveBook(summary, buffer);
            importedEntries.push({ summary, buffer, isTemporary: false });
          } catch (storageError: unknown) {
            const isQuota = storageError instanceof StorageQuotaError;
            if (files.length === 1) {
              quotaWarning = isQuota
                ? 'Browser storage is full — opened in temporary mode (delete books from your library to save permanently).'
                : 'Local library storage is unavailable — opened in temporary mode.';
              importedEntries.push({ summary, buffer, isTemporary: true });
            } else {
              const reason =
                storageError instanceof Error
                  ? storageError.message
                  : 'Unable to save to browser storage.';
              errors.push(`Failed to save "${file.name}": ${reason}`);
            }
          }
        } catch (error: unknown) {
          const reason =
            error instanceof Error ? error.message : 'Unexpected import error.';
          errors.push(`Failed to import "${file.name}": ${reason}`);
        }
      }

      try {
        await refreshLibrary();
      } catch {
        // Ignore refresh failures in restricted/private storage mode.
      }
      setIsImporting(false);

      if (errors.length > 0) {
        setBanner({
          kind: 'error',
          message: errors.join(' '),
        });
      } else if (importedEntries.length === 1) {
        setActiveTab('library');
        if (quotaWarning) {
          setBanner({
            kind: 'info',
            message: quotaWarning,
          });
        }
        setActiveReader({
          summary: importedEntries[0].summary,
          buffer: importedEntries[0].buffer,
          isTemporary: importedEntries[0].isTemporary,
        });
      } else if (importedEntries.length > 1) {
        setActiveTab('library');
        setBanner({
          kind: 'success',
          message: `Imported ${importedEntries.length} EPUB books into your library.`,
        });
      }
    },
    [refreshLibrary],
  );

  const handleDeleteBook = useCallback(
    async (bookId: string) => {
      await deleteBook(bookId);
      setBooks((prev) => prev.filter((item) => item.id !== bookId));
    },
    [],
  );

  const handleProgressChange = useCallback(
    (bookId: string, cfi: string, progress: number) => {
      if (!activeReader?.isTemporary) {
        void updateReadingProgress(bookId, cfi, progress);
      }
      setBooks((prev) =>
        prev.map((item) =>
          item.id === bookId
            ? {
                ...item,
                lastCfi: cfi,
                progress,
                lastOpenedAt: Date.now(),
              }
            : item,
        ),
      );
      setActiveReader((prev) =>
        prev && prev.summary.id === bookId
          ? {
              ...prev,
              summary: {
                ...prev.summary,
                lastCfi: cfi,
                progress,
                lastOpenedAt: Date.now(),
              },
            }
          : prev,
      );
    },
    [],
  );

  const handleUpdateSettings = useCallback((next: ReaderSettings) => {
    setReaderSettings(next);
    saveReaderSettings(next);
  }, []);

  const handleCloseReader = useCallback(() => {
    setActiveReader(null);
    void refreshLibrary().catch(() => undefined);
  }, [refreshLibrary]);

  return (
    <div className="app-shell">
      <DropZoneOverlay
        disabled={Boolean(activeReader)}
        onFilesDropped={handleImportFiles}
      />

      <Header
        activeTab={activeTab}
        books={books}
        isImporting={isImporting}
        appTheme={appTheme}
        onToggleAppTheme={handleToggleAppTheme}
        onSelectTab={setActiveTab}
        onOpenBook={handleOpenBook}
        onImportFiles={handleImportFiles}
      />

      <div className="main-stage">
        <main className="main-content">
          {banner ? (
            <div
              className={`status-banner ${
                banner.kind === 'error'
                  ? 'is-error'
                  : banner.kind === 'info'
                    ? 'is-info'
                    : 'is-success'
              }`}
              role="status"
            >
              <span>{banner.message}</span>
              <button
                type="button"
                className="banner-close"
                onClick={() => setBanner(null)}
                aria-label="Dismiss notification"
              >
                <X size={16} />
              </button>
            </div>
          ) : null}

          {activeTab === 'library' ? (
            <LibraryView
              books={books}
              isLoading={isLoadingLibrary}
              onOpenBook={handleOpenBook}
              onDeleteBook={handleDeleteBook}
              onImportFiles={handleImportFiles}
              onNavigateToCatalog={() => setActiveTab('catalog')}
            />
          ) : (
            <CatalogView />
          )}
        </main>
      </div>

      {activeReader ? (
        <ReaderView
          bookSummary={activeReader.summary}
          bookBuffer={activeReader.buffer}
          isTemporary={Boolean(activeReader.isTemporary)}
          settings={readerSettings}
          onUpdateSettings={handleUpdateSettings}
          onProgressChange={handleProgressChange}
          onClose={handleCloseReader}
        />
      ) : null}
    </div>
  );
}

export default App;

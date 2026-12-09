import { BookOpen, Globe, Library, Moon, Sun, Upload } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';
import type { AppTheme } from '../services/settingsStorage';

export type ActiveTab = 'library' | 'catalog';

interface HeaderProps {
  activeTab: ActiveTab;
  bookCount: number;
  isImporting: boolean;
  appTheme: AppTheme;
  onToggleAppTheme: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onImportFiles: (files: FileList) => void;
}

export function Header({
  activeTab,
  bookCount,
  isImporting,
  appTheme,
  onToggleAppTheme,
  onSelectTab,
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
    <header className="app-header">
      <div className="header-inner">
        <button
          type="button"
          className="brand"
          onClick={() => onSelectTab('library')}
        >
          <span className="brand-mark" aria-hidden="true">
            <BookOpen size={18} strokeWidth={2.2} />
          </span>
          <span className="brand-title">Folio</span>
        </button>

        <nav className="nav-tabs" aria-label="Primary navigation">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'library' ? 'is-active' : ''}`}
            onClick={() => onSelectTab('library')}
          >
            <Library size={17} />
            <span>Your Library</span>
            <span className="nav-count">{bookCount}</span>
          </button>

          <button
            type="button"
            className={`nav-tab ${activeTab === 'catalog' ? 'is-active' : ''}`}
            onClick={() => onSelectTab('catalog')}
          >
            <Globe size={17} />
            <span>Free Catalog</span>
          </button>
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={onToggleAppTheme}
            aria-label={
              appTheme === 'dark'
                ? 'Switch to light mode'
                : 'Switch to dark mode'
            }
            title={
              appTheme === 'dark'
                ? 'Switch to light mode'
                : 'Switch to dark mode'
            }
          >
            {appTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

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
            className="primary-btn"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} strokeWidth={2.2} />
            <span>{isImporting ? 'Importing...' : 'Load EPUB'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}

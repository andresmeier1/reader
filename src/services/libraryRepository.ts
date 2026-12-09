import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BookFileRecord, BookSummary } from '../domain/models';

export const DEFAULT_LIBRARY_DB_NAME = 'folio-epub-reader';
const DB_VERSION = 1;

export class StorageQuotaError extends Error {
  constructor(
    message: string = 'Browser storage is full. Delete older books from your library to save new ones.',
  ) {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

export function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { name?: string; message?: string; cause?: unknown };
  if (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED'
  ) {
    return true;
  }
  if (
    typeof err.message === 'string' &&
    /quota|storage.*full|disk.*full/i.test(err.message)
  ) {
    return true;
  }
  return err.cause ? isQuotaError(err.cause) : false;
}

interface ReaderLibrarySchema extends DBSchema {
  books: {
    key: string;
    value: BookSummary;
  };
  bookFiles: {
    key: string;
    value: BookFileRecord;
  };
}

function openLibraryDatabase(
  dbName: string = DEFAULT_LIBRARY_DB_NAME,
): Promise<IDBPDatabase<ReaderLibrarySchema>> {
  return openDB<ReaderLibrarySchema>(dbName, DB_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('books')) {
        database.createObjectStore('books', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('bookFiles')) {
        database.createObjectStore('bookFiles', { keyPath: 'id' });
      }
    },
  });
}

export async function listBooks(
  dbName: string = DEFAULT_LIBRARY_DB_NAME,
): Promise<BookSummary[]> {
  const db = await openLibraryDatabase(dbName);
  try {
    const books = await db.getAll('books');
    return books.sort((a, b) => {
      const aActivity = a.lastOpenedAt ?? a.addedAt;
      const bActivity = b.lastOpenedAt ?? b.addedAt;
      return bActivity - aActivity;
    });
  } finally {
    db.close();
  }
}

export async function getBookSummary(
  id: string,
  dbName: string = DEFAULT_LIBRARY_DB_NAME,
): Promise<BookSummary | undefined> {
  const db = await openLibraryDatabase(dbName);
  try {
    return await db.get('books', id);
  } finally {
    db.close();
  }
}

export async function getBookFile(
  id: string,
  dbName: string = DEFAULT_LIBRARY_DB_NAME,
): Promise<ArrayBuffer | undefined> {
  const db = await openLibraryDatabase(dbName);
  try {
    const record = await db.get('bookFiles', id);
    return record?.data;
  } finally {
    db.close();
  }
}

export async function saveBook(
  summary: BookSummary,
  data: ArrayBuffer,
  dbName: string = DEFAULT_LIBRARY_DB_NAME,
): Promise<void> {
  const db = await openLibraryDatabase(dbName);
  try {
    const tx = db.transaction(['books', 'bookFiles'], 'readwrite');
    await Promise.all([
      tx.objectStore('books').put(summary),
      tx.objectStore('bookFiles').put({ id: summary.id, data }),
      tx.done,
    ]);
  } catch (error: unknown) {
    if (isQuotaError(error)) {
      throw new StorageQuotaError();
    }
    throw error;
  } finally {
    db.close();
  }
}

export async function updateReadingProgress(
  id: string,
  lastCfi: string,
  progress: number,
  dbName: string = DEFAULT_LIBRARY_DB_NAME,
): Promise<void> {
  const db = await openLibraryDatabase(dbName);
  try {
    const existing = await db.get('books', id);
    if (!existing) {
      return;
    }
    const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
    await db.put('books', {
      ...existing,
      lastCfi,
      progress: clampedProgress,
      lastOpenedAt: Date.now(),
    });
  } catch (error: unknown) {
    if (isQuotaError(error)) {
      return;
    }
    throw error;
  } finally {
    db.close();
  }
}

export async function deleteBook(
  id: string,
  dbName: string = DEFAULT_LIBRARY_DB_NAME,
): Promise<void> {
  const db = await openLibraryDatabase(dbName);
  try {
    const tx = db.transaction(['books', 'bookFiles'], 'readwrite');
    await Promise.all([
      tx.objectStore('books').delete(id),
      tx.objectStore('bookFiles').delete(id),
      tx.done,
    ]);
  } finally {
    db.close();
  }
}

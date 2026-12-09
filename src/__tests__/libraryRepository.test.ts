import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { BookSummary } from '../domain/models';
import {
  deleteBook,
  getBookFile,
  getBookSummary,
  isQuotaError,
  listBooks,
  saveBook,
  updateReadingProgress,
} from '../services/libraryRepository';

function createDbName(suffix: string): string {
  return `folio-test-${suffix}-${Math.random().toString(36).slice(2)}`;
}

describe('libraryRepository', () => {
  it('saves, lists, updates reading progress, and deletes books atomically', async () => {
    const dbName = createDbName('crud');
    const binaryA = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]).buffer;
    const binaryB = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 3, 4]).buffer;

    const bookA: BookSummary = {
      id: 'book-a',
      title: 'Book A',
      author: 'Author A',
      coverDataUrl: null,
      fileName: 'book-a.epub',
      fileSize: binaryA.byteLength,
      addedAt: 1000,
      lastOpenedAt: null,
      lastCfi: null,
      progress: 0,
    };

    const bookB: BookSummary = {
      id: 'book-b',
      title: 'Book B',
      author: 'Author B',
      coverDataUrl: 'data:image/png;base64,AAA=',
      fileName: 'book-b.epub',
      fileSize: binaryB.byteLength,
      addedAt: 2000,
      lastOpenedAt: null,
      lastCfi: null,
      progress: 0,
    };

    await saveBook(bookA, binaryA, dbName);
    await saveBook(bookB, binaryB, dbName);

    let books = await listBooks(dbName);
    expect(books.map((b) => b.id)).toEqual(['book-b', 'book-a']);

    const storedBytes = await getBookFile('book-a', dbName);
    expect(storedBytes?.byteLength).toBe(binaryA.byteLength);

    await updateReadingProgress('book-a', 'epubcfi(/6/4!/4/2/1:0)', 42, dbName);

    const updatedA = await getBookSummary('book-a', dbName);
    expect(updatedA?.lastCfi).toBe('epubcfi(/6/4!/4/2/1:0)');
    expect(updatedA?.progress).toBe(42);
    expect(updatedA?.lastOpenedAt).not.toBeNull();

    // Most recently opened book moves first.
    books = await listBooks(dbName);
    expect(books.map((b) => b.id)).toEqual(['book-a', 'book-b']);

    await deleteBook('book-a', dbName);
    expect(await getBookSummary('book-a', dbName)).toBeUndefined();
    expect(await getBookFile('book-a', dbName)).toBeUndefined();
    expect((await listBooks(dbName)).map((b) => b.id)).toEqual(['book-b']);
  });

  it('detects browser storage quota errors across DOMException variants', () => {
    expect(isQuotaError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(
      isQuotaError({
        name: 'AbortError',
        cause: { name: 'QuotaExceededError' },
      }),
    ).toBe(true);
    expect(isQuotaError(new Error('Network offline'))).toBe(false);
  });
});

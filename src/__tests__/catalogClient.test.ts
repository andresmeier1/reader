import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildArchiveSearchUrl,
  CATALOG_PAGE_SIZE,
  resolveEpubDownloadUrl,
  sanitizeLuceneQuery,
  searchCatalog,
} from '../services/catalogClient';

describe('catalogClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes Lucene special characters from user search input', () => {
    expect(sanitizeLuceneQuery('don: (quijote) + "mancha"?!')).toBe(
      'don quijote mancha',
    );
  });

  it('builds Archive.org search URLs with title/creator query, language filter, and page', () => {
    const rawUrl = buildArchiveSearchUrl({
      search: 'quijote',
      language: 'es',
      page: 2,
    });
    const parsed = new URL(rawUrl);
    expect(parsed.origin + parsed.pathname).toBe(
      'https://archive.org/advancedsearch.php',
    );
    expect(parsed.searchParams.get('q')).toBe(
      'mediatype:texts AND format:EPUB AND NOT access-restricted-item:true AND (title:(quijote) OR creator:(quijote)) AND language:(Spanish OR spa OR es)',
    );
    expect(parsed.searchParams.get('page')).toBe('2');
    expect(parsed.searchParams.get('rows')).toBe(String(CATALOG_PAGE_SIZE));
    expect(parsed.searchParams.get('output')).toBe('json');
  });

  it('normalizes string and array fields from Archive.org search docs', async () => {
    const mockPayload = {
      response: {
        numFound: 40,
        docs: [
          {
            identifier: 'donquijote00cervuoft',
            title: 'El ingenioso hidalgo Don Quijote de la Mancha',
            creator: 'Cervantes Saavedra, Miguel de',
            language: 'Spanish',
            downloads: 27200,
          },
          {
            identifier: 'multi-author-item',
            title: ['Selected Stories'],
            creator: ['Author One', 'Author Two'],
            language: ['English', 'Spanish'],
            downloads: 500,
          },
        ],
      },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockPayload,
      }),
    );

    const page = await searchCatalog({ search: 'quijote', language: 'es', page: 1 });
    expect(page.count).toBe(40);
    expect(page.prevPage).toBeNull();
    expect(page.nextPage).toBe(2);
    expect(page.books).toHaveLength(2);
    expect(page.books[0]).toEqual({
      id: 'donquijote00cervuoft',
      title: 'El ingenioso hidalgo Don Quijote de la Mancha',
      authors: ['Cervantes Saavedra, Miguel de'],
      languages: ['Spanish'],
      downloadCount: 27200,
      coverUrl: 'https://archive.org/services/img/donquijote00cervuoft',
      detailsUrl: 'https://archive.org/details/donquijote00cervuoft',
    });
    expect(page.books[1].authors).toEqual(['Author One', 'Author Two']);
    expect(page.books[1].languages).toEqual(['English', 'Spanish']);
  });

  it('throws an informative error when search request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
      }),
    );

    await expect(searchCatalog({ search: 'test' })).rejects.toThrow('HTTP 502');
  });

  it('resolves the best unencrypted EPUB download URL from metadata files', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          result: [
            { name: 'book_encrypted.epub', format: 'EPUB', size: '1200' },
            { name: 'book_large.epub', format: 'EPUB', size: '9000000' },
            { name: 'book_compact.epub', format: 'EPUB', size: '450000' },
            { name: 'book.pdf', format: 'Text PDF', size: '500000' },
          ],
        }),
      }),
    );

    const url = await resolveEpubDownloadUrl('sample-item');
    expect(url).toBe('https://archive.org/download/sample-item/book_compact.epub');
  });

  it('returns null when only encrypted or non-EPUB files are present', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          result: [
            { name: 'lending_encrypted.epub', format: 'EPUB', size: '1200' },
            { name: 'scan.pdf', format: 'Text PDF', size: '500000' },
          ],
        }),
      }),
    );

    const url = await resolveEpubDownloadUrl('encrypted-only-item');
    expect(url).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogBook } from '../domain/models';
import {
  buildArchiveSearchUrl,
  buildGutendexSearchUrl,
  buildOpenLibrarySearchUrl,
  buildWikisourceSearchUrl,
  CATALOG_PAGE_SIZE,
  resolveBookDownloadUrl,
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

  it('builds valid search URLs for Archive, OpenLibrary, Wikisource, and Gutendex', () => {
    const archiveUrl = new URL(
      buildArchiveSearchUrl({ search: 'quijote', language: 'es', page: 2 }),
    );
    expect(archiveUrl.origin + archiveUrl.pathname).toBe(
      'https://archive.org/advancedsearch.php',
    );
    expect(archiveUrl.searchParams.get('rows')).toBe(String(CATALOG_PAGE_SIZE));

    const archiveAuthorUrl = new URL(
      buildArchiveSearchUrl({
        search: 'bram stoker',
        searchScope: 'author',
      }),
    );
    expect(archiveAuthorUrl.searchParams.get('q')).toContain(
      'creator:(bram AND stoker)',
    );
    expect(archiveAuthorUrl.searchParams.get('q')).not.toContain('title:(');

    const archiveTitleUrl = new URL(
      buildArchiveSearchUrl({
        search: 'don quijote',
        searchScope: 'title',
      }),
    );
    expect(archiveTitleUrl.searchParams.get('q')).toContain(
      'title:(don AND quijote)',
    );
    expect(archiveTitleUrl.searchParams.get('q')).not.toContain('creator:(');

    const openLibUrl = new URL(
      buildOpenLibrarySearchUrl({ search: 'quijote', language: 'es', page: 1 }),
    );
    expect(openLibUrl.origin + openLibUrl.pathname).toBe(
      'https://openlibrary.org/search.json',
    );
    expect(openLibUrl.searchParams.get('q')).toBe(
      'quijote ebook_access:public language:spa',
    );

    const openLibAuthorUrl = new URL(
      buildOpenLibrarySearchUrl({
        search: 'bram stoker',
        searchScope: 'author',
      }),
    );
    expect(openLibAuthorUrl.searchParams.get('author')).toBe('bram stoker');
    expect(openLibAuthorUrl.searchParams.get('q')).toBe('ebook_access:public');

    const openLibTitleUrl = new URL(
      buildOpenLibrarySearchUrl({
        search: 'dracula',
        searchScope: 'title',
      }),
    );
    expect(openLibTitleUrl.searchParams.get('title')).toBe('dracula');

    const wikiUrl = new URL(
      buildWikisourceSearchUrl({ search: 'quijote', subdomain: 'es', page: 1 }),
    );
    expect(wikiUrl.origin + wikiUrl.pathname).toBe(
      'https://es.wikisource.org/w/api.php',
    );
    expect(wikiUrl.searchParams.get('origin')).toBe('*');

    const wikiTitleUrl = new URL(
      buildWikisourceSearchUrl({
        search: 'don quijote',
        subdomain: 'es',
        searchScope: 'title',
      }),
    );
    expect(wikiTitleUrl.searchParams.get('srsearch')).toBe(
      'intitle:"don quijote"',
    );

    const wikiAuthorUrl = new URL(
      buildWikisourceSearchUrl({
        search: 'bram stoker',
        subdomain: 'en',
        searchScope: 'author',
      }),
    );
    expect(wikiAuthorUrl.searchParams.get('srsearch')).toBe('"bram stoker"');

    const gutendexUrl = buildGutendexSearchUrl({
      search: 'dracula',
      language: 'en',
      page: 2,
    });
    expect(gutendexUrl).toBe(
      'https://gutendex.com/books/?search=dracula&languages=en&page=2',
    );
  });

  it('filters Project Gutenberg results by author when searchScope is author', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          count: 2,
          next: null,
          results: [
            {
              id: 345,
              title: 'Dracula',
              authors: [{ name: 'Stoker, Bram' }],
              languages: ['en'],
              formats: {
                'application/epub+zip':
                  'https://www.gutenberg.org/ebooks/345.epub.images',
              },
              download_count: 50000,
            },
            {
              id: 999,
              title: 'Biography of Bram Stoker',
              authors: [{ name: 'Someone Else' }],
              languages: ['en'],
              formats: {
                'application/epub+zip':
                  'https://www.gutenberg.org/ebooks/999.epub.images',
              },
              download_count: 100,
            },
          ],
        }),
      }),
    );

    const page = await searchCatalog({
      search: 'bram stoker',
      source: 'gutenberg',
      searchScope: 'author',
    });

    expect(page.books).toHaveLength(1);
    expect(page.books[0].title).toBe('Dracula');
  });

  it('federates results across multiple sources and tolerates individual source failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('gutendex.com')) {
          return { ok: false, status: 504 } as Response;
        }
        if (url.includes('openlibrary.org')) {
          return {
            ok: true,
            json: async () => ({
              numFound: 1,
              docs: [
                {
                  key: '/works/OL1W',
                  title: 'Don Quijote (Open Library)',
                  author_name: ['Miguel de Cervantes'],
                  cover_i: 123,
                  ia: ['donquijote00cerv'],
                  language: ['spa'],
                  ebook_access: 'public',
                },
              ],
            }),
          } as Response;
        }
        if (url.includes('wikisource.org')) {
          return {
            ok: true,
            json: async () => ({
              query: {
                searchinfo: { totalhits: 1 },
                search: [{ pageid: 18672, title: 'Don Quijote de la Mancha' }],
              },
            }),
          } as Response;
        }
        if (url.includes('archive.org/advancedsearch.php')) {
          return {
            ok: true,
            json: async () => ({
              response: {
                numFound: 1,
                docs: [
                  {
                    identifier: 'donquijote00cervuoft',
                    title: 'El ingenioso hidalgo Don Quijote',
                    creator: 'Cervantes Saavedra, Miguel de',
                    language: 'Spanish',
                    downloads: 27200,
                  },
                ],
              },
            }),
          } as Response;
        }
        throw new Error(`Unexpected URL: ${url}`);
      }),
    );

    const page = await searchCatalog({
      search: 'quijote',
      language: 'es',
      source: 'all',
    });

    expect(page.failedSources).toEqual(['gutenberg']);
    expect(page.activeSources).toEqual([
      'openlibrary',
      'wikisource',
      'archive',
    ]);
    expect(page.books.map((b) => b.source)).toEqual([
      'openlibrary',
      'wikisource',
      'archive',
    ]);
    expect(page.books[1].directEpubUrl).toBe(
      'https://ws-export.wmcloud.org/?lang=es&page=Don_Quijote_de_la_Mancha&format=epub',
    );
  });

  it('throws an informative error when all selected sources fail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
      }),
    );

    await expect(
      searchCatalog({ search: 'test', source: 'archive' }),
    ).rejects.toThrow('HTTP 502');
  });

  it('resolves direct EPUB URLs immediately and falls back across archiveIds', async () => {
    const directBook: CatalogBook = {
      id: 'wikisource:es:1',
      source: 'wikisource',
      sourceLabel: 'Wikisource',
      title: 'Direct Book',
      authors: ['Author'],
      languages: ['es'],
      downloadCount: null,
      coverUrl: null,
      detailsUrl: 'https://es.wikisource.org/wiki/Direct_Book',
      directEpubUrl:
        'https://ws-export.wmcloud.org/?lang=es&page=Direct_Book&format=epub',
    };

    expect(await resolveBookDownloadUrl(directBook)).toBe(
      directBook.directEpubUrl,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/no_epub_item/files')) {
          return {
            ok: true,
            json: async () => ({
              result: [{ name: 'scan.pdf', format: 'Text PDF', size: '500' }],
            }),
          } as Response;
        }
        return {
          ok: true,
          json: async () => ({
            result: [
              { name: 'book_encrypted.epub', format: 'EPUB', size: '1200' },
              { name: 'book_compact.epub', format: 'EPUB', size: '450000' },
            ],
          }),
        } as Response;
      }),
    );

    const openLibraryBook: CatalogBook = {
      id: 'openlibrary:/works/OL1W',
      source: 'openlibrary',
      sourceLabel: 'Open Library',
      title: 'Fallback Book',
      authors: ['Author'],
      languages: ['spa'],
      downloadCount: null,
      coverUrl: null,
      detailsUrl: 'https://openlibrary.org/works/OL1W',
      archiveIds: ['no_epub_item', 'valid_epub_item'],
    };

    expect(await resolveBookDownloadUrl(openLibraryBook)).toBe(
      'https://archive.org/download/valid_epub_item/book_compact.epub',
    );
    expect(await resolveEpubDownloadUrl('valid_epub_item')).toBe(
      'https://archive.org/download/valid_epub_item/book_compact.epub',
    );
  });
});

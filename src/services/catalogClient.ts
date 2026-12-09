import type {
  CatalogBook,
  CatalogPage,
  CatalogSearchScope,
  CatalogSource,
  CatalogSourceFilter,
} from '../domain/models';

const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
const ARCHIVE_METADATA_URL = 'https://archive.org/metadata';
const ARCHIVE_DOWNLOAD_URL = 'https://archive.org/download';
const ARCHIVE_IMAGE_URL = 'https://archive.org/services/img';
const ARCHIVE_DETAILS_URL = 'https://archive.org/details';

const OPENLIBRARY_SEARCH_URL = 'https://openlibrary.org/search.json';
const OPENLIBRARY_COVER_URL = 'https://covers.openlibrary.org/b/id';
const OPENLIBRARY_DETAILS_URL = 'https://openlibrary.org';

const GUTENDEX_SEARCH_URL = 'https://gutendex.com/books/';
const GUTENDEX_DETAILS_URL = 'https://www.gutenberg.org/ebooks';

const WIKISOURCE_EXPORT_URL = 'https://ws-export.wmcloud.org/';

export const CATALOG_PAGE_SIZE = 24;
const GUTENDEX_TIMEOUT_MS = 7000;

export const CATALOG_SOURCE_LABELS: Record<CatalogSource, string> = {
  archive: 'Internet Archive',
  openlibrary: 'Open Library',
  wikisource: 'Wikisource',
  gutenberg: 'Project Gutenberg',
};

const ARCHIVE_LANGUAGE_MAP: Record<string, string> = {
  es: 'language:(Spanish OR spa OR es)',
  en: 'language:(English OR eng OR en)',
  fr: 'language:(French OR fre OR fra OR fr)',
  de: 'language:(German OR ger OR deu OR de)',
  pt: 'language:(Portuguese OR por OR pt)',
};

const OPENLIBRARY_LANGUAGE_MAP: Record<string, string> = {
  es: 'spa',
  en: 'eng',
  fr: 'fre',
  de: 'ger',
  pt: 'por',
};

const WIKISOURCE_DEFAULT_TERM: Record<string, string> = {
  es: 'novela',
  en: 'novel',
  fr: 'roman',
  de: 'Roman',
  pt: 'romance',
};

interface ArchiveSearchDoc {
  identifier?: string;
  title?: string | string[];
  creator?: string | string[];
  language?: string | string[];
  downloads?: number;
}

interface ArchiveSearchResponse {
  response?: {
    numFound?: number;
    docs?: ArchiveSearchDoc[];
  };
}

interface ArchiveMetadataFile {
  name?: string;
  format?: string;
  size?: string | number;
}

interface ArchiveMetadataFilesResponse {
  result?: ArchiveMetadataFile[];
}

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  cover_i?: number;
  ia?: string[];
  language?: string[];
  ebook_access?: string;
}

interface OpenLibraryResponse {
  numFound?: number;
  docs?: OpenLibraryDoc[];
}

interface WikisourceSearchHit {
  pageid?: number;
  title?: string;
}

interface WikisourceResponse {
  continue?: {
    sroffset?: number;
  };
  query?: {
    searchinfo?: {
      totalhits?: number;
    };
    search?: WikisourceSearchHit[];
  };
}

interface GutendexBookDto {
  id: number;
  title: string;
  authors: Array<{ name: string }>;
  languages: string[];
  formats: Record<string, string>;
  download_count: number;
}

interface GutendexResponse {
  count: number;
  next: string | null;
  results: GutendexBookDto[];
}

export interface CatalogSearchParams {
  search?: string;
  language?: string;
  page?: number;
  source?: CatalogSourceFilter;
  searchScope?: CatalogSearchScope;
  signal?: AbortSignal;
}

interface SourceSearchResult {
  source: CatalogSource;
  books: CatalogBook[];
  totalCount: number;
  hasMore: boolean;
}

/**
 * Strips Lucene query syntax characters so user input cannot break Solr parsing.
 */
export function sanitizeLuceneQuery(raw: string): string {
  return raw
    .replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildAndLuceneClause(cleanedSearch: string): string {
  const tokens = cleanedSearch.split(/\s+/).filter(Boolean);
  return tokens.join(' AND ');
}

export function normalizeForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function matchesAllTokens(haystack: string, query: string): boolean {
  const tokens = normalizeForMatch(query)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) {
    return true;
  }
  const normalizedTarget = normalizeForMatch(haystack);
  return tokens.every((token) => normalizedTarget.includes(token));
}

export function buildArchiveSearchUrl(
  params: Pick<
    CatalogSearchParams,
    'search' | 'language' | 'page' | 'searchScope'
  > & {
    rows?: number;
  },
): string {
  const queryParts = [
    'mediatype:texts',
    'format:EPUB',
    'NOT access-restricted-item:true',
  ];

  const cleanedSearch = sanitizeLuceneQuery(params.search ?? '');
  if (cleanedSearch.length > 0) {
    const andClause = buildAndLuceneClause(cleanedSearch);
    const scope = params.searchScope ?? 'both';
    if (scope === 'author') {
      queryParts.push(`creator:(${andClause})`);
    } else if (scope === 'title') {
      queryParts.push(`title:(${andClause})`);
    } else {
      queryParts.push(`(title:(${andClause}) OR creator:(${andClause}))`);
    }
  }

  const languageKey = params.language?.trim().toLowerCase() ?? '';
  if (languageKey && ARCHIVE_LANGUAGE_MAP[languageKey]) {
    queryParts.push(ARCHIVE_LANGUAGE_MAP[languageKey]);
  }

  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const rows = params.rows && params.rows > 0 ? params.rows : CATALOG_PAGE_SIZE;

  const url = new URL(ARCHIVE_SEARCH_URL);
  url.searchParams.set('q', queryParts.join(' AND '));
  url.searchParams.append('fl[]', 'identifier');
  url.searchParams.append('fl[]', 'title');
  url.searchParams.append('fl[]', 'creator');
  url.searchParams.append('fl[]', 'language');
  url.searchParams.append('fl[]', 'downloads');
  url.searchParams.append('sort[]', 'downloads desc');
  url.searchParams.set('rows', String(rows));
  url.searchParams.set('page', String(pageNumber));
  url.searchParams.set('output', 'json');

  return url.toString();
}

export function buildOpenLibrarySearchUrl(
  params: Pick<
    CatalogSearchParams,
    'search' | 'language' | 'page' | 'searchScope'
  > & {
    limit?: number;
  },
): string {
  const queryParts: string[] = [];
  const trimmedSearch = params.search?.trim() ?? '';
  const scope = params.searchScope ?? 'both';

  if (trimmedSearch.length > 0 && scope === 'both') {
    queryParts.push(trimmedSearch);
  }
  queryParts.push('ebook_access:public');

  const languageKey = params.language?.trim().toLowerCase() ?? '';
  if (languageKey && OPENLIBRARY_LANGUAGE_MAP[languageKey]) {
    queryParts.push(`language:${OPENLIBRARY_LANGUAGE_MAP[languageKey]}`);
  }

  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const limit = params.limit && params.limit > 0 ? params.limit : 12;

  const url = new URL(OPENLIBRARY_SEARCH_URL);
  url.searchParams.set('q', queryParts.join(' '));
  if (trimmedSearch.length > 0 && scope === 'author') {
    url.searchParams.set('author', trimmedSearch);
  } else if (trimmedSearch.length > 0 && scope === 'title') {
    url.searchParams.set('title', trimmedSearch);
  }
  url.searchParams.set(
    'fields',
    'key,title,author_name,cover_i,ia,language,ebook_access',
  );
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('page', String(pageNumber));

  return url.toString();
}

export function buildWikisourceSearchUrl(params: {
  search: string;
  subdomain: string;
  searchScope?: CatalogSearchScope;
  page?: number;
  limit?: number;
}): string {
  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const limit = params.limit && params.limit > 0 ? params.limit : 8;
  const offset = (pageNumber - 1) * limit;

  const trimmed = params.search.trim();
  const scope = params.searchScope ?? 'both';
  let srsearch = trimmed;
  if (scope === 'title' && trimmed.length > 0) {
    srsearch = trimmed.includes(' ') ? `intitle:"${trimmed}"` : `intitle:${trimmed}`;
  } else if (scope === 'author' && trimmed.includes(' ')) {
    srsearch = `"${trimmed}"`;
  }

  const url = new URL(`https://${params.subdomain}.wikisource.org/w/api.php`);
  url.searchParams.set('action', 'query');
  url.searchParams.set('list', 'search');
  url.searchParams.set('srnamespace', '0');
  url.searchParams.set('srsearch', srsearch);
  url.searchParams.set('srlimit', String(limit));
  url.searchParams.set('sroffset', String(offset));
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');

  return url.toString();
}

export function buildGutendexSearchUrl(
  params: Pick<CatalogSearchParams, 'search' | 'language' | 'page'>,
): string {
  // Trailing slash prevents Gutendex's 301 redirect which can cause CORS failures.
  const url = new URL(GUTENDEX_SEARCH_URL);
  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    url.searchParams.set('search', trimmedSearch);
  }
  const languageKey = params.language?.trim().toLowerCase();
  if (languageKey) {
    url.searchParams.set('languages', languageKey);
  }
  if (params.page && params.page > 1) {
    url.searchParams.set('page', String(params.page));
  }
  return url.toString();
}

function normalizeStringList(value: string | string[] | undefined): string[] {
  if (!value) {
    return [];
  }
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

function normalizeTitle(
  value: string | string[] | undefined,
  fallback: string,
): string {
  if (Array.isArray(value)) {
    return value[0]?.trim() || fallback;
  }
  return value?.trim() || fallback;
}

function formatGutendexAuthor(rawName: string): string {
  const trimmed = rawName.trim();
  const commaIndex = trimmed.indexOf(',');
  if (commaIndex <= 0) {
    return trimmed;
  }
  const last = trimmed.slice(0, commaIndex).trim();
  const rest = trimmed.slice(commaIndex + 1).trim();
  return rest ? `${rest} ${last}` : last;
}

function extractGutendexEpubUrl(formats: Record<string, string>): string | null {
  if (formats['application/epub+zip']) {
    return formats['application/epub+zip'];
  }
  const key = Object.keys(formats).find((k) =>
    k.toLowerCase().startsWith('application/epub+zip'),
  );
  return key ? formats[key] : null;
}

async function fetchArchiveSource(
  params: CatalogSearchParams,
  rows: number,
): Promise<SourceSearchResult> {
  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const requestUrl = buildArchiveSearchUrl({
    search: params.search,
    language: params.language,
    page: pageNumber,
    searchScope: params.searchScope,
    rows,
  });

  const response = await fetch(requestUrl, { signal: params.signal });
  if (!response.ok) {
    throw new Error(`Internet Archive returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as ArchiveSearchResponse;
  const numFound = payload.response?.numFound ?? 0;
  const docs = payload.response?.docs ?? [];

  const books: CatalogBook[] = [];
  for (const doc of docs) {
    const rawId = doc.identifier?.trim();
    if (!rawId) continue;

    const authors = normalizeStringList(doc.creator);
    const languages = normalizeStringList(doc.language);
    const encodedId = encodeURIComponent(rawId);

    books.push({
      id: `archive:${rawId}`,
      source: 'archive',
      sourceLabel: CATALOG_SOURCE_LABELS.archive,
      title: normalizeTitle(doc.title, rawId),
      authors: authors.length > 0 ? authors : ['Unknown author'],
      languages,
      downloadCount: typeof doc.downloads === 'number' ? doc.downloads : null,
      coverUrl: `${ARCHIVE_IMAGE_URL}/${encodedId}`,
      detailsUrl: `${ARCHIVE_DETAILS_URL}/${encodedId}`,
      archiveIds: [rawId],
    });
  }

  return {
    source: 'archive',
    books,
    totalCount: numFound,
    hasMore: pageNumber * rows < numFound,
  };
}

async function fetchOpenLibrarySource(
  params: CatalogSearchParams,
  limit: number,
): Promise<SourceSearchResult> {
  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const requestUrl = buildOpenLibrarySearchUrl({
    search: params.search,
    language: params.language,
    page: pageNumber,
    searchScope: params.searchScope,
    limit,
  });

  const response = await fetch(requestUrl, { signal: params.signal });
  if (!response.ok) {
    throw new Error(`Open Library returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as OpenLibraryResponse;
  const numFound = payload.numFound ?? 0;
  const docs = payload.docs ?? [];

  const books: CatalogBook[] = [];
  for (const doc of docs) {
    if (
      doc.ebook_access !== 'public' ||
      !Array.isArray(doc.ia) ||
      doc.ia.length === 0
    ) {
      continue;
    }

    const workKey = doc.key?.trim() || doc.ia[0];
    const cleanTitle = doc.title?.trim() || doc.ia[0];
    const authors =
      doc.author_name && doc.author_name.length > 0
        ? doc.author_name.map((a) => a.trim()).filter(Boolean)
        : ['Unknown author'];

    books.push({
      id: `openlibrary:${workKey}`,
      source: 'openlibrary',
      sourceLabel: CATALOG_SOURCE_LABELS.openlibrary,
      title: cleanTitle,
      authors: authors.length > 0 ? authors : ['Unknown author'],
      languages: (doc.language ?? []).slice(0, 3),
      downloadCount: null,
      coverUrl: doc.cover_i
        ? `${OPENLIBRARY_COVER_URL}/${doc.cover_i}-M.jpg`
        : null,
      detailsUrl: doc.key
        ? `${OPENLIBRARY_DETAILS_URL}${doc.key}`
        : `${ARCHIVE_DETAILS_URL}/${encodeURIComponent(doc.ia[0])}`,
      archiveIds: doc.ia.slice(0, 4),
    });
  }

  return {
    source: 'openlibrary',
    books,
    totalCount: numFound,
    hasMore: pageNumber * limit < numFound,
  };
}

async function fetchSingleWikisourceSubdomain(
  subdomain: string,
  searchTerm: string,
  searchScope: CatalogSearchScope,
  page: number,
  limit: number,
  signal?: AbortSignal,
): Promise<{ books: CatalogBook[]; totalCount: number; hasMore: boolean }> {
  const requestUrl = buildWikisourceSearchUrl({
    search: searchTerm,
    subdomain,
    searchScope,
    page,
    limit,
  });

  const response = await fetch(requestUrl, { signal });
  if (!response.ok) {
    throw new Error(`Wikisource (${subdomain}) returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as WikisourceResponse;
  const hits = payload.query?.search ?? [];
  const totalHits = payload.query?.searchinfo?.totalhits ?? hits.length;

  // Prefer top-level book pages (titles without '/') over chapter subpages.
  const sortedHits = [...hits].sort((a, b) => {
    const aIsSubpage = (a.title ?? '').includes('/') ? 1 : 0;
    const bIsSubpage = (b.title ?? '').includes('/') ? 1 : 0;
    return aIsSubpage - bIsSubpage;
  });

  const books: CatalogBook[] = [];
  for (const hit of sortedHits) {
    const rawTitle = hit.title?.trim();
    if (!rawTitle) continue;
    const pageSlug = rawTitle.replace(/ /g, '_');
    const encodedSlug = encodeURIComponent(pageSlug);

    books.push({
      id: `wikisource:${subdomain}:${hit.pageid ?? pageSlug}`,
      source: 'wikisource',
      sourceLabel: CATALOG_SOURCE_LABELS.wikisource,
      title: rawTitle,
      authors: [`Wikisource (${subdomain.toUpperCase()})`],
      languages: [subdomain],
      downloadCount: null,
      coverUrl: null,
      detailsUrl: `https://${subdomain}.wikisource.org/wiki/${encodedSlug}`,
      directEpubUrl: `${WIKISOURCE_EXPORT_URL}?lang=${encodeURIComponent(subdomain)}&page=${encodedSlug}&format=epub`,
    });
  }

  return {
    books,
    totalCount: totalHits,
    hasMore: Boolean(payload.continue?.sroffset),
  };
}

async function fetchWikisourceSource(
  params: CatalogSearchParams,
  limit: number,
): Promise<SourceSearchResult> {
  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const trimmedSearch = params.search?.trim() ?? '';
  const langKey = params.language?.trim().toLowerCase() ?? '';

  if (!trimmedSearch && params.source !== 'wikisource') {
    return {
      source: 'wikisource',
      books: [],
      totalCount: 0,
      hasMore: false,
    };
  }

  const subdomains =
    langKey && WIKISOURCE_DEFAULT_TERM[langKey] ? [langKey] : ['es', 'en'];

  const perSubdomainLimit = Math.max(4, Math.ceil(limit / subdomains.length));
  const scope = params.searchScope ?? 'both';
  const settled = await Promise.allSettled(
    subdomains.map((sub) =>
      fetchSingleWikisourceSubdomain(
        sub,
        trimmedSearch || WIKISOURCE_DEFAULT_TERM[sub] || 'novel',
        trimmedSearch ? scope : 'both',
        pageNumber,
        perSubdomainLimit,
        params.signal,
      ),
    ),
  );

  const fulfilled = settled.filter(
    (
      item,
    ): item is PromiseFulfilledResult<{
      books: CatalogBook[];
      totalCount: number;
      hasMore: boolean;
    }> => item.status === 'fulfilled',
  );

  if (fulfilled.length === 0) {
    throw new Error('Wikisource request failed.');
  }

  const books = interleaveArrays(fulfilled.map((f) => f.value.books));
  const totalCount = fulfilled.reduce((sum, f) => sum + f.value.totalCount, 0);
  const hasMore = fulfilled.some((f) => f.value.hasMore);

  return {
    source: 'wikisource',
    books,
    totalCount,
    hasMore,
  };
}

async function fetchGutendexSource(
  params: CatalogSearchParams,
): Promise<SourceSearchResult> {
  const requestUrl = buildGutendexSearchUrl(params);

  const timeoutController = new AbortController();
  const timeoutId = globalThis.setTimeout(() => {
    timeoutController.abort();
  }, GUTENDEX_TIMEOUT_MS);

  const onParentAbort = () => timeoutController.abort();
  params.signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const response = await fetch(requestUrl, {
      signal: timeoutController.signal,
    });
    if (!response.ok) {
      throw new Error(`Project Gutenberg returned HTTP ${response.status}.`);
    }

    const payload = (await response.json()) as GutendexResponse;
    const books: CatalogBook[] = [];
    const trimmedSearch = params.search?.trim() ?? '';
    const scope = params.searchScope ?? 'both';

    for (const item of payload.results ?? []) {
      const epubUrl = extractGutendexEpubUrl(item.formats ?? {});
      if (!epubUrl) continue;

      const authors =
        item.authors && item.authors.length > 0
          ? item.authors.map((a) => formatGutendexAuthor(a.name))
          : ['Unknown author'];

      if (trimmedSearch.length > 0) {
        if (
          scope === 'author' &&
          !matchesAllTokens(authors.join(' '), trimmedSearch)
        ) {
          continue;
        }
        if (scope === 'title' && !matchesAllTokens(item.title, trimmedSearch)) {
          continue;
        }
      }

      books.push({
        id: `gutenberg:${item.id}`,
        source: 'gutenberg',
        sourceLabel: CATALOG_SOURCE_LABELS.gutenberg,
        title: item.title,
        authors,
        languages: item.languages ?? [],
        downloadCount:
          typeof item.download_count === 'number' ? item.download_count : null,
        coverUrl: item.formats?.['image/jpeg'] ?? null,
        detailsUrl: `${GUTENDEX_DETAILS_URL}/${item.id}`,
        directEpubUrl: epubUrl,
      });
    }

    return {
      source: 'gutenberg',
      books,
      totalCount: payload.count ?? books.length,
      hasMore: Boolean(payload.next),
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onParentAbort);
  }
}

function interleaveArrays<T>(groups: T[][]): T[] {
  const result: T[] = [];
  const maxLen = groups.reduce((max, arr) => Math.max(max, arr.length), 0);
  for (let i = 0; i < maxLen; i += 1) {
    for (const group of groups) {
      if (i < group.length) {
        result.push(group[i]);
      }
    }
  }
  return result;
}

/**
 * Queries Internet Archive, Open Library, Wikisource, and Project Gutenberg
 * in parallel, interleaving results and tolerating individual slow/failing sources.
 */
export async function searchCatalog(
  params: CatalogSearchParams,
): Promise<CatalogPage> {
  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const sourceFilter: CatalogSourceFilter = params.source ?? 'all';
  const isSingleSource = sourceFilter !== 'all';

  const selectedTasks: Array<{
    source: CatalogSource;
    promise: Promise<SourceSearchResult>;
  }> = [];

  if (sourceFilter === 'all' || sourceFilter === 'gutenberg') {
    selectedTasks.push({
      source: 'gutenberg',
      promise: fetchGutendexSource(params),
    });
  }
  if (sourceFilter === 'all' || sourceFilter === 'openlibrary') {
    selectedTasks.push({
      source: 'openlibrary',
      promise: fetchOpenLibrarySource(params, isSingleSource ? 24 : 12),
    });
  }
  if (sourceFilter === 'all' || sourceFilter === 'wikisource') {
    selectedTasks.push({
      source: 'wikisource',
      promise: fetchWikisourceSource(params, isSingleSource ? 20 : 8),
    });
  }
  if (sourceFilter === 'all' || sourceFilter === 'archive') {
    selectedTasks.push({
      source: 'archive',
      promise: fetchArchiveSource(params, isSingleSource ? 24 : 12),
    });
  }

  const settled = await Promise.allSettled(
    selectedTasks.map((task) => task.promise),
  );

  if (params.signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  const activeSources: CatalogSource[] = [];
  const failedSources: CatalogSource[] = [];
  const successfulResults: SourceSearchResult[] = [];
  let firstErrorMessage: string | null = null;

  settled.forEach((outcome, index) => {
    const source = selectedTasks[index].source;
    if (outcome.status === 'fulfilled') {
      activeSources.push(source);
      successfulResults.push(outcome.value);
    } else {
      failedSources.push(source);
      if (!firstErrorMessage && outcome.reason instanceof Error) {
        firstErrorMessage = outcome.reason.message;
      }
    }
  });

  if (successfulResults.length === 0) {
    throw new Error(
      firstErrorMessage ??
        'Unable to reach any public-domain book catalog right now.',
    );
  }

  const interleaved = interleaveArrays(
    successfulResults.map((result) => result.books),
  );

  // Deduplicate identical titles within the same source.
  const seen = new Set<string>();
  const books: CatalogBook[] = [];
  for (const book of interleaved) {
    const dedupeKey = `${book.source}:${book.title.toLowerCase().trim()}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      books.push(book);
    }
  }

  const totalCount = successfulResults.reduce(
    (sum, item) => sum + item.totalCount,
    0,
  );
  const hasAnyNext = successfulResults.some((item) => item.hasMore);

  return {
    count: totalCount,
    nextPage: hasAnyNext ? pageNumber + 1 : null,
    prevPage: pageNumber > 1 ? pageNumber - 1 : null,
    books,
    activeSources,
    failedSources,
  };
}

function encodeArchivePath(fileName: string): string {
  return fileName
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function parseFileSize(rawSize: string | number | undefined): number {
  if (typeof rawSize === 'number') {
    return Number.isFinite(rawSize) && rawSize > 0
      ? rawSize
      : Number.MAX_SAFE_INTEGER;
  }
  if (typeof rawSize === 'string') {
    const parsed = Number.parseInt(rawSize, 10);
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : Number.MAX_SAFE_INTEGER;
  }
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Resolves the direct download URL for an unencrypted .epub file from an
 * Internet Archive item's file metadata endpoint.
 */
export async function resolveEpubDownloadUrl(
  identifier: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const encodedId = encodeURIComponent(identifier);
  const response = await fetch(`${ARCHIVE_METADATA_URL}/${encodedId}/files`, {
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to load file list (HTTP ${response.status}).`);
  }

  const payload = (await response.json()) as ArchiveMetadataFilesResponse;
  const files = payload.result ?? [];

  const epubCandidates = files.filter(
    (file): file is ArchiveMetadataFile & { name: string } => {
      if (!file.name) return false;
      const lowerName = file.name.toLowerCase();
      return lowerName.endsWith('.epub') && !lowerName.includes('encrypted');
    },
  );

  if (epubCandidates.length === 0) {
    return null;
  }

  epubCandidates.sort((a, b) => {
    const aIsEpubFormat = a.format?.toUpperCase() === 'EPUB' ? 0 : 1;
    const bIsEpubFormat = b.format?.toUpperCase() === 'EPUB' ? 0 : 1;
    if (aIsEpubFormat !== bIsEpubFormat) {
      return aIsEpubFormat - bIsEpubFormat;
    }
    return parseFileSize(a.size) - parseFileSize(b.size);
  });

  const chosen = epubCandidates[0];
  return `${ARCHIVE_DOWNLOAD_URL}/${encodedId}/${encodeArchivePath(chosen.name)}`;
}

/**
 * Resolves a downloadable .epub URL for any catalog book: returns direct URLs
 * immediately (Gutenberg, Wikisource) or checks Internet Archive file lists.
 */
export async function resolveBookDownloadUrl(
  book: CatalogBook,
  signal?: AbortSignal,
): Promise<string | null> {
  if (book.directEpubUrl) {
    return book.directEpubUrl;
  }

  const candidateIds = book.archiveIds ?? [];
  for (const archiveId of candidateIds.slice(0, 3)) {
    try {
      const resolved = await resolveEpubDownloadUrl(archiveId, signal);
      if (resolved) {
        return resolved;
      }
    } catch {
      // Try next candidate IA identifier if one fails or lacks an EPUB.
    }
  }

  return null;
}

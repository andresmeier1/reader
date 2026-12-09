import type { CatalogBook, CatalogPage } from '../domain/models';

const ARCHIVE_SEARCH_URL = 'https://archive.org/advancedsearch.php';
const ARCHIVE_METADATA_URL = 'https://archive.org/metadata';
const ARCHIVE_DOWNLOAD_URL = 'https://archive.org/download';
const ARCHIVE_IMAGE_URL = 'https://archive.org/services/img';
const ARCHIVE_DETAILS_URL = 'https://archive.org/details';

export const CATALOG_PAGE_SIZE = 24;

const LANGUAGE_QUERY_MAP: Record<string, string> = {
  es: 'language:(Spanish OR spa OR es)',
  en: 'language:(English OR eng OR en)',
  fr: 'language:(French OR fre OR fra OR fr)',
  de: 'language:(German OR ger OR deu OR de)',
  pt: 'language:(Portuguese OR por OR pt)',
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

export interface CatalogSearchParams {
  search?: string;
  language?: string;
  page?: number;
  signal?: AbortSignal;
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

export function buildArchiveSearchUrl(
  params: Pick<CatalogSearchParams, 'search' | 'language' | 'page'>,
): string {
  const queryParts = [
    'mediatype:texts',
    'format:EPUB',
    'NOT access-restricted-item:true',
  ];

  const cleanedSearch = sanitizeLuceneQuery(params.search ?? '');
  if (cleanedSearch.length > 0) {
    queryParts.push(`(title:(${cleanedSearch}) OR creator:(${cleanedSearch}))`);
  }

  const languageKey = params.language?.trim().toLowerCase() ?? '';
  if (languageKey && LANGUAGE_QUERY_MAP[languageKey]) {
    queryParts.push(LANGUAGE_QUERY_MAP[languageKey]);
  }

  const pageNumber = params.page && params.page > 0 ? params.page : 1;

  const url = new URL(ARCHIVE_SEARCH_URL);
  url.searchParams.set('q', queryParts.join(' AND '));
  url.searchParams.append('fl[]', 'identifier');
  url.searchParams.append('fl[]', 'title');
  url.searchParams.append('fl[]', 'creator');
  url.searchParams.append('fl[]', 'language');
  url.searchParams.append('fl[]', 'downloads');
  url.searchParams.append('sort[]', 'downloads desc');
  url.searchParams.set('rows', String(CATALOG_PAGE_SIZE));
  url.searchParams.set('page', String(pageNumber));
  url.searchParams.set('output', 'json');

  return url.toString();
}

function normalizeStringList(value: string | string[] | undefined): string[] {
  if (!value) {
    return [];
  }
  const items = Array.isArray(value) ? value : [value];
  return items.map((item) => item.trim()).filter((item) => item.length > 0);
}

function normalizeTitle(value: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(value)) {
    return value[0]?.trim() || fallback;
  }
  return value?.trim() || fallback;
}

export async function searchCatalog(
  params: CatalogSearchParams,
): Promise<CatalogPage> {
  const pageNumber = params.page && params.page > 0 ? params.page : 1;
  const requestUrl = buildArchiveSearchUrl({ ...params, page: pageNumber });
  const response = await fetch(requestUrl, {
    signal: params.signal,
  });

  if (!response.ok) {
    throw new Error(`Catalog request failed with HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as ArchiveSearchResponse;
  const numFound = payload.response?.numFound ?? 0;
  const docs = payload.response?.docs ?? [];

  const books: CatalogBook[] = [];
  for (const doc of docs) {
    const id = doc.identifier?.trim();
    if (!id) {
      continue;
    }

    const authors = normalizeStringList(doc.creator);
    const languages = normalizeStringList(doc.language);
    const encodedId = encodeURIComponent(id);

    books.push({
      id,
      title: normalizeTitle(doc.title, id),
      authors: authors.length > 0 ? authors : ['Unknown author'],
      languages,
      downloadCount: typeof doc.downloads === 'number' ? doc.downloads : 0,
      coverUrl: `${ARCHIVE_IMAGE_URL}/${encodedId}`,
      detailsUrl: `${ARCHIVE_DETAILS_URL}/${encodedId}`,
    });
  }

  const totalPages = Math.ceil(numFound / CATALOG_PAGE_SIZE);
  return {
    count: numFound,
    nextPage: pageNumber < totalPages ? pageNumber + 1 : null,
    prevPage: pageNumber > 1 ? pageNumber - 1 : null,
    books,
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
    return Number.isFinite(rawSize) && rawSize > 0 ? rawSize : Number.MAX_SAFE_INTEGER;
  }
  if (typeof rawSize === 'string') {
    const parsed = Number.parseInt(rawSize, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : Number.MAX_SAFE_INTEGER;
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

  const epubCandidates = files.filter((file): file is ArchiveMetadataFile & { name: string } => {
    if (!file.name) return false;
    const lowerName = file.name.toLowerCase();
    return lowerName.endsWith('.epub') && !lowerName.includes('encrypted');
  });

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

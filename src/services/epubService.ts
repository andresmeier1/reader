import ePub, { type Book, type NavItem } from 'epubjs';
import JSZip from 'jszip';
import {
  detectDrmFromEncryptionXml,
  EpubFormatError,
  hasVisibleChapterContent,
} from '../domain/epubDiagnostics';
import type { TocItem } from '../domain/models';

// Ensure epubjs resolves JSZip even when bundled with strict ESM scoping.
const globalScope = globalThis as Record<string, unknown>;
if (!globalScope.JSZip) {
  globalScope.JSZip = JSZip;
}

export interface ExtractedEpubMetadata {
  title: string;
  author: string;
  coverDataUrl: string | null;
}

interface SpineItemLike {
  href?: string;
  url?: string;
  linear?: boolean;
}

interface ArchiveLike {
  zip?: JSZip & {
    __folioPatched?: boolean;
  };
  handleResponse?: (response: unknown, type?: string) => unknown;
  __folioHandlePatched?: boolean;
}

function normalizeZipLookupKey(path: string): string {
  return path.replace(/^\/+/, '').replace(/\\/g, '/').toLowerCase();
}

function findZipEntryCaseInsensitive(
  zip: JSZip,
  targetPath: string,
): JSZip.JSZipObject | null {
  const cleanTarget = targetPath.replace(/^\/+/, '');
  const exact = zip.file(cleanTarget);
  if (exact) {
    return exact;
  }

  const normalizedTarget = normalizeZipLookupKey(cleanTarget);
  for (const [entryName, entry] of Object.entries(zip.files)) {
    if (!entry.dir && normalizeZipLookupKey(entryName) === normalizedTarget) {
      return entry;
    }
  }
  return null;
}

function extractRootfilePath(containerXml: string): string | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(containerXml, 'application/xml');
    const rootfile = Array.from(doc.getElementsByTagName('*')).find(
      (node) => node.localName === 'rootfile',
    );
    const fullPath = rootfile?.getAttribute('full-path')?.trim();
    if (fullPath) {
      return fullPath;
    }
  } catch {
    // Fall back to regex extraction below.
  }

  const match = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
  return match?.[1]?.trim() || null;
}

/**
 * Performs a pre-flight structural and DRM check on the EPUB ZIP archive
 * before handing it to epubjs, surfacing clear errors for corrupt, missing-OPF,
 * or DRM-protected files.
 */
export async function inspectEpubArchive(buffer: ArrayBuffer): Promise<void> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer.slice(0));
  } catch {
    throw new EpubFormatError(
      'CORRUPT_ARCHIVE',
      'This file is a corrupted or incomplete EPUB archive.',
    );
  }

  if (findZipEntryCaseInsensitive(zip, 'META-INF/license.lcpl')) {
    throw new EpubFormatError(
      'DRM_PROTECTED',
      'This EPUB uses Readium LCP DRM and cannot be opened in a browser reader.',
    );
  }

  const encryptionEntry = findZipEntryCaseInsensitive(
    zip,
    'META-INF/encryption.xml',
  );
  if (encryptionEntry) {
    const encryptionXml = await encryptionEntry.async('string');
    if (detectDrmFromEncryptionXml(encryptionXml)) {
      throw new EpubFormatError(
        'DRM_PROTECTED',
        'This EPUB is protected with DRM encryption and cannot be opened.',
      );
    }
  }

  const containerEntry = findZipEntryCaseInsensitive(
    zip,
    'META-INF/container.xml',
  );
  if (!containerEntry) {
    throw new EpubFormatError(
      'MISSING_CONTAINER',
      'Invalid EPUB: missing META-INF/container.xml.',
    );
  }

  const containerXml = await containerEntry.async('string');
  const opfPath = extractRootfilePath(containerXml);
  if (!opfPath || !findZipEntryCaseInsensitive(zip, opfPath)) {
    throw new EpubFormatError(
      'MISSING_OPF',
      'Invalid EPUB: package OPF file was not found inside the archive.',
    );
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to convert cover blob to data URL.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('FileReader error while reading cover.'));
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Extracts title, author, and a persistent data URL cover from an EPUB binary.
 * Performs pre-flight archive validation and converts transient blob: covers to data: URLs.
 */
export async function extractEpubMetadata(
  buffer: ArrayBuffer,
  fallbackTitle: string,
): Promise<ExtractedEpubMetadata> {
  await inspectEpubArchive(buffer);

  const book = ePub(buffer.slice(0));
  try {
    await book.ready;
    const metadata = await book.loaded.metadata;

    const rawTitle = metadata?.title?.trim();
    const rawAuthor = metadata?.creator?.trim();

    let coverDataUrl: string | null = null;
    try {
      const transientCoverUrl = await book.coverUrl();
      if (transientCoverUrl) {
        const response = await fetch(transientCoverUrl);
        if (response.ok) {
          const blob = await response.blob();
          coverDataUrl = await blobToDataUrl(blob);
        }
      }
    } catch {
      coverDataUrl = null;
    }

    return {
      title: rawTitle && rawTitle.length > 0 ? rawTitle : fallbackTitle,
      author: rawAuthor && rawAuthor.length > 0 ? rawAuthor : 'Unknown author',
      coverDataUrl,
    };
  } finally {
    destroyBookSafely(book);
  }
}

export function createEpubBook(buffer: ArrayBuffer): Book {
  return ePub(buffer.slice(0));
}

/**
 * Patches the book's JSZip instance for case-insensitive path resolution and
 * wraps epubjs's Archive response handler so malformed XHTML chapters fall back to HTML parsing.
 */
export function patchBookArchiveResilience(book: Book): void {
  const archive = (book as unknown as { archive?: ArchiveLike }).archive;
  if (!archive) {
    return;
  }

  const zip = archive.zip;
  if (zip && !zip.__folioPatched) {
    const originalFile = zip.file.bind(zip);
    const caseMap = new Map<string, JSZip.JSZipObject>();
    for (const [entryName, entry] of Object.entries(zip.files)) {
      if (!entry.dir) {
        caseMap.set(normalizeZipLookupKey(entryName), entry);
      }
    }

    const patchedFile = (
      path: string | RegExp,
      data?: unknown,
      options?: unknown,
    ): unknown => {
      if (typeof path === 'string' && data === undefined && options === undefined) {
        const cleanPath = path.replace(/^\/+/, '');
        const exact = originalFile(cleanPath);
        if (exact) {
          return exact;
        }
        return caseMap.get(normalizeZipLookupKey(cleanPath)) ?? null;
      }
      return (originalFile as (...args: unknown[]) => unknown)(
        path,
        data,
        options,
      );
    };

    zip.file = patchedFile as typeof zip.file;
    zip.__folioPatched = true;
  }

  if (typeof archive.handleResponse === 'function' && !archive.__folioHandlePatched) {
    const originalHandleResponse = archive.handleResponse.bind(archive);
    archive.handleResponse = (response: unknown, type?: string) => {
      const parsed = originalHandleResponse(response, type);
      if (
        typeof response === 'string' &&
        (type === 'xhtml' || type === 'xml') &&
        parsed &&
        typeof (parsed as Document).getElementsByTagName === 'function'
      ) {
        const doc = parsed as Document;
        if (doc.getElementsByTagName('parsererror').length > 0 && type === 'xhtml') {
          return new DOMParser().parseFromString(response, 'text/html');
        }
      }
      return parsed;
    };
    archive.__folioHandlePatched = true;
  }
}

function hasArchiveEntryForUrl(zip: JSZip, url: string): boolean {
  const candidates = [url.replace(/^\/+/, '')];
  try {
    const decoded = decodeURIComponent(candidates[0]);
    if (decoded !== candidates[0]) {
      candidates.push(decoded);
    }
  } catch {
    // Keep raw path when URI decoding fails on stray '%' characters.
  }

  return candidates.some((candidate) => Boolean(zip.file(candidate)));
}

/**
 * Marks spine items without a matching manifest entry OR without an actual file
 * inside the ZIP archive as non-linear so epubjs skips them instead of stalling.
 * Returns the number of remaining readable sections.
 */
export function sanitizeBookSpine(book: Book): number {
  patchBookArchiveResilience(book);

  const spine = book.spine as unknown as { spineItems?: SpineItemLike[] } | undefined;
  const items = spine?.spineItems;
  if (!Array.isArray(items)) {
    return 0;
  }

  const archiveZip = (book as unknown as { archive?: ArchiveLike }).archive?.zip;

  let validLinearCount = 0;
  for (const item of items) {
    const hasManifestResource = Boolean(item.href && item.url);
    const hasArchiveFile =
      !archiveZip || !item.url || hasArchiveEntryForUrl(archiveZip, item.url);

    if (!hasManifestResource || !hasArchiveFile) {
      item.linear = false;
    } else if (item.linear !== false) {
      validLinearCount += 1;
    }
  }

  if (validLinearCount === 0) {
    return items.filter((item) => {
      const hasManifestResource = Boolean(item.href && item.url);
      const hasArchiveFile =
        !archiveZip || !item.url || hasArchiveEntryForUrl(archiveZip, item.url);
      return hasManifestResource && hasArchiveFile;
    }).length;
  }

  return validLinearCount;
}

export function findFirstValidSpineHref(book: Book): string | undefined {
  const spine = book.spine as unknown as { spineItems?: SpineItemLike[] } | undefined;
  const items = spine?.spineItems;
  if (!Array.isArray(items)) {
    return undefined;
  }

  const linearItem = items.find(
    (item) => item.linear !== false && Boolean(item.href && item.url),
  );
  if (linearItem?.href) {
    return linearItem.href;
  }

  return items.find((item) => Boolean(item.href && item.url))?.href;
}

/**
 * Inspects the opening linear spine items and skips empty stubs (such as blank nav.xhtml)
 * so the reader opens directly on the first section with visible text or media.
 */
export async function findFirstReadableSpineHref(
  book: Book,
): Promise<string | undefined> {
  const spine = book.spine as unknown as { spineItems?: SpineItemLike[] } | undefined;
  const items = spine?.spineItems;
  if (!Array.isArray(items)) {
    return undefined;
  }

  const archiveZip = (book as unknown as { archive?: ArchiveLike }).archive?.zip;
  const linearCandidates = items.filter(
    (item) => item.linear !== false && Boolean(item.href && item.url),
  );

  if (!archiveZip) {
    return linearCandidates[0]?.href ?? findFirstValidSpineHref(book);
  }

  for (const item of linearCandidates.slice(0, 6)) {
    if (!item.url || !item.href) continue;
    const rawPath = item.url.replace(/^\/+/, '');
    let entry = archiveZip.file(rawPath);
    if (!entry) {
      try {
        entry = archiveZip.file(decodeURIComponent(rawPath));
      } catch {
        entry = null;
      }
    }
    if (!entry) continue;

    try {
      const markup = await entry.async('string');
      if (hasVisibleChapterContent(markup)) {
        return item.href;
      }
    } catch {
      return item.href;
    }
  }

  return linearCandidates[0]?.href ?? findFirstValidSpineHref(book);
}

export function isFixedLayoutBook(book: Book): boolean {
  const layout = (book as unknown as {
    packaging?: { metadata?: { layout?: string } };
    displayOptions?: { fixedLayout?: string };
  }).packaging?.metadata?.layout;
  const fixedOption = (book as unknown as {
    displayOptions?: { fixedLayout?: string };
  }).displayOptions?.fixedLayout;

  return layout === 'pre-paginated' || fixedOption === 'true';
}

/**
 * Waits briefly for epubjs background resource replacement to settle before calling
 * book.destroy(), avoiding the epubjs `Cannot read properties of undefined (reading 'replaceCss')` race.
 */
export function destroyBookSafely(book: Book): void {
  const openedPromise =
    book.opened && typeof book.opened.then === 'function'
      ? book.opened.catch(() => undefined)
      : Promise.resolve();

  const timeoutPromise = new Promise<void>((resolve) => {
    setTimeout(resolve, 1500);
  });

  void Promise.race([openedPromise, timeoutPromise]).then(() => {
    try {
      book.destroy();
    } catch {
      // Ignore teardown errors if already destroyed.
    }
  });
}

export function normalizeToc(items: NavItem[] | undefined): TocItem[] {
  if (!items || items.length === 0) {
    return [];
  }

  return items.map((item, index) => ({
    id: item.id || `${item.href}-${index}`,
    label: item.label.replace(/\s+/g, ' ').trim() || 'Untitled section',
    href: item.href,
    subitems: normalizeToc(item.subitems),
  }));
}

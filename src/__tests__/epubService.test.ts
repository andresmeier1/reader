import { describe, expect, it } from 'vitest';
import { EpubFormatError } from '../domain/epubDiagnostics';
import {
  createEpubBook,
  destroyBookSafely,
  extractEpubMetadata,
  findFirstReadableSpineHref,
  findFirstValidSpineHref,
  inspectEpubArchive,
  normalizeToc,
  patchBookArchiveResilience,
  sanitizeBookSpine,
} from '../services/epubService';
import { createMinimalEpubBuffer } from './epubFixture';

describe('epubService', () => {
  it('extracts title and author from a minimal EPUB archive', async () => {
    const buffer = await createMinimalEpubBuffer({
      title: 'The Great Test',
      author: 'Ada Lovelace',
    });

    const metadata = await extractEpubMetadata(buffer, 'fallback-name');
    expect(metadata.title).toBe('The Great Test');
    expect(metadata.author).toBe('Ada Lovelace');
    expect(metadata.coverDataUrl).toBeNull();
  });

  it('normalizes nested TOC items and trims whitespace', () => {
    const toc = normalizeToc([
      {
        id: '1',
        href: 'ch1.xhtml',
        label: '  Chapter   One \n',
        subitems: [
          {
            id: '1-1',
            href: 'ch1.xhtml#part2',
            label: '  Section A  ',
            subitems: [],
          },
        ],
      },
    ]);

    expect(toc).toEqual([
      {
        id: '1',
        href: 'ch1.xhtml',
        label: 'Chapter One',
        subitems: [
          {
            id: '1-1',
            href: 'ch1.xhtml#part2',
            label: 'Section A',
            subitems: [],
          },
        ],
      },
    ]);
  });

  it('rejects corrupt non-ZIP archives with CORRUPT_ARCHIVE', async () => {
    const garbage = new Uint8Array([1, 2, 3, 4, 5, 6]).buffer;
    await expect(inspectEpubArchive(garbage)).rejects.toMatchObject({
      name: 'EpubFormatError',
      code: 'CORRUPT_ARCHIVE',
    });
  });

  it('rejects Readium LCP and content-encrypted EPUBs with DRM_PROTECTED', async () => {
    const lcpBuffer = await createMinimalEpubBuffer({
      includeLcpLicense: true,
    });
    await expect(inspectEpubArchive(lcpBuffer)).rejects.toBeInstanceOf(
      EpubFormatError,
    );
    await expect(inspectEpubArchive(lcpBuffer)).rejects.toMatchObject({
      code: 'DRM_PROTECTED',
    });

    const drmBuffer = await createMinimalEpubBuffer({
      encryptionXml: `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
        <EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#">
          <EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/>
          <CipherData><CipherReference URI="OEBPS/chapter1.xhtml"/></CipherData>
        </EncryptedData>
      </encryption>`,
    });
    await expect(inspectEpubArchive(drmBuffer)).rejects.toMatchObject({
      code: 'DRM_PROTECTED',
    });
  });

  it('accepts EPUBs that only use standard font obfuscation', async () => {
    const fontBuffer = await createMinimalEpubBuffer({
      encryptionXml: `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
        <EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#">
          <EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>
          <CipherData><CipherReference URI="OEBPS/fonts/Body.woff"/></CipherData>
        </EncryptedData>
      </encryption>`,
    });
    await expect(inspectEpubArchive(fontBuffer)).resolves.toBeUndefined();
  });

  it('sanitizes dangling spine entries and missing archive files', async () => {
    const buffer = await createMinimalEpubBuffer({
      includeDanglingCoverSpineRef: true,
      includeMissingManifestFile: true,
    });
    const book = createEpubBook(buffer);
    try {
      await book.ready;
      const validCount = sanitizeBookSpine(book);
      expect(validCount).toBe(1);
      expect(findFirstValidSpineHref(book)).toBe('chapter1.xhtml');
      const firstSection = book.spine.get();
      expect(firstSection?.href).toBe('chapter1.xhtml');
    } finally {
      destroyBookSafely(book);
    }
  });

  it('skips empty initial nav.xhtml pages when choosing the opening chapter', async () => {
    const buffer = await createMinimalEpubBuffer({
      includeDanglingCoverSpineRef: true,
      includeEmptyNavInSpine: true,
    });
    const book = createEpubBook(buffer);
    try {
      await book.ready;
      sanitizeBookSpine(book);
      const openingHref = await findFirstReadableSpineHref(book);
      expect(openingHref).toBe('chapter1.xhtml');
    } finally {
      destroyBookSafely(book);
    }
  });

  it('recovers malformed XHTML via HTML fallback and resolves case-mismatched paths', async () => {
    const buffer = await createMinimalEpubBuffer({
      malformedXhtml: true,
      caseMismatchedChapterEntry: true,
    });
    const book = createEpubBook(buffer);
    try {
      await book.ready;
      patchBookArchiveResilience(book);
      const doc = (await book.load('chapter1.xhtml')) as unknown as Document;
      expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
      expect(doc.body?.textContent).toContain('Unclosed break tag');
    } finally {
      destroyBookSafely(book);
    }
  });
});

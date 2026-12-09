import { describe, expect, it } from 'vitest';
import {
  MAX_EPUB_FILE_SIZE_BYTES,
  validateEpubFile,
} from '../domain/epubValidation';

describe('validateEpubFile', () => {
  const validZipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);

  it('accepts a valid non-empty .epub file with ZIP local header bytes', () => {
    const result = validateEpubFile(
      { name: 'Don_Quixote.EPUB', size: 2048 },
      validZipHeader,
    );
    expect(result).toEqual({ valid: true });
  });

  it('rejects files without a .epub extension', () => {
    const result = validateEpubFile(
      { name: 'book.pdf', size: 2048 },
      validZipHeader,
    );
    expect(result.valid).toBe(false);
  });

  it('rejects empty files', () => {
    const result = validateEpubFile(
      { name: 'empty.epub', size: 0 },
      validZipHeader,
    );
    expect(result.valid).toBe(false);
  });

  it('rejects files exceeding the maximum size', () => {
    const result = validateEpubFile(
      { name: 'huge.epub', size: MAX_EPUB_FILE_SIZE_BYTES + 1 },
      validZipHeader,
    );
    expect(result.valid).toBe(false);
  });

  it('rejects files whose magic bytes are not a ZIP archive', () => {
    const pdfHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const result = validateEpubFile(
      { name: 'fake.epub', size: 1024 },
      pdfHeader,
    );
    expect(result.valid).toBe(false);
  });
});

export const MAX_EPUB_FILE_SIZE_BYTES = 150 * 1024 * 1024; // 150 MB

export type EpubValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

/**
 * Validates that a file looks like a non-empty EPUB archive by checking its
 * extension, byte size bounds, and ZIP magic header bytes.
 */
export function validateEpubFile(
  file: { name: string; size: number },
  headerBytes: Uint8Array,
): EpubValidationResult {
  const normalizedName = file.name.trim().toLowerCase();
  if (!normalizedName.endsWith('.epub')) {
    return {
      valid: false,
      reason: `"${file.name}" does not have a .epub extension.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      reason: `"${file.name}" is empty.`,
    };
  }

  if (file.size > MAX_EPUB_FILE_SIZE_BYTES) {
    return {
      valid: false,
      reason: `"${file.name}" exceeds the 150 MB size limit.`,
    };
  }

  if (headerBytes.length < 4) {
    return {
      valid: false,
      reason: `"${file.name}" is too small to be a valid EPUB archive.`,
    };
  }

  const isLocalFileHeader =
    headerBytes[0] === 0x50 &&
    headerBytes[1] === 0x4b &&
    headerBytes[2] === 0x03 &&
    headerBytes[3] === 0x04;

  const isEmptyArchiveHeader =
    headerBytes[0] === 0x50 &&
    headerBytes[1] === 0x4b &&
    headerBytes[2] === 0x05 &&
    headerBytes[3] === 0x06;

  if (!isLocalFileHeader && !isEmptyArchiveHeader) {
    return {
      valid: false,
      reason: `"${file.name}" is not a valid EPUB/ZIP file.`,
    };
  }

  return { valid: true };
}

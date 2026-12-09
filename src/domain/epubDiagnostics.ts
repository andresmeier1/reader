export type EpubErrorCode =
  | 'CORRUPT_ARCHIVE'
  | 'DRM_PROTECTED'
  | 'MISSING_CONTAINER'
  | 'MISSING_OPF'
  | 'NO_READABLE_CHAPTERS';

export class EpubFormatError extends Error {
  readonly code: EpubErrorCode;

  constructor(code: EpubErrorCode, message: string) {
    super(message);
    this.name = 'EpubFormatError';
    this.code = code;
  }
}

export const FONT_OBFUSCATION_ALGORITHMS = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
]);

export function isFontPath(uri: string): boolean {
  const cleanUri = uri.split('?')[0].split('#')[0].trim().toLowerCase();
  return (
    cleanUri.endsWith('.ttf') ||
    cleanUri.endsWith('.otf') ||
    cleanUri.endsWith('.woff') ||
    cleanUri.endsWith('.woff2')
  );
}

/**
 * Inspects META-INF/encryption.xml to distinguish genuine content DRM
 * from standard EPUB font obfuscation (IDPF / Adobe font mangling).
 */
export function detectDrmFromEncryptionXml(xmlText: string): boolean {
  const trimmed = xmlText.trim();
  if (!trimmed) {
    return false;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length === 0) {
      const encryptedBlocks = Array.from(doc.getElementsByTagName('*')).filter(
        (node) => node.localName === 'EncryptedData',
      );

      if (encryptedBlocks.length === 0) {
        return false;
      }

      for (const block of encryptedBlocks) {
        const methodNode = Array.from(block.getElementsByTagName('*')).find(
          (node) => node.localName === 'EncryptionMethod',
        );
        const cipherRefNode = Array.from(block.getElementsByTagName('*')).find(
          (node) => node.localName === 'CipherReference',
        );

        const algorithm = methodNode?.getAttribute('Algorithm')?.trim() ?? '';
        const uri = cipherRefNode?.getAttribute('URI')?.trim() ?? '';

        const isFontObfuscation =
          FONT_OBFUSCATION_ALGORITHMS.has(algorithm) &&
          (uri === '' || isFontPath(uri));

        if (!isFontObfuscation) {
          return true;
        }
      }

      return false;
    }
  } catch {
    // Fall back to regex inspection below if XML parsing throws.
  }

  // Fallback for malformed encryption.xml: inspect Algorithm and URI attributes.
  const algorithms = Array.from(
    trimmed.matchAll(/Algorithm\s*=\s*["']([^"']+)["']/gi),
  ).map((match) => match[1].trim());
  const uris = Array.from(
    trimmed.matchAll(/URI\s*=\s*["']([^"']+)["']/gi),
  ).map((match) => match[1].trim());

  if (algorithms.length === 0 && uris.length === 0) {
    return /EncryptedData/i.test(trimmed);
  }

  const hasNonFontAlg = algorithms.some(
    (alg) => !FONT_OBFUSCATION_ALGORITHMS.has(alg),
  );
  const hasNonFontUri = uris.some((uri) => !isFontPath(uri));
  return hasNonFontAlg || hasNonFontUri;
}

/**
 * Checks whether an XHTML/HTML chapter contains visible text or graphical media
 * (images/SVG/canvas) rather than an empty TOC/wrapper stub.
 */
export function hasVisibleChapterContent(markup: string): boolean {
  const withoutHeadAndScripts = markup
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');

  if (/<(?:img|svg|image|canvas)\b/i.test(withoutHeadAndScripts)) {
    return true;
  }

  const textContent = withoutHeadAndScripts
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return textContent.length > 0;
}

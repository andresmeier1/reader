import JSZip from 'jszip';

export interface MinimalEpubOptions {
  title?: string;
  author?: string;
  includeDanglingCoverSpineRef?: boolean;
  includeMissingManifestFile?: boolean;
  includeEmptyNavInSpine?: boolean;
  encryptionXml?: string;
  includeLcpLicense?: boolean;
  malformedXhtml?: boolean;
  caseMismatchedChapterEntry?: boolean;
}

export async function createMinimalEpubBuffer(
  options?: MinimalEpubOptions,
): Promise<ArrayBuffer> {
  const title = options?.title ?? 'Sample EPUB Book';
  const author = options?.author ?? 'Test Author';
  const danglingCover = options?.includeDanglingCoverSpineRef
    ? '    <itemref idref="cover"/>\n'
    : '';
  const missingFileManifest = options?.includeMissingManifestFile
    ? '    <item id="ghost" href="ghost.xhtml" media-type="application/xhtml+xml"/>\n'
    : '';
  const missingFileSpine = options?.includeMissingManifestFile
    ? '    <itemref idref="ghost"/>\n'
    : '';
  const emptyNavSpine = options?.includeEmptyNavInSpine
    ? '    <itemref idref="nav"/>\n'
    : '';

  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  if (options?.includeLcpLicense) {
    zip.file('META-INF/license.lcpl', '{"id":"test-lcp"}');
  }

  if (options?.encryptionXml) {
    zip.file('META-INF/encryption.xml', options.encryptionXml);
  }

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:12345678-1234-1234-1234-123456789012</dc:identifier>
    <dc:title>${title}</dc:title>
    <dc:creator>${author}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${missingFileManifest}    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
${danglingCover}${emptyNavSpine}${missingFileSpine}    <itemref idref="ch1"/>
  </spine>
</package>`,
  );

  const navBody = options?.includeEmptyNavInSpine
    ? '<nav epub:type="toc" id="toc"><h2></h2><ol></ol></nav>'
    : `<nav epub:type="toc" id="toc">
      <ol>
        <li><a href="chapter1.xhtml">Chapter 1</a></li>
      </ol>
    </nav>`;

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
  <head><title>Navigation</title></head>
  <body>
    ${navBody}
  </body>
</html>`,
  );

  const chapterFileName = options?.caseMismatchedChapterEntry
    ? 'OEBPS/Chapter1.XHTML'
    : 'OEBPS/chapter1.xhtml';

  const chapterMarkup = options?.malformedXhtml
    ? `<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 1</title></head>
  <body>
    <h1>Chapter 1</h1>
    <p>Unclosed break tag <br> inside XHTML.</p>
  </body>
</html>`
    : `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>Chapter 1</title></head>
  <body>
    <h1>Chapter 1</h1>
    <p>Hello from the minimal EPUB test fixture.</p>
  </body>
</html>`;

  zip.file(chapterFileName, chapterMarkup);

  return zip.generateAsync({ type: 'arraybuffer' });
}

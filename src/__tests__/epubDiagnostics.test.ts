import { describe, expect, it } from 'vitest';
import {
  detectDrmFromEncryptionXml,
  hasVisibleChapterContent,
} from '../domain/epubDiagnostics';

describe('epubDiagnostics', () => {
  it('allows standard IDPF and Adobe font obfuscation in encryption.xml', () => {
    const fontOnlyXml = `<?xml version="1.0" encoding="UTF-8"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#">
    <EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>
    <CipherData><CipherReference URI="OEBPS/fonts/Serif.woff2"/></CipherData>
  </EncryptedData>
  <EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#">
    <EncryptionMethod Algorithm="http://ns.adobe.com/pdf/enc#RC"/>
    <CipherData><CipherReference URI="OEBPS/fonts/Display.otf"/></CipherData>
  </EncryptedData>
</encryption>`;

    expect(detectDrmFromEncryptionXml(fontOnlyXml)).toBe(false);
  });

  it('flags genuine DRM encryption on content files or unknown algorithms', () => {
    const adobeDrmXml = `<?xml version="1.0" encoding="UTF-8"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#">
    <EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/>
    <CipherData><CipherReference URI="OEBPS/chapter1.xhtml"/></CipherData>
  </EncryptedData>
</encryption>`;

    expect(detectDrmFromEncryptionXml(adobeDrmXml)).toBe(true);

    const obfuscatedXhtmlXml = `<?xml version="1.0" encoding="UTF-8"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#">
    <EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>
    <CipherData><CipherReference URI="OEBPS/chapter1.xhtml"/></CipherData>
  </EncryptedData>
</encryption>`;

    expect(detectDrmFromEncryptionXml(obfuscatedXhtmlXml)).toBe(true);
  });

  it('detects whether chapter markup contains visible text or media', () => {
    const emptyNav = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
  <head><title>The Burnout Society</title><style>body{margin:0;}</style></head>
  <body><nav epub:type="toc"><h2></h2><ol></ol></nav></body>
</html>`;
    expect(hasVisibleChapterContent(emptyNav)).toBe(false);

    const textChapter = `<html><body><p>Actual reading content.</p></body></html>`;
    expect(hasVisibleChapterContent(textChapter)).toBe(true);

    const imageCoverPage = `<html><body><div><img src="cover.jpg" alt="" /></div></body></html>`;
    expect(hasVisibleChapterContent(imageCoverPage)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import zlib from 'node:zlib';
import { PrivacyEngine } from '../../privacy-engine';
import {
  MAX_PDF_BYTES,
  extractTextFromContentStream,
  extractTextFromPdfBuffer,
  validatePdfFile,
} from '../pdfExtractor';

function buildMinimalPdf(contentStream: string, compress = false): ArrayBuffer {
  const rawBytes = Buffer.from(contentStream, 'latin1');
  const payload = compress ? zlib.deflateSync(rawBytes) : rawBytes;
  const dict = compress
    ? `<< /Length ${payload.length} /Filter /FlateDecode >>`
    : `<< /Length ${payload.length} >>`;

  const header = '%PDF-1.4\n1 0 obj\n' + dict + '\nstream\n';
  const footer = '\nendstream\nendobj\n%%EOF';
  const full = Buffer.concat([
    Buffer.from(header, 'latin1'),
    payload,
    Buffer.from(footer, 'latin1'),
  ]);
  return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
}

describe('Phase 7 Local PDF Extractor (<= 1 MB)', () => {
  it('validates file extension, non-empty size, and 1 MB limit', () => {
    expect(validatePdfFile({ name: 'resume.pdf', size: 1024, type: 'application/pdf' })).toBeNull();
    expect(validatePdfFile({ name: 'notes.txt', size: 100, type: 'text/plain' })).not.toBeNull();
    expect(validatePdfFile({ name: 'empty.pdf', size: 0, type: 'application/pdf' })).not.toBeNull();
    expect(validatePdfFile({ name: 'big.pdf', size: MAX_PDF_BYTES + 1, type: 'application/pdf' })).not.toBeNull();
  });

  it('extracts text from uncompressed PDF and masks detected PII end-to-end', async () => {
    const stream =
      'BT /F1 12 Tf 72 720 Td (My PAN is ABCDE1234F and email is alice@example.com.) Tj ET';
    const pdfBuf = buildMinimalPdf(stream, false);
    const extracted = await extractTextFromPdfBuffer(pdfBuf);

    expect(extracted.text).toContain('ABCDE1234F');
    expect(extracted.text).toContain('alice@example.com');

    const engine = new PrivacyEngine();
    engine.setContextualNerMode('heuristics_only');
    const scan = await engine.scan(extracted.text, { runAlignment: true });
    expect(scan.entities.some((e) => e.type === 'PAN')).toBe(true);
    expect(scan.entities.some((e) => e.type === 'EMAIL')).toBe(true);
    expect(scan.sanitizedText).toContain('[PAN]');
    expect(scan.sanitizedText).toContain('[EMAIL]');
  });

  it('decompresses FlateDecode PDF streams locally via DecompressionStream', async () => {
    const stream =
      'BT /F1 12 Tf [(Phone:) -150 (9876543210)] TJ ET';
    const pdfBuf = buildMinimalPdf(stream, true);
    const extracted = await extractTextFromPdfBuffer(pdfBuf);
    expect(extracted.text).toContain('Phone: 9876543210');
  });

  it('handles escaped parentheses and hex strings in content streams', () => {
    const stream = 'BT (Hello \\(World\\)) Tj <54657374> Tj ET';
    const out = extractTextFromContentStream(stream);
    expect(out).toContain('Hello (World)');
    expect(out).toContain('Test');
  });

  it('rejects oversized buffers, invalid headers, and image-only PDFs', async () => {
    const tooBig = new ArrayBuffer(MAX_PDF_BYTES + 10);
    await expect(extractTextFromPdfBuffer(tooBig)).rejects.toThrow(/1 MB/i);

    const badHeader = new TextEncoder().encode('NOT A PDF').buffer;
    await expect(extractTextFromPdfBuffer(badHeader)).rejects.toThrow(/%PDF-/);

    const imageOnly = buildMinimalPdf('q 100 0 0 100 0 0 cm /Im1 Do Q', false);
    await expect(extractTextFromPdfBuffer(imageOnly)).rejects.toThrow(/No readable text/i);
  });

  it('decodes 2-byte Identity-H glyph IDs via /ToUnicode CMap and skips font binary streams', async () => {
    const cmap = [
      'begincmap',
      '1 begincodespacerange <0000> <FFFF> endcodespacerange',
      '4 beginbfchar',
      '<0003> <0050>', // P
      '<0004> <0041>', // A
      '<0005> <004E>', // N
      '<0006> <003A>', // :
      'endbfchar',
      '1 beginbfrange',
      '<0010> <0014> <0041>', // A..E
      'endbfrange',
      'endcmap',
    ].join('\n');

    const content = 'BT /F1 12 Tf <000300040005000600100011> Tj ET';
    const cmapDeflated = zlib.deflateSync(Buffer.from(cmap, 'latin1'));
    const contentDeflated = zlib.deflateSync(Buffer.from(content, 'latin1'));
    const fakeFontStream = Buffer.from('\x00\x01\x02Tj\x03\x04\x05', 'latin1');

    const pdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n', 'latin1'),
      Buffer.from('1 0 obj\n<< /Type /Font /ToUnicode 2 0 R >>\nendobj\n', 'latin1'),
      Buffer.from('3 0 obj\n<< /Resources << /Font << /F1 1 0 R >> >> >>\nendobj\n', 'latin1'),
      Buffer.from(`2 0 obj\n<< /Length ${cmapDeflated.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      cmapDeflated,
      Buffer.from('\nendstream\nendobj\n', 'latin1'),
      Buffer.from(`4 0 obj\n<< /Length ${fakeFontStream.length} /Length1 99 >>\nstream\n`, 'latin1'),
      fakeFontStream,
      Buffer.from('\nendstream\nendobj\n', 'latin1'),
      Buffer.from(`5 0 obj\n<< /Length ${contentDeflated.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
      contentDeflated,
      Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
    ]);

    const res = await extractTextFromPdfBuffer(
      pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength)
    );
    expect(res.text).toBe('PAN:AB');
  });
});

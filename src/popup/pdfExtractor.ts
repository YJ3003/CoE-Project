export const MAX_PDF_BYTES = 1024 * 1024; // 1 MB

export interface PdfExtractionResult {
  text: string;
  streamsProcessed: number;
}

export function validatePdfFile(file: { name: string; size: number; type?: string }): string | null {
  const isPdfName = file.name.toLowerCase().endsWith('.pdf');
  const isPdfMime = !file.type || file.type === 'application/pdf';
  if (!isPdfName && !isPdfMime) {
    return 'Please select a valid .pdf file.';
  }
  if (file.size <= 0) {
    return 'The selected PDF file is empty.';
  }
  if (file.size > MAX_PDF_BYTES) {
    return 'PDF exceeds the 1 MB size limit.';
  }
  return null;
}

function bytesToLatin1(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let out = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return out;
}

async function decompressWithFormat(
  bytes: Uint8Array,
  format: 'deflate' | 'deflate-raw'
): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') {
    return null;
  }
  try {
    const ds = new DecompressionStream(format);
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(bytes);
    void writer.write(copy).then(() => writer.close()).catch(() => {});
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.length;
      }
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }
    return merged;
  } catch {
    return null;
  }
}

async function tryDecompressFlate(bytes: Uint8Array): Promise<Uint8Array | null> {
  return (await decompressWithFormat(bytes, 'deflate')) ?? (await decompressWithFormat(bytes, 'deflate-raw'));
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === 'n') out += '\n';
    else if (esc === 'r') out += '\r';
    else if (esc === 't') out += '\t';
    else if (esc === 'b') out += '\b';
    else if (esc === 'f') out += '\f';
    else if (esc === '(' || esc === ')' || esc === '\\') out += esc;
    else if (esc === '\r' || esc === '\n') {
      if (esc === '\r' && raw[i + 1] === '\n') i++;
    } else if (esc >= '0' && esc <= '7') {
      let oct = esc;
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
        oct += raw[++i];
        if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
          oct += raw[++i];
        }
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += esc;
    }
  }

  // Handle UTF-16BE BOM (\xFE\xFF)
  if (out.length >= 2 && out.charCodeAt(0) === 0xfe && out.charCodeAt(1) === 0xff) {
    let utf16 = '';
    for (let i = 2; i + 1 < out.length; i += 2) {
      utf16 += String.fromCharCode((out.charCodeAt(i) << 8) | out.charCodeAt(i + 1));
    }
    return utf16;
  }

  return out;
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return '';
  const bytes: number[] = [];
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const byte = parseInt(clean.slice(i, i + 2), 16);
    if (!Number.isNaN(byte)) bytes.push(byte);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let utf16 = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      utf16 += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return utf16;
  }
  return String.fromCharCode(...bytes);
}

/**
 * Extract readable text from a PDF content stream (BT...ET blocks & Tj/TJ operators).
 */
export function extractTextFromContentStream(content: string): string {
  const parts: string[] = [];
  let i = 0;
  const len = content.length;

  const readLiteralString = (): string => {
    // Assumes content[i] === '('
    i++;
    let depth = 1;
    let raw = '';
    while (i < len && depth > 0) {
      const ch = content[i];
      if (ch === '\\') {
        raw += ch;
        if (i + 1 < len) {
          raw += content[++i];
        }
        i++;
        continue;
      }
      if (ch === '(') {
        depth++;
        raw += ch;
      } else if (ch === ')') {
        depth--;
        if (depth > 0) raw += ch;
      } else {
        raw += ch;
      }
      i++;
    }
    return decodePdfLiteralString(raw);
  };

  const readHexString = (): string => {
    // Assumes content[i] === '<' and content[i+1] !== '<'
    i++;
    let hex = '';
    while (i < len && content[i] !== '>') {
      hex += content[i++];
    }
    if (content[i] === '>') i++;
    return decodePdfHexString(hex);
  };

  while (i < len) {
    const ch = content[i];

    if (ch === '(') {
      const str = readLiteralString();
      // Skip whitespace to check operator
      let j = i;
      while (j < len && /\s/.test(content[j])) j++;
      if (content.startsWith('Tj', j) || content[j] === "'" || content[j] === '"') {
        if (content[j] === "'" || content[j] === '"') parts.push('\n');
        parts.push(str);
      }
      continue;
    }

    if (ch === '<' && content[i + 1] !== '<') {
      const str = readHexString();
      let j = i;
      while (j < len && /\s/.test(content[j])) j++;
      if (content.startsWith('Tj', j)) {
        parts.push(str);
      }
      continue;
    }

    if (ch === '[') {
      i++;
      const arrayPieces: string[] = [];
      let numBuf = '';
      while (i < len && content[i] !== ']') {
        const c = content[i];
        if (c === '(') {
          if (numBuf.trim()) {
            const kern = Number(numBuf.trim());
            if (!Number.isNaN(kern) && kern < -120) arrayPieces.push(' ');
            numBuf = '';
          }
          arrayPieces.push(readLiteralString());
        } else if (c === '<' && content[i + 1] !== '<') {
          if (numBuf.trim()) {
            const kern = Number(numBuf.trim());
            if (!Number.isNaN(kern) && kern < -120) arrayPieces.push(' ');
            numBuf = '';
          }
          arrayPieces.push(readHexString());
        } else {
          numBuf += c;
          i++;
        }
      }
      if (content[i] === ']') i++;
      let j = i;
      while (j < len && /\s/.test(content[j])) j++;
      if (content.startsWith('TJ', j)) {
        parts.push(arrayPieces.join(''));
      }
      continue;
    }

    // Line-break cues between text operators
    if (
      (ch === 'T' && (content[i + 1] === '*' || content[i + 1] === 'd' || content[i + 1] === 'D')) ||
      (ch === 'E' && content[i + 1] === 'T' && (i === 0 || /\s/.test(content[i - 1])))
    ) {
      if (parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
        parts.push('\n');
      }
    }

    i++;
  }

  return parts
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract selectable text from a PDF ArrayBuffer (<= 1 MB) 100% locally in the browser.
 */
export async function extractTextFromPdfBuffer(buffer: ArrayBuffer): Promise<PdfExtractionResult> {
  if (buffer.byteLength === 0) {
    throw new Error('The selected PDF file is empty.');
  }
  if (buffer.byteLength > MAX_PDF_BYTES) {
    throw new Error('PDF exceeds the 1 MB size limit.');
  }

  const bytes = new Uint8Array(buffer);
  const latin1 = bytesToLatin1(bytes);

  if (!latin1.startsWith('%PDF-')) {
    throw new Error('Invalid PDF header (%PDF- not found).');
  }

  const extractedChunks: string[] = [];
  let streamsProcessed = 0;
  let cursor = 0;

  while (cursor < latin1.length) {
    const streamKw = latin1.indexOf('stream', cursor);
    if (streamKw === -1) break;

    // Ensure 'stream' is followed by \r\n or \n
    let dataStart = streamKw + 6;
    if (latin1[dataStart] === '\r' && latin1[dataStart + 1] === '\n') {
      dataStart += 2;
    } else if (latin1[dataStart] === '\n') {
      dataStart += 1;
    } else {
      cursor = streamKw + 6;
      continue;
    }

    const endStreamKw = latin1.indexOf('endstream', dataStart);
    if (endStreamKw === -1) break;

    let dataEnd = endStreamKw;
    if (dataEnd > dataStart && latin1[dataEnd - 1] === '\n') dataEnd--;
    if (dataEnd > dataStart && latin1[dataEnd - 1] === '\r') dataEnd--;

    const dictWindow = latin1.slice(Math.max(0, streamKw - 512), streamKw);
    const isFlate = /\/FlateDecode\b/.test(dictWindow);
    const streamBytes = bytes.subarray(dataStart, dataEnd);
    const looksZlib = streamBytes.length >= 2 && streamBytes[0] === 0x78;

    let decodedText = '';
    if (isFlate || looksZlib) {
      const decompressed = await tryDecompressFlate(streamBytes);
      if (decompressed) {
        decodedText = bytesToLatin1(decompressed);
      }
    } else {
      decodedText = latin1.slice(dataStart, dataEnd);
    }

    if (decodedText && (decodedText.includes('Tj') || decodedText.includes('TJ'))) {
      const chunk = extractTextFromContentStream(decodedText);
      if (chunk.length > 0) {
        extractedChunks.push(chunk);
      }
    }

    streamsProcessed++;
    cursor = endStreamKw + 9;
  }

  const text = extractedChunks.join('\n\n').trim();
  if (!text) {
    throw new Error(
      'No selectable text found in PDF (image-only or unsupported encrypted PDFs are not supported locally).'
    );
  }

  return { text, streamsProcessed };
}

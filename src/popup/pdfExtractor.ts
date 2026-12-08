export const MAX_PDF_BYTES = 1024 * 1024; // 1 MB

export interface PdfExtractionResult {
  text: string;
  streamsProcessed: number;
}

interface ParsedCMap {
  codeWidth: 1 | 2;
  map: Map<number, string>;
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

function hexToUtf16String(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length === 0) return '';
  let out = '';
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const cp = parseInt(clean.slice(i, i + 4), 16);
    if (!Number.isNaN(cp) && cp !== 0) {
      out += String.fromCharCode(cp);
    }
  }
  if (!out && clean.length === 2) {
    const cp = parseInt(clean, 16);
    if (!Number.isNaN(cp) && cp !== 0) out = String.fromCharCode(cp);
  }
  return out;
}

/**
 * Parse a PDF /ToUnicode CMap stream (beginbfchar / beginbfrange) into a code -> Unicode map.
 */
export function parseToUnicodeCMap(cmapText: string): ParsedCMap {
  const map = new Map<number, string>();
  let codeWidth: 1 | 2 = 1;

  // Detect 2-byte codes from codespacerange or bfchar
  const csMatch = cmapText.match(/begincodespacerange\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/);
  if (csMatch && csMatch[1].length >= 4) {
    codeWidth = 2;
  }

  // Parse beginbfchar ... endbfchar
  for (const block of cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const entry of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      if (entry[1].length >= 4) codeWidth = 2;
      const src = parseInt(entry[1], 16);
      const dst = hexToUtf16String(entry[2]);
      if (!Number.isNaN(src) && dst) {
        map.set(src, dst);
      }
    }
  }

  // Parse beginbfrange ... endbfrange
  for (const block of cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const body = block[1];
    // Form 1: <start> <end> <dstStart>
    for (const r of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      if (r[1].length >= 4) codeWidth = 2;
      const start = parseInt(r[1], 16);
      const end = parseInt(r[2], 16);
      let dst = parseInt(r[3], 16);
      if (!Number.isNaN(start) && !Number.isNaN(end) && !Number.isNaN(dst) && end - start <= 4096) {
        for (let code = start; code <= end; code++) {
          map.set(code, String.fromCharCode(dst++));
        }
      }
    }
    // Form 2: <start> <end> [<dst1> <dst2> ...]
    for (const r of body.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/g)) {
      if (r[1].length >= 4) codeWidth = 2;
      const start = parseInt(r[1], 16);
      const end = parseInt(r[2], 16);
      const dstHexes = Array.from(r[3].matchAll(/<([0-9A-Fa-f]+)>/g)).map((m) => m[1]);
      for (let idx = 0; idx < dstHexes.length && start + idx <= end; idx++) {
        const dstStr = hexToUtf16String(dstHexes[idx]);
        if (dstStr) map.set(start + idx, dstStr);
      }
    }
  }

  return { codeWidth, map };
}

function decodeLiteralBytes(raw: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      bytes.push(ch.charCodeAt(0) & 0xff);
      continue;
    }
    i++;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === 'n') bytes.push(10);
    else if (esc === 'r') bytes.push(13);
    else if (esc === 't') bytes.push(9);
    else if (esc === 'b') bytes.push(8);
    else if (esc === 'f') bytes.push(12);
    else if (esc === '(' || esc === ')' || esc === '\\') bytes.push(esc.charCodeAt(0));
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
      bytes.push(parseInt(oct, 8) & 0xff);
    } else {
      bytes.push(esc.charCodeAt(0) & 0xff);
    }
  }
  return bytes;
}

function decodeBytesWithCMap(bytes: number[], cmap?: ParsedCMap | null): string {
  if (bytes.length === 0) return '';

  // UTF-16BE BOM (\xFE\xFF)
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let utf16 = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      utf16 += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return utf16;
  }

  if (cmap && cmap.map.size > 0) {
    let out = '';
    if (cmap.codeWidth === 2 && bytes.length >= 2) {
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        const code = (bytes[i] << 8) | bytes[i + 1];
        const mapped = cmap.map.get(code);
        if (mapped !== undefined) {
          out += mapped;
        } else if (code >= 32 && code <= 126) {
          out += String.fromCharCode(code);
        }
      }
      return out;
    }

    for (const b of bytes) {
      const mapped = cmap.map.get(b);
      if (mapped !== undefined) {
        out += mapped;
      } else if (b >= 32 && b <= 126) {
        out += String.fromCharCode(b);
      }
    }
    return out;
  }

  // Fallback without CMap: if alternating 0x00 bytes (un-BOM'd UTF-16BE / CID), decode 16-bit
  if (bytes.length >= 4 && bytes.length % 2 === 0 && bytes[0] === 0 && bytes[2] === 0) {
    let utf16 = '';
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const cp = (bytes[i] << 8) | bytes[i + 1];
      if (cp >= 32) utf16 += String.fromCharCode(cp);
    }
    if (utf16.length > 0) return utf16;
  }

  return String.fromCharCode(...bytes);
}

function decodeHexBytes(hex: string): number[] {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length < 2) return [];
  const bytes: number[] = [];
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const byte = parseInt(clean.slice(i, i + 2), 16);
    if (!Number.isNaN(byte)) bytes.push(byte);
  }
  return bytes;
}

/**
 * Extract readable text from a PDF content stream (BT...ET blocks & Tj/TJ operators).
 */
export function extractTextFromContentStream(
  content: string,
  fontCmaps: Map<string, ParsedCMap> = new Map(),
  fallbackCmap: ParsedCMap | null = null
): string {
  const parts: string[] = [];
  let i = 0;
  const len = content.length;
  let activeFont: string | null = null;

  const getCmap = () => (activeFont ? fontCmaps.get(activeFont) ?? fallbackCmap : fallbackCmap);

  const readLiteralString = (): string => {
    i++; // skip '('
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
    return decodeBytesWithCMap(decodeLiteralBytes(raw), getCmap());
  };

  const readHexString = (): string => {
    i++; // skip '<'
    let hex = '';
    while (i < len && content[i] !== '>') {
      hex += content[i++];
    }
    if (content[i] === '>') i++;
    return decodeBytesWithCMap(decodeHexBytes(hex), getCmap());
  };

  while (i < len) {
    const ch = content[i];

    // Track active font: /F1 12 Tf
    if (ch === '/') {
      const tfMatch = content.slice(i, i + 40).match(/^\/([A-Za-z0-9_.-]+)\s+[\d.]+\s+Tf\b/);
      if (tfMatch) {
        activeFont = tfMatch[1];
        i += tfMatch[0].length;
        continue;
      }
    }

    if (ch === '(') {
      const str = readLiteralString();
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
            if (!Number.isNaN(kern) && kern < -80) arrayPieces.push(' ');
            numBuf = '';
          }
          arrayPieces.push(readLiteralString());
        } else if (c === '<' && content[i + 1] !== '<') {
          if (numBuf.trim()) {
            const kern = Number(numBuf.trim());
            if (!Number.isNaN(kern) && kern < -80) arrayPieces.push(' ');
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

    // Line-break / positioning cues between text operators (T*, Td, TD, Tm, ET)
    if (
      (ch === 'T' &&
        (content[i + 1] === '*' ||
          content[i + 1] === 'd' ||
          content[i + 1] === 'D' ||
          content[i + 1] === 'm')) ||
      (ch === 'E' && content[i + 1] === 'T' && (i === 0 || /\s/.test(content[i - 1])))
    ) {
      if (parts.length > 0 && !/[\s\n]$/.test(parts[parts.length - 1])) {
        parts.push(content[i + 1] === 'm' ? ' ' : '\n');
      }
    }

    i++;
  }

  return parts
    .join('')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isReadableText(text: string): boolean {
  const nonWs = text.replace(/\s+/g, '');
  if (nonWs.length === 0) return false;
  const printableMatches = nonWs.match(/[A-Za-z0-9.,:;!?'"()\-/@+#%&\u0900-\u097F]/g);
  const ratio = (printableMatches?.length ?? 0) / nonWs.length;
  return ratio >= 0.45;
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

  // Pass 1: Collect indirect objects, font -> ToUnicode references, and decode all streams
  const cmapByObj = new Map<number, ParsedCMap>();
  const fontObjToCmapObj = new Map<number, number>();
  const fontNameToObj = new Map<string, number>();
  const contentCandidates: Array<{ dict: string; decoded: string }> = [];
  let streamsProcessed = 0;

  // Map object numbers for font dictionaries & ToUnicode links
  for (const objMatch of latin1.matchAll(/\b(\d+)\s+\d+\s+obj\b([\s\S]{1,1500}?)(?:stream|endobj)/g)) {
    const objNum = Number(objMatch[1]);
    const dictBody = objMatch[2];

    const toUni = dictBody.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (toUni) {
      fontObjToCmapObj.set(objNum, Number(toUni[1]));
    }

    for (const fontRef of dictBody.matchAll(/\/([A-Za-z0-9_.-]+)\s+(\d+)\s+\d+\s+R/g)) {
      const key = fontRef[1];
      if (!['Length', 'Filter', 'Parent', 'Kids', 'Contents', 'Resources', 'ToUnicode', 'FontDescriptor', 'ExtGState'].includes(key)) {
        fontNameToObj.set(key, Number(fontRef[2]));
      }
    }
  }

  // Scan all streams sequentially
  let cursor = 0;
  while (cursor < latin1.length) {
    const streamKw = latin1.indexOf('stream', cursor);
    if (streamKw === -1) break;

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

    const headerWindow = latin1.slice(Math.max(0, streamKw - 600), streamKw);
    const objHeaderMatches = Array.from(headerWindow.matchAll(/\b(\d+)\s+\d+\s+obj\b/g));
    const lastObjHeader =
      objHeaderMatches.length > 0 ? objHeaderMatches[objHeaderMatches.length - 1] : null;
    const currentObjNum = lastObjHeader ? Number(lastObjHeader[1]) : -1;
    const objDict =
      lastObjHeader && lastObjHeader.index !== undefined
        ? headerWindow.slice(lastObjHeader.index)
        : headerWindow;

    const isFlate = /\/FlateDecode\b/.test(objDict);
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

    streamsProcessed++;

    if (decodedText) {
      if (
        decodedText.includes('begincmap') ||
        decodedText.includes('beginbfchar') ||
        decodedText.includes('beginbfrange')
      ) {
        const parsed = parseToUnicodeCMap(decodedText);
        if (parsed.map.size > 0 && currentObjNum !== -1) {
          cmapByObj.set(currentObjNum, parsed);
        }
      } else {
        const isBinaryNonContent =
          /\/Subtype\s*\/(?:Image|Type1C|CIDFontType0C|OpenType|XML)\b/.test(objDict) ||
          /\/Type\s*\/(?:XRef|ObjStm|Metadata)\b/.test(objDict) ||
          /\/Length1\b/.test(objDict);

        if (!isBinaryNonContent && (decodedText.includes('Tj') || decodedText.includes('TJ'))) {
          contentCandidates.push({ dict: objDict, decoded: decodedText });
        }
      }
    }

    cursor = endStreamKw + 9;
  }

  // Build fontName -> ParsedCMap lookup + merged fallback CMap
  const fontCmaps = new Map<string, ParsedCMap>();
  for (const [fontName, fontObjNum] of fontNameToObj.entries()) {
    const cmapObjNum = fontObjToCmapObj.get(fontObjNum);
    if (cmapObjNum !== undefined) {
      const cmap = cmapByObj.get(cmapObjNum);
      if (cmap) fontCmaps.set(fontName, cmap);
    }
  }

  let fallbackCmap: ParsedCMap | null = null;
  if (cmapByObj.size > 0) {
    const mergedMap = new Map<number, string>();
    let width: 1 | 2 = 1;
    for (const c of cmapByObj.values()) {
      if (c.codeWidth === 2) width = 2;
      for (const [k, v] of c.map.entries()) {
        if (!mergedMap.has(k)) mergedMap.set(k, v);
      }
    }
    fallbackCmap = { codeWidth: width, map: mergedMap };
  }

  // Pass 2: Extract readable text from content streams
  const extractedChunks: string[] = [];
  for (const candidate of contentCandidates) {
    const chunk = extractTextFromContentStream(candidate.decoded, fontCmaps, fallbackCmap);
    if (chunk.length > 0 && isReadableText(chunk)) {
      extractedChunks.push(chunk);
    }
  }

  const text = extractedChunks.join('\n\n').trim();
  if (!text) {
    throw new Error(
      'No readable text found in PDF (scanned image-only or custom-encoded PDFs are not supported locally).'
    );
  }

  return { text, streamsProcessed };
}

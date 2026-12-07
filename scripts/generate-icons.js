import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Minimal pure Node.js PNG encoder
function createPNG(width, height, getPixelRGBA) {
  // 1. Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // 2. IHDR chunk
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData.writeUInt8(8, 8); // 8-bit depth
  ihdrData.writeUInt8(6, 9); // RGBA color type
  ihdrData.writeUInt8(0, 10); // Compression method (deflate)
  ihdrData.writeUInt8(0, 11); // Filter method (standard)
  ihdrData.writeUInt8(0, 12); // Interlace (none)
  const ihdrChunk = createChunk('IHDR', ihdrData);

  // 3. Raw image scanlines with filter byte 0
  const scanlines = Buffer.alloc(height * (1 + width * 4));
  let offset = 0;
  for (let y = 0; y < height; y++) {
    scanlines.writeUInt8(0, offset++); // Filter byte for scanline
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = getPixelRGBA(x, y, width, height);
      scanlines.writeUInt8(r, offset++);
      scanlines.writeUInt8(g, offset++);
      scanlines.writeUInt8(b, offset++);
      scanlines.writeUInt8(a, offset++);
    }
  }

  // 4. IDAT chunk (compressed scanlines)
  const compressed = zlib.deflateSync(scanlines);
  const idatChunk = createChunk('IDAT', compressed);

  // 5. IEND chunk
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

// CRC32 calculation for PNG chunks
function crc32(buf) {
  let crc = -1;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ -1) >>> 0;
}

function createChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const toCrc = Buffer.concat([typeBuf, data]);
  const crcVal = crc32(toCrc);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// Draw a glowing shield icon on a dark sapphire circular background
function renderShieldPixel(x, y, size) {
  // Normalize coords to [-1, 1]
  const nx = (x / (size - 1)) * 2 - 1;
  const ny = (y / (size - 1)) * 2 - 1;

  // Background rounded squircle / circle
  const distSq = nx * nx + ny * ny;
  if (distSq > 0.92) {
    return [0, 0, 0, 0]; // Transparent outside
  }

  // Base background: Deep Indigo/Navy Gradient
  let bgR = 15;
  let bgG = 23;
  let bgB = 42; // #0f172a slate-900

  // Subtle gradient: slightly brighter at top
  const grad = (1 - ny) * 0.5;
  bgR = Math.min(255, Math.floor(bgR + grad * 20));
  bgG = Math.min(255, Math.floor(bgG + grad * 25));
  bgB = Math.min(255, Math.floor(bgB + grad * 40));

  // Shield geometry:
  // Shield coordinates: top is at ny = -0.55, bottom point at ny = 0.65
  // Width narrows towards bottom
  const sy = ny;
  const sx = Math.abs(nx);

  let isShield = false;
  let isShieldBorder = false;

  if (sy >= -0.55 && sy <= 0.65) {
    // Top flat curve
    const topCap = -0.55 + 0.15 * (sx * sx);
    // Side boundary tapering to point at (0, 0.65)
    let maxSx = 0.55;
    if (sy > -0.1) {
      const t = (sy - (-0.1)) / 0.75; // 0 to 1
      maxSx = 0.55 * (1 - Math.pow(t, 1.3));
    }

    if (sy >= topCap && sx <= maxSx) {
      isShield = true;
      // Border detection (approx distance to edge)
      if (sx >= maxSx - 0.08 || sy <= topCap + 0.08) {
        isShieldBorder = true;
      }
    }
  }

  // Checkmark inside shield
  // Checkmark points: (-0.2, 0.0) -> (-0.05, 0.2) -> (0.22, -0.2)
  let isCheck = false;
  const checkDist = distToCheckmark(nx, ny);
  if (checkDist < 0.075 && isShield && !isShieldBorder) {
    isCheck = true;
  }

  if (isCheck) {
    // Pure vibrant cyan / emerald glow for checkmark
    return [52, 211, 153, 255]; // #34d399 emerald-400
  }

  if (isShieldBorder) {
    // Vibrant blue-cyan border
    return [56, 189, 248, 255]; // #38bdf8 sky-400
  }

  if (isShield) {
    // Inner shield: rich modern gradient blue/violet
    const shieldGrad = (sy + 0.55) / 1.2;
    const sr = Math.floor(30 + shieldGrad * 30);
    const sg = Math.floor(64 + shieldGrad * 40);
    const sb = Math.floor(175 + shieldGrad * 60);
    return [sr, sg, sb, 255];
  }

  return [bgR, bgG, bgB, 255];
}

function distToCheckmark(x, y) {
  // Segment 1: (-0.18, 0.05) to (-0.05, 0.22)
  const d1 = distToSegment(x, y, -0.18, 0.05, -0.05, 0.22);
  // Segment 2: (-0.05, 0.22) to (0.22, -0.15)
  const d2 = distToSegment(x, y, -0.05, 0.22, 0.22, -0.15);
  return Math.min(d1, d2);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Generate icons
const iconSizes = [16, 32, 48, 128];
const targetDir = path.resolve('public/icons');
fs.mkdirSync(targetDir, { recursive: true });

for (const size of iconSizes) {
  const pngBuf = createPNG(size, size, (x, y, w, h) => renderShieldPixel(x, y, size));
  const filePath = path.join(targetDir, `icon${size}.png`);
  fs.writeFileSync(filePath, pngBuf);
  console.log(`Generated ${filePath} (${pngBuf.length} bytes)`);
}

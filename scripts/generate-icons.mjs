// Pure-Node PNG icon generator (no external native deps needed)
// Draws a crisp rounded indigo-violet tile with a stylized cursor/sparkle + play-to-GIF motif
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(__dirname, '../icons');
fs.mkdirSync(iconsDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;
  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;
  const invDenom = 1 / (dot00 * dot11 - dot01 * dot01);
  const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
  const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.2 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coordinates in [-1, 1]
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;

      const dTile = sdRoundedBox(nx, ny, 0.9, 0.9, 0.36);
      const tileAlpha = Math.max(0, Math.min(1, 0.5 - dTile / (aa * 2)));

      if (tileAlpha <= 0) continue;

      // Diagonal rich indigo -> electric violet -> cyan highlight gradient
      const t = (nx + ny + 2) / 4;
      let r = 79 + (139 - 79) * t;
      let g = 70 + (92 - 70) * t;
      let b = 229 + (246 - 229) * t;

      // Subtle inner sheen near top-left
      const glow = Math.max(0, 1 - Math.hypot(nx + 0.45, ny + 0.45) * 0.85);
      r = Math.min(255, r + glow * 40);
      g = Math.min(255, g + glow * 55);
      b = Math.min(255, b + glow * 35);

      // Subtle border ring
      const dBorder = Math.abs(dTile + 0.045) - 0.025;
      if (dBorder < 0) {
        r = Math.min(255, r + 28);
        g = Math.min(255, g + 28);
        b = Math.min(255, b + 35);
      }

      // Stylized white right-click menu card + play/sparkle glyph
      // Outer menu card (left-center)
      const dCard = sdRoundedBox(nx + 0.05, ny + 0.02, 0.48, 0.44, 0.14);
      const cardMask = Math.max(0, Math.min(1, 0.5 - dCard / (aa * 2)));
      if (cardMask > 0) {
        // Semi-transparent white glass card
        const a = cardMask * 0.2;
        r = r * (1 - a) + 255 * a;
        g = g * (1 - a) + 255 * a;
        b = b * (1 - a) + 255 * a;
      }

      // Crisp white play triangle (video -> GIF emblem) centered slightly left
      const inPlay = pointInTriangle(
        nx,
        ny,
        -0.30,
        -0.30,
        -0.30,
        0.30,
        0.24,
        0.0
      );
      if (inPlay) {
        r = 255;
        g = 255;
        b = 255;
      }

      // Bright cyan-mint sparkle dot at top-right (representing instant action / magic)
      const dxS = Math.abs(nx - 0.36);
      const dyS = Math.abs(ny + 0.34);
      const starDist = Math.pow(dxS, 0.65) + Math.pow(dyS, 0.65);
      if (starDist < 0.28) {
        r = 56;
        g = 239;
        b = 185;
      }

      // Small bottom-right accent cursor chevron
      const inCursor = pointInTriangle(
        nx,
        ny,
        0.16,
        0.14,
        0.54,
        0.30,
        0.30,
        0.54
      );
      if (inCursor) {
        r = 248;
        g = 250;
        b = 252;
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(r);
      rgba[idx + 1] = Math.round(g);
      rgba[idx + 2] = Math.round(b);
      rgba[idx + 3] = Math.round(tileAlpha * 255);
    }
  }

  return encodePNG(size, size, rgba);
}

for (const size of [16, 32, 48, 128]) {
  const png = renderIcon(size);
  fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), png);
}
console.log('Generated extension icons (16, 32, 48, 128).');

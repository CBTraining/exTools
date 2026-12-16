// Minimal pure-Node PNG icon generator:
// Crisp semi-transparent-feel dark obsidian rounded tile with a hairline border
// and a clean lime-green (#a3e635) -> teal (#2dd4bf) gradient emblem (no shadows)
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
  ihdr[8] = 8;
  ihdr[9] = 6;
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

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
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
  const aa = 1.35 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;

      const dTile = sdRoundedBox(nx, ny, 0.9, 0.9, 0.34);
      const tileAlpha = Math.max(0, Math.min(1, 0.5 - dTile / (aa * 2)));
      if (tileAlpha <= 0) continue;

      // Minimal deep black tile
      let r = 10;
      let g = 12;
      let b = 14;

      // Crisp hairline border tinted subtly with lime->teal gradient
      const tGrad = Math.max(0, Math.min(1, (nx + ny + 1.6) / 3.2));
      const gradR = 163 + (45 - 163) * tGrad;  // #a3e635 -> #2dd4bf
      const gradG = 230 + (212 - 230) * tGrad;
      const gradB = 53 + (191 - 53) * tGrad;

      const borderWidth = size <= 16 ? 0.08 : 0.045;
      const dBorder = Math.abs(dTile + borderWidth) - borderWidth * 0.7;
      const borderMask = Math.max(0, Math.min(1, 0.5 - dBorder / (aa * 2)));
      if (borderMask > 0) {
        const ba = borderMask * 0.45;
        r = r * (1 - ba) + gradR * ba;
        g = g * (1 - ba) + gradG * ba;
        b = b * (1 - ba) + gradB * ba;
      }

      // Minimal lime-green -> teal cursor / sparkle + play-frame glyph
      const inPlay = pointInTriangle(nx, ny, -0.34, -0.32, -0.34, 0.32, 0.28, 0.0);
      const dSparkV = sdSegment(nx, ny, 0.42, -0.46, 0.42, -0.22) - 0.055;
      const dSparkH = sdSegment(nx, ny, 0.30, -0.34, 0.54, -0.34) - 0.055;
      const sparkMask = Math.max(
        0,
        Math.min(1, 0.5 - Math.min(dSparkV, dSparkH) / (aa * 2))
      );

      if (inPlay) {
        r = gradR;
        g = gradG;
        b = gradB;
      }
      if (sparkMask > 0) {
        r = r * (1 - sparkMask) + gradR * sparkMask;
        g = g * (1 - sparkMask) + gradG * sparkMask;
        b = b * (1 - sparkMask) + gradB * sparkMask;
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
console.log('Generated minimal lime/teal icons (16, 32, 48, 128).');

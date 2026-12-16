// Ultra-minimal pure-Node PNG icon generator for exTools:
// Smooth rounded squircle filled with our lime (#a3e635) -> teal (#2dd4bf) -> purple (#a855f7)
// gradient and a clean, bold minimalist diagonal wrench centered inside (zero shadows).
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

function sdCapsule(px, py, ax, ay, bx, by, r) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
}

// Smooth union for clean organic neck join between wrench handle and head
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

// Signed distance to a clean diagonal open-end wrench (handle bottom-left -> jaws top-right)
function sdWrench(nx, ny, isSmall) {
  // Rotate 45 deg so +u points top-right (nx > 0, ny < 0) and v is perpendicular
  const invSqrt2 = 0.70710678;
  const u = (nx - ny) * invSqrt2;
  const v = (nx + ny) * invSqrt2;

  // Handle shaft along u from bottom-left to head neck (optically centered)
  const shaftRadius = isSmall ? 0.13 : 0.115;
  const dShaft = sdCapsule(u, v, -0.50, 0.0, 0.18, 0.0, shaftRadius);

  // Rounded wrench head at top-right
  const headRadius = isSmall ? 0.32 : 0.305;
  const dHead = Math.hypot(u - 0.285, v) - headRadius;

  // Blend shaft smoothly into head
  const dBody = smin(dShaft, dHead, 0.07);

  // Clean U-shaped jaw cutout opening toward +u (top-right)
  const jawHalfWidth = isSmall ? 0.115 : 0.105;
  const dCut = sdCapsule(u, v, 0.285, 0.0, 0.74, 0.0, jawHalfWidth);

  // Subtract jaw cutout from body
  return Math.max(dBody, -dCut);
}

function sampleGradient(t) {
  // 3-stop smooth gradient: #a3e635 (0.0) -> #2dd4bf (0.52) -> #a855f7 (1.0)
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0.52) {
    const u = clamped / 0.52;
    return [
      163 + (45 - 163) * u,
      230 + (212 - 230) * u,
      53 + (191 - 53) * u,
    ];
  }
  const u = (clamped - 0.52) / 0.48;
  return [
    45 + (168 - 45) * u,
    212 + (85 - 212) * u,
    191 + (247 - 191) * u,
  ];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1.4 / size;
  const isSmall = size <= 16;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;

      const dTile = sdRoundedBox(nx, ny, 0.9, 0.9, 0.42);
      const tileAlpha = Math.max(0, Math.min(1, 0.5 - dTile / (aa * 2)));
      if (tileAlpha <= 0) continue;

      const t = (nx * 0.62 + ny * 0.52 + 1.0) / 2.0;
      let [r, g, b] = sampleGradient(t);

      const dWrench = sdWrench(nx, ny, isSmall);
      const wrenchMask = Math.max(0, Math.min(1, 0.5 - dWrench / (aa * 2)));

      if (wrenchMask > 0) {
        r = r * (1 - wrenchMask) + 8 * wrenchMask;
        g = g * (1 - wrenchMask) + 10 * wrenchMask;
        b = b * (1 - wrenchMask) + 12 * wrenchMask;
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
console.log('Generated minimal exTools wrench icons (16, 32, 48, 128).');

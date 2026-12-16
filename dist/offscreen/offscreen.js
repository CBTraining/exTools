var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/gifenc/dist/gifenc.js
var require_gifenc = __commonJS({
  "node_modules/gifenc/dist/gifenc.js"(exports) {
    var __defProp2 = Object.defineProperty;
    var __markAsModule = (target) => __defProp2(target, "__esModule", { value: true });
    var __export = (target, all) => {
      for (var name in all)
        __defProp2(target, name, { get: all[name], enumerable: true });
    };
    __markAsModule(exports);
    __export(exports, {
      GIFEncoder: () => GIFEncoder3,
      applyPalette: () => applyPalette3,
      default: () => src_default,
      nearestColor: () => nearestColor,
      nearestColorIndex: () => nearestColorIndex,
      nearestColorIndexWithDistance: () => nearestColorIndexWithDistance,
      prequantize: () => prequantize,
      quantize: () => quantize3,
      snapColorsToPalette: () => snapColorsToPalette
    });
    var constants_default = {
      signature: "GIF",
      version: "89a",
      trailer: 59,
      extensionIntroducer: 33,
      applicationExtensionLabel: 255,
      graphicControlExtensionLabel: 249,
      imageSeparator: 44,
      signatureSize: 3,
      versionSize: 3,
      globalColorTableFlagMask: 128,
      colorResolutionMask: 112,
      sortFlagMask: 8,
      globalColorTableSizeMask: 7,
      applicationIdentifierSize: 8,
      applicationAuthCodeSize: 3,
      disposalMethodMask: 28,
      userInputFlagMask: 2,
      transparentColorFlagMask: 1,
      localColorTableFlagMask: 128,
      interlaceFlagMask: 64,
      idSortFlagMask: 32,
      localColorTableSizeMask: 7
    };
    function createStream(initialCapacity = 256) {
      let cursor = 0;
      let contents = new Uint8Array(initialCapacity);
      return {
        get buffer() {
          return contents.buffer;
        },
        reset() {
          cursor = 0;
        },
        bytesView() {
          return contents.subarray(0, cursor);
        },
        bytes() {
          return contents.slice(0, cursor);
        },
        writeByte(byte) {
          expand(cursor + 1);
          contents[cursor] = byte;
          cursor++;
        },
        writeBytes(data, offset = 0, byteLength = data.length) {
          expand(cursor + byteLength);
          for (let i = 0; i < byteLength; i++) {
            contents[cursor++] = data[i + offset];
          }
        },
        writeBytesView(data, offset = 0, byteLength = data.byteLength) {
          expand(cursor + byteLength);
          contents.set(data.subarray(offset, offset + byteLength), cursor);
          cursor += byteLength;
        }
      };
      function expand(newCapacity) {
        var prevCapacity = contents.length;
        if (prevCapacity >= newCapacity)
          return;
        var CAPACITY_DOUBLING_MAX = 1024 * 1024;
        newCapacity = Math.max(newCapacity, prevCapacity * (prevCapacity < CAPACITY_DOUBLING_MAX ? 2 : 1.125) >>> 0);
        if (prevCapacity != 0)
          newCapacity = Math.max(newCapacity, 256);
        const oldContents = contents;
        contents = new Uint8Array(newCapacity);
        if (cursor > 0)
          contents.set(oldContents.subarray(0, cursor), 0);
      }
    }
    var BITS = 12;
    var DEFAULT_HSIZE = 5003;
    var MASKS = [
      0,
      1,
      3,
      7,
      15,
      31,
      63,
      127,
      255,
      511,
      1023,
      2047,
      4095,
      8191,
      16383,
      32767,
      65535
    ];
    function lzwEncode(width, height, pixels, colorDepth, outStream = createStream(512), accum = new Uint8Array(256), htab = new Int32Array(DEFAULT_HSIZE), codetab = new Int32Array(DEFAULT_HSIZE)) {
      const hsize = htab.length;
      const initCodeSize = Math.max(2, colorDepth);
      accum.fill(0);
      codetab.fill(0);
      htab.fill(-1);
      let cur_accum = 0;
      let cur_bits = 0;
      const init_bits = initCodeSize + 1;
      const g_init_bits = init_bits;
      let clear_flg = false;
      let n_bits = g_init_bits;
      let maxcode = (1 << n_bits) - 1;
      const ClearCode = 1 << init_bits - 1;
      const EOFCode = ClearCode + 1;
      let free_ent = ClearCode + 2;
      let a_count = 0;
      let ent = pixels[0];
      let hshift = 0;
      for (let fcode = hsize; fcode < 65536; fcode *= 2) {
        ++hshift;
      }
      hshift = 8 - hshift;
      outStream.writeByte(initCodeSize);
      output(ClearCode);
      const length = pixels.length;
      for (let idx = 1; idx < length; idx++) {
        next_block: {
          const c = pixels[idx];
          const fcode = (c << BITS) + ent;
          let i = c << hshift ^ ent;
          if (htab[i] === fcode) {
            ent = codetab[i];
            break next_block;
          }
          const disp = i === 0 ? 1 : hsize - i;
          while (htab[i] >= 0) {
            i -= disp;
            if (i < 0)
              i += hsize;
            if (htab[i] === fcode) {
              ent = codetab[i];
              break next_block;
            }
          }
          output(ent);
          ent = c;
          if (free_ent < 1 << BITS) {
            codetab[i] = free_ent++;
            htab[i] = fcode;
          } else {
            htab.fill(-1);
            free_ent = ClearCode + 2;
            clear_flg = true;
            output(ClearCode);
          }
        }
      }
      output(ent);
      output(EOFCode);
      outStream.writeByte(0);
      return outStream.bytesView();
      function output(code) {
        cur_accum &= MASKS[cur_bits];
        if (cur_bits > 0)
          cur_accum |= code << cur_bits;
        else
          cur_accum = code;
        cur_bits += n_bits;
        while (cur_bits >= 8) {
          accum[a_count++] = cur_accum & 255;
          if (a_count >= 254) {
            outStream.writeByte(a_count);
            outStream.writeBytesView(accum, 0, a_count);
            a_count = 0;
          }
          cur_accum >>= 8;
          cur_bits -= 8;
        }
        if (free_ent > maxcode || clear_flg) {
          if (clear_flg) {
            n_bits = g_init_bits;
            maxcode = (1 << n_bits) - 1;
            clear_flg = false;
          } else {
            ++n_bits;
            maxcode = n_bits === BITS ? 1 << n_bits : (1 << n_bits) - 1;
          }
        }
        if (code == EOFCode) {
          while (cur_bits > 0) {
            accum[a_count++] = cur_accum & 255;
            if (a_count >= 254) {
              outStream.writeByte(a_count);
              outStream.writeBytesView(accum, 0, a_count);
              a_count = 0;
            }
            cur_accum >>= 8;
            cur_bits -= 8;
          }
          if (a_count > 0) {
            outStream.writeByte(a_count);
            outStream.writeBytesView(accum, 0, a_count);
            a_count = 0;
          }
        }
      }
    }
    var lzwEncode_default = lzwEncode;
    function rgb888_to_rgb565(r, g, b) {
      return r << 8 & 63488 | g << 2 & 992 | b >> 3;
    }
    function rgba8888_to_rgba4444(r, g, b, a) {
      return r >> 4 | g & 240 | (b & 240) << 4 | (a & 240) << 8;
    }
    function rgb888_to_rgb444(r, g, b) {
      return r >> 4 << 8 | g & 240 | b >> 4;
    }
    function clamp(value, min, max) {
      return value < min ? min : value > max ? max : value;
    }
    function sqr(value) {
      return value * value;
    }
    function find_nn(bins, idx, hasAlpha) {
      var nn = 0;
      var err = 1e100;
      const bin1 = bins[idx];
      const n1 = bin1.cnt;
      const wa = bin1.ac;
      const wr = bin1.rc;
      const wg = bin1.gc;
      const wb = bin1.bc;
      for (var i = bin1.fw; i != 0; i = bins[i].fw) {
        const bin = bins[i];
        const n2 = bin.cnt;
        const nerr2 = n1 * n2 / (n1 + n2);
        if (nerr2 >= err)
          continue;
        var nerr = 0;
        if (hasAlpha) {
          nerr += nerr2 * sqr(bin.ac - wa);
          if (nerr >= err)
            continue;
        }
        nerr += nerr2 * sqr(bin.rc - wr);
        if (nerr >= err)
          continue;
        nerr += nerr2 * sqr(bin.gc - wg);
        if (nerr >= err)
          continue;
        nerr += nerr2 * sqr(bin.bc - wb);
        if (nerr >= err)
          continue;
        err = nerr;
        nn = i;
      }
      bin1.err = err;
      bin1.nn = nn;
    }
    function create_bin() {
      return {
        ac: 0,
        rc: 0,
        gc: 0,
        bc: 0,
        cnt: 0,
        nn: 0,
        fw: 0,
        bk: 0,
        tm: 0,
        mtm: 0,
        err: 0
      };
    }
    function create_bin_list(data, format) {
      const bincount = format === "rgb444" ? 4096 : 65536;
      const bins = new Array(bincount);
      const size = data.length;
      if (format === "rgba4444") {
        for (let i = 0; i < size; ++i) {
          const color = data[i];
          const a = color >> 24 & 255;
          const b = color >> 16 & 255;
          const g = color >> 8 & 255;
          const r = color & 255;
          const index = rgba8888_to_rgba4444(r, g, b, a);
          let bin = index in bins ? bins[index] : bins[index] = create_bin();
          bin.rc += r;
          bin.gc += g;
          bin.bc += b;
          bin.ac += a;
          bin.cnt++;
        }
      } else if (format === "rgb444") {
        for (let i = 0; i < size; ++i) {
          const color = data[i];
          const b = color >> 16 & 255;
          const g = color >> 8 & 255;
          const r = color & 255;
          const index = rgb888_to_rgb444(r, g, b);
          let bin = index in bins ? bins[index] : bins[index] = create_bin();
          bin.rc += r;
          bin.gc += g;
          bin.bc += b;
          bin.cnt++;
        }
      } else {
        for (let i = 0; i < size; ++i) {
          const color = data[i];
          const b = color >> 16 & 255;
          const g = color >> 8 & 255;
          const r = color & 255;
          const index = rgb888_to_rgb565(r, g, b);
          let bin = index in bins ? bins[index] : bins[index] = create_bin();
          bin.rc += r;
          bin.gc += g;
          bin.bc += b;
          bin.cnt++;
        }
      }
      return bins;
    }
    function quantize3(rgba, maxColors, opts = {}) {
      const {
        format = "rgb565",
        clearAlpha = true,
        clearAlphaColor = 0,
        clearAlphaThreshold = 0,
        oneBitAlpha = false
      } = opts;
      if (!rgba || !rgba.buffer) {
        throw new Error("quantize() expected RGBA Uint8Array data");
      }
      if (!(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) {
        throw new Error("quantize() expected RGBA Uint8Array data");
      }
      const data = new Uint32Array(rgba.buffer);
      let useSqrt = opts.useSqrt !== false;
      const hasAlpha = format === "rgba4444";
      const bins = create_bin_list(data, format);
      const bincount = bins.length;
      const bincountMinusOne = bincount - 1;
      const heap = new Uint32Array(bincount + 1);
      var maxbins = 0;
      for (var i = 0; i < bincount; ++i) {
        const bin = bins[i];
        if (bin != null) {
          var d = 1 / bin.cnt;
          if (hasAlpha)
            bin.ac *= d;
          bin.rc *= d;
          bin.gc *= d;
          bin.bc *= d;
          bins[maxbins++] = bin;
        }
      }
      if (sqr(maxColors) / maxbins < 0.022) {
        useSqrt = false;
      }
      var i = 0;
      for (; i < maxbins - 1; ++i) {
        bins[i].fw = i + 1;
        bins[i + 1].bk = i;
        if (useSqrt)
          bins[i].cnt = Math.sqrt(bins[i].cnt);
      }
      if (useSqrt)
        bins[i].cnt = Math.sqrt(bins[i].cnt);
      var h, l, l2;
      for (i = 0; i < maxbins; ++i) {
        find_nn(bins, i, false);
        var err = bins[i].err;
        for (l = ++heap[0]; l > 1; l = l2) {
          l2 = l >> 1;
          if (bins[h = heap[l2]].err <= err)
            break;
          heap[l] = h;
        }
        heap[l] = i;
      }
      var extbins = maxbins - maxColors;
      for (i = 0; i < extbins; ) {
        var tb;
        for (; ; ) {
          var b1 = heap[1];
          tb = bins[b1];
          if (tb.tm >= tb.mtm && bins[tb.nn].mtm <= tb.tm)
            break;
          if (tb.mtm == bincountMinusOne)
            b1 = heap[1] = heap[heap[0]--];
          else {
            find_nn(bins, b1, false);
            tb.tm = i;
          }
          var err = bins[b1].err;
          for (l = 1; (l2 = l + l) <= heap[0]; l = l2) {
            if (l2 < heap[0] && bins[heap[l2]].err > bins[heap[l2 + 1]].err)
              l2++;
            if (err <= bins[h = heap[l2]].err)
              break;
            heap[l] = h;
          }
          heap[l] = b1;
        }
        var nb = bins[tb.nn];
        var n1 = tb.cnt;
        var n2 = nb.cnt;
        var d = 1 / (n1 + n2);
        if (hasAlpha)
          tb.ac = d * (n1 * tb.ac + n2 * nb.ac);
        tb.rc = d * (n1 * tb.rc + n2 * nb.rc);
        tb.gc = d * (n1 * tb.gc + n2 * nb.gc);
        tb.bc = d * (n1 * tb.bc + n2 * nb.bc);
        tb.cnt += nb.cnt;
        tb.mtm = ++i;
        bins[nb.bk].fw = nb.fw;
        bins[nb.fw].bk = nb.bk;
        nb.mtm = bincountMinusOne;
      }
      let palette = [];
      var k = 0;
      for (i = 0; ; ++k) {
        let r = clamp(Math.round(bins[i].rc), 0, 255);
        let g = clamp(Math.round(bins[i].gc), 0, 255);
        let b = clamp(Math.round(bins[i].bc), 0, 255);
        let a = 255;
        if (hasAlpha) {
          a = clamp(Math.round(bins[i].ac), 0, 255);
          if (oneBitAlpha) {
            const threshold = typeof oneBitAlpha === "number" ? oneBitAlpha : 127;
            a = a <= threshold ? 0 : 255;
          }
          if (clearAlpha && a <= clearAlphaThreshold) {
            r = g = b = clearAlphaColor;
            a = 0;
          }
        }
        const color = hasAlpha ? [r, g, b, a] : [r, g, b];
        const exists = existsInPalette(palette, color);
        if (!exists)
          palette.push(color);
        if ((i = bins[i].fw) == 0)
          break;
      }
      return palette;
    }
    function existsInPalette(palette, color) {
      for (let i = 0; i < palette.length; i++) {
        const p = palette[i];
        let matchesRGB = p[0] === color[0] && p[1] === color[1] && p[2] === color[2];
        let matchesAlpha = p.length >= 4 && color.length >= 4 ? p[3] === color[3] : true;
        if (matchesRGB && matchesAlpha)
          return true;
      }
      return false;
    }
    function euclideanDistanceSquared(a, b) {
      var sum = 0;
      var n;
      for (n = 0; n < a.length; n++) {
        const dx = a[n] - b[n];
        sum += dx * dx;
      }
      return sum;
    }
    function roundStep(byte, step) {
      return step > 1 ? Math.round(byte / step) * step : byte;
    }
    function prequantize(rgba, { roundRGB = 5, roundAlpha = 10, oneBitAlpha = null } = {}) {
      const data = new Uint32Array(rgba.buffer);
      for (let i = 0; i < data.length; i++) {
        const color = data[i];
        let a = color >> 24 & 255;
        let b = color >> 16 & 255;
        let g = color >> 8 & 255;
        let r = color & 255;
        a = roundStep(a, roundAlpha);
        if (oneBitAlpha) {
          const threshold = typeof oneBitAlpha === "number" ? oneBitAlpha : 127;
          a = a <= threshold ? 0 : 255;
        }
        r = roundStep(r, roundRGB);
        g = roundStep(g, roundRGB);
        b = roundStep(b, roundRGB);
        data[i] = a << 24 | b << 16 | g << 8 | r << 0;
      }
    }
    function applyPalette3(rgba, palette, format = "rgb565") {
      if (!rgba || !rgba.buffer) {
        throw new Error("quantize() expected RGBA Uint8Array data");
      }
      if (!(rgba instanceof Uint8Array) && !(rgba instanceof Uint8ClampedArray)) {
        throw new Error("quantize() expected RGBA Uint8Array data");
      }
      if (palette.length > 256) {
        throw new Error("applyPalette() only works with 256 colors or less");
      }
      const data = new Uint32Array(rgba.buffer);
      const length = data.length;
      const bincount = format === "rgb444" ? 4096 : 65536;
      const index = new Uint8Array(length);
      const cache = new Array(bincount);
      const hasAlpha = format === "rgba4444";
      if (format === "rgba4444") {
        for (let i = 0; i < length; i++) {
          const color = data[i];
          const a = color >> 24 & 255;
          const b = color >> 16 & 255;
          const g = color >> 8 & 255;
          const r = color & 255;
          const key = rgba8888_to_rgba4444(r, g, b, a);
          const idx = key in cache ? cache[key] : cache[key] = nearestColorIndexRGBA(r, g, b, a, palette);
          index[i] = idx;
        }
      } else {
        const rgb888_to_key = format === "rgb444" ? rgb888_to_rgb444 : rgb888_to_rgb565;
        for (let i = 0; i < length; i++) {
          const color = data[i];
          const b = color >> 16 & 255;
          const g = color >> 8 & 255;
          const r = color & 255;
          const key = rgb888_to_key(r, g, b);
          const idx = key in cache ? cache[key] : cache[key] = nearestColorIndexRGB(r, g, b, palette);
          index[i] = idx;
        }
      }
      return index;
    }
    function nearestColorIndexRGBA(r, g, b, a, palette) {
      let k = 0;
      let mindist = 1e100;
      for (let i = 0; i < palette.length; i++) {
        const px2 = palette[i];
        const a2 = px2[3];
        let curdist = sqr2(a2 - a);
        if (curdist > mindist)
          continue;
        const r2 = px2[0];
        curdist += sqr2(r2 - r);
        if (curdist > mindist)
          continue;
        const g2 = px2[1];
        curdist += sqr2(g2 - g);
        if (curdist > mindist)
          continue;
        const b2 = px2[2];
        curdist += sqr2(b2 - b);
        if (curdist > mindist)
          continue;
        mindist = curdist;
        k = i;
      }
      return k;
    }
    function nearestColorIndexRGB(r, g, b, palette) {
      let k = 0;
      let mindist = 1e100;
      for (let i = 0; i < palette.length; i++) {
        const px2 = palette[i];
        const r2 = px2[0];
        let curdist = sqr2(r2 - r);
        if (curdist > mindist)
          continue;
        const g2 = px2[1];
        curdist += sqr2(g2 - g);
        if (curdist > mindist)
          continue;
        const b2 = px2[2];
        curdist += sqr2(b2 - b);
        if (curdist > mindist)
          continue;
        mindist = curdist;
        k = i;
      }
      return k;
    }
    function snapColorsToPalette(palette, knownColors, threshold = 5) {
      if (!palette.length || !knownColors.length)
        return;
      const paletteRGB = palette.map((p) => p.slice(0, 3));
      const thresholdSq = threshold * threshold;
      const dim = palette[0].length;
      for (let i = 0; i < knownColors.length; i++) {
        let color = knownColors[i];
        if (color.length < dim) {
          color = [color[0], color[1], color[2], 255];
        } else if (color.length > dim) {
          color = color.slice(0, 3);
        } else {
          color = color.slice();
        }
        const r = nearestColorIndexWithDistance(paletteRGB, color.slice(0, 3), euclideanDistanceSquared);
        const idx = r[0];
        const distanceSq = r[1];
        if (distanceSq > 0 && distanceSq <= thresholdSq) {
          palette[idx] = color;
        }
      }
    }
    function sqr2(a) {
      return a * a;
    }
    function nearestColorIndex(colors, pixel, distanceFn = euclideanDistanceSquared) {
      let minDist = Infinity;
      let minDistIndex = -1;
      for (let j = 0; j < colors.length; j++) {
        const paletteColor = colors[j];
        const dist = distanceFn(pixel, paletteColor);
        if (dist < minDist) {
          minDist = dist;
          minDistIndex = j;
        }
      }
      return minDistIndex;
    }
    function nearestColorIndexWithDistance(colors, pixel, distanceFn = euclideanDistanceSquared) {
      let minDist = Infinity;
      let minDistIndex = -1;
      for (let j = 0; j < colors.length; j++) {
        const paletteColor = colors[j];
        const dist = distanceFn(pixel, paletteColor);
        if (dist < minDist) {
          minDist = dist;
          minDistIndex = j;
        }
      }
      return [minDistIndex, minDist];
    }
    function nearestColor(colors, pixel, distanceFn = euclideanDistanceSquared) {
      return colors[nearestColorIndex(colors, pixel, distanceFn)];
    }
    function GIFEncoder3(opt = {}) {
      const { initialCapacity = 4096, auto = true } = opt;
      const stream = createStream(initialCapacity);
      const HSIZE = 5003;
      const accum = new Uint8Array(256);
      const htab = new Int32Array(HSIZE);
      const codetab = new Int32Array(HSIZE);
      let hasInit = false;
      return {
        reset() {
          stream.reset();
          hasInit = false;
        },
        finish() {
          stream.writeByte(constants_default.trailer);
        },
        bytes() {
          return stream.bytes();
        },
        bytesView() {
          return stream.bytesView();
        },
        get buffer() {
          return stream.buffer;
        },
        get stream() {
          return stream;
        },
        writeHeader,
        writeFrame(index, width, height, opts = {}) {
          const {
            transparent = false,
            transparentIndex = 0,
            delay = 0,
            palette = null,
            repeat = 0,
            colorDepth = 8,
            dispose = -1
          } = opts;
          let first = false;
          if (auto) {
            if (!hasInit) {
              first = true;
              writeHeader();
              hasInit = true;
            }
          } else {
            first = Boolean(opts.first);
          }
          width = Math.max(0, Math.floor(width));
          height = Math.max(0, Math.floor(height));
          if (first) {
            if (!palette) {
              throw new Error("First frame must include a { palette } option");
            }
            encodeLogicalScreenDescriptor(stream, width, height, palette, colorDepth);
            encodeColorTable(stream, palette);
            if (repeat >= 0) {
              encodeNetscapeExt(stream, repeat);
            }
          }
          const delayTime = Math.round(delay / 10);
          encodeGraphicControlExt(stream, dispose, delayTime, transparent, transparentIndex);
          const useLocalColorTable = Boolean(palette) && !first;
          encodeImageDescriptor(stream, width, height, useLocalColorTable ? palette : null);
          if (useLocalColorTable)
            encodeColorTable(stream, palette);
          encodePixels(stream, index, width, height, colorDepth, accum, htab, codetab);
        }
      };
      function writeHeader() {
        writeUTFBytes(stream, "GIF89a");
      }
    }
    function encodeGraphicControlExt(stream, dispose, delay, transparent, transparentIndex) {
      stream.writeByte(33);
      stream.writeByte(249);
      stream.writeByte(4);
      if (transparentIndex < 0) {
        transparentIndex = 0;
        transparent = false;
      }
      var transp, disp;
      if (!transparent) {
        transp = 0;
        disp = 0;
      } else {
        transp = 1;
        disp = 2;
      }
      if (dispose >= 0) {
        disp = dispose & 7;
      }
      disp <<= 2;
      const userInput = 0;
      stream.writeByte(0 | disp | userInput | transp);
      writeUInt16(stream, delay);
      stream.writeByte(transparentIndex || 0);
      stream.writeByte(0);
    }
    function encodeLogicalScreenDescriptor(stream, width, height, palette, colorDepth = 8) {
      const globalColorTableFlag = 1;
      const sortFlag = 0;
      const globalColorTableSize = colorTableSize(palette.length) - 1;
      const fields = globalColorTableFlag << 7 | colorDepth - 1 << 4 | sortFlag << 3 | globalColorTableSize;
      const backgroundColorIndex = 0;
      const pixelAspectRatio = 0;
      writeUInt16(stream, width);
      writeUInt16(stream, height);
      stream.writeBytes([fields, backgroundColorIndex, pixelAspectRatio]);
    }
    function encodeNetscapeExt(stream, repeat) {
      stream.writeByte(33);
      stream.writeByte(255);
      stream.writeByte(11);
      writeUTFBytes(stream, "NETSCAPE2.0");
      stream.writeByte(3);
      stream.writeByte(1);
      writeUInt16(stream, repeat);
      stream.writeByte(0);
    }
    function encodeColorTable(stream, palette) {
      const colorTableLength = 1 << colorTableSize(palette.length);
      for (let i = 0; i < colorTableLength; i++) {
        let color = [0, 0, 0];
        if (i < palette.length) {
          color = palette[i];
        }
        stream.writeByte(color[0]);
        stream.writeByte(color[1]);
        stream.writeByte(color[2]);
      }
    }
    function encodeImageDescriptor(stream, width, height, localPalette) {
      stream.writeByte(44);
      writeUInt16(stream, 0);
      writeUInt16(stream, 0);
      writeUInt16(stream, width);
      writeUInt16(stream, height);
      if (localPalette) {
        const interlace = 0;
        const sorted = 0;
        const palSize = colorTableSize(localPalette.length) - 1;
        stream.writeByte(128 | interlace | sorted | 0 | palSize);
      } else {
        stream.writeByte(0);
      }
    }
    function encodePixels(stream, index, width, height, colorDepth = 8, accum, htab, codetab) {
      lzwEncode_default(width, height, index, colorDepth, stream, accum, htab, codetab);
    }
    function writeUInt16(stream, short) {
      stream.writeByte(short & 255);
      stream.writeByte(short >> 8 & 255);
    }
    function writeUTFBytes(stream, text) {
      for (var i = 0; i < text.length; i++) {
        stream.writeByte(text.charCodeAt(i));
      }
    }
    function colorTableSize(length) {
      return Math.max(Math.ceil(Math.log2(length)), 1);
    }
    var src_default = GIFEncoder3;
  }
});

// src/shared/security.ts
var MAX_FETCH_VIDEO_BYTES = 300 * 1024 * 1024;
var MAX_FETCH_IMAGE_BYTES = 50 * 1024 * 1024;
var MAX_INPAGE_BASE64_CHARS = 70 * 1024 * 1024;
var MODAL_TOKEN_TTL_MS = 10 * 60 * 1e3;
var SHELF_TOKEN_TTL_MS = 60 * 1e3;
function isBackgroundSender(sender, runtimeId, extensionOriginPrefix) {
  if (sender.id !== runtimeId || sender.tab !== void 0) return false;
  return sender.url === void 0 || sender.url.startsWith(extensionOriginPrefix);
}
function isSafeHttpVideoUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
var isSafeHttpUrl = isSafeHttpVideoUrl;
function isExtensionOwnedBlobUrl(url, extensionOrigin) {
  if (typeof url !== "string") return false;
  const expectedPrefix = `blob:${extensionOrigin}/`;
  return url.startsWith(expectedPrefix);
}
function isAllowedVideoContentType(contentTypeHeader) {
  if (!contentTypeHeader) return true;
  const mime = contentTypeHeader.split(";")[0].trim().toLowerCase();
  if (!mime) return true;
  if (mime.startsWith("video/")) return true;
  if (mime === "application/octet-stream" || mime === "binary/octet-stream" || mime === "application/mp4" || mime === "application/ogg") {
    return true;
  }
  return false;
}
function isAllowedImageContentType(contentTypeHeader) {
  if (!contentTypeHeader) return true;
  const mime = contentTypeHeader.split(";")[0].trim().toLowerCase();
  if (!mime) return true;
  if (mime.startsWith("image/")) return true;
  if (mime === "application/octet-stream" || mime === "binary/octet-stream") {
    return true;
  }
  return false;
}

// src/shared/storage.ts
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 b";
  if (bytes < 1024) return `${Math.round(bytes)} b`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} kb`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} mb`;
}

// src/offscreen/gif-encoder.ts
var import_gifenc = __toESM(require_gifenc(), 1);
var BAYER_4X4 = [
  0 / 16 - 0.5,
  8 / 16 - 0.5,
  2 / 16 - 0.5,
  10 / 16 - 0.5,
  12 / 16 - 0.5,
  4 / 16 - 0.5,
  14 / 16 - 0.5,
  6 / 16 - 0.5,
  3 / 16 - 0.5,
  11 / 16 - 0.5,
  1 / 16 - 0.5,
  9 / 16 - 0.5,
  15 / 16 - 0.5,
  7 / 16 - 0.5,
  13 / 16 - 0.5,
  5 / 16 - 0.5
];
function applyOrderedDither(rgba, width, height, strength = 14) {
  const out = new Uint8Array(rgba.length);
  for (let y = 0; y < height; y++) {
    const rowOffset = (y & 3) * 4;
    const yBase = y * width;
    for (let x = 0; x < width; x++) {
      const bias = BAYER_4X4[rowOffset + (x & 3)] * strength;
      const idx = (yBase + x) * 4;
      out[idx] = clampByte(rgba[idx] + bias);
      out[idx + 1] = clampByte(rgba[idx + 1] + bias);
      out[idx + 2] = clampByte(rgba[idx + 2] + bias);
      out[idx + 3] = 255;
    }
  }
  return out;
}
function clampByte(v) {
  if (v < 0) return 0;
  if (v > 255) return 255;
  return v | 0;
}
var JobCancelledError = class extends Error {
  constructor() {
    super("Conversion cancelled");
    this.name = "JobCancelledError";
  }
};

// src/offscreen/image-converter.ts
var MAX_IMAGE_DIMENSION = 4096;
var PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
function parsePngDimensions(bytes) {
  if (bytes.byteLength < 24) return null;
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return null;
  }
  if (bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width < 1 || height < 1) return null;
  return { width, height };
}
function clampImageDimensions(width, height, maxDim = MAX_IMAGE_DIMENSION) {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (safeW <= maxDim && safeH <= maxDim) {
    return { width: safeW, height: safeH, scaled: false };
  }
  const scale = maxDim / Math.max(safeW, safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
    scaled: true
  };
}
function bytesToBase64(bytes) {
  const chunkSize = 32768;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(
      String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunkSize)))
    );
  }
  return btoa(parts.join(""));
}
function computeFastFingerprint(bytes) {
  let h1 = 2166136261 ^ bytes.length;
  let h2 = 16777619 ^ bytes.length;
  const step = Math.max(1, Math.floor(bytes.length / 2048));
  for (let i = 0; i < bytes.length; i += step) {
    const b = bytes[i];
    h1 = Math.imul(h1 ^ b, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ b + (i & 255), 2246822507) >>> 0;
  }
  return `${bytes.length.toString(36)}_${h1.toString(36)}_${h2.toString(36)}`;
}
async function decodeToCanvas(blob) {
  if (typeof createImageBitmap === "function" && blob.type !== "image/svg+xml") {
    try {
      const bitmap = await createImageBitmap(blob);
      try {
        const { width, height } = clampImageDimensions(bitmap.width, bitmap.height);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("2d canvas unavailable");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(bitmap, 0, 0, width, height);
        return { canvas, width, height };
      } finally {
        bitmap.close();
      }
    } catch {
    }
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Could not decode image data"));
      img.src = objectUrl;
    });
    const rawW = img.naturalWidth || img.width || 512;
    const rawH = img.naturalHeight || img.height || 512;
    const { width, height } = clampImageDimensions(rawW, rawH);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d canvas unavailable");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);
    return { canvas, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
async function convertImageBlobToPng(blob) {
  if (blob.size === 0) {
    throw new Error("Image data was empty");
  }
  if (blob.size > MAX_FETCH_IMAGE_BYTES) {
    throw new Error(
      `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
    );
  }
  if (blob.type === "image/png" || blob.type === "") {
    const rawBytes = new Uint8Array(await blob.arrayBuffer());
    const dims = parsePngDimensions(rawBytes);
    if (dims && dims.width <= MAX_IMAGE_DIMENSION && dims.height <= MAX_IMAGE_DIMENSION) {
      return {
        pngBase64: bytesToBase64(rawBytes),
        width: dims.width,
        height: dims.height,
        bytes: rawBytes.byteLength,
        fingerprint: computeFastFingerprint(rawBytes)
      };
    }
  }
  const { canvas, width, height } = await decodeToCanvas(blob);
  const pngBlob = await new Promise((resolve, reject) => {
    canvas.toBlob((out) => {
      if (out) resolve(out);
      else reject(new Error("Failed to encode png"));
    }, "image/png");
  });
  canvas.width = 0;
  canvas.height = 0;
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  return {
    pngBase64: bytesToBase64(pngBytes),
    width,
    height,
    bytes: pngBytes.byteLength,
    fingerprint: computeFastFingerprint(pngBytes)
  };
}
async function fetchImageBlob(imageUrl, includeCredentials) {
  if (!isSafeHttpUrl(imageUrl)) {
    throw new Error("Unsupported image url protocol");
  }
  const resp = await fetch(imageUrl, {
    credentials: includeCredentials ? "include" : "omit",
    redirect: "follow"
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while fetching image`);
  }
  const contentType = resp.headers.get("content-type");
  if (!isAllowedImageContentType(contentType)) {
    throw new Error(`Refused non-image content type (${contentType})`);
  }
  const lenHeader = resp.headers.get("content-length");
  if (lenHeader) {
    const declared = Number(lenHeader);
    if (Number.isFinite(declared) && declared > MAX_FETCH_IMAGE_BYTES) {
      throw new Error(
        `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
      );
    }
  }
  if (!resp.body) {
    const blob = await resp.blob();
    if (blob.size > MAX_FETCH_IMAGE_BYTES) {
      throw new Error(
        `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
      );
    }
    return blob;
  }
  const reader = resp.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_FETCH_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error(
          `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
        );
      }
      chunks.push(new Uint8Array(value));
    }
  }
  const mime = contentType && contentType.toLowerCase().startsWith("image/") ? contentType.split(";")[0].trim() : "image/png";
  return new Blob(chunks, { type: mime });
}
function encodeCanvasBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (out) => {
        if (out) resolve(out);
        else reject(new Error(`Failed to encode ${mimeType}`));
      },
      mimeType,
      quality
    );
  });
}
function canvasHasTransparency(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const { width, height } = canvas;
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    const totalPixels = width * height;
    const pixelStep = Math.max(1, Math.floor(totalPixels / 32768));
    for (let p = 0; p < totalPixels; p += pixelStep) {
      if (data[p * 4 + 3] < 252) return true;
    }
  } catch {
    return false;
  }
  return false;
}
function drawScaledCanvas(source, targetW, targetH, matteWhite) {
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(targetW));
  out.height = Math.max(1, Math.round(targetH));
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  if (matteWhite) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out;
}
async function convertImageBlobToFormat(blob, format = "png", jpgQuality = 0.92) {
  if (format === "png") {
    const png = await convertImageBlobToPng(blob);
    return { ...png, mimeType: "image/png", ext: "png", originalBytes: blob.size };
  }
  if (blob.size === 0) {
    throw new Error("Image data was empty");
  }
  if (blob.size > MAX_FETCH_IMAGE_BYTES) {
    throw new Error(
      `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
    );
  }
  const { canvas, width, height } = await decodeToCanvas(blob);
  const matted = drawScaledCanvas(canvas, width, height, true);
  canvas.width = 0;
  canvas.height = 0;
  try {
    const jpgBlob = await encodeCanvasBlob(matted, "image/jpeg", jpgQuality);
    const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
    return {
      pngBase64: bytesToBase64(jpgBytes),
      mimeType: "image/jpeg",
      ext: "jpg",
      width,
      height,
      bytes: jpgBytes.byteLength,
      originalBytes: blob.size,
      fingerprint: computeFastFingerprint(jpgBytes)
    };
  } finally {
    matted.width = 0;
    matted.height = 0;
  }
}
async function compressImageUnderCap(blob, maxBytes) {
  if (blob.size === 0) {
    throw new Error("Image data was empty");
  }
  if (blob.size > MAX_FETCH_IMAGE_BYTES) {
    throw new Error(
      `Image exceeds maximum size (${formatBytes(MAX_FETCH_IMAGE_BYTES)})`
    );
  }
  const budget = Math.max(16 * 1024, Math.min(MAX_FETCH_IMAGE_BYTES, Math.round(maxBytes)));
  const { canvas: srcCanvas, width: origW, height: origH } = await decodeToCanvas(blob);
  try {
    const hasAlpha = canvasHasTransparency(srcCanvas);
    const targetMime = hasAlpha ? "image/webp" : "image/jpeg";
    const targetExt = hasAlpha ? "webp" : "jpg";
    const scaleSteps = [1, 0.85, 0.7, 0.55, 0.42, 0.3];
    const qualitySteps = [0.9, 0.82, 0.72, 0.6, 0.48, 0.36];
    let bestBytes = null;
    let bestW = origW;
    let bestH = origH;
    for (const scale of scaleSteps) {
      const w = Math.max(64, Math.round(origW * scale));
      const h = Math.max(64, Math.round(origH * scale));
      const work = drawScaledCanvas(srcCanvas, w, h, !hasAlpha);
      try {
        for (const q of qualitySteps) {
          const encoded = await encodeCanvasBlob(work, targetMime, q);
          const bytes = new Uint8Array(await encoded.arrayBuffer());
          bestBytes = bytes;
          bestW = w;
          bestH = h;
          if (bytes.byteLength <= budget) {
            return {
              pngBase64: bytesToBase64(bytes),
              mimeType: targetMime,
              ext: targetExt,
              width: w,
              height: h,
              bytes: bytes.byteLength,
              originalBytes: blob.size,
              fingerprint: computeFastFingerprint(bytes)
            };
          }
        }
      } finally {
        work.width = 0;
        work.height = 0;
      }
    }
    if (!bestBytes) {
      throw new Error("Failed to compress image");
    }
    return {
      pngBase64: bytesToBase64(bestBytes),
      mimeType: targetMime,
      ext: targetExt,
      width: bestW,
      height: bestH,
      bytes: bestBytes.byteLength,
      originalBytes: blob.size,
      fingerprint: computeFastFingerprint(bestBytes)
    };
  } finally {
    srcCanvas.width = 0;
    srcCanvas.height = 0;
  }
}
async function captureVideoFrameBlobToPng(videoBlob, timeSec) {
  const objectUrl = URL.createObjectURL(videoBlob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = objectUrl;
  try {
    await new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("Timed out loading video frame")), 15e3);
      const done = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.addEventListener("loadeddata", done, { once: true });
      video.addEventListener(
        "error",
        () => {
          window.clearTimeout(timer);
          reject(new Error("Could not decode video frame"));
        },
        { once: true }
      );
    });
    const safeDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const clampedTime = safeDur > 0 ? Math.max(0, Math.min(Math.max(0, safeDur - 0.02), timeSec)) : 0;
    if (Math.abs(video.currentTime - clampedTime) > 0.02) {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(seekTimer);
          video.removeEventListener("seeked", done);
          resolve();
        };
        const seekTimer = window.setTimeout(done, 4e3);
        video.addEventListener("seeked", done, { once: true });
        video.currentTime = clampedTime;
      });
    }
    const rawW = video.videoWidth || 640;
    const rawH = video.videoHeight || 360;
    const { width, height } = clampImageDimensions(rawW, rawH);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d canvas unavailable");
    ctx.drawImage(video, 0, 0, width, height);
    const pngBlob = await encodeCanvasBlob(canvas, "image/png");
    canvas.width = 0;
    canvas.height = 0;
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    return {
      pngBase64: bytesToBase64(pngBytes),
      width,
      height,
      bytes: pngBytes.byteLength,
      fingerprint: computeFastFingerprint(pngBytes)
    };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
async function readClipboardImageAsPng() {
  const pasteTarget = document.createElement("div");
  pasteTarget.contentEditable = "true";
  pasteTarget.style.position = "fixed";
  pasteTarget.style.opacity = "0";
  pasteTarget.style.pointerEvents = "none";
  document.body.appendChild(pasteTarget);
  let capturedFile = null;
  const onPaste = (event) => {
    const items = event.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file && file.size > 0) {
          capturedFile = file;
          break;
        }
      }
    }
    event.preventDefault();
  };
  document.addEventListener("paste", onPaste, true);
  try {
    pasteTarget.focus();
    document.execCommand("paste");
  } finally {
    document.removeEventListener("paste", onPaste, true);
    pasteTarget.remove();
  }
  if (!capturedFile) {
    return null;
  }
  return await convertImageBlobToPng(capturedFile);
}

// src/offscreen/video-converter.ts
var import_gifenc3 = __toESM(require_gifenc(), 1);

// src/offscreen/frame-diff.ts
var import_gifenc2 = __toESM(require_gifenc(), 1);
function computeFrameDelta(currRgba, refRgba, tolerance = 9) {
  const pixelCount = currRgba.length >>> 2;
  const changedMask = new Uint8Array(pixelCount);
  let changedCount = 0;
  for (let p = 0; p < pixelCount; p++) {
    const idx = p << 2;
    const dr = currRgba[idx] - refRgba[idx];
    const dg = currRgba[idx + 1] - refRgba[idx + 1];
    const db = currRgba[idx + 2] - refRgba[idx + 2];
    const diff = (dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg) + (db < 0 ? -db : db);
    if (diff > tolerance) {
      changedMask[p] = 1;
      refRgba[idx] = currRgba[idx];
      refRgba[idx + 1] = currRgba[idx + 1];
      refRgba[idx + 2] = currRgba[idx + 2];
      refRgba[idx + 3] = 255;
      changedCount++;
    }
  }
  return {
    changedMask,
    changedCount,
    isIdentical: changedCount === 0
  };
}
function buildQuantizeSample(rgba, changedMask) {
  const pixelCount = rgba.length >>> 2;
  if (!changedMask) {
    const stride2 = pixelCount > 24e4 ? 3 : pixelCount > 12e4 ? 2 : 1;
    if (stride2 === 1) return rgba;
    const sampleCount = Math.ceil(pixelCount / stride2);
    const sample2 = new Uint8Array(sampleCount * 4);
    let outIdx2 = 0;
    for (let p = 0; p < pixelCount; p += stride2) {
      const inIdx = p << 2;
      sample2[outIdx2++] = rgba[inIdx];
      sample2[outIdx2++] = rgba[inIdx + 1];
      sample2[outIdx2++] = rgba[inIdx + 2];
      sample2[outIdx2++] = 255;
    }
    return sample2;
  }
  let changed = 0;
  for (let p = 0; p < pixelCount; p++) {
    if (changedMask[p]) changed++;
  }
  if (changed === 0) return rgba.subarray(0, 4);
  const stride = changed > 24e4 ? 3 : changed > 12e4 ? 2 : 1;
  const maxSample = Math.ceil(changed / stride);
  const sample = new Uint8Array(maxSample * 4);
  let seen = 0;
  let outIdx = 0;
  for (let p = 0; p < pixelCount; p++) {
    if (!changedMask[p]) continue;
    if (stride === 1 || seen % stride === 0) {
      const inIdx = p << 2;
      sample[outIdx++] = rgba[inIdx];
      sample[outIdx++] = rgba[inIdx + 1];
      sample[outIdx++] = rgba[inIdx + 2];
      sample[outIdx++] = 255;
    }
    seen++;
  }
  return outIdx === sample.length ? sample : sample.subarray(0, outIdx);
}
function quantizeAndIndexFrame(rgba, width, height, maxColors, applyCpuDither, changedMask) {
  const clampedColors = Math.max(16, Math.min(256, maxColors));
  const ditherStrength = clampedColors >= 128 ? 10 : 16;
  const workingRgba = applyCpuDither ? applyOrderedDither(rgba, width, height, ditherStrength) : rgba;
  if (!changedMask) {
    const sample2 = buildQuantizeSample(workingRgba, null);
    const palette2 = (0, import_gifenc2.quantize)(sample2, clampedColors, { format: "rgb565" });
    const indexed2 = (0, import_gifenc2.applyPalette)(workingRgba, palette2, "rgb565");
    return {
      indexed: indexed2,
      palette: palette2,
      transparent: false,
      transparentIndex: 0
    };
  }
  const opaqueLimit = Math.max(15, Math.min(255, clampedColors - 1));
  const sample = buildQuantizeSample(workingRgba, changedMask);
  const basePalette = (0, import_gifenc2.quantize)(sample, opaqueLimit, { format: "rgb565" });
  const transparentIndex = basePalette.length;
  const palette = [...basePalette, [0, 0, 0]];
  const indexed = (0, import_gifenc2.applyPalette)(workingRgba, basePalette, "rgb565");
  const pixelCount = changedMask.length;
  for (let p = 0; p < pixelCount; p++) {
    if (changedMask[p] === 0) {
      indexed[p] = transparentIndex;
    }
  }
  return {
    indexed,
    palette,
    transparent: true,
    transparentIndex
  };
}

// src/offscreen/gpu-processor.ts
var VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  // Flip Y during draw so gl.readPixels returns top-to-bottom RGBA with zero CPU row flipping
  v_uv = vec2(a_pos.x * 0.5 + 0.5, a_pos.y * 0.5 + 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;
var FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

uniform sampler2D u_tex;
uniform vec2 u_invOutSize;
uniform vec2 u_texelStep;
uniform float u_ditherStrength;
uniform int u_useSupersample;

in vec2 v_uv;
out vec4 outColor;

const float BAYER[16] = float[16](
   0.0/16.0 - 0.5,  8.0/16.0 - 0.5,  2.0/16.0 - 0.5, 10.0/16.0 - 0.5,
  12.0/16.0 - 0.5,  4.0/16.0 - 0.5, 14.0/16.0 - 0.5,  6.0/16.0 - 0.5,
   3.0/16.0 - 0.5, 11.0/16.0 - 0.5,  1.0/16.0 - 0.5,  9.0/16.0 - 0.5,
  15.0/16.0 - 0.5,  7.0/16.0 - 0.5, 13.0/16.0 - 0.5,  5.0/16.0 - 0.5
);

void main() {
  vec3 rgb;
  if (u_useSupersample == 1) {
    // 4-tap rotated grid supersampling eliminates aliasing when downscaling 4K/1080p -> 480p/640p
    vec2 dx = vec2(u_texelStep.x, 0.0);
    vec2 dy = vec2(0.0, u_texelStep.y);
    vec3 c0 = texture(u_tex, v_uv + dx * 0.25 + dy * 0.75).rgb;
    vec3 c1 = texture(u_tex, v_uv - dx * 0.75 + dy * 0.25).rgb;
    vec3 c2 = texture(u_tex, v_uv + dx * 0.75 - dy * 0.25).rgb;
    vec3 c3 = texture(u_tex, v_uv - dx * 0.25 - dy * 0.75).rgb;
    rgb = (c0 + c1 + c2 + c3) * 0.25;
  } else {
    rgb = texture(u_tex, v_uv).rgb;
  }

  if (u_ditherStrength > 0.0) {
    int bx = int(gl_FragCoord.x) & 3;
    int by = int(gl_FragCoord.y) & 3;
    float bias = BAYER[by * 4 + bx] * (u_ditherStrength / 255.0);
    rgb = clamp(rgb + vec3(bias), 0.0, 1.0);
  }

  outColor = vec4(rgb, 1.0);
}
`;
function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}
function detectGpuRenderer(gl) {
  let renderer = String(gl.getParameter(gl.RENDERER) || "WebGL2");
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  if (ext) {
    const unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    if (typeof unmasked === "string" && unmasked.length > 0) {
      renderer = unmasked;
    }
  }
  const isSoftware = /swiftshader|llvmpipe|softpipe|software rasterizer|basic render/i.test(
    renderer
  );
  return { renderer, isSoftware };
}
function createWebGL2Extractor(outWidth, outHeight, srcWidth, srcHeight, ditherStrength) {
  const canvas = document.createElement("canvas");
  canvas.width = outWidth;
  canvas.height = outHeight;
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
    failIfMajorPerformanceCaveat: true
  });
  if (!gl) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }
  const releaseCanvasAndContext = () => {
    const loseCtx = gl.getExtension("WEBGL_lose_context");
    loseCtx?.loseContext();
    canvas.width = 0;
    canvas.height = 0;
  };
  const { renderer, isSoftware } = detectGpuRenderer(gl);
  if (isSoftware) {
    releaseCanvasAndContext();
    return null;
  }
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    releaseCanvasAndContext();
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    releaseCanvasAndContext();
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    releaseCanvasAndContext();
    return null;
  }
  const quadBuffer = gl.createBuffer();
  const vao = gl.createVertexArray();
  const texture = gl.createTexture();
  if (!quadBuffer || !vao || !texture) {
    if (texture) gl.deleteTexture(texture);
    if (quadBuffer) gl.deleteBuffer(quadBuffer);
    if (vao) gl.deleteVertexArray(vao);
    gl.deleteProgram(program);
    releaseCanvasAndContext();
    return null;
  }
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  );
  const posLoc = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.useProgram(program);
  gl.viewport(0, 0, outWidth, outHeight);
  gl.uniform1i(gl.getUniformLocation(program, "u_tex"), 0);
  gl.uniform2f(
    gl.getUniformLocation(program, "u_invOutSize"),
    1 / outWidth,
    1 / outHeight
  );
  const scaleRatio = Math.max(srcWidth / outWidth, srcHeight / outHeight);
  const useSupersample = scaleRatio > 1.35 ? 1 : 0;
  gl.uniform1i(gl.getUniformLocation(program, "u_useSupersample"), useSupersample);
  gl.uniform2f(
    gl.getUniformLocation(program, "u_texelStep"),
    0.5 / outWidth,
    0.5 / outHeight
  );
  gl.uniform1f(gl.getUniformLocation(program, "u_ditherStrength"), ditherStrength);
  const byteLen = outWidth * outHeight * 4;
  let disposed = false;
  return {
    capabilities: {
      backend: "webgl2-gpu",
      renderer,
      gpuDithered: ditherStrength > 0
    },
    extractFrame(video) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const pixels = new Uint8Array(byteLen);
      gl.readPixels(0, 0, outWidth, outHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      gl.deleteTexture(texture);
      gl.deleteBuffer(quadBuffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      releaseCanvasAndContext();
    }
  };
}
function createCanvas2DExtractor(outWidth, outHeight) {
  const canvas = document.createElement("canvas");
  canvas.width = outWidth;
  canvas.height = outHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Could not initialize 2D canvas context");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return {
    capabilities: {
      backend: "canvas2d-cpu",
      renderer: "Canvas2D",
      gpuDithered: false
    },
    extractFrame(video) {
      ctx.drawImage(video, 0, 0, outWidth, outHeight);
      const img = ctx.getImageData(0, 0, outWidth, outHeight);
      return new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
    },
    dispose() {
      canvas.width = 0;
      canvas.height = 0;
    }
  };
}
function createOptimalFrameExtractor(outWidth, outHeight, srcWidth, srcHeight, dither, maxColors) {
  const ditherStrength = dither ? maxColors >= 128 ? 10 : 16 : 0;
  try {
    const gpu = createWebGL2Extractor(
      outWidth,
      outHeight,
      srcWidth,
      srcHeight,
      ditherStrength
    );
    if (gpu) return gpu;
  } catch {
  }
  return createCanvas2DExtractor(outWidth, outHeight);
}

// src/offscreen/size-planner.ts
var MIN_WIDTH = 96;
var MIN_HEIGHT = 54;
var MIN_FPS = 5;
var MAX_DEFAULT_ORIGINAL_WIDTH = 3840;
function computeEffectiveGifDuration(clipDurationSec, speed = 1, playbackMode = "normal") {
  const safeClip = Math.max(0.1, clipDurationSec);
  const safeSpeed = Math.max(0.25, Math.min(4, Number.isFinite(speed) ? speed : 1));
  const scaled = Math.max(0.1, safeClip / safeSpeed);
  return playbackMode === "boomerang" ? scaled * 2 : scaled;
}
function buildFrameTimestamps(startSec, clipDurationSec, frameCount, playbackMode = "normal") {
  const total = Math.max(1, Math.round(frameCount));
  const dur = Math.max(0.05, clipDurationSec);
  if (total === 1) {
    return [startSec];
  }
  if (playbackMode === "reverse") {
    const out2 = [];
    const denom = Math.max(1, total - 1);
    for (let i = 0; i < total; i++) {
      out2.push(startSec + (total - 1 - i) / denom * dur);
    }
    return out2;
  }
  if (playbackMode === "boomerang") {
    const forwardCount = Math.max(2, Math.ceil((total + 2) / 2));
    const denom = Math.max(1, forwardCount - 1);
    const out2 = [];
    for (let i = 0; i < forwardCount; i++) {
      out2.push(startSec + i / denom * dur);
    }
    for (let i = forwardCount - 2; i >= 1; i--) {
      out2.push(startSec + i / denom * dur);
    }
    return out2;
  }
  const out = [];
  const step = dur / total;
  for (let i = 0; i < total; i++) {
    out.push(startSec + i * step);
  }
  return out;
}
function estimatedBytesPerPixel(maxColors) {
  if (maxColors <= 32) return 0.2;
  if (maxColors <= 64) return 0.28;
  if (maxColors <= 128) return 0.36;
  return 0.45;
}
function estimateGifBytes(width, height, durationSec, fps, maxColors) {
  const frames = Math.max(1, Math.round(Math.max(0.1, durationSec) * fps));
  return Math.round(width * height * frames * estimatedBytesPerPixel(maxColors));
}
function makeEven(n) {
  const rounded = Math.round(n);
  return rounded % 2 === 0 ? rounded : Math.max(2, rounded - 1);
}
function scaleDimensions(srcWidth, srcHeight, targetWidth) {
  const safeSrcW = Math.max(2, srcWidth);
  const safeSrcH = Math.max(2, srcHeight);
  const aspect = safeSrcH / safeSrcW;
  const clampedW = Math.max(MIN_WIDTH, Math.min(safeSrcW, targetWidth));
  const width = makeEven(clampedW);
  const height = Math.max(MIN_HEIGHT, makeEven(width * aspect));
  return { width, height };
}
function computeInitialPlan(srcWidth, srcHeight, durationSec, options) {
  const safeDuration = computeEffectiveGifDuration(
    durationSec,
    options.speed ?? 1,
    options.playbackMode ?? "normal"
  );
  const requestedMaxWidth = options.maxWidth > 0 ? Math.min(srcWidth, options.maxWidth) : Math.min(srcWidth, MAX_DEFAULT_ORIGINAL_WIDTH);
  let { width, height } = scaleDimensions(srcWidth, srcHeight, requestedMaxWidth);
  let fps = Math.max(MIN_FPS, Math.min(24, Math.round(options.fps)));
  let maxColors = normalizeColors(options.maxColors);
  const dither = options.dither;
  if (options.maxBytes && options.maxBytes > 0) {
    const budget = options.maxBytes * 0.92;
    let est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    if (est > budget) {
      const ratio = budget / est;
      const scale = Math.sqrt(ratio);
      const minComfortWidth = Math.min(width, 320);
      const candidateWidth = Math.max(minComfortWidth, Math.floor(width * scale));
      ({ width, height } = scaleDimensions(srcWidth, srcHeight, candidateWidth));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }
    if (est > budget && fps > 10) {
      const fpsRatio = budget / est;
      fps = Math.max(10, Math.floor(fps * fpsRatio));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }
    if (est > budget && maxColors > 128) {
      maxColors = 128;
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }
    if (est > budget) {
      const ratio = budget / est;
      const scale = Math.sqrt(ratio);
      const candidateWidth = Math.max(MIN_WIDTH, Math.floor(width * scale));
      ({ width, height } = scaleDimensions(srcWidth, srcHeight, candidateWidth));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }
    if (est > budget && fps > MIN_FPS) {
      fps = Math.max(MIN_FPS, Math.floor(fps * (budget / est)));
      est = estimateGifBytes(width, height, safeDuration, fps, maxColors);
    }
    if (est > budget && maxColors > 64) {
      maxColors = 64;
    }
  }
  const frameCount = Math.max(1, Math.round(safeDuration * fps));
  return { width, height, fps, maxColors, dither, frameCount };
}
function computeNextPassPlan(current, srcWidth, srcHeight, durationSec, actualBytes, maxBytes, attempt) {
  const safeDuration = Math.max(0.1, durationSec);
  const safety = attempt >= 3 ? 0.78 : 0.88;
  const neededRatio = Math.min(0.92, maxBytes * safety / Math.max(1, actualBytes));
  let width = current.width;
  let height = current.height;
  let fps = current.fps;
  let maxColors = current.maxColors;
  let dither = current.dither;
  if (attempt >= 2 && neededRatio < 0.8) {
    dither = false;
  }
  let remainingFactor = neededRatio;
  if (remainingFactor < 0.85 && maxColors > 128) {
    maxColors = 128;
    remainingFactor /= 0.84;
  } else if (remainingFactor < 0.8 && maxColors > 64) {
    maxColors = 64;
    remainingFactor /= 0.8;
  } else if (attempt >= 3 && maxColors > 32) {
    maxColors = 32;
    remainingFactor /= 0.78;
  }
  if (remainingFactor < 0.82 && fps > MIN_FPS) {
    const targetFps = Math.max(
      MIN_FPS,
      Math.floor(fps * Math.max(0.55, Math.sqrt(remainingFactor)))
    );
    if (targetFps < fps) {
      remainingFactor /= targetFps / fps;
      fps = targetFps;
    }
  }
  if (remainingFactor < 0.98) {
    const dimScale = Math.min(0.94, Math.sqrt(Math.max(0.08, remainingFactor)));
    const nextW = Math.max(MIN_WIDTH, Math.floor(width * dimScale));
    ({ width, height } = scaleDimensions(srcWidth, srcHeight, nextW));
  }
  if (width === current.width && height === current.height && fps === current.fps && maxColors === current.maxColors) {
    if (width > MIN_WIDTH) {
      ({ width, height } = scaleDimensions(srcWidth, srcHeight, Math.floor(width * 0.78)));
    } else if (fps > MIN_FPS) {
      fps = Math.max(MIN_FPS, fps - 2);
    } else if (maxColors > 32) {
      maxColors = 32;
    }
    dither = false;
  }
  const frameCount = Math.max(1, Math.round(safeDuration * fps));
  return { width, height, fps, maxColors, dither, frameCount };
}
function normalizeColors(c) {
  if (c <= 32) return 32;
  if (c <= 64) return 64;
  if (c <= 128) return 128;
  return 256;
}

// src/offscreen/worker-pool.ts
var QuantizeWorkerPool = class {
  slots = [];
  queue = [];
  nextTaskId = 1;
  disposed = false;
  workerCount;
  constructor(maxWorkers) {
    const hw = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
    const desired = maxWorkers ?? Math.min(4, Math.max(1, hw - 1));
    if (typeof Worker !== "undefined" && typeof chrome !== "undefined" && chrome.runtime?.getURL) {
      const workerUrl = chrome.runtime.getURL("offscreen/quantize-worker.js");
      for (let i = 0; i < desired; i++) {
        try {
          const worker = new Worker(workerUrl, { type: "module" });
          const slot = { worker, busy: false, currentTask: null };
          worker.onmessage = (ev) => {
            this.onWorkerMessage(slot, ev.data);
          };
          worker.onerror = (ev) => {
            this.onWorkerError(
              slot,
              new Error(ev.message || "Quantize worker crashed")
            );
          };
          this.slots.push(slot);
        } catch {
          break;
        }
      }
    }
    this.workerCount = this.slots.length;
  }
  processFrame(rgba, changedMask, width, height, maxColors, applyCpuDither) {
    if (this.disposed) {
      return Promise.reject(new Error("Worker pool disposed"));
    }
    if (this.slots.length === 0) {
      return Promise.resolve(
        quantizeAndIndexFrame(
          rgba,
          width,
          height,
          maxColors,
          applyCpuDither,
          changedMask
        )
      );
    }
    const rgbaCopy = rgba.byteOffset === 0 && rgba.byteLength === rgba.buffer.byteLength ? rgba.buffer : new Uint8Array(rgba).buffer;
    let maskCopy = null;
    const transfer = [rgbaCopy];
    if (changedMask) {
      maskCopy = changedMask.byteOffset === 0 && changedMask.byteLength === changedMask.buffer.byteLength ? changedMask.buffer : new Uint8Array(changedMask).buffer;
      transfer.push(maskCopy);
    }
    return new Promise((resolve, reject) => {
      const task = {
        req: {
          id: this.nextTaskId++,
          rgbaBuffer: rgbaCopy,
          changedMaskBuffer: maskCopy,
          width,
          height,
          maxColors,
          applyCpuDither
        },
        transfer,
        resolve,
        reject
      };
      const idleSlot = this.slots.find((s) => !s.busy);
      if (idleSlot) {
        this.dispatch(idleSlot, task);
      } else {
        this.queue.push(task);
      }
    });
  }
  dispatch(slot, task) {
    slot.busy = true;
    slot.currentTask = task;
    slot.worker.postMessage(task.req, task.transfer);
  }
  onWorkerMessage(slot, res) {
    const task = slot.currentTask;
    slot.busy = false;
    slot.currentTask = null;
    if (task) {
      if (res.error) {
        task.reject(new Error(res.error));
      } else {
        task.resolve({
          indexed: new Uint8Array(res.indexedBuffer),
          palette: res.palette,
          transparent: res.transparent,
          transparentIndex: res.transparentIndex
        });
      }
    }
    if (!this.disposed && this.queue.length > 0) {
      const next = this.queue.shift();
      this.dispatch(slot, next);
    }
  }
  onWorkerError(slot, err) {
    const task = slot.currentTask;
    slot.busy = false;
    slot.currentTask = null;
    slot.worker.onmessage = null;
    slot.worker.onerror = null;
    try {
      slot.worker.terminate();
    } catch {
    }
    const idx = this.slots.indexOf(slot);
    if (idx >= 0) {
      this.slots.splice(idx, 1);
    }
    if (task) task.reject(err);
    if (!this.disposed && this.queue.length > 0) {
      while (this.queue.length > 0) {
        const idleSlot = this.slots.find((s) => !s.busy);
        if (idleSlot) {
          this.dispatch(idleSlot, this.queue.shift());
        } else if (this.slots.length === 0) {
          const next = this.queue.shift();
          try {
            const result = quantizeAndIndexFrame(
              new Uint8Array(next.req.rgbaBuffer),
              next.req.width,
              next.req.height,
              next.req.maxColors,
              next.req.applyCpuDither,
              next.req.changedMaskBuffer ? new Uint8Array(next.req.changedMaskBuffer) : null
            );
            next.resolve(result);
          } catch (fallbackErr) {
            next.reject(
              fallbackErr instanceof Error ? fallbackErr : new Error("Frame quantization failed")
            );
          }
        } else {
          break;
        }
      }
    }
  }
  dispose() {
    this.disposed = true;
    while (this.queue.length > 0) {
      const task = this.queue.shift();
      task.reject(new Error("Worker pool disposed"));
    }
    for (const slot of this.slots) {
      if (slot.currentTask) {
        slot.currentTask.reject(new Error("Worker pool disposed"));
        slot.currentTask = null;
      }
      slot.worker.onmessage = null;
      slot.worker.onerror = null;
      slot.worker.terminate();
    }
    this.slots.length = 0;
  }
};

// src/offscreen/video-converter.ts
var MAX_OPTIMIZATION_PASSES = 5;
function waitForEvent(target, eventName, timeoutMs = 15e3) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for video event "${eventName}"`));
    }, timeoutMs);
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Failed to decode video data in browser"));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      target.removeEventListener(eventName, onEvent);
      target.removeEventListener("error", onError);
    };
    target.addEventListener(eventName, onEvent, { once: true });
    target.addEventListener("error", onError, { once: true });
  });
}
async function loadVideoElement(blob) {
  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = objectUrl;
  try {
    await waitForEvent(video, "loadedmetadata", 2e4);
    if (video.readyState < 2) {
      await waitForEvent(video, "loadeddata", 2e4);
    }
    return { video, objectUrl };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}
async function seekVideo(video, timeSec) {
  const safeDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : timeSec;
  const clamped = Math.max(0, Math.min(Math.max(0, safeDuration - 0.02), timeSec));
  if (Math.abs(video.currentTime - clamped) < 5e-3 && video.readyState >= 2) {
    return;
  }
  const seekPromise = waitForEvent(video, "seeked", 1e4);
  video.currentTime = clamped;
  await seekPromise;
}
async function runStreamingPass(video, srcWidth, srcHeight, startSec, durationSec, playbackMode, plan, pool, deltaTolerance, isCancelled, onProgress) {
  const extractor = createOptimalFrameExtractor(
    plan.width,
    plan.height,
    srcWidth,
    srcHeight,
    plan.dither,
    plan.maxColors
  );
  const backend = extractor.capabilities.backend;
  const hwLabel = backend === "webgl2-gpu" ? "gpu" : "cpu";
  const workersLabel = pool.workerCount > 0 ? `${pool.workerCount} worker${pool.workerCount === 1 ? "" : "s"}` : "1 thread";
  const accelLabel = `${hwLabel} \xB7 ${workersLabel}`;
  const applyCpuDither = plan.dither && !extractor.capabilities.gpuDithered;
  const gif = (0, import_gifenc3.GIFEncoder)();
  const baseDelayMs = Math.max(20, Math.round(1e3 / Math.max(1, plan.fps)));
  const timestamps = buildFrameTimestamps(startSec, durationSec, plan.frameCount, playbackMode);
  const total = timestamps.length;
  const maxInFlight = Math.max(2, (pool.workerCount || 1) * 2);
  const inFlight = [];
  let refRgba = null;
  let scheduledFrames = 0;
  let emittedFrames = 0;
  let writtenCount = 0;
  const flushOne = async () => {
    const item = inFlight.shift();
    if (!item) return;
    const quantized = await item.promise;
    if (isCancelled()) throw new JobCancelledError();
    gif.writeFrame(quantized.indexed, plan.width, plan.height, {
      palette: quantized.palette,
      delay: item.delayMs,
      repeat: item.isFirst ? 0 : void 0,
      dispose: 1,
      transparent: quantized.transparent,
      transparentIndex: quantized.transparentIndex
    });
    emittedFrames++;
    writtenCount++;
    onProgress(writtenCount, total, accelLabel);
  };
  try {
    for (let i = 0; i < total; i++) {
      if (isCancelled()) throw new JobCancelledError();
      const timestamp = timestamps[i];
      await seekVideo(video, timestamp);
      const frameRgba = extractor.extractFrame(video);
      let changedMask = null;
      if (refRgba === null) {
        refRgba = new Uint8Array(frameRgba);
      } else {
        const delta = computeFrameDelta(frameRgba, refRgba, deltaTolerance);
        if (delta.isIdentical && inFlight.length > 0) {
          const prev = inFlight[inFlight.length - 1];
          if (prev.delayMs < 5e3) {
            prev.delayMs += baseDelayMs;
            writtenCount++;
            onProgress(writtenCount, total, accelLabel);
            continue;
          }
        }
        changedMask = delta.changedMask;
      }
      const isFirst = scheduledFrames++ === 0;
      const promise = pool.processFrame(
        frameRgba,
        changedMask,
        plan.width,
        plan.height,
        plan.maxColors,
        applyCpuDither
      );
      inFlight.push({
        promise,
        delayMs: baseDelayMs,
        isFirst
      });
      while (inFlight.length > maxInFlight) {
        await flushOne();
      }
    }
    while (inFlight.length > 0) {
      await flushOne();
    }
    gif.finish();
    return {
      gifBytes: gif.bytes(),
      emittedFrames,
      backend
    };
  } finally {
    extractor.dispose();
  }
}
async function convertVideoBlobToGif(jobId, videoBlob, options, isCancelled, emitProgress2) {
  const { video, objectUrl } = await loadVideoElement(videoBlob);
  const pool = new QuantizeWorkerPool();
  try {
    if (isCancelled()) throw new JobCancelledError();
    const srcWidth = video.videoWidth || 640;
    const srcHeight = video.videoHeight || 360;
    const totalDuration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
    const startSec = Math.max(0, Math.min(totalDuration - 0.1, options.startTimeSec || 0));
    const rawEnd = options.endTimeSec && options.endTimeSec > startSec ? Math.min(totalDuration, options.endTimeSec) : totalDuration;
    const durationSec = Math.max(0.1, rawEnd - startSec);
    const playbackMode = options.playbackMode ?? "normal";
    const effectiveDurationSec = computeEffectiveGifDuration(
      durationSec,
      options.speed ?? 1,
      playbackMode
    );
    let plan = computeInitialPlan(srcWidth, srcHeight, durationSec, options);
    let lastResult = null;
    let pass = 1;
    while (pass <= MAX_OPTIMIZATION_PASSES) {
      if (isCancelled()) throw new JobCancelledError();
      const passTag = pass > 1 ? ` (pass ${pass})` : "";
      const deltaTolerance = pass === 1 ? 8 : Math.min(22, 8 + pass * 4);
      emitProgress2({
        jobId,
        phase: pass > 1 ? "optimizing" : "encoding",
        percent: pass === 1 ? 10 : 52,
        label: pass > 1 ? `Optimizing for <${formatBytes(options.maxBytes ?? 0)}${passTag}...` : "Converting frames to gif...",
        detail: `${plan.width}\xD7${plan.height} \xB7 ${plan.fps} fps \xB7 ${plan.maxColors} colors`
      });
      lastResult = await runStreamingPass(
        video,
        srcWidth,
        srcHeight,
        startSec,
        durationSec,
        playbackMode,
        plan,
        pool,
        deltaTolerance,
        isCancelled,
        (doneFrames, totalFrames, accelLabel) => {
          const base = pass === 1 ? 10 : 52;
          const span = pass === 1 ? 85 : 44;
          emitProgress2({
            jobId,
            phase: pass > 1 ? "optimizing" : "encoding",
            percent: Math.round(base + doneFrames / totalFrames * span),
            label: pass > 1 ? `Optimizing${passTag} (${doneFrames}/${totalFrames})` : `Encoding gif (${doneFrames}/${totalFrames})`,
            detail: `${plan.width}\xD7${plan.height} \xB7 ${plan.fps} fps \xB7 ${accelLabel}`
          });
        }
      );
      if (!options.maxBytes || lastResult.gifBytes.byteLength <= options.maxBytes) {
        return {
          gifBytes: lastResult.gifBytes,
          width: plan.width,
          height: plan.height,
          fps: plan.fps,
          frames: lastResult.emittedFrames,
          passes: pass,
          backend: lastResult.backend,
          workerCount: pool.workerCount
        };
      }
      const capLabel = formatBytes(options.maxBytes);
      emitProgress2({
        jobId,
        phase: "optimizing",
        percent: 50,
        label: `Output was ${formatBytes(lastResult.gifBytes.byteLength)}, compressing under ${capLabel}...`,
        detail: `Refining quality for pass ${pass + 1}`
      });
      plan = computeNextPassPlan(
        plan,
        srcWidth,
        srcHeight,
        effectiveDurationSec,
        lastResult.gifBytes.byteLength,
        options.maxBytes,
        pass
      );
      pass++;
    }
    if (!lastResult) {
      throw new Error("Gif encoding produced no output.");
    }
    return {
      gifBytes: lastResult.gifBytes,
      width: plan.width,
      height: plan.height,
      fps: plan.fps,
      frames: lastResult.emittedFrames,
      passes: pass - 1,
      backend: lastResult.backend,
      workerCount: pool.workerCount
    };
  } finally {
    pool.dispose();
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

// src/offscreen/index.ts
var STREAM_INACTIVITY_TTL_MS = 6e4;
var CANCEL_TOKEN_TTL_MS = 6e4;
var BLOB_URL_SAFETY_TTL_MS = 5 * 6e4;
var cancelledJobs = /* @__PURE__ */ new Map();
var activeFetchControllers = /* @__PURE__ */ new Map();
var blobUrlTimers = /* @__PURE__ */ new Map();
var incomingVideoStreams = /* @__PURE__ */ new Map();
function markJobCancelled(jobId) {
  const existing = cancelledJobs.get(jobId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    cancelledJobs.delete(jobId);
  }, CANCEL_TOKEN_TTL_MS);
  cancelledJobs.set(jobId, timer);
}
function clearJobCancelled(jobId) {
  const timer = cancelledJobs.get(jobId);
  if (timer) {
    clearTimeout(timer);
    cancelledJobs.delete(jobId);
  }
}
function clearIncomingStream(jobId) {
  const stream = incomingVideoStreams.get(jobId);
  if (stream) {
    clearTimeout(stream.inactivityTimer);
    incomingVideoStreams.delete(jobId);
  }
  return stream;
}
function createTrackedBlobUrl(blob) {
  const url = URL.createObjectURL(blob);
  const timer = setTimeout(() => {
    blobUrlTimers.delete(url);
    try {
      URL.revokeObjectURL(url);
    } catch {
    }
  }, BLOB_URL_SAFETY_TTL_MS);
  blobUrlTimers.set(url, timer);
  return url;
}
function revokeTrackedBlobUrl(url) {
  const timer = blobUrlTimers.get(url);
  if (timer) {
    clearTimeout(timer);
    blobUrlTimers.delete(url);
  }
  try {
    URL.revokeObjectURL(url);
  } catch {
  }
}
function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
function sendToBackground(msg) {
  chrome.runtime.sendMessage(msg).catch(() => {
  });
}
function emitProgress(update) {
  sendToBackground({
    type: "OFFSCREEN_JOB_PROGRESS",
    update
  });
}
function base64ToBlob(base64, mimeType, fallbackMime = "video/webm") {
  if (base64.length > MAX_INPAGE_BASE64_CHARS) {
    throw new Error("Captured media exceeds maximum safe memory limit.");
  }
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const safeMime = mimeType && (mimeType.startsWith("video/") || mimeType.startsWith("image/")) ? mimeType : fallbackMime;
  return new Blob([bytes], { type: safeMime });
}
async function runConversionJob(jobId, getBlob, options) {
  const isCancelled = () => cancelledJobs.has(jobId);
  try {
    const blob = await getBlob();
    if (isCancelled()) throw new JobCancelledError();
    const result = await convertVideoBlobToGif(
      jobId,
      blob,
      options,
      isCancelled,
      emitProgress
    );
    if (isCancelled()) throw new JobCancelledError();
    const gifBlob = new Blob([new Uint8Array(result.gifBytes)], { type: "image/gif" });
    const downloadUrl = createTrackedBlobUrl(gifBlob);
    sendToBackground({
      type: "OFFSCREEN_JOB_COMPLETE",
      jobId,
      downloadUrl,
      filename: options.filename,
      bytes: result.gifBytes.byteLength,
      width: result.width,
      height: result.height,
      fps: result.fps,
      frames: result.frames,
      cappedToMb: options.maxBytes ? Math.round(options.maxBytes / (1024 * 1024) * 10) / 10 : void 0
    });
  } catch (err) {
    if (err instanceof JobCancelledError || cancelledJobs.has(jobId)) {
      emitProgress({
        jobId,
        phase: "cancelled",
        percent: 0,
        label: "Conversion cancelled"
      });
    } else {
      const message = err instanceof Error ? err.message : "Unexpected gif conversion error";
      sendToBackground({
        type: "OFFSCREEN_JOB_ERROR",
        jobId,
        error: message
      });
    }
  } finally {
    clearJobCancelled(jobId);
    activeFetchControllers.delete(jobId);
  }
}
async function fetchVideoBlob(jobId, videoUrl, includeCredentials) {
  if (!isSafeHttpVideoUrl(videoUrl)) {
    throw new Error("Blocked unsupported video url protocol.");
  }
  emitProgress({
    jobId,
    phase: "fetching",
    percent: 5,
    label: "Downloading video source..."
  });
  const controller = new AbortController();
  activeFetchControllers.set(jobId, controller);
  const response = await fetch(videoUrl, {
    credentials: includeCredentials ? "include" : "omit",
    redirect: "follow",
    signal: controller.signal
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} while fetching video`);
  }
  const contentType = response.headers.get("content-type");
  if (!isAllowedVideoContentType(contentType)) {
    controller.abort();
    throw new Error(`Refused non-video content type (${contentType}).`);
  }
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_FETCH_VIDEO_BYTES) {
      controller.abort();
      throw new Error(
        `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
      );
    }
  }
  if (!response.body) {
    const blob = await response.blob();
    if (blob.size === 0) throw new Error("Video source returned empty data");
    if (blob.size > MAX_FETCH_VIDEO_BYTES) {
      throw new Error(
        `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
      );
    }
    return blob;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    if (cancelledJobs.has(jobId)) {
      await reader.cancel();
      throw new JobCancelledError();
    }
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > MAX_FETCH_VIDEO_BYTES) {
        await reader.cancel();
        throw new Error(
          `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
        );
      }
      chunks.push(new Uint8Array(value));
    }
  }
  if (totalBytes === 0) {
    throw new Error("Video source returned empty data");
  }
  const safeMime = contentType && contentType.toLowerCase().startsWith("video/") ? contentType.split(";")[0].trim() : "video/mp4";
  return new Blob(chunks, { type: safeMime });
}
chrome.runtime.onMessage.addListener(
  (rawMessage, sender, sendResponse) => {
    if (!rawMessage || typeof rawMessage !== "object") return false;
    if (!isBackgroundSender(sender, chrome.runtime.id, chrome.runtime.getURL(""))) {
      return false;
    }
    switch (rawMessage.type) {
      case "OFFSCREEN_CONVERT_VIDEO_URL": {
        const { jobId, videoUrl, includeCredentials, options } = rawMessage;
        void runConversionJob(
          jobId,
          () => fetchVideoBlob(jobId, videoUrl, Boolean(includeCredentials)),
          options
        );
        return false;
      }
      case "OFFSCREEN_CONVERT_VIDEO_BASE64": {
        const { jobId, mimeType, base64Data, options } = rawMessage;
        void runConversionJob(
          jobId,
          async () => base64ToBlob(base64Data, mimeType, "video/webm"),
          options
        );
        return false;
      }
      case "OFFSCREEN_STREAM_VIDEO_START": {
        const { jobId, mimeType, totalBytes, options } = rawMessage;
        if (totalBytes > MAX_FETCH_VIDEO_BYTES) {
          sendToBackground({
            type: "OFFSCREEN_JOB_ERROR",
            jobId,
            error: `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
          });
          return false;
        }
        clearIncomingStream(jobId);
        const inactivityTimer = setTimeout(() => {
          incomingVideoStreams.delete(jobId);
        }, STREAM_INACTIVITY_TTL_MS);
        incomingVideoStreams.set(jobId, {
          mimeType: mimeType && mimeType.startsWith("video/") ? mimeType : "video/mp4",
          options,
          chunks: [],
          receivedBytes: 0,
          inactivityTimer
        });
        return false;
      }
      case "OFFSCREEN_STREAM_VIDEO_CHUNK": {
        const stream = incomingVideoStreams.get(rawMessage.jobId);
        if (!stream || cancelledJobs.has(rawMessage.jobId)) {
          clearIncomingStream(rawMessage.jobId);
          return false;
        }
        clearTimeout(stream.inactivityTimer);
        stream.inactivityTimer = setTimeout(() => {
          incomingVideoStreams.delete(rawMessage.jobId);
        }, STREAM_INACTIVITY_TTL_MS);
        try {
          const bytes = base64ToUint8Array(rawMessage.base64Chunk);
          stream.receivedBytes += bytes.byteLength;
          if (stream.receivedBytes > MAX_FETCH_VIDEO_BYTES) {
            clearIncomingStream(rawMessage.jobId);
            sendToBackground({
              type: "OFFSCREEN_JOB_ERROR",
              jobId: rawMessage.jobId,
              error: `Video exceeds maximum allowed size (${formatBytes(MAX_FETCH_VIDEO_BYTES)}).`
            });
            return false;
          }
          stream.chunks.push(bytes);
        } catch (err) {
          clearIncomingStream(rawMessage.jobId);
          sendToBackground({
            type: "OFFSCREEN_JOB_ERROR",
            jobId: rawMessage.jobId,
            error: err instanceof Error ? err.message : "Failed to decode dropped video chunk"
          });
        }
        return false;
      }
      case "OFFSCREEN_STREAM_VIDEO_END": {
        const stream = clearIncomingStream(rawMessage.jobId);
        if (!stream || cancelledJobs.has(rawMessage.jobId)) {
          return false;
        }
        const blob = new Blob(stream.chunks, { type: stream.mimeType });
        stream.chunks.length = 0;
        void runConversionJob(rawMessage.jobId, async () => blob, stream.options);
        return false;
      }
      case "OFFSCREEN_CONVERT_IMAGE_URL": {
        const { requestId, imageUrl, includeCredentials, format } = rawMessage;
        void (async () => {
          try {
            const blob = await fetchImageBlob(imageUrl, Boolean(includeCredentials));
            const res = await convertImageBlobToFormat(blob, format ?? "png");
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: true,
              ...res
            });
          } catch (err) {
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : "Image conversion failed"
            });
          }
        })();
        return false;
      }
      case "OFFSCREEN_CONVERT_IMAGE_BASE64": {
        const { requestId, mimeType, base64Data, format } = rawMessage;
        void (async () => {
          try {
            const blob = base64ToBlob(base64Data, mimeType, "image/png");
            const res = await convertImageBlobToFormat(blob, format ?? "png");
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: true,
              ...res
            });
          } catch (err) {
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : "Image conversion failed"
            });
          }
        })();
        return false;
      }
      case "OFFSCREEN_COMPRESS_IMAGE_BASE64": {
        const { requestId, mimeType, base64Data, maxBytes } = rawMessage;
        void (async () => {
          try {
            const blob = base64ToBlob(base64Data, mimeType, "image/png");
            const res = await compressImageUnderCap(blob, maxBytes);
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: true,
              ...res
            });
          } catch (err) {
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : "Image compression failed"
            });
          }
        })();
        return false;
      }
      case "OFFSCREEN_CAPTURE_VIDEO_FRAME": {
        const { requestId, videoUrl, includeCredentials, timeSec } = rawMessage;
        void (async () => {
          try {
            const videoBlob = await fetchVideoBlob(requestId, videoUrl, Boolean(includeCredentials));
            const res = await captureVideoFrameBlobToPng(videoBlob, Number(timeSec) || 0);
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: true,
              ...res,
              mimeType: "image/png",
              ext: "png"
            });
          } catch (err) {
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : "Video frame capture failed"
            });
          } finally {
            clearJobCancelled(requestId);
            activeFetchControllers.delete(requestId);
          }
        })();
        return false;
      }
      case "OFFSCREEN_READ_CLIPBOARD_IMAGE": {
        const { requestId } = rawMessage;
        void (async () => {
          try {
            const res = await readClipboardImageAsPng();
            if (!res) {
              sendToBackground({
                type: "OFFSCREEN_IMAGE_RESULT",
                requestId,
                ok: false,
                error: "No image in clipboard"
              });
              return;
            }
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: true,
              ...res
            });
          } catch (err) {
            sendToBackground({
              type: "OFFSCREEN_IMAGE_RESULT",
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : "Clipboard read failed"
            });
          }
        })();
        return false;
      }
      case "OFFSCREEN_CREATE_PNG_BLOB_URL": {
        try {
          const mime = rawMessage.mimeType && rawMessage.mimeType.startsWith("image/") ? rawMessage.mimeType : "image/png";
          const blob = base64ToBlob(rawMessage.pngBase64, mime, "image/png");
          const url = createTrackedBlobUrl(blob);
          sendResponse({ ok: true, url });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : "Failed to build image blob url"
          });
        }
        return false;
      }
      case "OFFSCREEN_CANCEL_JOB": {
        markJobCancelled(rawMessage.jobId);
        clearIncomingStream(rawMessage.jobId);
        const ctrl = activeFetchControllers.get(rawMessage.jobId);
        if (ctrl) {
          ctrl.abort();
          activeFetchControllers.delete(rawMessage.jobId);
        }
        return false;
      }
      case "OFFSCREEN_REVOKE_URL": {
        const extOrigin = new URL(chrome.runtime.getURL("")).origin;
        if (isExtensionOwnedBlobUrl(rawMessage.url, extOrigin)) {
          revokeTrackedBlobUrl(rawMessage.url);
        }
        return false;
      }
      default:
        return false;
    }
  }
);

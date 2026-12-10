const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface PngInspection {
  isPng: boolean;
  width?: number;
  height?: number;
  bitDepth?: number;
  colorType?: number;
  hasNinePatchChunk: boolean;
}

export interface NinePatchBorderCheck {
  valid: boolean;
  hasStretchX: boolean;
  hasStretchY: boolean;
  invalidCornerCount: number;
  invalidBorderPixelCount: number;
}

export function isPngBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 24) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

/**
 * Inspects a PNG byte stream for signature, IHDR dimensions, and Android compiled npTc chunk.
 */
export function inspectPngBytes(bytes: Uint8Array): PngInspection {
  if (!isPngBytes(bytes)) {
    return { isPng: false, hasNinePatchChunk: false };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width: number | undefined;
  let height: number | undefined;
  let bitDepth: number | undefined;
  let colorType: number | undefined;
  let hasNinePatchChunk = false;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    const dataStart = offset + 8;

    if (type === 'IHDR' && length >= 13 && dataStart + 13 <= bytes.length) {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
    } else if (type === 'npTc') {
      hasNinePatchChunk = true;
    } else if (type === 'IEND') {
      break;
    }

    offset = dataStart + length + 4;
  }

  return {
    isPng: true,
    width,
    height,
    bitDepth,
    colorType,
    hasNinePatchChunk,
  };
}

/**
 * Validates source Android 9-patch (.9.png) outer 1px border from decoded RGBA pixels.
 * Rules:
 * - 4 corner pixels must be fully transparent (alpha === 0).
 * - Remaining outer 1px border pixels must be either pure black (#FF000000) or fully transparent (alpha === 0).
 * - Top edge (stretch X) and left edge (stretch Y) must each have at least 1 black pixel.
 */
export function inspectNinePatchRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): NinePatchBorderCheck {
  if (width < 3 || height < 3) {
    return {
      valid: false,
      hasStretchX: false,
      hasStretchY: false,
      invalidCornerCount: 4,
      invalidBorderPixelCount: 0,
    };
  }

  const pixelAt = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return { r: rgba[i], g: rgba[i + 1], b: rgba[i + 2], a: rgba[i + 3] };
  };

  const isTransparent = (p: { a: number }) => p.a === 0;
  const isPureBlack = (p: { r: number; g: number; b: number; a: number }) =>
    p.r === 0 && p.g === 0 && p.b === 0 && p.a === 255;

  const corners = [
    pixelAt(0, 0),
    pixelAt(width - 1, 0),
    pixelAt(0, height - 1),
    pixelAt(width - 1, height - 1),
  ];
  const invalidCornerCount = corners.filter((c) => !isTransparent(c)).length;

  let invalidBorderPixelCount = 0;
  let hasStretchX = false;
  let hasStretchY = false;

  // Top & bottom edges (excluding corners)
  for (let x = 1; x < width - 1; x += 1) {
    const top = pixelAt(x, 0);
    if (isPureBlack(top)) hasStretchX = true;
    else if (!isTransparent(top)) invalidBorderPixelCount += 1;

    const bottom = pixelAt(x, height - 1);
    if (!isPureBlack(bottom) && !isTransparent(bottom)) {
      invalidBorderPixelCount += 1;
    }
  }

  // Left & right edges (excluding corners)
  for (let y = 1; y < height - 1; y += 1) {
    const left = pixelAt(0, y);
    if (isPureBlack(left)) hasStretchY = true;
    else if (!isTransparent(left)) invalidBorderPixelCount += 1;

    const right = pixelAt(width - 1, y);
    if (!isPureBlack(right) && !isTransparent(right)) {
      invalidBorderPixelCount += 1;
    }
  }

  return {
    valid:
      invalidCornerCount === 0 &&
      invalidBorderPixelCount === 0 &&
      hasStretchX &&
      hasStretchY,
    hasStretchX,
    hasStretchY,
    invalidCornerCount,
    invalidBorderPixelCount,
  };
}

// CRC32 table for pure-TS PNG encoding
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

/**
 * Pure TypeScript RGBA -> PNG encoder using stored zlib deflate blocks.
 * Works identically in Node (Vitest) and Browser without native dependencies.
 */
export function encodeRgbaToPng(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Uint8Array {
  const rowBytes = width * 4 + 1;
  const raw = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * rowBytes] = 0; // filter type None
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * rowBytes + 1);
  }

  // Wrap raw scanlines in valid zlib stream with uncompressed deflate blocks (max 65535 bytes/block)
  const MAX_BLOCK = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const zlib = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  zlib[0] = 0x78; // CMF
  zlib[1] = 0x01; // FLG
  let zOff = 2;
  let rOff = 0;

  for (let b = 0; b < blockCount; b += 1) {
    const len = Math.min(MAX_BLOCK, raw.length - rOff);
    const isFinal = b === blockCount - 1 ? 1 : 0;
    zlib[zOff++] = isFinal;
    zlib[zOff++] = len & 0xff;
    zlib[zOff++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    zlib[zOff++] = nlen & 0xff;
    zlib[zOff++] = (nlen >>> 8) & 0xff;
    zlib.set(raw.subarray(rOff, rOff + len), zOff);
    zOff += len;
    rOff += len;
  }

  const adler = adler32(raw);
  zlib[zOff++] = (adler >>> 24) & 0xff;
  zlib[zOff++] = (adler >>> 16) & 0xff;
  zlib[zOff++] = (adler >>> 8) & 0xff;
  zlib[zOff++] = adler & 0xff;

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array(PNG_SIGNATURE);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', zlib.subarray(0, zOff));
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let outOff = 0;
  out.set(sig, outOff);
  outOff += sig.length;
  out.set(ihdrChunk, outOff);
  outOff += ihdrChunk.length;
  out.set(idatChunk, outOff);
  outOff += idatChunk.length;
  out.set(iendChunk, outOff);
  return out;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const idx = dataUrl.indexOf(',');
  const base64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

export function bytesToDataUrl(bytes: Uint8Array, mime = 'image/png'): string {
  if (typeof btoa === 'function') {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return `data:${mime};base64,${btoa(bin)}`;
  }
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function inflateZlib(zlibData: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([
      zlibData.buffer.slice(zlibData.byteOffset, zlibData.byteOffset + zlibData.byteLength) as ArrayBuffer,
    ])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'));
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }
  throw new Error('DecompressionStream unavailable');
}

export interface DecodedPng {
  width: number;
  height: number;
  /** Straight (non-premultiplied) RGBA, 4 bytes per pixel, row-major */
  rgba: Uint8Array;
}

/**
 * Decodes an 8-bit, non-interlaced PNG (gray, gray+alpha, RGB, RGBA or indexed with tRNS)
 * into straight RGBA in pure JS/Web Streams. Returns null for formats it does not handle.
 */
export async function decodePngRgba(bytes: Uint8Array): Promise<DecodedPng | null> {
  if (!isPngBytes(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  let paletteAlpha: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    const dataStart = offset + 8;
    if (dataStart + length > bytes.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = view.getUint32(dataStart, false);
      height = view.getUint32(dataStart + 4, false);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      interlace = bytes[dataStart + 12];
    } else if (type === 'PLTE') {
      palette = bytes.subarray(dataStart, dataStart + length);
    } else if (type === 'tRNS') {
      paletteAlpha = bytes.subarray(dataStart, dataStart + length);
    } else if (type === 'IDAT') {
      idatChunks.push(bytes.subarray(dataStart, dataStart + length));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataStart + length + 4;
  }

  if (!width || !height || bitDepth !== 8 || interlace !== 0 || idatChunks.length === 0) {
    return null;
  }

  const bpp =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 3 || colorType === 0 ? 1 : 0;
  if (bpp === 0) return null;
  if (colorType === 3 && !palette) return null;

  const totalLen = idatChunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of idatChunks) {
    merged.set(c, pos);
    pos += c.length;
  }

  let raw: Uint8Array;
  try {
    raw = await inflateZlib(merged);
  } catch {
    return null;
  }

  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) return null;

  const rgba = new Uint8Array(width * height * 4);
  let prevRow = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const currRow = new Uint8Array(stride);
    for (let i = 0; i < stride; i += 1) {
      const xByte = raw[rowStart + 1 + i];
      const a = i >= bpp ? currRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let val = xByte;
      if (filter === 1) val = (xByte + a) & 0xff;
      else if (filter === 2) val = (xByte + b) & 0xff;
      else if (filter === 3) val = (xByte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (xByte + paethPredictor(a, b, c)) & 0xff;
      currRow[i] = val;
    }

    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      const s = x * bpp;
      if (colorType === 6) {
        rgba[o] = currRow[s];
        rgba[o + 1] = currRow[s + 1];
        rgba[o + 2] = currRow[s + 2];
        rgba[o + 3] = currRow[s + 3];
      } else if (colorType === 2) {
        rgba[o] = currRow[s];
        rgba[o + 1] = currRow[s + 1];
        rgba[o + 2] = currRow[s + 2];
        rgba[o + 3] = 255;
      } else if (colorType === 3) {
        const idx = currRow[s];
        const p = idx * 3;
        rgba[o] = palette![p] ?? 0;
        rgba[o + 1] = palette![p + 1] ?? 0;
        rgba[o + 2] = palette![p + 2] ?? 0;
        rgba[o + 3] = paletteAlpha && idx < paletteAlpha.length ? paletteAlpha[idx] : 255;
      } else if (colorType === 4) {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = currRow[s];
        rgba[o + 3] = currRow[s + 1];
      } else {
        rgba[o] = rgba[o + 1] = rgba[o + 2] = currRow[s];
        rgba[o + 3] = 255;
      }
    }
    prevRow = currRow;
  }

  return { width, height, rgba };
}

/** Returns the pixel at (x, y) as #RRGGBB, or null when it is out of range or mostly transparent. */
export function rgbaPixelHex(png: DecodedPng, x: number, y: number): string | null {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= png.width || py >= png.height) return null;
  const o = (py * png.width + px) * 4;
  if (png.rgba[o + 3] < 200) return null;
  const hex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${hex(png.rgba[o])}${hex(png.rgba[o + 1])}${hex(png.rgba[o + 2])}`;
}

/**
 * Decodes a PNG and returns the center pixel as #RRGGBB.
 * Used when importing `.ktheme` archives so Studio recovers the true bubble fill colors from bubble PNGs.
 */
export async function samplePngCenterHex(bytes: Uint8Array): Promise<string | null> {
  const png = await decodePngRgba(bytes);
  if (!png) return null;
  return rgbaPixelHex(png, Math.floor(png.width / 2), Math.floor(png.height / 2));
}

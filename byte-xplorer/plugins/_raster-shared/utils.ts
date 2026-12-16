export const MAX_SLICE_BYTES = 4 * 1024 * 1024; // 4 MB host readSlice ceiling
export const MAX_IMAGE_BYTES = 64 * 1024 * 1024; // 64 MB safe image preview ceiling

export type ReadSliceFn = (offset: number, length: number) => Promise<Uint8Array>;

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

export function decodeUtf8(bytes: Uint8Array): string {
  return utf8Decoder.decode(bytes);
}

export function decodeAscii(bytes: Uint8Array, start = 0, len?: number): string {
  const end = len !== undefined ? Math.min(bytes.length, start + len) : bytes.length;
  let out = "";
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export function decodePrintableText(bytes: Uint8Array): string {
  return decodeUtf8(bytes).replace(/\0+$/g, "").trim();
}

export function clipText(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen) + "…";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatCompactBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatHexOffset(offset: number, minWidth = 4): string {
  return "0x" + Math.max(0, offset).toString(16).padStart(minWidth, "0").toUpperCase();
}

export function formatHexBytes(bytes: Uint8Array, maxBytes?: number): string {
  const count = maxBytes !== undefined ? Math.min(bytes.length, maxBytes) : bytes.length;
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    parts.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
  }
  const str = parts.join(" ");
  if (maxBytes !== undefined && bytes.length > maxBytes) {
    return `${str} … (+${(bytes.length - maxBytes).toLocaleString("en-US")} B)`;
  }
  return str;
}

export function formatHexPreview(bytes: Uint8Array, totalBytes: number): string {
  const hex = formatHexBytes(bytes);
  const remaining = totalBytes - bytes.length;
  if (remaining > 0) {
    return `${hex} … (+${remaining.toLocaleString("en-US")} B)`;
  }
  return hex;
}

export function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

export function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

export function readU24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

export function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

export function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

export function toHexColor(r: number, g: number, b: number): string {
  return (
    "#" +
    r.toString(16).padStart(2, "0") +
    g.toString(16).padStart(2, "0") +
    b.toString(16).padStart(2, "0")
  ).toUpperCase();
}

export function toBlobPart(slice: Uint8Array): BlobPart {
  if (
    slice.buffer instanceof ArrayBuffer &&
    slice.byteOffset === 0 &&
    slice.byteLength === slice.buffer.byteLength
  ) {
    return slice.buffer;
  }
  const copy = new Uint8Array(slice.byteLength);
  copy.set(slice);
  return copy.buffer;
}

export function concatSlices(slices: Uint8Array[], maxBytes?: number): Uint8Array {
  let total = 0;
  for (const s of slices) {
    total += s.byteLength;
    if (maxBytes !== undefined && total >= maxBytes) break;
  }
  const len = maxBytes !== undefined ? Math.min(total, maxBytes) : total;
  const out = new Uint8Array(len);
  let written = 0;
  for (const s of slices) {
    const take = Math.min(s.byteLength, len - written);
    out.set(s.subarray(0, take), written);
    written += take;
    if (written >= len) break;
  }
  return out;
}

/**
 * Buffered random/sequential reader that never exceeds the 4 MB host readSlice limit.
 * Files <= 2 MB are fetched in a single slice; larger files page through a 512 KB window.
 */
export class BufferedSliceReader {
  readonly fileSize: number;
  private readonly readSlice: ReadSliceFn;
  private readonly isCancelled: () => boolean;
  private readonly windowSize: number;
  private buf: Uint8Array = new Uint8Array(0);
  private bufStart = 0;

  constructor(
    fileSize: number,
    readSlice: ReadSliceFn,
    isCancelled: () => boolean,
    windowSize = 512 * 1024
  ) {
    this.fileSize = Math.max(0, fileSize);
    this.readSlice = readSlice;
    this.isCancelled = isCancelled;
    this.windowSize = Math.min(MAX_SLICE_BYTES, Math.max(64 * 1024, windowSize));
  }

  get cancelled(): boolean {
    return this.isCancelled();
  }

  private async ensureWindow(offset: number, minLen: number): Promise<void> {
    if (offset < 0 || offset >= this.fileSize) return;
    const neededEnd = Math.min(this.fileSize, offset + minLen);
    if (offset >= this.bufStart && neededEnd <= this.bufStart + this.buf.length) {
      return;
    }
    const fetchLen = Math.min(
      MAX_SLICE_BYTES,
      Math.max(minLen, this.fileSize <= 2 * 1024 * 1024 ? this.fileSize - offset : this.windowSize),
      this.fileSize - offset
    );
    if (fetchLen <= 0) return;
    const slice = await this.readSlice(offset, fetchLen);
    this.bufStart = offset;
    this.buf = slice;
  }

  async readBytes(offset: number, length: number): Promise<Uint8Array> {
    if (this.isCancelled() || offset < 0 || offset >= this.fileSize || length <= 0) {
      return new Uint8Array(0);
    }
    const clampedLen = Math.min(length, this.fileSize - offset);
    if (clampedLen <= MAX_SLICE_BYTES) {
      await this.ensureWindow(offset, clampedLen);
      if (this.isCancelled()) return new Uint8Array(0);
      const localStart = offset - this.bufStart;
      if (localStart >= 0 && localStart + clampedLen <= this.buf.length) {
        return this.buf.slice(localStart, localStart + clampedLen);
      }
    }

    // Multi-slice / short-read loop (never calls readSlice > 4 MB)
    const out = new Uint8Array(clampedLen);
    let pos = 0;
    while (pos < clampedLen) {
      if (this.isCancelled()) return new Uint8Array(0);
      const step = Math.min(MAX_SLICE_BYTES, clampedLen - pos);
      const part = await this.readSlice(offset + pos, step);
      if (part.length === 0) break;
      const copyLen = Math.min(part.length, clampedLen - pos);
      out.set(part.subarray(0, copyLen), pos);
      pos += copyLen;
    }
    return pos === clampedLen ? out : out.subarray(0, pos);
  }

  async readByte(offset: number): Promise<number | null> {
    if (this.isCancelled() || offset < 0 || offset >= this.fileSize) return null;
    if (offset < this.bufStart || offset >= this.bufStart + this.buf.length) {
      await this.ensureWindow(offset, 1);
      if (this.isCancelled()) return null;
    }
    const idx = offset - this.bufStart;
    return idx >= 0 && idx < this.buf.length ? this.buf[idx] : null;
  }

  /**
   * Accesses the currently loaded buffer window starting at `offset` for fast inner-loop scanning.
   */
  async getChunkAt(offset: number): Promise<Uint8Array> {
    if (this.isCancelled() || offset < 0 || offset >= this.fileSize) {
      return new Uint8Array(0);
    }
    if (offset < this.bufStart || offset >= this.bufStart + this.buf.length) {
      await this.ensureWindow(offset, 1);
      if (this.isCancelled()) return new Uint8Array(0);
    }
    const localStart = offset - this.bufStart;
    if (localStart < 0 || localStart >= this.buf.length) return new Uint8Array(0);
    return this.buf.subarray(localStart);
  }
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

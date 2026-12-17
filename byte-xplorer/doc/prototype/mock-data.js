/* ByteXplorer — Realistic Mock Virtual Filesystem & Authentic Binary Payloads */
(function (global) {
  "use strict";

  const textEncoder = new TextEncoder();

  function asciiBytes(str) {
    return textEncoder.encode(str);
  }

  function concatBytes(...arrays) {
    const total = arrays.reduce((sum, a) => sum + a.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const a of arrays) {
      out.set(a, offset);
      offset += a.length;
    }
    return out;
  }

  function u16be(val) {
    return new Uint8Array([(val >>> 8) & 0xff, val & 0xff]);
  }

  function u32be(val) {
    return new Uint8Array([
      (val >>> 24) & 0xff,
      (val >>> 16) & 0xff,
      (val >>> 8) & 0xff,
      val & 0xff,
    ]);
  }

  function u16le(val) {
    return new Uint8Array([val & 0xff, (val >>> 8) & 0xff]);
  }

  function u32le(val) {
    return new Uint8Array([
      val & 0xff,
      (val >>> 8) & 0xff,
      (val >>> 16) & 0xff,
      (val >>> 24) & 0xff,
    ]);
  }

  // Standard IEEE 802.3 CRC-32 for genuine PNG chunks
  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function adler32(bytes) {
    let s1 = 1;
    let s2 = 0;
    for (let i = 0; i < bytes.length; i++) {
      s1 = (s1 + bytes[i]) % 65521;
      s2 = (s2 + s1) % 65521;
    }
    return ((s2 << 16) | s1) >>> 0;
  }

  // Wrap raw scanlines in a valid uncompressed zlib stream (RFC 1950 + RFC 1951 stored block)
  function zlibStore(raw) {
    const len = raw.length;
    const nlen = (~len) & 0xffff;
    const header = new Uint8Array([0x78, 0x01]);
    const blockHeader = new Uint8Array([
      0x01, // BFINAL=1, BTYPE=00 (stored)
      len & 0xff,
      (len >>> 8) & 0xff,
      nlen & 0xff,
      (nlen >>> 8) & 0xff,
    ]);
    const checksum = u32be(adler32(raw));
    return concatBytes(header, blockHeader, raw, checksum);
  }

  function pngChunk(typeStr, data) {
    const typeBytes = asciiBytes(typeStr);
    const body = concatBytes(typeBytes, data);
    return concatBytes(u32be(data.length), body, u32be(crc32(body)));
  }

  // Build a genuine, browser-renderable PNG with rich chunk structure
  function buildRealPng({ width, height, comment, pattern }) {
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // IHDR: width, height, bitDepth=8, colorType=6 (RGBA), compression=0, filter=0, interlace=0
    const ihdrData = concatBytes(
      u32be(width),
      u32be(height),
      new Uint8Array([8, 6, 0, 0, 0])
    );

    // sRGB: Perceptual (0)
    const srgbData = new Uint8Array([0]);

    // pHYs: 2835 pixels/meter (~72 DPI) x/y, unit=1 (meter)
    const physData = concatBytes(u32be(2835), u32be(2835), new Uint8Array([1]));

    // tEXt: Software\0ByteXplorer Prototype
    const textData = concatBytes(asciiBytes("Comment"), new Uint8Array([0]), asciiBytes(comment));

    // Raw RGBA scanlines (each row starts with filter byte 0)
    const rowSize = 1 + width * 4;
    const raw = new Uint8Array(height * rowSize);
    for (let y = 0; y < height; y++) {
      const rowOffset = y * rowSize;
      raw[rowOffset] = 0;
      for (let x = 0; x < width; x++) {
        const [r, g, b, a] = pattern(x, y, width, height);
        const p = rowOffset + 1 + x * 4;
        raw[p] = r;
        raw[p + 1] = g;
        raw[p + 2] = b;
        raw[p + 3] = a;
      }
    }

    const idatData = zlibStore(raw);
    return concatBytes(
      sig,
      pngChunk("IHDR", ihdrData),
      pngChunk("sRGB", srgbData),
      pngChunk("pHYs", physData),
      pngChunk("tEXt", textData),
      pngChunk("IDAT", idatData),
      pngChunk("IEND", new Uint8Array(0))
    );
  }

  // Build authentic 24-bit BGR BMP with 4-byte row padding (bottom-up scanlines)
  function buildRealBmp({ width, height, pattern }) {
    const rowRaw = width * 3;
    const rowStride = (rowRaw + 3) & ~3;
    const pixelSize = rowStride * height;
    const pixelOffset = 54;
    const fileSize = pixelOffset + pixelSize;

    const fileHeader = concatBytes(
      asciiBytes("BM"),
      u32le(fileSize),
      u16le(0),
      u16le(0),
      u32le(pixelOffset)
    );

    const dibHeader = concatBytes(
      u32le(40),        // BITMAPINFOHEADER size
      u32le(width),
      u32le(height),    // positive => bottom-up
      u16le(1),         // planes
      u16le(24),        // bpp (BGR)
      u32le(0),         // BI_RGB (uncompressed)
      u32le(pixelSize),
      u32le(2835),      // ~72 DPI X
      u32le(2835),      // ~72 DPI Y
      u32le(0),         // colors used
      u32le(0)          // important colors
    );

    const pixels = new Uint8Array(pixelSize);
    for (let y = 0; y < height; y++) {
      const dstRow = (height - 1 - y) * rowStride;
      for (let x = 0; x < width; x++) {
        const [r, g, b] = pattern(x, y, width, height);
        const p = dstRow + x * 3;
        pixels[p] = b;
        pixels[p + 1] = g;
        pixels[p + 2] = r;
      }
    }

    return concatBytes(fileHeader, dibHeader, pixels);
  }

  // Spec-compliant GIF LZW encoder -> returns [minCodeSize, ...subBlocks, 0x00]
  function encodeGifLzw(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    let dict = new Map();

    const outBytes = [];
    let bitBuf = 0;
    let bitCount = 0;

    function emit(code) {
      bitBuf |= code << bitCount;
      bitCount += codeSize;
      while (bitCount >= 8) {
        outBytes.push(bitBuf & 0xff);
        bitBuf >>>= 8;
        bitCount -= 8;
      }
    }

    emit(clearCode);
    if (indices.length > 0) {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const hit = dict.get(key);
        if (hit !== undefined) {
          prefix = hit;
        } else {
          emit(prefix);
          if (nextCode < 4096) {
            dict.set(key, nextCode);
            nextCode++;
            if (nextCode > (1 << codeSize) && codeSize < 12) {
              codeSize++;
            }
          } else {
            emit(clearCode);
            dict = new Map();
            codeSize = minCodeSize + 1;
            nextCode = eoiCode + 1;
          }
          prefix = k;
        }
      }
      emit(prefix);
    }
    emit(eoiCode);
    if (bitCount > 0) outBytes.push(bitBuf & 0xff);

    const parts = [new Uint8Array([minCodeSize])];
    for (let i = 0; i < outBytes.length; i += 255) {
      const slice = outBytes.slice(i, i + 255);
      parts.push(new Uint8Array([slice.length, ...slice]));
    }
    parts.push(new Uint8Array([0]));
    return concatBytes(...parts);
  }

  // Build authentic multi-frame animated GIF89a
  function buildRealAnimatedGif({ width, height, palette, frames, comment }) {
    const sig = asciiBytes("GIF89a");
    // 4-color palette => size bits = 1 (2^(1+1) = 4), GCT flag = 1, colorRes = 7
    const packed = 0x80 | (7 << 4) | 1;
    const lsd = concatBytes(
      u16le(width),
      u16le(height),
      new Uint8Array([packed, 0, 0])
    );
    const gct = new Uint8Array(4 * 3);
    for (let i = 0; i < 4; i++) {
      const [r, g, b] = palette[i] || [0, 0, 0];
      gct[i * 3] = r;
      gct[i * 3 + 1] = g;
      gct[i * 3 + 2] = b;
    }

    // Netscape 2.0 infinite loop application extension
    const netscapeExt = concatBytes(
      new Uint8Array([0x21, 0xff, 0x0b]),
      asciiBytes("NETSCAPE2.0"),
      new Uint8Array([0x03, 0x01, 0x00, 0x00, 0x00])
    );

    const commentBytes = asciiBytes(comment || "ByteXplorer GIF89a");
    const commentExt = concatBytes(
      new Uint8Array([0x21, 0xfe, commentBytes.length]),
      commentBytes,
      new Uint8Array([0x00])
    );

    const frameBlocks = [];
    for (const frame of frames) {
      // Graphic Control Extension (delay in 1/100s, disposal = 1)
      const gce = concatBytes(
        new Uint8Array([0x21, 0xf9, 0x04, 0x04]),
        u16le(frame.delayCs || 22),
        new Uint8Array([0x00, 0x00])
      );
      const imgDesc = concatBytes(
        new Uint8Array([0x2c]),
        u16le(0),
        u16le(0),
        u16le(width),
        u16le(height),
        new Uint8Array([0x00])
      );
      const pixels = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          pixels[y * width + x] = frame.pattern(x, y, width, height) & 3;
        }
      }
      const lzw = encodeGifLzw(pixels, 2);
      frameBlocks.push(gce, imgDesc, lzw);
    }

    return concatBytes(
      sig,
      lsd,
      gct,
      netscapeExt,
      commentExt,
      ...frameBlocks,
      new Uint8Array([0x3b])
    );
  }

  // Build authentic RIFF WebP (VP8X + VP8L lossless bitstream + XMP metadata)
  function buildRealWebP({ width, height, channels, pattern, xmpText }) {
    function riffChunk(fourcc, payload) {
      const pad = payload.length % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(0);
      return concatBytes(asciiBytes(fourcc), u32le(payload.length), payload, pad);
    }

    // VP8L lossless bitstream using 2-symbol simple prefix codes per RGBA channel
    const bytesOut = [];
    let bitBuf = 0;
    let bitCount = 0;
    function writeBits(val, n) {
      bitBuf |= (val & ((1 << n) - 1)) << bitCount;
      bitCount += n;
      while (bitCount >= 8) {
        bytesOut.push(bitBuf & 0xff);
        bitBuf >>>= 8;
        bitCount -= 8;
      }
    }
    function writeSimple2Code(s0, s1) {
      writeBits(1, 1);  // is_simple = 1
      writeBits(1, 1);  // num_symbols - 1 = 1 (2 symbols)
      writeBits(1, 1);  // is_first_8bits = 1
      writeBits(s0, 8);
      writeBits(s1, 8);
    }

    // VP8L 5-byte header: 0x2F + 14-bit (w-1) + 14-bit (h-1) + 1-bit alpha + 3-bit version(0)
    const vp8lHeader = new Uint8Array(5);
    vp8lHeader[0] = 0x2f;
    const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14) | (1 << 28);
    vp8lHeader[1] = packed & 0xff;
    vp8lHeader[2] = (packed >>> 8) & 0xff;
    vp8lHeader[3] = (packed >>> 16) & 0xff;
    vp8lHeader[4] = (packed >>> 24) & 0xff;

    writeBits(0, 1); // no transforms
    writeBits(0, 1); // no color cache
    writeBits(0, 1); // single prefix code group
    // Order: Green, Red, Blue, Alpha, Distance
    writeSimple2Code(channels.g[0], channels.g[1]);
    writeSimple2Code(channels.r[0], channels.r[1]);
    writeSimple2Code(channels.b[0], channels.b[1]);
    writeSimple2Code(channels.a[0], channels.a[1]);
    // Distance: 1 symbol (0)
    writeBits(1, 1);
    writeBits(0, 1);
    writeBits(0, 1);
    writeBits(0, 1);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [rb, gb, bb, ab] = pattern(x, y, width, height);
        writeBits(gb, 1);
        writeBits(rb, 1);
        writeBits(bb, 1);
        writeBits(ab, 1);
      }
    }
    if (bitCount > 0) bytesOut.push(bitBuf & 0xff);

    const vp8lPayload = concatBytes(vp8lHeader, new Uint8Array(bytesOut));

    // VP8X extended header (10 bytes): flags (Alpha 0x10 | XMP 0x04), 3 reserved, 24-bit w-1, 24-bit h-1
    const wMinus1 = width - 1;
    const hMinus1 = height - 1;
    const vp8xPayload = new Uint8Array([
      0x14, 0x00, 0x00, 0x00,
      wMinus1 & 0xff, (wMinus1 >>> 8) & 0xff, (wMinus1 >>> 16) & 0xff,
      hMinus1 & 0xff, (hMinus1 >>> 8) & 0xff, (hMinus1 >>> 16) & 0xff,
    ]);

    const xmpPayload = asciiBytes(
      xmpText ||
        '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description dc:creator="ByteXplorer Prototype"/></rdf:RDF></x:xmpmeta>'
    );

    const body = concatBytes(
      asciiBytes("WEBP"),
      riffChunk("VP8X", vp8xPayload),
      riffChunk("VP8L", vp8lPayload),
      riffChunk("XMP ", xmpPayload)
    );
    return concatBytes(asciiBytes("RIFF"), u32le(body.length), body);
  }

  // Build authentic multi-resolution ICO (16x16 BMP/DIB + 32x32 PNG + 48x48 PNG)
  function buildRealIco() {
    // Entry 0: 16x16 32-bit BGRA DIB + 1-bit AND mask (height doubled to 32 per ICO spec)
    const w0 = 16;
    const h0 = 16;
    const dibHdr = concatBytes(
      u32le(40),
      u32le(w0),
      u32le(h0 * 2),
      u16le(1),
      u16le(32),
      u32le(0),
      u32le(w0 * h0 * 4),
      u32le(0), u32le(0), u32le(0), u32le(0)
    );
    const xorMask = new Uint8Array(w0 * h0 * 4);
    for (let y = 0; y < h0; y++) {
      for (let x = 0; x < w0; x++) {
        const dst = ((h0 - 1 - y) * w0 + x) * 4;
        const border = x === 0 || y === 0 || x === w0 - 1 || y === h0 - 1;
        const corner = (x === 0 || x === w0 - 1) && (y === 0 || y === h0 - 1);
        if (corner) {
          xorMask[dst] = 0; xorMask[dst + 1] = 0; xorMask[dst + 2] = 0; xorMask[dst + 3] = 0;
        } else if (border) {
          xorMask[dst] = 27; xorMask[dst + 1] = 24; xorMask[dst + 2] = 24; xorMask[dst + 3] = 255;
        } else if (x >= 4 && x <= 11 && y >= 4 && y <= 11) {
          xorMask[dst] = 235; xorMask[dst + 1] = 99; xorMask[dst + 2] = 37; xorMask[dst + 3] = 255;
        } else {
          xorMask[dst] = 245; xorMask[dst + 1] = 244; xorMask[dst + 2] = 244; xorMask[dst + 3] = 255;
        }
      }
    }
    const andRowStride = Math.ceil(w0 / 32) * 4; // 4 bytes per row for 16px
    const andMask = new Uint8Array(andRowStride * h0);
    const dibEntryPayload = concatBytes(dibHdr, xorMask, andMask);

    // Entry 1: 32x32 embedded PNG
    const png32 = buildRealPng({
      width: 32,
      height: 32,
      comment: "ICO Embedded 32x32 PNG",
      pattern: (x, y, w, h) => {
        const dx = x - w / 2 + 0.5;
        const dy = y - h / 2 + 0.5;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 14.5) return [0, 0, 0, 0];
        if (dist > 12.2) return [24, 24, 27, 255];
        if (Math.abs(x - y) <= 2 || Math.abs(x + y - 31) <= 2) return [37, 99, 235, 255];
        return [244, 244, 245, 255];
      },
    });

    // Entry 2: 48x48 embedded PNG
    const png48 = buildRealPng({
      width: 48,
      height: 48,
      comment: "ICO Embedded 48x48 PNG",
      pattern: (x, y, w, h) => {
        const rx = Math.abs(x - w / 2 + 0.5);
        const ry = Math.abs(y - h / 2 + 0.5);
        if (rx > 21 || ry > 21 || (rx > 17 && ry > 17)) return [0, 0, 0, 0];
        if (rx > 19 || ry > 19) return [24, 24, 27, 255];
        if (rx < 9 && ry < 9) return [16, 185, 129, 255];
        if (rx < 14 && ry < 14) return [24, 24, 27, 255];
        return [244, 244, 245, 255];
      },
    });

    const entries = [
      { width: 16, height: 16, bpp: 32, data: dibEntryPayload },
      { width: 32, height: 32, bpp: 32, data: png32 },
      { width: 48, height: 48, bpp: 32, data: png48 },
    ];

    const iconDir = concatBytes(u16le(0), u16le(1), u16le(entries.length));
    let dataOffset = 6 + entries.length * 16;
    const dirEntries = [];
    for (const e of entries) {
      dirEntries.push(
        concatBytes(
          new Uint8Array([e.width & 0xff, e.height & 0xff, 0, 0]),
          u16le(1),
          u16le(e.bpp),
          u32le(e.data.length),
          u32le(dataOffset)
        )
      );
      dataOffset += e.data.length;
    }

    return concatBytes(iconDir, ...dirEntries, ...entries.map((e) => e.data));
  }

  // Wrap a single DIB entry from an ICO into a standalone 1-entry .ico Blob so browser renders it cleanly
  function extractSingleIcoEntryBytes(icoBytes, entry) {
    const payload = icoBytes.slice(entry.payloadOffset, entry.payloadOffset + entry.payloadSize);
    if (entry.encoding === "PNG") {
      return { bytes: payload, mime: "image/png" };
    }
    const header = concatBytes(
      u16le(0), u16le(1), u16le(1),
      new Uint8Array([entry.width === 256 ? 0 : entry.width, entry.height === 256 ? 0 : entry.height, entry.colorCount || 0, 0]),
      u16le(entry.planes || 1),
      u16le(entry.bpp || 32),
      u32le(payload.length),
      u32le(22)
    );
    return { bytes: concatBytes(header, payload), mime: "image/x-icon" };
  }

  // Build authentic Baseline DCT JPEG (SOI + APP0 JFIF + APP1 EXIF + COM + DQT + SOF0 + DHT + SOS + EOI)
  function buildRealJpeg({ cols, rows, comment, colorAt }) {
    const width = cols * 8;
    const height = rows * 8;

    function seg(markerByte, payload) {
      return concatBytes(
        new Uint8Array([0xff, markerByte]),
        u16be(payload.length + 2),
        payload
      );
    }

    // APP0: JFIF 1.01, 72x72 DPI
    const app0 = seg(
      0xe0,
      concatBytes(
        asciiBytes("JFIF\0"),
        new Uint8Array([1, 1, 1]), // v1.01, units=DPI
        u16be(72),
        u16be(72),
        new Uint8Array([0, 0])
      )
    );

    // APP1: Real EXIF (TIFF Little-Endian header + IFD0 with Make, Model, Orientation, Software)
    const makeStr = asciiBytes("ByteXplorer\0");
    const modelStr = asciiBytes("ProtoCam DCT\0");
    const swStr = asciiBytes("ByteXplorer Prototype\0");
    const ifdCount = 4;
    const strBase = 8 + 2 + ifdCount * 12 + 4; // TIFF offset of string area
    const makeOff = strBase;
    const modelOff = makeOff + makeStr.length;
    const swOff = modelOff + modelStr.length;

    const ifdEntry = (tag, type, count, valOrOff) =>
      concatBytes(u16le(tag), u16le(type), u32le(count), u32le(valOrOff));

    const exifTiff = concatBytes(
      asciiBytes("II"),
      u16le(42),
      u32le(8),
      u16le(ifdCount),
      ifdEntry(0x010f, 2, makeStr.length, makeOff),   // Make
      ifdEntry(0x0110, 2, modelStr.length, modelOff), // Model
      ifdEntry(0x0112, 3, 1, 1),                      // Orientation = Top-Left
      ifdEntry(0x0131, 2, swStr.length, swOff),       // Software
      u32le(0),
      makeStr,
      modelStr,
      swStr
    );
    const app1 = seg(0xe1, concatBytes(asciiBytes("Exif\0\0"), exifTiff));

    // COM: Comment
    const com = seg(0xfe, asciiBytes(comment || "ByteXplorer Baseline DCT JPEG"));

    // DQT: Quantization table 0 (Y) & table 1 (Cb/Cr) — DC quant = 8 for exact DC math
    const qTable = new Uint8Array(64).fill(16);
    qTable[0] = 8;
    const dqt = seg(
      0xdb,
      concatBytes(new Uint8Array([0x00]), qTable, new Uint8Array([0x01]), qTable)
    );

    // SOF0: Baseline DCT, 8-bit, 3 components Y/Cb/Cr (4:4:4 sampling 1x1)
    const sof0 = seg(
      0xc0,
      concatBytes(
        new Uint8Array([8]),
        u16be(height),
        u16be(width),
        new Uint8Array([
          3,
          1, 0x11, 0, // Y:  1x1, Q0
          2, 0x11, 1, // Cb: 1x1, Q1
          3, 0x11, 1, // Cr: 1x1, Q1
        ])
      )
    );

    // DHT: Standard Luminance DC table (categories 0..11) + minimal 2-symbol AC table (EOB = 00)
    const dcBits = new Uint8Array([0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]);
    const dcVals = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const acBits = new Uint8Array([0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const acVals = new Uint8Array([0x00, 0x01]);
    const dht = seg(
      0xc4,
      concatBytes(
        new Uint8Array([0x00]), dcBits, dcVals, // DC table 0
        new Uint8Array([0x10]), acBits, acVals  // AC table 0
      )
    );

    // Build canonical DC Huffman code table
    const dcCode = new Array(12);
    const dcLen = new Array(12);
    let code = 0;
    let idx = 0;
    for (let bits = 1; bits <= 16; bits++) {
      for (let k = 0; k < dcBits[bits - 1]; k++) {
        dcCode[dcVals[idx]] = code;
        dcLen[dcVals[idx]] = bits;
        code++;
        idx++;
      }
      code <<= 1;
    }

    // SOS header
    const sosHeader = seg(
      0xda,
      new Uint8Array([
        3,
        1, 0x00, // Y  -> DC 0 / AC 0
        2, 0x00, // Cb -> DC 0 / AC 0
        3, 0x00, // Cr -> DC 0 / AC 0
        0, 63, 0,
      ])
    );

    // Entropy-coded scan data (MSB-first bit writer with 0xFF -> 0xFF 0x00 byte stuffing)
    const scanBytes = [];
    let bitBuf = 0;
    let bitCnt = 0;
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bitBuf = (bitBuf << 1) | ((val >>> i) & 1);
        bitCnt++;
        if (bitCnt === 8) {
          scanBytes.push(bitBuf);
          if (bitBuf === 0xff) scanBytes.push(0x00);
          bitBuf = 0;
          bitCnt = 0;
        }
      }
    }

    function encodeDcDiff(diff) {
      if (diff === 0) {
        pushBits(dcCode[0], dcLen[0]);
        return;
      }
      const abs = Math.abs(diff);
      let cat = 0;
      let tmp = abs;
      while (tmp > 0) {
        cat++;
        tmp >>= 1;
      }
      pushBits(dcCode[cat], dcLen[cat]);
      const mag = diff > 0 ? diff : diff + ((1 << cat) - 1);
      pushBits(mag, cat);
    }

    let prevY = 0;
    let prevCb = 0;
    let prevCr = 0;

    for (let by = 0; by < rows; by++) {
      for (let bx = 0; bx < cols; bx++) {
        const [r, g, b] = colorAt(bx, by, cols, rows);
        const yVal = Math.max(-128, Math.min(127, Math.round(0.299 * r + 0.587 * g + 0.114 * b - 128)));
        const cbVal = Math.max(-128, Math.min(127, Math.round(-0.168736 * r - 0.331264 * g + 0.5 * b)));
        const crVal = Math.max(-128, Math.min(127, Math.round(0.5 * r - 0.418688 * g - 0.081312 * b)));

        encodeDcDiff(yVal - prevY);
        pushBits(0, 2); // AC EOB (00)
        prevY = yVal;

        encodeDcDiff(cbVal - prevCb);
        pushBits(0, 2);
        prevCb = cbVal;

        encodeDcDiff(crVal - prevCr);
        pushBits(0, 2);
        prevCr = crVal;
      }
    }

    if (bitCnt > 0) {
      pushBits((1 << (8 - bitCnt)) - 1, 8 - bitCnt);
    }

    return concatBytes(
      new Uint8Array([0xff, 0xd8]), // SOI
      app0,
      app1,
      com,
      dqt,
      sof0,
      dht,
      sosHeader,
      new Uint8Array(scanBytes),
      new Uint8Array([0xff, 0xd9])  // EOI
    );
  }

  // Build authentic UTF-8 XML SVG vector sample
  function buildRealSvg() {
    const svgText = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">',
      '  <title>ByteXplorer Vector Mark</title>',
      '  <defs>',
      '    <linearGradient id="bx-grad" x1="0%" y1="0%" x2="100%" y2="100%">',
      '      <stop offset="0%" stop-color="#2563EB"/>',
      '      <stop offset="100%" stop-color="#059669"/>',
      '    </linearGradient>',
      '  </defs>',
      '  <rect x="12" y="12" width="136" height="136" rx="24" fill="#18181B"/>',
      '  <rect x="26" y="26" width="108" height="108" rx="14" fill="none" stroke="url(#bx-grad)" stroke-width="5"/>',
      '  <g id="hex-grid" fill="#FAFAFA">',
      '    <circle cx="56" cy="58" r="10"/>',
      '    <circle cx="104" cy="58" r="10" fill="#3B82F6"/>',
      '    <path d="M46 92 H114 L100 112 H60 Z" fill="url(#bx-grad)"/>',
      '  </g>',
      '</svg>',
      '',
    ].join("\n");
    return asciiBytes(svgText);
  }

  // RFC 1951 Fixed-Huffman Deflate compressor + synchronous inflater (authentic method=8 ZIP streams)
  const FIXED_LIT_LEN_DECODE = (() => {
    const lengths = new Uint8Array(288);
    for (let i = 0; i <= 143; i++) lengths[i] = 8;
    for (let i = 144; i <= 255; i++) lengths[i] = 9;
    for (let i = 256; i <= 279; i++) lengths[i] = 7;
    for (let i = 280; i <= 287; i++) lengths[i] = 8;
    return lengths;
  })();

  const FIXED_DIST_DECODE = new Uint8Array(32).fill(5);

  function buildHuffmanTable(codeLengths) {
    let maxBits = 0;
    for (let i = 0; i < codeLengths.length; i++) {
      if (codeLengths[i] > maxBits) maxBits = codeLengths[i];
    }
    const blCount = new Uint16Array(maxBits + 1);
    for (let i = 0; i < codeLengths.length; i++) {
      const len = codeLengths[i];
      if (len > 0) blCount[len]++;
    }
    const nextCode = new Uint16Array(maxBits + 1);
    let code = 0;
    for (let bits = 1; bits <= maxBits; bits++) {
      code = (code + blCount[bits - 1]) << 1;
      nextCode[bits] = code;
    }
    const map = new Map();
    for (let sym = 0; sym < codeLengths.length; sym++) {
      const len = codeLengths[sym];
      if (len > 0) {
        const c = nextCode[len]++;
        map.set((len << 16) | c, sym);
      }
    }
    return { map, maxBits };
  }

  const FIXED_LIT_TABLE = buildHuffmanTable(FIXED_LIT_LEN_DECODE);
  const FIXED_DIST_TABLE = buildHuffmanTable(FIXED_DIST_DECODE);

  const LEN_BASE = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31,
    35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
  ];
  const LEN_EXTRA = [
    0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
    3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
  ];
  const DIST_BASE = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193,
    257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
  ];
  const DIST_EXTRA = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6,
    7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
  ];

  function deflateRawFixed(raw) {
    const out = [];
    let bitBuf = 0;
    let bitCount = 0;

    function writeBitsLsb(val, count) {
      bitBuf |= (val & ((1 << count) - 1)) << bitCount;
      bitCount += count;
      while (bitCount >= 8) {
        out.push(bitBuf & 0xff);
        bitBuf >>>= 8;
        bitCount -= 8;
      }
    }

    function writeCodeMsb(code, len) {
      for (let i = len - 1; i >= 0; i--) {
        writeBitsLsb((code >>> i) & 1, 1);
      }
    }

    function writeFixedLitLen(sym) {
      if (sym <= 143) writeCodeMsb(0x30 + sym, 8);
      else if (sym <= 255) writeCodeMsb(0x190 + (sym - 144), 9);
      else if (sym <= 279) writeCodeMsb(sym - 256, 7);
      else writeCodeMsb(0xc0 + (sym - 280), 8);
    }

    function findLenCode(length) {
      for (let i = LEN_BASE.length - 1; i >= 0; i--) {
        if (length >= LEN_BASE[i]) return i;
      }
      return 0;
    }

    function findDistCode(dist) {
      for (let i = DIST_BASE.length - 1; i >= 0; i--) {
        if (dist >= DIST_BASE[i]) return i;
      }
      return 0;
    }

    // BFINAL=1, BTYPE=01 (fixed Huffman)
    writeBitsLsb(1, 1);
    writeBitsLsb(1, 2);

    let pos = 0;
    while (pos < raw.length) {
      let bestLen = 0;
      let bestDist = 0;
      const maxScanStart = Math.max(0, pos - 4096);
      const maxMatchLen = Math.min(258, raw.length - pos);

      if (maxMatchLen >= 3) {
        for (let cand = pos - 1; cand >= maxScanStart; cand--) {
          if (raw[cand] !== raw[pos] || raw[cand + 1] !== raw[pos + 1] || raw[cand + 2] !== raw[pos + 2]) {
            continue;
          }
          let len = 3;
          while (len < maxMatchLen && raw[cand + len] === raw[pos + len]) len++;
          if (len > bestLen) {
            bestLen = len;
            bestDist = pos - cand;
            if (bestLen >= 64) break;
          }
        }
      }

      if (bestLen >= 3) {
        const lc = findLenCode(bestLen);
        writeFixedLitLen(257 + lc);
        if (LEN_EXTRA[lc] > 0) writeBitsLsb(bestLen - LEN_BASE[lc], LEN_EXTRA[lc]);
        const dc = findDistCode(bestDist);
        writeCodeMsb(dc, 5);
        if (DIST_EXTRA[dc] > 0) writeBitsLsb(bestDist - DIST_BASE[dc], DIST_EXTRA[dc]);
        pos += bestLen;
      } else {
        writeFixedLitLen(raw[pos]);
        pos++;
      }
    }

    writeFixedLitLen(256); // End of block
    if (bitCount > 0) out.push(bitBuf & 0xff);
    return new Uint8Array(out);
  }

  function inflateRawSync(comp) {
    if (!comp || comp.length === 0) return new Uint8Array(0);
    const out = [];
    let bytePos = 0;
    let bitBuf = 0;
    let bitCount = 0;

    function readBitsLsb(count) {
      while (bitCount < count) {
        if (bytePos >= comp.length) throw new Error("Truncated deflate stream");
        bitBuf |= comp[bytePos++] << bitCount;
        bitCount += 8;
      }
      const val = bitBuf & ((1 << count) - 1);
      bitBuf >>>= count;
      bitCount -= count;
      return val;
    }

    function decodeSym(table) {
      let code = 0;
      for (let len = 1; len <= table.maxBits; len++) {
        code = (code << 1) | readBitsLsb(1);
        const hit = table.map.get((len << 16) | code);
        if (hit !== undefined) return hit;
      }
      throw new Error("Invalid Huffman code in deflate stream");
    }

    const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

    let bfinal = 0;
    while (!bfinal) {
      bfinal = readBitsLsb(1);
      const btype = readBitsLsb(2);

      if (btype === 0) {
        // Stored block: align to byte boundary
        bitBuf = 0;
        bitCount = 0;
        if (bytePos + 4 > comp.length) throw new Error("Truncated stored block");
        const len = comp[bytePos] | (comp[bytePos + 1] << 8);
        bytePos += 4;
        for (let i = 0; i < len && bytePos < comp.length; i++) {
          out.push(comp[bytePos++]);
        }
      } else if (btype === 1 || btype === 2) {
        let litTable = FIXED_LIT_TABLE;
        let distTable = FIXED_DIST_TABLE;

        if (btype === 2) {
          const hlit = readBitsLsb(5) + 257;
          const hdist = readBitsLsb(5) + 1;
          const hclen = readBitsLsb(4) + 4;
          const clLens = new Uint8Array(19);
          for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = readBitsLsb(3);
          const clTable = buildHuffmanTable(clLens);

          const totalCodes = hlit + hdist;
          const allLens = new Uint8Array(totalCodes);
          let idx = 0;
          while (idx < totalCodes) {
            const s = decodeSym(clTable);
            if (s < 16) {
              allLens[idx++] = s;
            } else if (s === 16) {
              const rep = readBitsLsb(2) + 3;
              const prev = idx > 0 ? allLens[idx - 1] : 0;
              for (let r = 0; r < rep && idx < totalCodes; r++) allLens[idx++] = prev;
            } else if (s === 17) {
              const rep = readBitsLsb(3) + 3;
              for (let r = 0; r < rep && idx < totalCodes; r++) allLens[idx++] = 0;
            } else if (s === 18) {
              const rep = readBitsLsb(7) + 11;
              for (let r = 0; r < rep && idx < totalCodes; r++) allLens[idx++] = 0;
            }
          }
          litTable = buildHuffmanTable(allLens.subarray(0, hlit));
          distTable = buildHuffmanTable(allLens.subarray(hlit));
        }

        while (true) {
          const sym = decodeSym(litTable);
          if (sym < 256) {
            out.push(sym);
          } else if (sym === 256) {
            break;
          } else {
            const lc = sym - 257;
            const length = LEN_BASE[lc] + (LEN_EXTRA[lc] > 0 ? readBitsLsb(LEN_EXTRA[lc]) : 0);
            const dc = decodeSym(distTable);
            const dist = DIST_BASE[dc] + (DIST_EXTRA[dc] > 0 ? readBitsLsb(DIST_EXTRA[dc]) : 0);
            const startIdx = out.length - dist;
            for (let i = 0; i < length; i++) {
              out.push(out[startIdx + i] || 0);
            }
          }
        }
      } else {
        throw new Error("Invalid deflate block type");
      }
    }

    return new Uint8Array(out);
  }

  // Build authentic ZIP-container bytes (supports Stored method=0 & Deflate method=8, UTF-8 text or binary Uint8Array)
  function buildMockZipBytes(entries, commentStr = "") {
    const localParts = [];
    const centralParts = [];
    const entryOffsets = {};
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = asciiBytes(entry.name);
      const rawBytes = entry.bytes instanceof Uint8Array ? entry.bytes : asciiBytes(entry.content || "");
      const crc = crc32(rawBytes);
      let method = 0;
      let storedBytes = rawBytes;

      if (entry.compress !== false && rawBytes.length > 48 && !entry.bytes) {
        const deflated = deflateRawFixed(rawBytes);
        if (deflated.length + 8 < rawBytes.length) {
          method = 8;
          storedBytes = deflated;
        }
      } else if (entry.compress === true && rawBytes.length > 0) {
        const deflated = deflateRawFixed(rawBytes);
        if (deflated.length < rawBytes.length) {
          method = 8;
          storedBytes = deflated;
        }
      }

      const dosTime = entry.dosTime || 0x6240; // 12:18:00
      const dosDate = entry.dosDate || 0x5d90; // 2026-12-16
      const utf8Flag = 0x0800; // bit 11: UTF-8 filename
      entryOffsets[entry.name] = offset;

      const localHeader = concatBytes(
        new Uint8Array([0x50, 0x4b, 0x03, 0x04]), // PK\x03\x04
        u16le(20), // version needed (2.0)
        u16le(utf8Flag),
        u16le(method),
        u16le(dosTime),
        u16le(dosDate),
        u32le(crc),
        u32le(storedBytes.length),
        u32le(rawBytes.length),
        u16le(nameBytes.length),
        u16le(0),
        nameBytes,
        storedBytes
      );

      const centralHeader = concatBytes(
        new Uint8Array([0x50, 0x4b, 0x01, 0x02]), // PK\x01\x02
        u16le(20),
        u16le(20),
        u16le(utf8Flag),
        u16le(method),
        u16le(dosTime),
        u16le(dosDate),
        u32le(crc),
        u32le(storedBytes.length),
        u32le(rawBytes.length),
        u16le(nameBytes.length),
        u16le(0),
        u16le(0),
        u16le(0),
        u16le(0),
        u32le(0),
        u32le(offset),
        nameBytes
      );

      localParts.push(localHeader);
      centralParts.push(centralHeader);
      offset += localHeader.length;
    }

    const commentBytes = commentStr ? asciiBytes(commentStr) : new Uint8Array(0);
    const centralDir = concatBytes(...centralParts);
    const eocd = concatBytes(
      new Uint8Array([0x50, 0x4b, 0x05, 0x06]), // PK\x05\x06
      u16le(0),
      u16le(0),
      u16le(entries.length),
      u16le(entries.length),
      u32le(centralDir.length),
      u32le(offset),
      u16le(commentBytes.length),
      commentBytes
    );

    return {
      bytes: concatBytes(...localParts, centralDir, eocd),
      entryOffsets,
    };
  }

  function buildMockPptxBytes(entries) {
    return buildMockZipBytes(entries.map((e) => ({ ...e, compress: false })));
  }

  // Generate PNG assets
  const iconPngBytes = buildRealPng({
    width: 16,
    height: 16,
    comment: "ByteXplorer App Icon 16x16 RGBA",
    pattern: (x, y, w, h) => {
      const border = x === 0 || y === 0 || x === w - 1 || y === h - 1;
      if (border) return [24, 24, 27, 255];
      const inner = x >= 3 && x <= 12 && y >= 3 && y <= 12;
      if (!inner) return [244, 244, 245, 255];
      // Geometric "B" / hex glyph pattern
      const isGlyph =
        x === 4 ||
        (y === 4 && x <= 10) ||
        (y === 8 && x <= 10) ||
        (y === 11 && x <= 10) ||
        (x === 11 && ((y >= 5 && y <= 7) || (y >= 9 && y <= 10)));
      return isGlyph ? [24, 24, 27, 255] : [228, 228, 231, 255];
    },
  });

  const bannerPngBytes = buildRealPng({
    width: 24,
    height: 16,
    comment: "UI Grid Wireframe Tile 24x16",
    pattern: (x, y) => {
      const grid = x % 6 === 0 || y % 4 === 0;
      if (grid) return [113, 113, 122, 255];
      if ((x > 6 && x < 18) && (y > 4 && y < 12)) {
        return [24, 24, 27, 255];
      }
      if ((x + y) % 2 === 0) return [244, 244, 245, 255];
      return [255, 255, 255, 0]; // transparent pixels to show checkerboard
    },
  });

  // Generate JPEG asset (64x48 crisp 8x8 color-mosaic card with EXIF + JFIF)
  const photoJpgBytes = buildRealJpeg({
    cols: 8,
    rows: 6,
    comment: "ByteXplorer Baseline DCT JPEG 64x48",
    colorAt: (bx, by, cols, rows) => {
      if (by === 0 || by === rows - 1 || bx === 0 || bx === cols - 1) {
        return [24, 24, 27];
      }
      if (by === 1) return [37 + bx * 18, 99 + bx * 14, 235 - bx * 12];
      if (by === 2) return [16 + bx * 20, 185 - bx * 8, 129 + bx * 10];
      if (by === 3) return [217, 119 + bx * 12, 6 + bx * 18];
      return [244 - bx * 16, 244 - bx * 14, 245 - bx * 10];
    },
  });

  // Generate Animated GIF89a asset (16x16 4-frame pulsing square loader)
  const loaderGifBytes = buildRealAnimatedGif({
    width: 16,
    height: 16,
    comment: "ByteXplorer 4-Frame Animated GIF",
    palette: [
      [244, 244, 245], // 0: bg light
      [24, 24, 27],    // 1: dark border
      [37, 99, 235],   // 2: blue active block
      [16, 185, 129],  // 3: emerald trail block
    ],
    frames: [0, 1, 2, 3].map((step) => ({
      delayCs: 24, // 240ms
      pattern: (x, y, w, h) => {
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return 1;
        const qx = x < 8 ? 0 : 1;
        const qy = y < 8 ? 0 : 1;
        const order = [0, 1, 3, 2]; // clockwise quadrant index
        const qIdx = order[qy * 2 + qx];
        const inCell = x >= 2 && x <= 13 && y >= 2 && y <= 13 && x !== 7 && x !== 8 && y !== 7 && y !== 8;
        if (!inCell) return 0;
        if (qIdx === step) return 2;
        if (qIdx === (step + 3) % 4) return 3;
        return 0;
      },
    })),
  });

  // Generate Lossless WebP asset (24x24 RIFF + VP8X + VP8L + XMP with alpha)
  const badgeWebpBytes = buildRealWebP({
    width: 24,
    height: 24,
    channels: {
      r: [24, 244],
      g: [99, 244],
      b: [235, 244],
      a: [0, 255],
    },
    pattern: (x, y, w, h) => {
      const dx = x - w / 2 + 0.5;
      const dy = y - h / 2 + 0.5;
      const r2 = dx * dx + dy * dy;
      if (r2 > 125) return [1, 1, 1, 0]; // transparent corners
      if (r2 > 92) return [0, 0, 0, 1];  // blue outer ring
      const stripe = ((x + y) % 4) === 0;
      if (r2 < 24) return [0, 1, 0, 1];  // bright cyan center
      return stripe ? [0, 0, 0, 1] : [1, 1, 1, 1];
    },
  });

  // Generate 24-bit BMP asset (18x14 -> 54B raw row + 2B padding per row = 56B stride)
  const retroBmpBytes = buildRealBmp({
    width: 18,
    height: 14,
    pattern: (x, y, w, h) => {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return [24, 24, 27];
      if ((Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0) {
        return [217, 119, 6]; // amber tile
      }
      return [250, 250, 250];
    },
  });

  // Generate Multi-Resolution ICO asset (16x16 DIB + 32x32 PNG + 48x48 PNG)
  const appMultiIcoBytes = buildRealIco();

  // Generate SVG Vector asset
  const vectorMarkSvgBytes = buildRealSvg();

  // Edge-case 1: Genuine WebP bytes hidden behind a mismatched .dat extension (Magic-first sniffing demo)
  const mysteryWebpBytes = buildRealWebP({
    width: 20,
    height: 20,
    channels: {
      r: [16, 244],
      g: [185, 244],
      b: [129, 244],
      a: [0, 255],
    },
    pattern: (x, y, w, h) => {
      const border = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
      if (border) return [0, 0, 0, 1];
      const diag = Math.abs(x - y) <= 2 || Math.abs(x + y - (w - 1)) <= 2;
      return diag ? [0, 0, 0, 1] : [1, 1, 1, 1];
    },
    xmpText: '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description dc:title="Sniffed Despite .dat Extension"/></rdf:RDF></x:xmpmeta>',
  });

  // Edge-case 2: Corrupted header .jpg file (validates non-crashing format error UI)
  const corruptJpgBytes = concatBytes(
    new Uint8Array([0x00, 0x00, 0xde, 0xad, 0xbe, 0xef, 0x42, 0x58]),
    asciiBytes("CORRUPTED_JPEG_HEADER_SAMPLE_PAYLOAD_FOR_ERROR_PREVIEW\0"),
    new Uint8Array(64).map((_, i) => (i * 29 + 7) & 0xff)
  );

  // Generate realistic OOXML PPTX deck (slides, notes, docProps, theme, rels, embedded PNG media)
  const pptxEntries = [
    {
      name: "[Content_Types].xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>',
    },
    {
      name: "_rels/.rels",
      content: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>',
    },
    {
      name: "docProps/core.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"><dc:title>ByteXplorer 架构与扩展设计</dc:title><dc:creator>ByteXplorer Team</dc:creator><cp:lastModifiedBy>Qingm</cp:lastModifiedBy><cp:revision>7</cp:revision><dcterms:created>2026-12-10T09:15:00Z</dcterms:created><dcterms:modified>2026-12-15T20:04:00Z</dcterms:modified></cp:coreProperties>',
    },
    {
      name: "docProps/app.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Office PowerPoint</Application><AppVersion>16.0000</AppVersion><PresentationFormat>Widescreen (16:9)</PresentationFormat><Slides>4</Slides><Notes>4</Notes><HiddenSlides>0</HiddenSlides><Words>164</Words></Properties>',
    },
    {
      name: "ppt/presentation.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/><p:sldId id="258" r:id="rId4"/><p:sldId id="259" r:id="rId5"/></p:sldIdLst></p:presentation>',
    },
    {
      name: "ppt/theme/theme1.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Zinc Minimal"><a:themeElements><a:clrScheme name="ByteXplorer Zinc"><a:dk1><a:srgbClr val="18181B"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:accent1><a:srgbClr val="2563EB"/></a:accent1><a:accent2><a:srgbClr val="059669"/></a:accent2><a:accent3><a:srgbClr val="D97706"/></a:accent3><a:accent4><a:srgbClr val="7C3AED"/></a:accent4></a:clrScheme><a:fontScheme name="Modern Sans"><a:majorFont><a:latin typeface="Inter"/></a:majorFont><a:minorFont><a:latin typeface="JetBrains Mono"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>',
    },
    {
      name: "ppt/slides/slide1.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:sld><p:cSld name="Cover"><p:spTree><p:sp><a:t>ByteXplorer 架构与扩展设计</a:t><a:t>面向开发者的桌面文件浏览器与二进制结构检查器</a:t></p:sp><p:pic name="app-icon.png" r:embed="rId2"/></p:spTree></p:cSld></p:sld>',
    },
    {
      name: "ppt/slides/slide2.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:sld><p:cSld name="Pipeline"><p:spTree><p:sp><a:t>可扩展预览管线</a:t><a:t>文件树导航 -> 文件头嗅探 (Magic) -> 专属解析器插件 -> Hex 字节联动</a:t></p:sp></p:spTree></p:cSld></p:sld>',
    },
    {
      name: "ppt/slides/slide3.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:sld><p:cSld name="Metrics"><p:spTree><p:sp><a:t>核心性能目标</a:t><a:t>&lt; 16ms 虚拟滚动 | Zero-Copy mmap | 100% 键盘导航</a:t></p:sp><p:pic name="wireframe-grid.png" r:embed="rId2"/></p:spTree></p:cSld></p:sld>',
    },
    {
      name: "ppt/slides/slide4.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:sld><p:cSld name="Roadmap"><p:spTree><p:sp><a:t>内置格式解析器规划</a:t><a:t>PNG / PPTX / WASM / Text / Hex</a:t></p:sp></p:spTree></p:cSld></p:sld>',
    },
    {
      name: "ppt/slides/_rels/slide4.xml.rels",
      content: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://tauri.app/v2/" TargetMode="External"/></Relationships>',
    },
    {
      name: "ppt/notesSlides/notesSlide1.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:notes><a:t>开场强调 ByteXplorer 将日常文件管理与底层字节结构分析统一在同一双栏界面中。</a:t></p:notes>',
    },
    {
      name: "ppt/notesSlides/notesSlide2.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:notes><a:t>重点演示 8 KB 头部嗅探机制：无需扩展名即可识别文本、PNG、ZIP/PPTX，并自动匹配插件。</a:t></p:notes>',
    },
    {
      name: "ppt/notesSlides/notesSlide3.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:notes><a:t>Rust 后端按偏移区间读取切片，避免将百兆级二进制或压缩包一次性载入前端内存。</a:t></p:notes>',
    },
    {
      name: "ppt/notesSlides/notesSlide4.xml",
      content: '<?xml version="1.0" encoding="UTF-8"?><p:notes><a:t>Q2 计划开放外部插件目录与热重载，欢迎团队成员基于 mount(el, ctx) 协议扩展新格式。</a:t></p:notes>',
    },
    {
      name: "ppt/media/app-icon.png",
      bytes: iconPngBytes,
    },
    {
      name: "ppt/media/wireframe-grid.png",
      bytes: bannerPngBytes,
    },
  ];
  const pptxBuilt = buildMockPptxBytes(pptxEntries);

  const pptxSlides = [
    {
      index: 1,
      xmlPath: "ppt/slides/slide1.xml",
      notesPath: "ppt/notesSlides/notesSlide1.xml",
      offset: pptxBuilt.entryOffsets["ppt/slides/slide1.xml"],
      kicker: "SLIDE 01 / OVERVIEW",
      title: "ByteXplorer 架构与扩展设计",
      subtitle: "面向开发者的桌面文件浏览器与二进制结构检查器",
      layout: "cover",
      meta: "Tauri v2 · Rust Core · shadcn/ui",
      notes: "开场强调 ByteXplorer 将日常文件管理与底层字节结构分析统一在同一双栏界面中。",
      mediaRefs: ["ppt/media/app-icon.png"],
    },
    {
      index: 2,
      xmlPath: "ppt/slides/slide2.xml",
      notesPath: "ppt/notesSlides/notesSlide2.xml",
      offset: pptxBuilt.entryOffsets["ppt/slides/slide2.xml"],
      kicker: "SLIDE 02 / DATA FLOW",
      title: "可扩展预览管线",
      layout: "flow",
      nodes: ["文件树导航", "文件头嗅探 (Magic)", "专属解析器插件", "Hex 字节联动"],
      meta: "Plugin Registry API",
      notes: "重点演示 8 KB 头部嗅探机制：无需扩展名即可识别文本、PNG、ZIP/PPTX，并自动匹配插件。",
      mediaRefs: [],
    },
    {
      index: 3,
      xmlPath: "ppt/slides/slide3.xml",
      notesPath: "ppt/notesSlides/notesSlide3.xml",
      offset: pptxBuilt.entryOffsets["ppt/slides/slide3.xml"],
      kicker: "SLIDE 03 / PERFORMANCE",
      title: "核心性能目标",
      layout: "metrics",
      metrics: [
        { num: "< 16ms", label: "大文件 Hex 虚拟滚动帧耗" },
        { num: "Zero-Copy", label: "Rust mmap 切片读取" },
        { num: "100%", label: "键盘导航与无障碍支持" },
      ],
      meta: "Benchmark Baseline",
      notes: "Rust 后端按偏移区间读取切片，避免将百兆级二进制或压缩包一次性载入前端内存。",
      mediaRefs: ["ppt/media/wireframe-grid.png"],
    },
    {
      index: 4,
      xmlPath: "ppt/slides/slide4.xml",
      notesPath: "ppt/notesSlides/notesSlide4.xml",
      offset: pptxBuilt.entryOffsets["ppt/slides/slide4.xml"],
      kicker: "SLIDE 04 / ROADMAP",
      title: "内置格式解析器规划",
      layout: "bullets",
      bullets: [
        "PNG / JPEG：按 Chunk / Segment 区块结构拆解并高亮原始字节",
        "PPTX / DOCX：基于 OOXML ZIP 容器提取页面、大纲与媒体预览",
        "WASM / ELF / PE：段表、导出符号与指令区字节定位",
        "未知格式：零配置回退到默认 Text / Hex 字节检查器",
      ],
      meta: "Q1 – Q2 Milestone",
      notes: "Q2 计划开放外部插件目录与热重载，欢迎团队成员基于 mount(el, ctx) 协议扩展新格式。",
      mediaRefs: [],
    },
  ];

  // Authentic minimal WebAssembly binary module (.wasm)
  const wasmBytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, // \0asm
    0x01, 0x00, 0x00, 0x00, // version 1
    0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f, // Type section: (i32, i32) -> i32
    0x03, 0x02, 0x01, 0x00, // Function section
    0x07, 0x07, 0x01, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00, // Export "add"
    0x0a, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b, // Code: local.get 0, local.get 1, i32.add, end
    0x00, 0x16, 0x04, 0x6e, 0x61, 0x6d, 0x65, // Custom "name" section
    0x01, 0x06, 0x01, 0x00, 0x03, 0x61, 0x64, 0x64,
    0x02, 0x07, 0x01, 0x00, 0x02, 0x00, 0x01, 0x61, 0x01, 0x01, 0x62,
  ]);

  // Structured Firmware binary (.bin)
  const firmwareBytes = concatBytes(
    asciiBytes("BXFW"), // Magic
    new Uint8Array([0x02, 0x04, 0x00, 0x01]), // Version 2.4.0.1
    u32le(0x693f1a20), // Build timestamp
    u32le(0x00000100), // Payload length
    asciiBytes("BOARD=STM32H743\0ARCH=ARMv7E-M\0BUILD=RELEASE\0\0"),
    new Uint8Array(
      Array.from({ length: 192 }, (_, i) => ((i * 37 + 19) ^ (i >> 2)) & 0xff)
    ),
    asciiBytes("END_FW"),
    u32be(0xdeadbeef)
  );

  // Telemetry binary table (.dat)
  const telemetryBytes = concatBytes(
    asciiBytes("TMLG"),
    u16le(1),
    u16le(8),
    ...Array.from({ length: 8 }, (_, idx) =>
      concatBytes(
        u32le(1734276000 + idx * 60),
        u16le(2150 + idx * 14),
        u16le(4800 - idx * 35),
        u32le((idx + 1) * 1024),
        new Uint8Array([idx % 2 === 0 ? 0x01 : 0x03, 0x00, 0xaa, 0x55])
      )
    )
  );

  // Minimal PE/MZ executable stub (.exe)
  const peHeaderBytes = concatBytes(
    new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]), // MZ header
    new Uint8Array(52).fill(0),
    u32le(0x80), // e_lfanew -> 0x80
    asciiBytes("This program cannot be run in DOS mode.\r\r\n$"),
    new Uint8Array(21).fill(0),
    new Uint8Array([0x50, 0x45, 0x00, 0x00]), // PE\0\0 at 0x80
    u16le(0x8664), // Machine: AMD64
    u16le(3),      // NumberOfSections
    u32le(0x693f0000),
    u32le(0),
    u32le(0),
    u16le(0xf0),
    u16le(0x0022),
    asciiBytes(".text\0\0\0.rdata\0\0.data\0\0\0")
  );

  // UTF-8 JSON config (covers nested objects, arrays, strings, numbers, booleans, null)
  const configJsonBytes = asciiBytes(
    JSON.stringify(
      {
        app: "ByteXplorer",
        version: "0.2.0-proto",
        debug: false,
        maxSliceBytes: 4194304,
        dpiScale: 1.25,
        customEncoding: null,
        hex: {
          bytesPerRow: 16,
          endianness: "LE",
          showAscii: true,
        },
        text: {
          sniffSampleBytes: 8192,
          syntaxHighlight: true,
          jsonFolding: true,
          wordWrap: false,
          fallbackEncoding: null,
        },
        viewers: {
          png: ["chunks", "image", "hex"],
          pptx: ["slides", "hex"],
          text: ["text", "hex"],
          default: ["hex"],
        },
      },
      null,
      2
    ) + "\n"
  );

  // Sample TypeScript code file for automatic syntax highlighting
  const pluginHostTsBytes = asciiBytes(
    [
      "/* ByteXplorer Plugin Runtime Host */",
      'import type { PreviewPluginContext, PreviewPluginModule } from "./types";',
      "",
      "export interface LoadedViewer {",
      "  id: string;",
      "  priority: number;",
      "  locked: boolean;",
      "  entryUrl: string;",
      "}",
      "",
      "const MAX_HIGHLIGHT_BYTES = 512 * 1024;",
      "",
      "export async function mountViewer(",
      "  container: HTMLElement,",
      "  viewer: LoadedViewer,",
      "  ctx: PreviewPluginContext",
      "): Promise<() => void> {",
      "  // Dynamically import plugin module via custom bxplugin:// protocol",
      "  const mod = (await import(/* @vite-ignore */ viewer.entryUrl)) as {",
      "    default: PreviewPluginModule;",
      "  };",
      "  if (ctx.file.size > MAX_HIGHLIGHT_BYTES) {",
      '    ctx.actions.showToast("Large file: fast plain mode");',
      "  }",
      "  return mod.default.mount(container, ctx);",
      "}",
      "",
    ].join("\n")
  );

  // Sample Rust code file for automatic syntax highlighting
  const sniffRsBytes = asciiBytes(
    [
      "// Fast head-sample text & encoding sniffer",
      "use std::str;",
      "",
      "pub const SAMPLE_LIMIT: usize = 8192;",
      "",
      "#[derive(Debug, Clone, PartialEq)]",
      "pub struct TextSniffResult {",
      "    pub is_text: bool,",
      "    pub encoding: &'static str,",
      "}",
      "",
      "pub fn sniff_text(bytes: &[u8]) -> TextSniffResult {",
      "    if bytes.is_empty() {",
      '        return TextSniffResult { is_text: true, encoding: "UTF-8" };',
      "    }",
      "    let limit = bytes.len().min(SAMPLE_LIMIT);",
      "    let sample = &bytes[..limit];",
      "",
      "    // Reject NUL bytes (non-UTF-16 binary heuristic)",
      "    if sample.contains(&0x00) {",
      '        return TextSniffResult { is_text: false, encoding: "" };',
      "    }",
      "",
      "    let is_utf8 = str::from_utf8(sample).is_ok();",
      "    let is_ascii = sample.iter().all(|b| *b < 0x80);",
      "    TextSniffResult {",
      "        is_text: is_utf8,",
      '        encoding: if is_ascii { "ASCII" } else { "UTF-8" },',
      "    }",
      "}",
      "",
    ].join("\n")
  );

  // README / speaker notes (UTF-8 with Chinese & English lines)
  const notesBytes = asciiBytes(
    [
      "# ByteXplorer 演示备注",
      "",
      "## 快捷操作",
      "- 双击文件夹：进入该目录",
      "- 点击左侧箭头：在树形列表中内联展开子目录",
      "- 右键表头：自定义显示列（大小 / 类型 / 修改日期 / 文件头签名）",
      "",
      "## 文本检测说明",
      "打开文件时采样头部 8 KB 字节进行内容嗅探：",
      "1. 识别 UTF-8 / UTF-16 BOM 或排除已知二进制魔数",
      "2. 检查 NUL (0x00) 字节与控制字符占比",
      "3. 校验合法 UTF-8 编码，无需依赖扩展名即可识别文本文件",
      "",
      "Tip: 点击任意行号可直接跳转至 Hex 视图对应字节偏移。",
      "",
    ].join("\n")
  );

  // Authentic Markdown README asset (.md)
  const readmeMdBytes = asciiBytes(
    [
      "# ByteXplorer",
      "",
      "> 轻量桌面文件浏览器与磁盘二进制数据检查器（Tauri v2 + Rust + WebView 插件化预览）。",
      "",
      "## 核心设计原则",
      "",
      "- **快速浏览优先**：按文件头魔数（Magic Bytes）即时识别真实类型，无扩展名或伪装后缀均可准确匹配。",
      "- **磁盘字节直连**：所有结构化预览（区块、对象、数据行、压缩包条目）均保留精确字节偏移，一键联动 `Hex` 视图。",
      "- **克制复杂度**：仅引入轻量高收益解析能力，拒绝重型排版引擎与冗余编辑特性。",
      "",
      "## 内置预览矩阵",
      "",
      "| 格式分类 | 支持类型 | 预览重点 | Hex 偏移联动 |",
      "| :--- | :--- | :--- | :--- |",
      "| 图像与矢量 | `PNG` `JPEG` `GIF` `WebP` `BMP` `ICO` `SVG` | 像素画布 + Chunk/Segment/DIR 结构拆解 | 支持 |",
      "| Office 容器 | `DOCX` `XLSX` `PPTX` | 语义正文 / 只读工作表 / 幻灯片 + OOXML 包结构 | 支持 |",
      "| 文档与表格 | `Markdown` `CSV` `PDF` | GFM 排版 / 冻结表头网格 / 页面与 `xref` 对象树 | 支持 |",
      "| 归档与底层 | `ZIP` `Text` `Hex` | 包内文件免解压内联预览、编码嗅探、字节解析器 | 原生 |",
      "",
      "## 切片读取协议",
      "",
      "```ts",
      "export interface PreviewFileHandle {",
      "  path: string;",
      "  size: number;",
      "  magicLabel: string;",
      "  readSlice(offset: number, length: number): Promise<Uint8Array>;",
      "}",
      "```",
      "",
      "## 里程碑进度",
      "",
      "- [x] 双栏可拖拽树形表格 + 快捷访问栏",
      "- [x] 7 类图像格式二进制结构与容错错误卡",
      "- [x] Office (`DOCX` / `XLSX` / `PPTX`)、PDF、CSV、Markdown 与 ZIP 内部预览",
      "- [ ] 外部用户插件目录热重载 (`bxplugin://`)",
      "",
    ].join("\n")
  );

  // Authentic UTF-8 BOM CSV telemetry export (.csv) with RFC 4180 quoted fields & CRLF
  const sensorCsvBytes = concatBytes(
    new Uint8Array([0xef, 0xbb, 0xbf]), // UTF-8 BOM (0x0000 - 0x0002)
    asciiBytes(
      [
        "timestamp,node_id,rack_zone,latency_ms,payload_bytes,status",
        '2026-12-16 09:00:00,GW-01,"Rack-01, Bay A",1.24,4096,OK',
        '2026-12-16 09:01:00,GW-02,"Rack-01, Bay B",1.85,8192,OK',
        '2026-12-16 09:02:00,GW-03,"Rack-02, Core",0.92,2048,OK',
        '2026-12-16 09:03:00,GW-04,"Rack-02, Edge ""North""",14.60,16384,WARN',
        '2026-12-16 09:04:00,GW-01,"Rack-01, Bay A",1.18,4096,OK',
        '2026-12-16 09:05:00,GW-05,"Rack-03, Storage",2.41,32768,OK',
        '2026-12-16 09:06:00,GW-06,"Rack-03, Storage",48.90,65536,TIMEOUT',
        '2026-12-16 09:07:00,GW-02,"Rack-01, Bay B",1.63,8192,OK',
        '2026-12-16 09:08:00,GW-07,"Rack-04, Compute",0.76,1024,OK',
        '2026-12-16 09:09:00,GW-08,"Rack-04, Compute",3.12,12288,OK',
        '2026-12-16 09:10:00,GW-04,"Rack-02, Edge ""North""",9.45,16384,WARN',
        '2026-12-16 09:11:00,GW-03,"Rack-02, Core",0.88,2048,OK',
        "",
      ].join("\r\n")
    )
  );

  // Authentic OOXML Word Document (.docx) with headings, styled runs, list, table & embedded PNG
  const docxBuilt = buildMockZipBytes([
    {
      name: "[Content_Types].xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>',
    },
    {
      name: "_rels/.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>',
    },
    {
      name: "docProps/core.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"><dc:title>ByteXplorer 预览插件规范说明</dc:title><dc:creator>Qingm</dc:creator><cp:lastModifiedBy>ByteXplorer Core</cp:lastModifiedBy><cp:revision>4</cp:revision><dcterms:created>2026-12-14T10:20:00Z</dcterms:created><dcterms:modified>2026-12-16T18:30:00Z</dcterms:modified></cp:coreProperties>',
    },
    {
      name: "docProps/app.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Office Word</Application><AppVersion>16.0000</AppVersion><Pages>2</Pages><Words>218</Words><Characters>1240</Characters></Properties>',
    },
    {
      name: "word/styles.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style><w:style w:type="character" w:styleId="Code"><w:name w:val="Code"/></w:style></w:styles>',
    },
    {
      name: "word/_rels/document.xml.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/wireframe-grid.png"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://tauri.app/v2/" TargetMode="External"/></Relationships>',
    },
    {
      name: "word/document.xml",
      content: [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">',
        "  <w:body>",
        '    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>ByteXplorer 预览插件技术规范</w:t></w:r></w:p>',
        "    <w:p>",
        "      <w:r><w:t>本文档定义桌面二进制浏览器的轻量预览边界：所有解析器基于按需字节切片 </w:t></w:r>",
        '      <w:r><w:rPr><w:rStyle w:val="Code"/></w:rPr><w:t>readSlice(offset, length)</w:t></w:r>',
        "      <w:r><w:t> 工作，并保持与 </w:t></w:r>",
        "      <w:r><w:rPr><w:b/></w:rPr><w:t>Hex 字节检查器</w:t></w:r>",
        "      <w:r><w:t> 的双向定位联动。</w:t></w:r>",
        "    </w:p>",
        '    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>1. 设计取舍与解析边界</w:t></w:r></w:p>',
        '    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>语义提取优先：</w:t></w:r><w:r><w:t>提取标题层级、正文段落、数据表格与内嵌媒体，忽略复杂分页与浮动环绕。</w:t></w:r></w:p>',
        '    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>零全量阻塞：</w:t></w:r><w:r><w:t>单次切片上限 4 MB，超过安全阈值的归档仅扫描中央目录 (Central Directory)。</w:t></w:r></w:p>',
        '    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>协议层安全隔离参考 </w:t></w:r><w:hyperlink r:id="rId5"><w:r><w:t>Tauri v2 Custom URI Protocol</w:t></w:r></w:hyperlink><w:r><w:t>。</w:t></w:r></w:p>',
        '    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>2. 容器与格式内存预算</w:t></w:r></w:p>',
        "    <w:tbl>",
        "      <w:tr>",
        "        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>格式</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>磁盘魔数</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>解析策略</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>上限阈值</w:t></w:r></w:p></w:tc>",
        "      </w:tr>",
        "      <w:tr>",
        "        <w:tc><w:p><w:r><w:t>DOCX / XLSX</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>50 4B 03 04</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>OOXML ZIP + DOMParser 语义提取</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>64 MB</w:t></w:r></w:p></w:tc>",
        "      </w:tr>",
        "      <w:tr>",
        "        <w:tc><w:p><w:r><w:t>PDF</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>25 50 44 46</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>原生页面预览 + xref 对象扫描</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>128 MB</w:t></w:r></w:p></w:tc>",
        "      </w:tr>",
        "      <w:tr>",
        "        <w:tc><w:p><w:r><w:t>CSV / MD</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>UTF-8 / BOM</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>头部切片流式分行与字节映射</w:t></w:r></w:p></w:tc>",
        "        <w:tc><w:p><w:r><w:t>16 MB</w:t></w:r></w:p></w:tc>",
        "      </w:tr>",
        "    </w:tbl>",
        '    <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>3. 内嵌网格示意图</w:t></w:r></w:p>',
        '    <w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="wireframe-grid.png" descr="UI Wireframe Grid"/><a:graphic><a:graphicData><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:blipFill><a:blip r:embed="rId4"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>',
        "  </w:body>",
        "</w:document>",
      ].join("\n"),
    },
    {
      name: "word/media/wireframe-grid.png",
      bytes: bannerPngBytes,
      compress: false,
    },
  ]);

  // Authentic OOXML Excel Workbook (.xlsx) with 2 worksheets, sharedStrings & cached formulas
  const xlsxSharedStrings = [
    "Format", "Magic", "Parse (ms)", "Peak RAM (KB)", "Throughput (MB/s)", "Zero-Copy",
    "PNG Chunks", "89 50 4E 47",
    "JPEG Exif", "FF D8 FF E0",
    "DOCX Reader", "50 4B 03 04",
    "XLSX Grid", "CSV Stream", "UTF-8 BOM",
    "PDF Objects", "25 50 44 46",
    "Average / Total",
    "Module", "Slice KB", "Max Slices", "Budget KB", "Notes",
    "Hex Viewport", "Rolling 4KB window",
    "Text Sniffer", "Head 8KB UTF-8 probe",
    "ZIP Directory", "EOCD + Central Dir tail scan",
    "CSV Sample", "First 2000 rows fast preview",
    "Total Budget",
  ];

  function buildXlsxSharedStringsXml(strings) {
    const items = strings
      .map((s) => `<si><t>${s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</t></si>`)
      .join("");
    return `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${items}</sst>`;
  }

  const xlsxBuilt = buildMockZipBytes([
    {
      name: "[Content_Types].xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>',
    },
    {
      name: "_rels/.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>',
    },
    {
      name: "docProps/core.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"><dc:title>ByteXplorer Q4 解析性能基准</dc:title><dc:creator>Benchmark Bot</dc:creator><cp:lastModifiedBy>Qingm</cp:lastModifiedBy><cp:revision>3</cp:revision><dcterms:created>2026-12-15T11:00:00Z</dcterms:created><dcterms:modified>2026-12-16T19:15:00Z</dcterms:modified></cp:coreProperties>',
    },
    {
      name: "docProps/app.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>',
    },
    {
      name: "xl/workbook.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="ParserBench" sheetId="1" r:id="rId1"/><sheet name="MemoryBudget" sheetId="2" r:id="rId2"/></sheets></workbook>',
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
    },
    {
      name: "xl/sharedStrings.xml",
      content: buildXlsxSharedStringsXml(xlsxSharedStrings),
    },
    {
      name: "xl/worksheets/sheet1.xml",
      content: [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '  <dimension ref="A1:F8"/>',
        "  <sheetData>",
        '    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c></row>',
        '    <row r="2"><c r="A2" t="s"><v>6</v></c><c r="B2" t="s"><v>7</v></c><c r="C2"><v>0.42</v></c><c r="D2"><v>128</v></c><c r="E2"><v>840.5</v></c><c r="F2" t="b"><v>1</v></c></row>',
        '    <row r="3"><c r="A3" t="s"><v>8</v></c><c r="B3" t="s"><v>9</v></c><c r="C3"><v>0.68</v></c><c r="D3"><v>192</v></c><c r="E3"><v>620.0</v></c><c r="F3" t="b"><v>1</v></c></row>',
        '    <row r="4"><c r="A4" t="s"><v>10</v></c><c r="B4" t="s"><v>11</v></c><c r="C4"><v>2.15</v></c><c r="D4"><v>640</v></c><c r="E4"><v>210.4</v></c><c r="F4" t="b"><v>0</v></c></row>',
        '    <row r="5"><c r="A5" t="s"><v>12</v></c><c r="B5" t="s"><v>11</v></c><c r="C5"><v>1.94</v></c><c r="D5"><v>512</v></c><c r="E5"><v>265.8</v></c><c r="F5" t="b"><v>0</v></c></row>',
        '    <row r="6"><c r="A6" t="s"><v>13</v></c><c r="B6" t="s"><v>14</v></c><c r="C6"><v>0.55</v></c><c r="D6"><v>256</v></c><c r="E6"><v>510.2</v></c><c r="F6" t="b"><v>1</v></c></row>',
        '    <row r="7"><c r="A7" t="s"><v>15</v></c><c r="B7" t="s"><v>16</v></c><c r="C7"><v>1.12</v></c><c r="D7"><v>320</v></c><c r="E7"><v>430.0</v></c><c r="F7" t="b"><v>1</v></c></row>',
        '    <row r="8"><c r="A8" t="s"><v>17</v></c><c r="B8" t="str"><v>—</v></c><c r="C8"><f>ROUND(AVERAGE(C2:C7),2)</f><v>1.14</v></c><c r="D8"><f>SUM(D2:D7)</f><v>2048</v></c><c r="E8"><f>ROUND(AVERAGE(E2:E7),1)</f><v>479.5</v></c><c r="F8"><f>COUNTIF(F2:F7,TRUE)</f><v>4</v></c></row>',
        "  </sheetData>",
        "</worksheet>",
      ].join("\n"),
    },
    {
      name: "xl/worksheets/sheet2.xml",
      content: [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '  <dimension ref="A1:E6"/>',
        "  <sheetData>",
        '    <row r="1"><c r="A1" t="s"><v>18</v></c><c r="B1" t="s"><v>19</v></c><c r="C1" t="s"><v>20</v></c><c r="D1" t="s"><v>21</v></c><c r="E1" t="s"><v>22</v></c></row>',
        '    <row r="2"><c r="A2" t="s"><v>23</v></c><c r="B2"><v>4</v></c><c r="C2"><v>2</v></c><c r="D2"><f>B2*C2</f><v>8</v></c><c r="E2" t="s"><v>24</v></c></row>',
        '    <row r="3"><c r="A3" t="s"><v>25</v></c><c r="B3"><v>8</v></c><c r="C3"><v>1</v></c><c r="D3"><f>B3*C3</f><v>8</v></c><c r="E3" t="s"><v>26</v></c></row>',
        '    <row r="4"><c r="A4" t="s"><v>27</v></c><c r="B4"><v>64</v></c><c r="C4"><v>2</v></c><c r="D4"><f>B4*C4</f><v>128</v></c><c r="E4" t="s"><v>28</v></c></row>',
        '    <row r="5"><c r="A5" t="s"><v>29</v></c><c r="B5"><v>256</v></c><c r="C5"><v>1</v></c><c r="D5"><f>B5*C5</f><v>256</v></c><c r="E5" t="s"><v>30</v></c></row>',
        '    <row r="6"><c r="A6" t="s"><v>31</v></c><c r="B6" t="str"><v>—</v></c><c r="C6"><f>SUM(C2:C5)</f><v>6</v></c><c r="D6"><f>SUM(D2:D5)</f><v>400</v></c><c r="E6" t="inlineStr"><is><t>Within 512 KB cap</t></is></c></row>',
        "  </sheetData>",
        "</worksheet>",
      ].join("\n"),
    },
  ]);

  // Build a genuine, byte-exact 2-page PDF 1.4 document (%PDF-1.4 + indirect objects + streams + xref + trailer)
  function buildRealPdf() {
    const pdfEsc = (s) => String(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

    const page1Ops = [
      "0.96 0.96 0.97 rg 36 766 523 42 re f",
      "0.09 0.09 0.11 rg",
      "BT /F2 15 Tf 48 788 Td (ByteXplorer - On-Disk Binary Format Reference) Tj ET",
      "0.44 0.44 0.48 rg",
      "BT /F1 9 Tf 48 773 Td (Page 1 of 2  |  PDF 1.4 Physical Structure & Magic Signatures) Tj ET",
      "0.88 0.88 0.90 RG 0.8 w 36 756 m 559 756 l S",
      "0.09 0.09 0.11 rg",
      "BT /F2 12 Tf 48 730 Td (1. Magic Signature Sniffing) Tj ET",
      "BT /F1 10 Tf 48 710 Td (ByteXplorer probes the leading 8 KB slice before trusting file extensions.) Tj ET",
      "BT /F1 10 Tf 48 694 Td (Container formats expose deterministic headers and byte-indexed directories:) Tj ET",
      "0.97 0.97 0.98 rg 48 564 498 112 re f",
      "0.86 0.86 0.89 RG 0.6 w 48 564 498 112 re S",
      "0.09 0.09 0.11 rg",
      "BT /F3 9.5 Tf 60 656 Td (MAGIC HEX            FORMAT         CONTAINER / INDEXING) Tj ET",
      "BT /F3 9.5 Tf 60 638 Td (89 50 4E 47 0D 0A    PNG Image      Length-Type-Data-CRC32 chunks) Tj ET",
      "BT /F3 9.5 Tf 60 622 Td (50 4B 03 04          ZIP / OOXML    Local Headers + Central Dir + EOCD) Tj ET",
      "BT /F3 9.5 Tf 60 606 Td (25 50 44 46 2D       PDF Document   Indirect obj + stream + xref table) Tj ET",
      "BT /F3 9.5 Tf 60 590 Td (EF BB BF             UTF-8 BOM      CSV / Markdown / Source text lines) Tj ET",
      "BT /F3 9.5 Tf 60 574 Td (00 61 73 6D 01 00    WebAssembly    LEB128 typed module sections) Tj ET",
      "BT /F2 12 Tf 48 534 Td (2. PDF Cross-Reference Linkage) Tj ET",
      "BT /F1 10 Tf 48 514 Td (Every indirect object N 0 obj is indexed in the trailing xref byte table.) Tj ET",
      "BT /F1 10 Tf 48 498 Td (Switch to the Objects tab to inspect streams and jump directly to Hex offsets.) Tj ET",
      "0.44 0.44 0.48 rg",
      "BT /F3 8.5 Tf 48 42 Td (ByteXplorer Spec Sheet  |  595 x 842 pt A4  |  Object #3 -> Stream #4) Tj ET",
    ].join("\n");

    const page2Ops = [
      "0.96 0.96 0.97 rg 36 766 523 42 re f",
      "0.09 0.09 0.11 rg",
      "BT /F2 15 Tf 48 788 Td (ByteXplorer - Zero-Copy Slice & Archive Pipeline) Tj ET",
      "0.44 0.44 0.48 rg",
      "BT /F1 9 Tf 48 773 Td (Page 2 of 2  |  Bounded Memory Budgets & Plugin Isolation) Tj ET",
      "0.88 0.88 0.90 RG 0.8 w 36 756 m 559 756 l S",
      "0.09 0.09 0.11 rg",
      "BT /F2 12 Tf 48 730 Td (3. Bounded Slice Architecture) Tj ET",
      "BT /F1 10 Tf 48 710 Td (1. Explorer selects node -> Rust reads 64-byte magic header + file size.) Tj ET",
      "BT /F1 10 Tf 48 694 Td (2. Matching viewer plugin mounts inside isolated DOM container.) Tj ET",
      "BT /F1 10 Tf 48 678 Td (3. Plugins pull 4 KB - 4 MB slices on demand via readSlice(offset, len).) Tj ET",
      "BT /F2 12 Tf 48 644 Td (4. Supported Archive & Office Inspection) Tj ET",
      "BT /F3 9.5 Tf 60 622 Td (- ZIP:  EOCD tail scan -> Central Directory tree -> Deflate stream preview) Tj ET",
      "BT /F3 9.5 Tf 60 606 Td (- DOCX: word/document.xml semantic paragraphs, tables & word/media/* assets) Tj ET",
      "BT /F3 9.5 Tf 60 590 Td (- XLSX: xl/sharedStrings.xml + worksheet cell grid & cached formula values) Tj ET",
      "BT /F3 9.5 Tf 60 574 Td (- CSV:  RFC 4180 state machine with exact disk row byte-range mapping) Tj ET",
      "0.44 0.44 0.48 rg",
      "BT /F3 8.5 Tf 48 42 Td (ByteXplorer Spec Sheet  |  595 x 842 pt A4  |  Object #5 -> Stream #6) Tj ET",
    ].join("\n");

    const objects = [
      { id: 1, body: "<< /Type /Catalog /Pages 2 0 R >>" },
      { id: 2, body: "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>" },
      {
        id: 3,
        body: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R /F2 8 0 R /F3 9 0 R >> >> /Contents 4 0 R >>",
      },
      { id: 4, stream: page1Ops },
      {
        id: 5,
        body: "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R /F2 8 0 R /F3 9 0 R >> >> /Contents 6 0 R >>",
      },
      { id: 6, stream: page2Ops },
      { id: 7, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>" },
      { id: 8, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>" },
      { id: 9, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>" },
      {
        id: 10,
        body: `<< /Title (${pdfEsc("ByteXplorer Binary Format Reference")}) /Author (${pdfEsc("ByteXplorer Team")}) /Creator (${pdfEsc("ByteXplorer Prototype")}) /Producer (${pdfEsc("ByteXplorer PDF 1.4 Builder")}) /CreationDate (D:20261216143000Z) >>`,
      },
    ];

    const parts = [];
    const header = concatBytes(
      asciiBytes("%PDF-1.4\n%"),
      new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3]),
      asciiBytes("\n")
    );
    parts.push(header);
    let cursor = header.length;
    const offsets = [0]; // obj 0 free entry

    for (const obj of objects) {
      offsets[obj.id] = cursor;
      let chunk;
      if (typeof obj.stream === "string") {
        const sBytes = asciiBytes(obj.stream);
        chunk = concatBytes(
          asciiBytes(`${obj.id} 0 obj\n<< /Length ${sBytes.length} >>\nstream\n`),
          sBytes,
          asciiBytes("\nendstream\nendobj\n")
        );
      } else {
        chunk = asciiBytes(`${obj.id} 0 obj\n${obj.body}\nendobj\n`);
      }
      parts.push(chunk);
      cursor += chunk.length;
    }

    const xrefOffset = cursor;
    const xrefLines = [`xref`, `0 ${objects.length + 1}`, `0000000000 65535 f `];
    for (let i = 1; i <= objects.length; i++) {
      xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n `);
    }
    const xrefBytes = asciiBytes(xrefLines.join("\n") + "\n");
    parts.push(xrefBytes);
    cursor += xrefBytes.length;

    const trailerBytes = asciiBytes(
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 10 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
    );
    parts.push(trailerBytes);

    return concatBytes(...parts);
  }

  const formatRefPdfBytes = buildRealPdf();

  // Authentic multi-folder ZIP archive (.zip) mixing Deflate (method=8) & Stored (method=0) entries
  const releaseZipBuilt = buildMockZipBytes(
    [
      {
        name: "manifest.json",
        compress: true,
        content:
          JSON.stringify(
            {
              bundle: "bytexplorer-plugins-core",
              version: "0.3.0",
              target: "tauri-v2",
              entries: ["docs/quickstart.md", "data/metrics.csv", "src/entry.ts", "assets/app-icon.png", "assets/vector-mark.svg", "bin/patch.bin"],
            },
            null,
            2
          ) + "\n",
      },
      {
        name: "docs/quickstart.md",
        compress: true,
        content: [
          "# Plugin Bundle Quickstart",
          "",
          "该归档包含内置预览插件清单、基准采样与图标资源，支持**免解压直接内联预览**。",
          "",
          "- 点击左侧包内路径切换预览文件",
          "- 点击右上角 `在 Hex 中定位` 查看磁盘 `PK\\x03\\x04` 局部文件头与压缩流",
          "",
          "```json",
          '{ "protocol": "bxplugin://", "sandbox": "dom-mount" }',
          "```",
          "",
        ].join("\n"),
      },
      {
        name: "data/metrics.csv",
        compress: true,
        content: [
          "plugin_id,bundle_kb,cold_mount_ms,zero_dep",
          "hex-viewer,14.2,0.8,true",
          "text-viewer,28.6,1.4,true",
          "zip-inspector,16.8,1.1,true",
          "pdf-inspector,19.4,1.6,true",
          "",
        ].join("\n"),
      },
      {
        name: "src/entry.ts",
        compress: true,
        content: [
          'import type { PreviewPluginModule } from "./contract";',
          "",
          "export const zipPreviewPlugin: PreviewPluginModule = {",
          "  mount(container, ctx) {",
          '    container.dataset.file = ctx.file.name;',
          "    return () => { container.innerHTML = \"\"; };",
          "  },",
          "};",
          "",
        ].join("\n"),
      },
      {
        name: "assets/app-icon.png",
        bytes: iconPngBytes,
        compress: false,
      },
      {
        name: "assets/vector-mark.svg",
        bytes: vectorMarkSvgBytes,
        compress: true,
      },
      {
        name: "bin/patch.bin",
        bytes: concatBytes(
          asciiBytes("BXPT"),
          new Uint8Array([0x01, 0x00, 0x20, 0x00]),
          u32le(0x20261216),
          asciiBytes("DELTA_HEADER\0"),
          new Uint8Array(28).map((_, i) => (0xa5 ^ (i * 13)) & 0xff)
        ),
        compress: false,
      },
    ],
    "ByteXplorer Core Bundle v0.3"
  );
  // Extensionless plain-text Makefile to demonstrate content-sniffed text detection
  const makefileBytes = asciiBytes(
    [
      "# ByteXplorer Dev Tasks (No file extension)",
      "APP_NAME := byte-xplorer",
      "PLUGINS_DIR := plugins-dist",
      "",
      ".PHONY: dev build test plugins",
      "",
      "plugins:",
      "\tnode scripts/build-plugins.mjs",
      "",
      "dev: plugins",
      "\tpnpm tauri dev",
      "",
      "build: plugins",
      "\tpnpm tauri build",
      "",
      "test:",
      "\tcargo test --manifest-path src-tauri/Cargo.toml",
      "",
    ].join("\n")
  );

  // Build hierarchical Virtual Filesystem
  function createInitialFileSystem() {
    const root = {
      id: "root",
      name: "Workspace",
      kind: "folder",
      modified: "2026-12-16 20:10",
      children: [
        {
          id: "dir-assets",
          name: "Assets",
          kind: "folder",
          modified: "2026-12-15 21:18",
          children: [
            {
              id: "file-icon-png",
              name: "app-icon.png",
              kind: "file",
              ext: "png",
              mimeLabel: "PNG 图像",
              modified: "2026-12-15 21:15",
              bytes: iconPngBytes,
            },
            {
              id: "file-banner-png",
              name: "wireframe-grid.png",
              kind: "file",
              ext: "png",
              mimeLabel: "PNG 图像",
              modified: "2026-12-14 19:02",
              bytes: bannerPngBytes,
            },
            {
              id: "file-photo-jpg",
              name: "mosaic-card.jpg",
              kind: "file",
              ext: "jpg",
              mimeLabel: "JPEG 图像",
              modified: "2026-12-16 14:20",
              bytes: photoJpgBytes,
            },
            {
              id: "file-loader-gif",
              name: "pulse-loader.gif",
              kind: "file",
              ext: "gif",
              mimeLabel: "GIF 动图",
              modified: "2026-12-16 14:18",
              bytes: loaderGifBytes,
            },
            {
              id: "file-badge-webp",
              name: "emblem-lossless.webp",
              kind: "file",
              ext: "webp",
              mimeLabel: "WebP 图像",
              modified: "2026-12-16 14:15",
              bytes: badgeWebpBytes,
            },
            {
              id: "file-retro-bmp",
              name: "amber-tile.bmp",
              kind: "file",
              ext: "bmp",
              mimeLabel: "BMP 位图",
              modified: "2026-12-16 14:12",
              bytes: retroBmpBytes,
            },
            {
              id: "file-app-ico",
              name: "bytexplorer.ico",
              kind: "file",
              ext: "ico",
              mimeLabel: "ICO 图标",
              modified: "2026-12-16 14:10",
              bytes: appMultiIcoBytes,
            },
            {
              id: "file-mark-svg",
              name: "vector-mark.svg",
              kind: "file",
              ext: "svg",
              mimeLabel: "SVG 矢量图",
              modified: "2026-12-16 14:08",
              bytes: vectorMarkSvgBytes,
            },
            {
              id: "file-mystery-dat",
              name: "mystery-asset.dat",
              kind: "file",
              ext: "dat",
              mimeLabel: "DAT 数据",
              modified: "2026-12-16 14:05",
              bytes: mysteryWebpBytes,
            },
            {
              id: "file-corrupt-jpg",
              name: "corrupt-header.jpg",
              kind: "file",
              ext: "jpg",
              mimeLabel: "JPEG 图像",
              modified: "2026-12-16 14:02",
              bytes: corruptJpgBytes,
            },
            {
              id: "dir-icons-sub",
              name: "RawSprites",
              kind: "folder",
              modified: "2026-12-12 10:30",
              children: [
                {
                  id: "file-sprite-dat",
                  name: "palette_01.dat",
                  kind: "file",
                  ext: "dat",
                  mimeLabel: "DAT 数据",
                  modified: "2026-12-12 10:28",
                  bytes: telemetryBytes.slice(0, 96),
                },
              ],
            },
          ],
        },
        {
          id: "dir-docs",
          name: "Documents",
          kind: "folder",
          modified: "2026-12-16 19:40",
          children: [
            {
              id: "file-spec-docx",
              name: "ByteXplorer-Spec.docx",
              kind: "file",
              ext: "docx",
              mimeLabel: "DOCX 文档",
              modified: "2026-12-16 18:30",
              bytes: docxBuilt.bytes,
            },
            {
              id: "file-bench-xlsx",
              name: "Benchmarks-Q4.xlsx",
              kind: "file",
              ext: "xlsx",
              mimeLabel: "XLSX 工作簿",
              modified: "2026-12-16 19:15",
              bytes: xlsxBuilt.bytes,
            },
            {
              id: "file-sensor-csv",
              name: "sensor-export.csv",
              kind: "file",
              ext: "csv",
              mimeLabel: "CSV 表格",
              modified: "2026-12-16 19:22",
              bytes: sensorCsvBytes,
            },
            {
              id: "file-ref-pdf",
              name: "Binary-Format-Ref.pdf",
              kind: "file",
              ext: "pdf",
              mimeLabel: "PDF 文档",
              modified: "2026-12-16 19:35",
              bytes: formatRefPdfBytes,
            },
          ],
        },
        {
          id: "dir-decks",
          name: "Presentations",
          kind: "folder",
          modified: "2026-12-15 20:05",
          children: [
            {
              id: "file-arch-pptx",
              name: "ByteXplorer-Arch.pptx",
              kind: "file",
              ext: "pptx",
              mimeLabel: "PPTX 演示文稿",
              modified: "2026-12-15 20:04",
              bytes: pptxBuilt.bytes,
              slides: pptxSlides,
            },
            {
              id: "file-notes-md",
              name: "speaker-notes.txt",
              kind: "file",
              ext: "txt",
              mimeLabel: "文本文档",
              modified: "2026-12-15 18:11",
              bytes: notesBytes,
            },
          ],
        },
        {
          id: "dir-firmware",
          name: "Binaries",
          kind: "folder",
          modified: "2026-12-14 16:45",
          children: [
            {
              id: "file-fw-bin",
              name: "firmware_v2.bin",
              kind: "file",
              ext: "bin",
              mimeLabel: "BIN 二进制",
              modified: "2026-12-14 16:42",
              bytes: firmwareBytes,
            },
            {
              id: "file-decoder-wasm",
              name: "decoder.wasm",
              kind: "file",
              ext: "wasm",
              mimeLabel: "WASM 模块",
              modified: "2026-12-13 14:20",
              bytes: wasmBytes,
            },
            {
              id: "file-telemetry-dat",
              name: "telemetry.dat",
              kind: "file",
              ext: "dat",
              mimeLabel: "DAT 数据",
              modified: "2026-12-11 09:50",
              bytes: telemetryBytes,
            },
            {
              id: "file-launcher-exe",
              name: "launcher.exe",
              kind: "file",
              ext: "exe",
              mimeLabel: "EXE 可执行文件",
              modified: "2026-12-10 11:04",
              bytes: peHeaderBytes,
            },
          ],
        },
        {
          id: "dir-source",
          name: "Source",
          kind: "folder",
          modified: "2026-12-16 12:40",
          children: [
            {
              id: "file-plugin-host-ts",
              name: "plugin-host.ts",
              kind: "file",
              ext: "ts",
              mimeLabel: "TypeScript 源码",
              modified: "2026-12-16 12:38",
              bytes: pluginHostTsBytes,
            },
            {
              id: "file-sniff-rs",
              name: "sniff.rs",
              kind: "file",
              ext: "rs",
              mimeLabel: "Rust 源码",
              modified: "2026-12-16 12:35",
              bytes: sniffRsBytes,
            },
          ],
        },
        {
          id: "file-readme-md",
          name: "README.md",
          kind: "file",
          ext: "md",
          mimeLabel: "Markdown 文档",
          modified: "2026-12-16 20:05",
          bytes: readmeMdBytes,
        },
        {
          id: "file-bundle-zip",
          name: "release-bundle.zip",
          kind: "file",
          ext: "zip",
          mimeLabel: "ZIP 压缩包",
          modified: "2026-12-16 20:08",
          bytes: releaseZipBuilt.bytes,
        },
        {
          id: "file-config-json",
          name: "workspace.json",
          kind: "file",
          ext: "json",
          mimeLabel: "JSON 文件",
          modified: "2026-12-15 22:35",
          bytes: configJsonBytes,
        },
        {
          id: "file-makefile",
          name: "Makefile",
          kind: "file",
          ext: "",
          mimeLabel: "",
          modified: "2026-12-15 22:22",
          bytes: makefileBytes,
        },
        {
          id: "file-sample-png-root",
          name: "preview-sample.png",
          kind: "file",
          ext: "png",
          mimeLabel: "PNG 图像",
          modified: "2026-12-15 22:10",
          bytes: iconPngBytes,
        },
      ],
    };

    return root;
  }

  // Parse genuine PNG chunks from any Uint8Array
  function parsePngChunks(bytes, lang = "zh-CN") {
    if (!bytes || bytes.length < 8) return null;
    const expectedSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < 8; i++) {
      if (bytes[i] !== expectedSig[i]) return null;
    }

    const isEn = lang === "en";
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunks = [];
    let offset = 8;

    while (offset + 12 <= bytes.length) {
      const length = view.getUint32(offset, false);
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd + 4 > bytes.length) break;

      const crc = view.getUint32(dataEnd, false);
      const totalSize = 12 + length;
      const isCritical = type.charCodeAt(0) < 97; // uppercase first letter = critical chunk
      const fields = [];
      let summary = `${length} B`;

      if (type === "IHDR" && length >= 13) {
        const w = view.getUint32(dataStart, false);
        const h = view.getUint32(dataStart + 4, false);
        const bitDepth = bytes[dataStart + 8];
        const colorType = bytes[dataStart + 9];
        const colorNames = {
          0: "Grayscale",
          2: "Truecolor (RGB)",
          3: "Indexed",
          4: "Grayscale+Alpha",
          6: "Truecolor+Alpha (RGBA)",
        };
        summary = `${w} × ${h} · ${bitDepth}-bit ${colorNames[colorType] || colorType}`;
        fields.push(
          { label: isEn ? "Dimensions" : "宽度 / 高度", value: `${w} × ${h} px` },
          { label: isEn ? "Bit Depth" : "位深", value: `${bitDepth} bit` },
          { label: isEn ? "Color Type" : "色彩类型", value: `${colorType} (${colorNames[colorType] || "Unknown"})` },
          { label: isEn ? "Compression / Filter" : "压缩 / 滤波", value: `${bytes[dataStart + 10]} / ${bytes[dataStart + 11]}` }
        );
      } else if (type === "sRGB" && length >= 1) {
        const intents = ["Perceptual", "Relative colorimetric", "Saturation", "Absolute colorimetric"];
        const intent = intents[bytes[dataStart]] || String(bytes[dataStart]);
        summary = `Rendering intent: ${intent}`;
        fields.push({ label: isEn ? "Rendering Intent" : "渲染意图", value: `${bytes[dataStart]} (${intent})` });
      } else if (type === "pHYs" && length >= 9) {
        const pxX = view.getUint32(dataStart, false);
        const pxY = view.getUint32(dataStart + 4, false);
        const unit = bytes[dataStart + 8] === 1 ? "Meter (~72 DPI)" : "Unknown";
        summary = `${pxX} × ${pxY} px/m`;
        fields.push(
          { label: isEn ? "X / Y Density" : "X / Y 像素密度", value: `${pxX} × ${pxY}` },
          { label: isEn ? "Unit" : "单位", value: unit }
        );
      } else if (type === "tEXt") {
        const rawText = bytes.slice(dataStart, dataEnd);
        const nul = rawText.indexOf(0);
        const dec = new TextDecoder("latin1");
        const key = nul >= 0 ? dec.decode(rawText.slice(0, nul)) : "";
        const val = nul >= 0 ? dec.decode(rawText.slice(nul + 1)) : dec.decode(rawText);
        summary = `${key}: ${val}`;
        fields.push(
          { label: isEn ? "Keyword" : "键 (Keyword)", value: key || "(none)" },
          { label: isEn ? "Text" : "值 (Text)", value: val }
        );
      } else if (type === "IDAT") {
        const cmf = bytes[dataStart];
        const flg = bytes[dataStart + 1];
        summary = isEn ? `Zlib image stream (${length} B)` : `Zlib 图像数据流 (${length} B)`;
        fields.push(
          { label: "Zlib Header", value: `0x${cmf.toString(16).padStart(2, "0").toUpperCase()} 0x${flg.toString(16).padStart(2, "0").toUpperCase()}` },
          { label: isEn ? "Compressed Payload" : "压缩负载", value: `${length} bytes` }
        );
      } else if (type === "IEND") {
        summary = isEn ? "Image trailer marker" : "图像数据流结束标记";
        fields.push({ label: isEn ? "Length" : "长度", value: "0 bytes" });
      }

      chunks.push({
        type,
        isCritical,
        offset,
        length,
        totalSize,
        dataStart,
        dataEnd,
        crc: "0x" + crc.toString(16).padStart(8, "0").toUpperCase(),
        summary,
        fields,
      });

      offset += totalSize;
    }

    return {
      signature: bytes.slice(0, 8),
      chunks,
    };
  }

  function hexBytesStr(bytes, maxLen = 32) {
    if (!bytes || bytes.length === 0) return "";
    const n = Math.min(bytes.length, maxLen);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push(bytes[i].toString(16).padStart(2, "0").toUpperCase());
    }
    return out.join(" ") + (bytes.length > maxLen ? ` … (+${bytes.length - maxLen} B)` : "");
  }

  function readAscii(bytes, offset, length) {
    let s = "";
    const end = Math.min(bytes.length, offset + length);
    for (let i = offset; i < end; i++) {
      s += String.fromCharCode(bytes[i]);
    }
    return s;
  }

  function detectImageFormatByMagic(bytes) {
    if (!bytes || bytes.length < 2) return null;
    if (
      bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
    ) {
      return "png";
    }
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return "jpeg";
    }
    if (
      bytes.length >= 6 &&
      bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
      (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
    ) {
      return "gif";
    }
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return "webp";
    }
    if (bytes.length >= 14 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
      return "bmp";
    }
    if (
      bytes.length >= 6 &&
      bytes[0] === 0x00 && bytes[1] === 0x00 &&
      (bytes[2] === 0x01 || bytes[2] === 0x02) && bytes[3] === 0x00
    ) {
      const count = bytes[4] | (bytes[5] << 8);
      if (count > 0 && count <= 64 && 6 + count * 16 <= bytes.length) {
        return "ico";
      }
    }
    // Check UTF-8 XML <svg ...>
    if (detectTextInfo(bytes).isText) {
      const head = decodeTextBytes(bytes.subarray(0, Math.min(bytes.length, 512))).trimStart();
      if (/^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) {
        return "svg";
      }
    }
    return null;
  }

  function detectImageFormatByExt(ext) {
    const e = (ext || "").toLowerCase();
    if (e === "png") return "png";
    if (e === "jpg" || e === "jpeg" || e === "jfif") return "jpeg";
    if (e === "gif") return "gif";
    if (e === "webp") return "webp";
    if (e === "bmp" || e === "dib") return "bmp";
    if (e === "ico" || e === "cur") return "ico";
    if (e === "svg") return "svg";
    return null;
  }

  // Magic-first + extension-fallback image format detector
  function detectImageFormat(bytes, ext) {
    const byMagic = detectImageFormatByMagic(bytes);
    if (byMagic) return { format: byMagic, source: "magic" };
    const byExt = detectImageFormatByExt(ext);
    if (byExt) return { format: byExt, source: "ext" };
    return null;
  }

  function makeParseError(format, bytes, expectedMagic, reasonZh, reasonEn, lang) {
    const isEn = lang === "en";
    return {
      ok: false,
      format,
      expectedMagic,
      foundHex: bytes && bytes.length > 0 ? hexBytesStr(bytes.slice(0, Math.min(12, bytes.length)), 12) : "(empty)",
      reason: isEn ? reasonEn : reasonZh,
      detectedMagicFormat: detectContainerOrImageMagic(bytes),
    };
  }

  function parsePngStructure(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    const parsed = parsePngChunks(bytes, lang);
    if (!parsed || parsed.chunks.length === 0) {
      return makeParseError(
        "png",
        bytes,
        "89 50 4E 47 0D 0A 1A 0A (PNG)",
        "文件头不符合 PNG 8 字节魔数签名，无法按 PNG 区块解析。",
        "Header does not match the 8-byte PNG signature.",
        lang
      );
    }

    const ihdr = parsed.chunks.find((c) => c.type === "IHDR");
    const width = ihdr ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(ihdr.dataStart, false) : 0;
    const height = ihdr ? new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(ihdr.dataStart + 4, false) : 0;

    const items = parsed.chunks.map((ch) => ({
      tag: ch.type,
      isCritical: ch.isCritical,
      offset: ch.offset,
      totalSize: ch.totalSize,
      summary: ch.summary,
      fields: [
        ...ch.fields,
        { label: isEn ? "Chunk Class" : "区块类型", value: ch.isCritical ? (isEn ? "Critical" : "Critical (关键)") : (isEn ? "Ancillary" : "Ancillary (辅助)") },
        { label: "CRC-32", value: ch.crc },
      ],
      rawParts: [
        { cls: "len", title: "Length (4B)", hex: hexBytesStr(bytes.slice(ch.offset, ch.offset + 4), 4) },
        { cls: "type", title: "Type (4B)", hex: hexBytesStr(bytes.slice(ch.offset + 4, ch.offset + 8), 4) },
        ...(ch.length > 0 ? [{ cls: "data", title: `Data (${ch.length}B)`, hex: hexBytesStr(bytes.slice(ch.dataStart, ch.dataEnd), 32) }] : []),
        { cls: "crc", title: "CRC-32 (4B)", hex: hexBytesStr(bytes.slice(ch.dataEnd, ch.dataEnd + 4), 4) },
      ],
    }));

    return {
      ok: true,
      format: "png",
      mime: "image/png",
      summaryMeta: {
        width,
        height,
        badges: ihdr ? [ihdr.summary] : [],
        countLabel: isEn ? `${items.length} Chunks` : `${items.length} 个区块`,
      },
      signature: {
        tag: "SIG",
        offset: 0,
        length: 8,
        hex: hexBytesStr(parsed.signature, 8),
        title: "PNG Signature (8 B)",
      },
      items,
    };
  }

  function parseExifTags(tiffBytes) {
    if (tiffBytes.length < 10) return [];
    const le = tiffBytes[0] === 0x49 && tiffBytes[1] === 0x49;
    const be = tiffBytes[0] === 0x4d && tiffBytes[1] === 0x4d;
    if (!le && !be) return [];
    const view = new DataView(tiffBytes.buffer, tiffBytes.byteOffset, tiffBytes.byteLength);
    if (view.getUint16(2, le) !== 42) return [];
    const ifdOff = view.getUint32(4, le);
    if (ifdOff + 2 > tiffBytes.length) return [];
    const count = view.getUint16(ifdOff, le);
    const tagNames = {
      0x010f: "Make",
      0x0110: "Model",
      0x0112: "Orientation",
      0x0131: "Software",
      0x0132: "DateTime",
    };
    const out = [];
    for (let i = 0; i < count; i++) {
      const base = ifdOff + 2 + i * 12;
      if (base + 12 > tiffBytes.length) break;
      const tag = view.getUint16(base, le);
      const type = view.getUint16(base + 2, le);
      const cnt = view.getUint32(base + 4, le);
      const name = tagNames[tag];
      if (!name) continue;
      if (type === 2 && cnt > 0) {
        const valOff = cnt <= 4 ? base + 8 : view.getUint32(base + 8, le);
        if (valOff + cnt <= tiffBytes.length) {
          const str = readAscii(tiffBytes, valOff, cnt).replace(/\0+$/, "");
          out.push({ label: `EXIF ${name}`, value: str });
        }
      } else if (type === 3 && cnt === 1) {
        out.push({ label: `EXIF ${name}`, value: String(view.getUint16(base + 8, le)) });
      }
    }
    return out;
  }

  function parseJpegStructure(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return makeParseError(
        "jpeg",
        bytes,
        "FF D8 FF (JPEG SOI)",
        "文件头不是有效的 JPEG 起始标记 (FF D8 FF)，无法解析标记段。",
        "Header does not start with valid JPEG SOI marker (FF D8 FF).",
        lang
      );
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const items = [];
    let offset = 2;
    let width = 0;
    let height = 0;
    let sofProfile = "JPEG";
    let channelsLabel = "";

    const markerNames = {
      0xc0: "SOF0", 0xc1: "SOF1", 0xc2: "SOF2",
      0xc4: "DHT", 0xdb: "DQT", 0xdd: "DRI",
      0xda: "SOS", 0xd9: "EOI",
      0xe0: "APP0", 0xe1: "APP1", 0xe2: "APP2", 0xed: "APP13", 0xee: "APP14",
      0xfe: "COM",
    };

    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset + 1 < bytes.length && bytes[offset + 1] === 0xff) offset++;
      if (offset + 1 >= bytes.length) break;

      const marker = bytes[offset + 1];
      const tag = markerNames[marker] || `FF${marker.toString(16).toUpperCase().padStart(2, "0")}`;

      if (marker === 0xd9) {
        items.push({
          tag: "EOI",
          isCritical: true,
          offset,
          totalSize: 2,
          summary: isEn ? "End of Image marker" : "图像数据结束标记",
          fields: [{ label: isEn ? "Marker" : "标记", value: "0xFFD9" }],
          rawParts: [{ cls: "type", title: "Marker (2B)", hex: "FF D9" }],
        });
        offset += 2;
        break;
      }

      if (offset + 4 > bytes.length) break;
      const segLen = view.getUint16(offset + 2, false);
      const dataStart = offset + 4;
      const segEnd = offset + 2 + segLen;
      if (segLen < 2 || segEnd > bytes.length) break;

      const fields = [{ label: isEn ? "Marker" : "标记", value: `0xFF${marker.toString(16).toUpperCase().padStart(2, "0")}` }];
      let summary = `${segLen - 2} B`;
      let totalSize = 2 + segLen;
      let isCritical = marker === 0xc0 || marker === 0xc2 || marker === 0xdb || marker === 0xc4 || marker === 0xda;

      if (marker === 0xe0 && readAscii(bytes, dataStart, 4) === "JFIF") {
        const maj = bytes[dataStart + 5];
        const min = bytes[dataStart + 6];
        const xDpi = view.getUint16(dataStart + 8, false);
        const yDpi = view.getUint16(dataStart + 10, false);
        summary = `JFIF ${maj}.${String(min).padStart(2, "0")} · ${xDpi}×${yDpi} DPI`;
        fields.push(
          { label: isEn ? "Version" : "JFIF 版本", value: `${maj}.${String(min).padStart(2, "0")}` },
          { label: isEn ? "Density" : "分辨率密度", value: `${xDpi} × ${yDpi} DPI` }
        );
      } else if (marker === 0xe1 && readAscii(bytes, dataStart, 4) === "Exif") {
        const exifFields = parseExifTags(bytes.subarray(dataStart + 6, segEnd));
        summary = exifFields.length > 0
          ? `EXIF (${exifFields.map((f) => f.value).slice(0, 2).join(" / ")})`
          : "EXIF Metadata";
        fields.push(...exifFields);
      } else if (marker === 0xfe) {
        const txt = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(dataStart, segEnd));
        summary = txt;
        fields.push({ label: isEn ? "Comment" : "注释文本", value: txt });
      } else if (marker === 0xdb) {
        const tableCount = Math.max(1, Math.floor((segLen - 2) / 65));
        summary = isEn ? `${tableCount} Quantization Table(s)` : `${tableCount} 组量化表 (8×8)`;
        fields.push(
          { label: isEn ? "Tables" : "量化表数量", value: String(tableCount) },
          { label: isEn ? "DC Quant[0]" : "首项 DC 量化步长", value: String(bytes[dataStart + 1]) }
        );
      } else if (marker === 0xc0 || marker === 0xc2) {
        const precision = bytes[dataStart];
        height = view.getUint16(dataStart + 1, false);
        width = view.getUint16(dataStart + 3, false);
        const comps = bytes[dataStart + 5];
        sofProfile = marker === 0xc2 ? "Progressive DCT" : "Baseline DCT";
        channelsLabel = comps === 3 ? "YCbCr" : comps === 1 ? "Grayscale" : `${comps}ch`;
        summary = `${width} × ${height} · ${precision}-bit ${sofProfile} (${channelsLabel})`;
        fields.push(
          { label: isEn ? "Dimensions" : "宽度 / 高度", value: `${width} × ${height} px` },
          { label: isEn ? "Precision" : "采样精度", value: `${precision} bit` },
          { label: isEn ? "Encoding" : "编码模式", value: sofProfile },
          { label: isEn ? "Components" : "色彩分量", value: `${comps} (${channelsLabel})` }
        );
      } else if (marker === 0xc4) {
        summary = isEn ? `Huffman Coding Tables (${segLen - 2} B)` : `霍夫曼编码表 (${segLen - 2} B)`;
        fields.push({ label: isEn ? "Table Payload" : "码表负载", value: `${segLen - 2} bytes` });
      } else if (marker === 0xda) {
        // Scan until EOI (FF D9) skipping stuffed FF 00
        let scanEnd = segEnd;
        while (scanEnd + 1 < bytes.length) {
          if (bytes[scanEnd] === 0xff && bytes[scanEnd + 1] !== 0x00 && (bytes[scanEnd + 1] < 0xd0 || bytes[scanEnd + 1] > 0xd7)) {
            break;
          }
          scanEnd++;
        }
        const entropyBytes = scanEnd - segEnd;
        totalSize = scanEnd - offset;
        summary = isEn ? `Scan Header + ${entropyBytes} B Entropy Stream` : `扫描头 + ${entropyBytes} B 熵编码压缩流`;
        fields.push(
          { label: isEn ? "Components" : "扫描分量数", value: String(bytes[dataStart]) },
          { label: isEn ? "Entropy Payload" : "压缩像素流", value: `${entropyBytes} bytes` }
        );
      }

      const rawParts = [
        { cls: "type", title: "Marker (2B)", hex: hexBytesStr(bytes.slice(offset, offset + 2), 2) },
        { cls: "len", title: "Length (2B)", hex: hexBytesStr(bytes.slice(offset + 2, offset + 4), 2) },
        { cls: "data", title: `Payload (${totalSize - 4}B)`, hex: hexBytesStr(bytes.slice(dataStart, offset + totalSize), 32) },
      ];

      items.push({
        tag,
        isCritical,
        offset,
        totalSize,
        summary,
        fields,
        rawParts,
      });

      offset += totalSize;
    }

    if (items.length === 0) {
      return makeParseError(
        "jpeg",
        bytes,
        "FF D8 FF (JPEG)",
        "未能从文件中解析出合法的 JPEG 标记段。",
        "No valid JPEG segments could be decoded.",
        lang
      );
    }

    return {
      ok: true,
      format: "jpeg",
      mime: "image/jpeg",
      summaryMeta: {
        width,
        height,
        badges: [
          width && height ? `${width} × ${height}` : "",
          sofProfile,
          channelsLabel,
        ].filter(Boolean),
        countLabel: isEn ? `${items.length} Segments` : `${items.length} 个标记段`,
      },
      signature: {
        tag: "SOI",
        offset: 0,
        length: 2,
        hex: "FF D8",
        title: "JPEG Start of Image (2 B)",
      },
      items,
    };
  }

  function parseGifStructure(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    const sigStr = bytes && bytes.length >= 6 ? readAscii(bytes, 0, 6) : "";
    if (!bytes || bytes.length < 13 || (sigStr !== "GIF87a" && sigStr !== "GIF89a")) {
      return makeParseError(
        "gif",
        bytes,
        "47 49 46 38 39 61 (GIF89a / GIF87a)",
        "文件头不是有效的 GIF87a 或 GIF89a 签名，无法按 GIF 数据块解析。",
        "Header does not match GIF87a or GIF89a signature.",
        lang
      );
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const items = [];
    const width = view.getUint16(6, true);
    const height = view.getUint16(8, true);
    const packed = bytes[10];
    const hasGct = (packed & 0x80) !== 0;
    const colorRes = ((packed >> 4) & 7) + 1;
    const gctCount = hasGct ? 1 << ((packed & 7) + 1) : 0;

    items.push({
      tag: "LSD",
      isCritical: true,
      offset: 6,
      totalSize: 7,
      summary: `${width} × ${height} · ${hasGct ? `${gctCount} ${isEn ? "colors" : "色全局表"}` : (isEn ? "No GCT" : "无全局色表")}`,
      fields: [
        { label: isEn ? "Canvas" : "逻辑画布尺寸", value: `${width} × ${height} px` },
        { label: isEn ? "Color Resolution" : "色彩精度", value: `${colorRes} bit` },
        { label: isEn ? "Global Color Table" : "全局调色板", value: hasGct ? `${gctCount} colors (${gctCount * 3} B)` : "None" },
        { label: isEn ? "Bg Color Index" : "背景色索引", value: String(bytes[11]) },
      ],
      rawParts: [{ cls: "data", title: "Logical Screen Descriptor (7B)", hex: hexBytesStr(bytes.slice(6, 13), 7) }],
    });

    let offset = 13;
    if (hasGct && offset + gctCount * 3 <= bytes.length) {
      const swatches = [];
      for (let i = 0; i < Math.min(gctCount, 32); i++) {
        swatches.push([bytes[offset + i * 3], bytes[offset + i * 3 + 1], bytes[offset + i * 3 + 2]]);
      }
      items.push({
        tag: "GCT",
        isCritical: true,
        offset,
        totalSize: gctCount * 3,
        summary: isEn ? `Global Color Table (${gctCount} RGB entries)` : `全局调色板 (${gctCount} 组 RGB 色值)`,
        fields: [
          { label: isEn ? "Palette Entries" : "颜色数量", value: String(gctCount) },
          { label: isEn ? "Table Size" : "占用字节", value: `${gctCount * 3} bytes` },
        ],
        swatches,
        rawParts: [{ cls: "data", title: `RGB Palette (${gctCount * 3}B)`, hex: hexBytesStr(bytes.slice(offset, offset + gctCount * 3), 24) }],
      });
      offset += gctCount * 3;
    }

    let frameCount = 0;
    let totalDelayMs = 0;
    let loopCount = null;

    function skipSubBlocks(pos) {
      let p = pos;
      let total = 0;
      while (p < bytes.length) {
        const subLen = bytes[p];
        p++;
        if (subLen === 0) break;
        total += subLen;
        p += subLen;
      }
      return { end: Math.min(p, bytes.length), payloadBytes: total };
    }

    while (offset < bytes.length) {
      const intro = bytes[offset];
      if (intro === 0x3b) {
        items.push({
          tag: "END",
          isCritical: true,
          offset,
          totalSize: 1,
          summary: isEn ? "GIF Trailer (0x3B)" : "GIF 数据流结束符 (0x3B)",
          fields: [{ label: isEn ? "Byte" : "标记字节", value: "0x3B" }],
          rawParts: [{ cls: "type", title: "Trailer (1B)", hex: "3B" }],
        });
        break;
      }

      if (intro === 0x21 && offset + 2 < bytes.length) {
        const label = bytes[offset + 1];
        if (label === 0xf9 && offset + 8 <= bytes.length) {
          const gcePacked = bytes[offset + 3];
          const delayCs = view.getUint16(offset + 4, true);
          const delayMs = delayCs * 10;
          totalDelayMs += delayMs;
          const hasTrans = (gcePacked & 1) !== 0;
          const disposal = (gcePacked >> 2) & 7;
          items.push({
            tag: "GCE",
            isCritical: false,
            offset,
            totalSize: 8,
            summary: isEn ? `Delay ${delayMs}ms · Disposal #${disposal}` : `帧延迟 ${delayMs} ms · 处置方式 #${disposal}`,
            fields: [
              { label: isEn ? "Frame Delay" : "帧间隔", value: `${delayMs} ms (${delayCs} cs)` },
              { label: isEn ? "Disposal Method" : "帧处置", value: String(disposal) },
              { label: isEn ? "Transparent Index" : "透明色索引", value: hasTrans ? String(bytes[offset + 6]) : (isEn ? "Disabled" : "未启用") },
            ],
            rawParts: [
              { cls: "type", title: "Extension (2B)", hex: "21 F9" },
              { cls: "data", title: "GCE Data (6B)", hex: hexBytesStr(bytes.slice(offset + 2, offset + 8), 6) },
            ],
          });
          offset += 8;
          continue;
        }

        if (label === 0xff && offset + 3 < bytes.length) {
          const appLen = bytes[offset + 2];
          const appId = readAscii(bytes, offset + 3, appLen);
          const { end } = skipSubBlocks(offset + 3 + appLen);
          if (appId.startsWith("NETSCAPE") && offset + 3 + appLen + 4 <= bytes.length) {
            loopCount = view.getUint16(offset + 3 + appLen + 2, true);
          }
          items.push({
            tag: "APP",
            isCritical: false,
            offset,
            totalSize: end - offset,
            summary: `${appId.trim()}${loopCount === 0 ? (isEn ? " · Infinite Loop" : " · 无限循环") : loopCount !== null ? ` · ${loopCount}x` : ""}`,
            fields: [
              { label: isEn ? "Application" : "扩展标识", value: appId.trim() },
              ...(loopCount !== null ? [{ label: isEn ? "Loop Count" : "循环次数", value: loopCount === 0 ? (isEn ? "Infinite (0)" : "无限循环 (0)") : String(loopCount) }] : []),
            ],
            rawParts: [
              { cls: "type", title: "App Ext (2B)", hex: "21 FF" },
              { cls: "data", title: "Payload", hex: hexBytesStr(bytes.slice(offset + 2, end), 28) },
            ],
          });
          offset = end;
          continue;
        }

        if (label === 0xfe) {
          const { end } = skipSubBlocks(offset + 2);
          const commentLen = bytes[offset + 2] || 0;
          const text = readAscii(bytes, offset + 3, Math.min(commentLen, end - offset - 3));
          items.push({
            tag: "CMT",
            isCritical: false,
            offset,
            totalSize: end - offset,
            summary: text,
            fields: [{ label: isEn ? "Comment" : "注释", value: text }],
            rawParts: [
              { cls: "type", title: "Comment Ext (2B)", hex: "21 FE" },
              { cls: "data", title: "Text Sub-block", hex: hexBytesStr(bytes.slice(offset + 2, end), 28) },
            ],
          });
          offset = end;
          continue;
        }

        // Generic extension
        const { end } = skipSubBlocks(offset + 2);
        items.push({
          tag: `EXT`,
          isCritical: false,
          offset,
          totalSize: end - offset,
          summary: `Extension 0x${label.toString(16).toUpperCase()}`,
          fields: [{ label: "Label", value: `0x${label.toString(16).toUpperCase()}` }],
          rawParts: [{ cls: "data", title: "Extension", hex: hexBytesStr(bytes.slice(offset, end), 24) }],
        });
        offset = end;
        continue;
      }

      if (intro === 0x2c && offset + 10 <= bytes.length) {
        frameCount++;
        const fx = view.getUint16(offset + 1, true);
        const fy = view.getUint16(offset + 3, true);
        const fw = view.getUint16(offset + 5, true);
        const fh = view.getUint16(offset + 7, true);
        const fPacked = bytes[offset + 9];
        const hasLct = (fPacked & 0x80) !== 0;
        const lctSize = hasLct ? (1 << ((fPacked & 7) + 1)) * 3 : 0;
        const lzwStart = offset + 10 + lctSize;
        const minCodeSize = bytes[lzwStart] || 0;
        const { end, payloadBytes } = skipSubBlocks(lzwStart + 1);
        items.push({
          tag: `FRM #${frameCount}`,
          isCritical: true,
          offset,
          totalSize: end - offset,
          summary: `${fw} × ${fh} @ (${fx},${fy}) · LZW ${payloadBytes} B`,
          fields: [
            { label: isEn ? "Frame Rect" : "帧区域", value: `${fw} × ${fh} @ (${fx}, ${fy})` },
            { label: isEn ? "LZW Min Code" : "LZW 最小码宽", value: `${minCodeSize} bit` },
            { label: isEn ? "Compressed Data" : "LZW 压缩负载", value: `${payloadBytes} bytes` },
            { label: isEn ? "Local Color Table" : "局部色表", value: hasLct ? `${lctSize / 3} colors` : (isEn ? "Uses Global" : "复用全局表") },
          ],
          rawParts: [
            { cls: "type", title: "Image Descriptor (10B)", hex: hexBytesStr(bytes.slice(offset, offset + 10), 10) },
            { cls: "data", title: `LZW Data (${end - lzwStart}B)`, hex: hexBytesStr(bytes.slice(lzwStart, end), 28) },
          ],
        });
        offset = end;
        continue;
      }

      break;
    }

    return {
      ok: true,
      format: "gif",
      mime: "image/gif",
      summaryMeta: {
        width,
        height,
        badges: [
          `${width} × ${height}`,
          sigStr,
          frameCount > 1
            ? (isEn ? `${frameCount} Frames (${totalDelayMs}ms)` : `${frameCount} 帧动画 (${totalDelayMs}ms)`)
            : (isEn ? "1 Frame" : "静态单帧"),
          gctCount ? `${gctCount} Colors` : "",
        ].filter(Boolean),
        countLabel: isEn ? `${items.length} Blocks` : `${items.length} 个数据块`,
        gifInfo: { frameCount, loopCount, totalDelayMs, colorCount: gctCount },
      },
      signature: {
        tag: "SIG",
        offset: 0,
        length: 6,
        hex: hexBytesStr(bytes.slice(0, 6), 6),
        title: `${sigStr} Header (6 B)`,
      },
      items,
    };
  }

  function parseWebpStructure(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    if (
      !bytes ||
      bytes.length < 12 ||
      readAscii(bytes, 0, 4) !== "RIFF" ||
      readAscii(bytes, 8, 4) !== "WEBP"
    ) {
      return makeParseError(
        "webp",
        bytes,
        "52 49 46 46 ... 57 45 50 50 (RIFF....WEBP)",
        "文件头不符合 RIFF / WEBP 容器签名，无法解析 RIFF 区块。",
        "Header does not match RIFF....WEBP container signature.",
        lang
      );
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const riffSize = view.getUint32(4, true);
    const items = [];
    let offset = 12;
    let width = 0;
    let height = 0;
    let codec = "WebP";
    let hasAlpha = false;

    while (offset + 8 <= bytes.length) {
      const fourcc = readAscii(bytes, offset, 4);
      const length = view.getUint32(offset + 4, true);
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      const paddedSize = 8 + length + (length % 2);
      if (dataEnd > bytes.length) break;

      const isCritical = fourcc === "VP8 " || fourcc === "VP8L" || fourcc === "VP8X" || fourcc === "ALPH" || fourcc === "ANMF";
      const fields = [
        { label: "FourCC", value: `"${fourcc}"` },
        { label: isEn ? "Payload Size" : "负载字节", value: `${length} B${length % 2 ? " (+1B pad)" : ""}` },
      ];
      let summary = `${length} B`;

      if (fourcc === "VP8X" && length >= 10) {
        const flags = bytes[dataStart];
        const w = (bytes[dataStart + 4] | (bytes[dataStart + 5] << 8) | (bytes[dataStart + 6] << 16)) + 1;
        const h = (bytes[dataStart + 7] | (bytes[dataStart + 8] << 8) | (bytes[dataStart + 9] << 16)) + 1;
        width = w;
        height = h;
        const flagNames = [];
        if (flags & 0x20) flagNames.push("ICCP");
        if (flags & 0x10) { flagNames.push("Alpha"); hasAlpha = true; }
        if (flags & 0x08) flagNames.push("EXIF");
        if (flags & 0x04) flagNames.push("XMP");
        if (flags & 0x02) flagNames.push("Animation");
        summary = `${w} × ${h} · ${flagNames.join(" + ") || "Extended"}`;
        fields.push(
          { label: isEn ? "Canvas" : "画布尺寸", value: `${w} × ${h} px` },
          { label: isEn ? "Feature Flags" : "扩展标志位", value: `0x${flags.toString(16).padStart(2, "0").toUpperCase()} (${flagNames.join(", ") || "None"})` }
        );
      } else if (fourcc === "VP8L" && length >= 5 && bytes[dataStart] === 0x2f) {
        const bits = view.getUint32(dataStart + 1, true);
        const w = (bits & 0x3fff) + 1;
        const h = ((bits >>> 14) & 0x3fff) + 1;
        const alpha = ((bits >>> 28) & 1) === 1;
        width = width || w;
        height = height || h;
        hasAlpha = hasAlpha || alpha;
        codec = "VP8L Lossless";
        summary = isEn
          ? `Lossless ${w} × ${h}${alpha ? " (Alpha)" : ""}`
          : `无损编码 ${w} × ${h}${alpha ? " (含透明通道)" : ""}`;
        fields.push(
          { label: isEn ? "Dimensions" : "解码尺寸", value: `${w} × ${h} px` },
          { label: isEn ? "Compression" : "压缩模式", value: "VP8L (Lossless)" },
          { label: isEn ? "Alpha Channel" : "透明通道", value: alpha ? "Yes" : "No" }
        );
      } else if (fourcc === "VP8 " && length >= 10) {
        codec = "VP8 Lossy";
        if (bytes[dataStart + 3] === 0x9d && bytes[dataStart + 4] === 0x01 && bytes[dataStart + 5] === 0x2a) {
          width = width || (view.getUint16(dataStart + 6, true) & 0x3fff);
          height = height || (view.getUint16(dataStart + 8, true) & 0x3fff);
        }
        summary = isEn ? `Lossy Keyframe ${width} × ${height}` : `有损关键帧 ${width} × ${height}`;
      } else if (fourcc === "XMP ") {
        const xml = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(dataStart, dataEnd));
        summary = xml.length > 56 ? xml.slice(0, 56) + "…" : xml;
        fields.push({ label: "XMP XML", value: xml });
      }

      items.push({
        tag: fourcc.trim(),
        isCritical,
        offset,
        totalSize: Math.min(paddedSize, bytes.length - offset),
        summary,
        fields,
        rawParts: [
          { cls: "type", title: "FourCC (4B)", hex: hexBytesStr(bytes.slice(offset, offset + 4), 4) },
          { cls: "len", title: "Length LE (4B)", hex: hexBytesStr(bytes.slice(offset + 4, offset + 8), 4) },
          { cls: "data", title: `Payload (${length}B)`, hex: hexBytesStr(bytes.slice(dataStart, dataEnd), 32) },
        ],
      });
      offset += paddedSize;
    }

    return {
      ok: true,
      format: "webp",
      mime: "image/webp",
      summaryMeta: {
        width,
        height,
        badges: [
          width && height ? `${width} × ${height}` : "",
          codec,
          hasAlpha ? "RGBA" : "",
        ].filter(Boolean),
        countLabel: isEn ? `${items.length} RIFF Chunks` : `${items.length} 个 RIFF 区块`,
      },
      signature: {
        tag: "RIFF",
        offset: 0,
        length: 12,
        hex: hexBytesStr(bytes.slice(0, 12), 12),
        title: `RIFF / WEBP Container (${riffSize + 8} B)`,
      },
      items,
    };
  }

  function parseBmpStructure(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    if (!bytes || bytes.length < 54 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
      return makeParseError(
        "bmp",
        bytes,
        "42 4D (BM)",
        "文件头不是有效的 BMP 签名 (42 4D / \"BM\")，无法解析位图头。",
        "Header does not start with valid BMP signature (42 4D / \"BM\").",
        lang
      );
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const declaredSize = view.getUint32(2, true);
    const pixelOffset = view.getUint32(10, true);
    const dibSize = view.getUint32(14, true);
    const width = view.getInt32(18, true);
    const rawHeight = view.getInt32(22, true);
    const height = Math.abs(rawHeight);
    const planes = view.getUint16(26, true);
    const bpp = view.getUint16(28, true);
    const compression = view.getUint32(30, true);
    const imageSize = view.getUint32(34, true);
    const xPpm = view.getInt32(38, true);
    const yPpm = view.getInt32(42, true);

    const compNames = { 0: "BI_RGB (Uncompressed)", 1: "BI_RLE8", 2: "BI_RLE4", 3: "BI_BITFIELDS" };
    const rowRaw = Math.ceil((Math.abs(width) * bpp) / 8);
    const rowStride = (rowRaw + 3) & ~3;
    const padPerRow = rowStride - rowRaw;
    const pixelBytes = Math.max(0, bytes.length - pixelOffset);

    const items = [
      {
        tag: "FILEHDR",
        isCritical: true,
        offset: 0,
        totalSize: 14,
        summary: `BM · ${declaredSize} B · Pixels @ 0x${pixelOffset.toString(16).toUpperCase()}`,
        fields: [
          { label: isEn ? "Signature" : "文件魔数", value: "BM (0x42 0x4D)" },
          { label: isEn ? "Declared Size" : "声明文件大小", value: `${declaredSize} bytes` },
          { label: isEn ? "Pixel Offset" : "像素数据起始偏移", value: `0x${pixelOffset.toString(16).padStart(4, "0").toUpperCase()} (${pixelOffset} B)` },
        ],
        rawParts: [
          { cls: "type", title: "Signature (2B)", hex: "42 4D" },
          { cls: "len", title: "File Size LE (4B)", hex: hexBytesStr(bytes.slice(2, 6), 4) },
          { cls: "data", title: "Reserved (4B)", hex: hexBytesStr(bytes.slice(6, 10), 4) },
          { cls: "crc", title: "Pixel Offset LE (4B)", hex: hexBytesStr(bytes.slice(10, 14), 4) },
        ],
      },
      {
        tag: "DIB",
        isCritical: true,
        offset: 14,
        totalSize: Math.min(dibSize, bytes.length - 14),
        summary: `${width} × ${height} · ${bpp}-bit ${compNames[compression] || `#${compression}`}`,
        fields: [
          { label: isEn ? "Header Type" : "DIB 头类型", value: dibSize === 40 ? "BITMAPINFOHEADER (40 B)" : `${dibSize} B` },
          { label: isEn ? "Dimensions" : "宽度 / 高度", value: `${width} × ${height} px (${rawHeight > 0 ? (isEn ? "Bottom-Up" : "倒序存储") : (isEn ? "Top-Down" : "正序存储")})` },
          { label: isEn ? "Bit Depth" : "色深 / 平面", value: `${bpp}-bit · ${planes} plane` },
          { label: isEn ? "Compression" : "压缩方式", value: compNames[compression] || String(compression) },
          { label: isEn ? "Resolution" : "像素密度", value: `${xPpm} × ${yPpm} px/m` },
          { label: isEn ? "Declared Image" : "声明图像字节", value: `${imageSize} B` },
        ],
        rawParts: [
          { cls: "len", title: "DIB Size (4B)", hex: hexBytesStr(bytes.slice(14, 18), 4) },
          { cls: "data", title: `DIB Fields (${dibSize - 4}B)`, hex: hexBytesStr(bytes.slice(18, 14 + dibSize), 32) },
        ],
      },
    ];

    if (pixelOffset < bytes.length) {
      items.push({
        tag: "PIXELS",
        isCritical: true,
        offset: pixelOffset,
        totalSize: pixelBytes,
        summary: isEn
          ? `${height} scanlines · ${rowStride} B/row (${padPerRow} B pad)`
          : `${height} 行像素 · 每行 ${rowStride} B (含 ${padPerRow} B 对齐填充)`,
        fields: [
          { label: isEn ? "Row Raw Bytes" : "单行有效像素", value: `${rowRaw} bytes (${width} px × ${bpp / 8} B)` },
          { label: isEn ? "Row Stride (4B)" : "4 字节对齐步幅", value: `${rowStride} bytes (+${padPerRow} B pad)` },
          { label: isEn ? "Total Pixel Data" : "像素区总大小", value: `${pixelBytes} bytes` },
        ],
        rawParts: [{ cls: "data", title: `Pixel Array (${pixelBytes}B)`, hex: hexBytesStr(bytes.slice(pixelOffset, bytes.length), 32) }],
      });
    }

    return {
      ok: true,
      format: "bmp",
      mime: "image/bmp",
      summaryMeta: {
        width: Math.abs(width),
        height,
        badges: [`${Math.abs(width)} × ${height}`, `${bpp}-bit BGR`, `Stride ${rowStride}B`],
        countLabel: isEn ? `${items.length} Sections` : `${items.length} 个区段`,
      },
      signature: null,
      items,
    };
  }

  function parseIcoStructure(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    if (!bytes || bytes.length < 6 || bytes[0] !== 0 || bytes[1] !== 0 || (bytes[2] !== 1 && bytes[2] !== 2) || bytes[3] !== 0) {
      return makeParseError(
        "ico",
        bytes,
        "00 00 01 00 (ICO) / 00 00 02 00 (CUR)",
        "文件头不符合 ICO/CUR 目录头 (00 00 01 00)，无法解析图标目录。",
        "Header does not match ICO/CUR directory header (00 00 01 00).",
        lang
      );
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const resType = view.getUint16(2, true);
    const count = view.getUint16(4, true);
    if (count === 0 || 6 + count * 16 > bytes.length) {
      return makeParseError(
        "ico",
        bytes,
        "00 00 01 00 (ICO)",
        "ICO 目录条目数异常或文件被截断。",
        "ICO directory entry count is invalid or truncated.",
        lang
      );
    }

    const items = [];
    const icoEntries = [];
    let maxW = 0;
    let maxH = 0;

    for (let i = 0; i < count; i++) {
      const dirOff = 6 + i * 16;
      const w = bytes[dirOff] === 0 ? 256 : bytes[dirOff];
      const h = bytes[dirOff + 1] === 0 ? 256 : bytes[dirOff + 1];
      const colorCount = bytes[dirOff + 2];
      const planes = view.getUint16(dirOff + 4, true);
      const bpp = view.getUint16(dirOff + 6, true);
      const dataSize = view.getUint32(dirOff + 8, true);
      const dataOffset = view.getUint32(dirOff + 12, true);
      const isPngPayload =
        dataOffset + 8 <= bytes.length &&
        bytes[dataOffset] === 0x89 && bytes[dataOffset + 1] === 0x50 &&
        bytes[dataOffset + 2] === 0x4e && bytes[dataOffset + 3] === 0x47;
      const encoding = isPngPayload ? "PNG" : "BMP/DIB";

      if (w >= maxW) { maxW = w; maxH = h; }
      icoEntries.push({
        index: i,
        width: w,
        height: h,
        colorCount,
        planes,
        bpp,
        encoding,
        dirOffset: dirOff,
        payloadOffset: dataOffset,
        payloadSize: dataSize,
      });

      items.push({
        tag: `DIR #${i + 1}`,
        isCritical: true,
        offset: dirOff,
        totalSize: 16,
        summary: `${w} × ${h} · ${bpp}-bit · ${encoding} (${dataSize} B)`,
        fields: [
          { label: isEn ? "Icon Size" : "图标分辨率", value: `${w} × ${h} px` },
          { label: isEn ? "Bit Depth" : "位深 / 平面", value: `${bpp}-bit · ${planes} plane` },
          { label: isEn ? "Payload Codec" : "内嵌图像编码", value: encoding },
          { label: isEn ? "Payload Range" : "图像数据偏移", value: `0x${dataOffset.toString(16).padStart(4, "0").toUpperCase()} (${dataSize} B)` },
        ],
        rawParts: [
          { cls: "type", title: "W/H/Colors/Res (4B)", hex: hexBytesStr(bytes.slice(dirOff, dirOff + 4), 4) },
          { cls: "len", title: "Planes/BPP (4B)", hex: hexBytesStr(bytes.slice(dirOff + 4, dirOff + 8), 4) },
          { cls: "data", title: "Size (4B)", hex: hexBytesStr(bytes.slice(dirOff + 8, dirOff + 12), 4) },
          { cls: "crc", title: "Offset (4B)", hex: hexBytesStr(bytes.slice(dirOff + 12, dirOff + 16), 4) },
        ],
      });
    }

    for (const e of icoEntries) {
      if (e.payloadOffset + e.payloadSize > bytes.length) continue;
      items.push({
        tag: `IMG #${e.index + 1}`,
        isCritical: false,
        offset: e.payloadOffset,
        totalSize: e.payloadSize,
        summary: isEn
          ? `${e.width} × ${e.height} Embedded ${e.encoding} Payload`
          : `${e.width} × ${e.height} 内嵌 ${e.encoding} 图像数据`,
        fields: [
          { label: isEn ? "Embedded Format" : "内嵌格式", value: e.encoding },
          { label: isEn ? "Payload Length" : "数据大小", value: `${e.payloadSize} bytes` },
          { label: isEn ? "Header Bytes" : "起始签名", value: hexBytesStr(bytes.slice(e.payloadOffset, e.payloadOffset + 8), 8) },
        ],
        rawParts: [
          { cls: "type", title: "Payload Head (8B)", hex: hexBytesStr(bytes.slice(e.payloadOffset, e.payloadOffset + 8), 8) },
          { cls: "data", title: `Body (${Math.max(0, e.payloadSize - 8)}B)`, hex: hexBytesStr(bytes.slice(e.payloadOffset + 8, e.payloadOffset + e.payloadSize), 28) },
        ],
      });
    }

    return {
      ok: true,
      format: "ico",
      mime: "image/x-icon",
      summaryMeta: {
        width: maxW,
        height: maxH,
        badges: [
          resType === 2 ? "CUR" : "ICO",
          isEn ? `${count} Icon Sizes` : `${count} 种尺寸`,
          icoEntries.map((e) => `${e.width}px`).join(" / "),
        ],
        countLabel: isEn ? `${count} Entries` : `${count} 个图标项`,
        icoEntries,
      },
      signature: {
        tag: "ICONDIR",
        offset: 0,
        length: 6,
        hex: hexBytesStr(bytes.slice(0, 6), 6),
        title: `ICONDIR Header (${resType === 2 ? "CUR" : "ICO"}, ${count} images)`,
      },
      items,
    };
  }

  function parseSvgStructure(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    const textInfo = detectTextInfo(bytes);
    if (!textInfo.isText) {
      return makeParseError(
        "svg",
        bytes,
        "UTF-8 XML (<svg ...>)",
        "文件包含二进制非文本字节，不符合 SVG (XML) 矢量图格式。",
        "File contains binary non-text bytes and is not a valid XML SVG.",
        lang
      );
    }

    const fullText = decodeTextBytes(bytes, textInfo);
    const svgMatch = /<svg\b([^>]*)>/i.exec(fullText);
    if (!svgMatch) {
      return makeParseError(
        "svg",
        bytes,
        "<svg xmlns=\"http://www.w3.org/2000/svg\" ...>",
        "文本中未找到 <svg> 根节点，无法按 SVG 矢量结构解析。",
        "No <svg> root element found in text content.",
        lang
      );
    }

    const encoder = new TextEncoder();
    const charToByteOffset = (strIndex) =>
      textInfo.bomLength + encoder.encode(fullText.slice(0, strIndex)).length;

    const parseAttrs = (attrStr) => {
      const attrs = {};
      const re = /([\w:-]+)\s*=\s*"([^"]*)"/g;
      let m;
      while ((m = re.exec(attrStr || "")) !== null) {
        attrs[m[1]] = m[2];
      }
      return attrs;
    };

    const rootAttrs = parseAttrs(svgMatch[1]);
    let width = parseFloat(rootAttrs.width) || 0;
    let height = parseFloat(rootAttrs.height) || 0;
    if ((!width || !height) && rootAttrs.viewBox) {
      const vb = rootAttrs.viewBox.trim().split(/[\s,]+/).map(Number);
      if (vb.length === 4) {
        width = width || vb[2];
        height = height || vb[3];
      }
    }

    const items = [];
    const tagRe = /<\?xml[\s\S]*?\?>|<([a-zA-Z][\w:-]*)(\s[^<>]*?)?(\/?)>/g;
    let m;
    while ((m = tagRe.exec(fullText)) !== null) {
      const fullTag = m[0];
      const byteStart = charToByteOffset(m.index);
      const byteLen = encoder.encode(fullTag).length;

      if (fullTag.startsWith("<?xml")) {
        items.push({
          tag: "<?xml?>",
          isCritical: false,
          offset: byteStart,
          totalSize: byteLen,
          summary: fullTag,
          fields: [{ label: isEn ? "Declaration" : "XML 声明", value: fullTag }],
          rawParts: [{ cls: "data", title: `UTF-8 (${byteLen}B)`, hex: hexBytesStr(bytes.slice(byteStart, byteStart + byteLen), 24) }],
        });
        continue;
      }

      const tagName = m[1];
      const attrs = parseAttrs(m[2]);
      const attrEntries = Object.entries(attrs);
      const isRootOrShape = ["svg", "path", "rect", "circle", "ellipse", "polygon", "line", "g"].includes(tagName.toLowerCase());

      let summary = attrEntries.slice(0, 3).map(([k, v]) => `${k}="${v.length > 22 ? v.slice(0, 22) + "…" : v}"`).join(" ");
      if (!summary) summary = m[3] ? `<${tagName}/>` : `<${tagName}>`;

      items.push({
        tag: `<${tagName}>`,
        isCritical: isRootOrShape,
        offset: byteStart,
        totalSize: byteLen,
        summary,
        fields: [
          { label: isEn ? "Element" : "节点标签", value: `<${tagName}>` },
          ...attrEntries.map(([k, v]) => ({ label: k, value: v })),
        ],
        rawParts: [{ cls: "data", title: `UTF-8 Tag (${byteLen}B)`, hex: hexBytesStr(bytes.slice(byteStart, byteStart + byteLen), 28) }],
      });
    }

    return {
      ok: true,
      format: "svg",
      mime: "image/svg+xml",
      summaryMeta: {
        width: Math.round(width) || 160,
        height: Math.round(height) || 160,
        badges: [
          rootAttrs.viewBox ? `viewBox ${rootAttrs.viewBox}` : `${width} × ${height}`,
          "SVG XML",
          isEn ? `${items.length} Nodes` : `${items.length} 个节点`,
        ],
        countLabel: isEn ? `${items.length} Elements` : `${items.length} 个节点`,
      },
      signature: null,
      items,
    };
  }

  function parseImageStructure(format, bytes, lang = "zh-CN") {
    switch (format) {
      case "png": return parsePngStructure(bytes, lang);
      case "jpeg": return parseJpegStructure(bytes, lang);
      case "gif": return parseGifStructure(bytes, lang);
      case "webp": return parseWebpStructure(bytes, lang);
      case "bmp": return parseBmpStructure(bytes, lang);
      case "ico": return parseIcoStructure(bytes, lang);
      case "svg": return parseSvgStructure(bytes, lang);
      default:
        return makeParseError(
          format,
          bytes,
          String(format || "").toUpperCase(),
          "不支持的图像格式。",
          "Unsupported image format.",
          lang
        );
    }
  }

  // Content-sniffing text detector (samples up to first 8 KB, works without file extension)
  function isKnownBinaryMagic(bytes) {
    if (!bytes || bytes.length < 2) return false;
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true; // PNG
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return true; // ZIP/OOXML
    if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) return true; // WASM
    if (bytes[0] === 0x4d && bytes[1] === 0x5a) return true; // MZ/PE
    if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return true; // ELF
    if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return true; // PDF
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true; // JPEG
    if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return true; // GIF
    if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return true; // WebP
    if (bytes.length >= 14 && bytes[0] === 0x42 && bytes[1] === 0x4d) return true; // BMP
    if (bytes.length >= 6 && bytes[0] === 0x00 && bytes[1] === 0x00 && (bytes[2] === 0x01 || bytes[2] === 0x02) && bytes[3] === 0x00) return true; // ICO/CUR
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) return true; // GZIP
    return false;
  }

  function trimIncompleteUtf8Tail(sample) {
    let end = sample.length;
    let cont = 0;
    while (end > 0 && cont < 3 && (sample[end - 1] & 0xc0) === 0x80) {
      end--;
      cont++;
    }
    if (end > 0) {
      const lead = sample[end - 1];
      let needed = 0;
      if ((lead & 0xe0) === 0xc0) needed = 2;
      else if ((lead & 0xf0) === 0xe0) needed = 3;
      else if ((lead & 0xf8) === 0xf0) needed = 4;
      if (needed > 0 && cont + 1 < needed) {
        return sample.subarray(0, end - 1);
      }
    }
    return sample;
  }

  function detectLineEnding(text) {
    let crlf = 0;
    let lf = 0;
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) {
        if (i > 0 && text.charCodeAt(i - 1) === 13) crlf++;
        else lf++;
      }
    }
    if (crlf > 0 && lf > 0) return "Mixed";
    if (crlf > 0) return "CRLF";
    if (lf > 0) return "LF";
    return "—";
  }

  function detectTextInfo(bytes) {
    if (!bytes) return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
    if (bytes.length === 0) {
      return { isText: true, encoding: "UTF-8", hasBom: false, bomLength: 0, lineEnding: "—" };
    }
    if (isKnownBinaryMagic(bytes)) {
      return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
    }

    const SAMPLE_LIMIT = 8192;
    const isTruncated = bytes.length > SAMPLE_LIMIT;
    const sample = isTruncated ? bytes.subarray(0, SAMPLE_LIMIT) : bytes;

    // 1. Check BOM headers
    if (sample.length >= 3 && sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf) {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(3));
      return { isText: true, encoding: "UTF-8 BOM", hasBom: true, bomLength: 3, lineEnding: detectLineEnding(text) };
    }
    if (sample.length >= 2 && sample[0] === 0xff && sample[1] === 0xfe) {
      const text = new TextDecoder("utf-16le", { fatal: false }).decode(bytes.subarray(2));
      return { isText: true, encoding: "UTF-16 LE", hasBom: true, bomLength: 2, lineEnding: detectLineEnding(text) };
    }
    if (sample.length >= 2 && sample[0] === 0xfe && sample[1] === 0xff) {
      const text = new TextDecoder("utf-16be", { fatal: false }).decode(bytes.subarray(2));
      return { isText: true, encoding: "UTF-16 BE", hasBom: true, bomLength: 2, lineEnding: detectLineEnding(text) };
    }

    // 2. Scan sample for NUL bytes and disallowed control characters
    let asciiOnly = true;
    let controlCount = 0;
    for (let i = 0; i < sample.length; i++) {
      const b = sample[i];
      if (b === 0x00) {
        return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
      }
      if (b >= 0x80) {
        asciiOnly = false;
      } else if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d && b !== 0x0c && b !== 0x0b) {
        controlCount++;
      }
    }

    if (controlCount / sample.length > 0.01) {
      return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
    }

    // 3. Validate strict UTF-8 on sample
    try {
      const utf8Slice = isTruncated ? trimIncompleteUtf8Tail(sample) : sample;
      const decodedSample = new TextDecoder("utf-8", { fatal: true }).decode(utf8Slice);
      return {
        isText: true,
        encoding: asciiOnly ? "ASCII" : "UTF-8",
        hasBom: false,
        bomLength: 0,
        lineEnding: detectLineEnding(decodedSample),
      };
    } catch {
      return { isText: false, encoding: "", hasBom: false, bomLength: 0, lineEnding: "—" };
    }
  }

  function decodeTextBytes(bytes, info) {
    const meta = info || detectTextInfo(bytes);
    const slice = meta.bomLength ? bytes.subarray(meta.bomLength) : bytes;
    if (meta.encoding === "UTF-16 LE") {
      return new TextDecoder("utf-16le", { fatal: false }).decode(slice);
    }
    if (meta.encoding === "UTF-16 BE") {
      return new TextDecoder("utf-16be", { fatal: false }).decode(slice);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(slice);
  }

  function detectMagicLabel(bytes) {
    if (!bytes || bytes.length === 0) return "—";
    const hex4 = Array.from(bytes.slice(0, 4))
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join(" ");
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "89 50 4E 47 (PNG)";
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "FF D8 FF (JPEG)";
    if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return `47 49 46 38 (${readAscii(bytes, 0, 6)})`;
    }
    if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
      return "52 49 46 46 (WEBP)";
    }
    if (bytes.length >= 14 && bytes[0] === 0x42 && bytes[1] === 0x4d) return "42 4D (BMP)";
    if (bytes.length >= 6 && bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) return "00 00 01 00 (ICO)";
    if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "25 50 44 46 (PDF)";
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05) && (bytes[3] === 0x04 || bytes[3] === 0x06)) return "50 4B 03 04 (ZIP)";
    if (bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) return "00 61 73 6D (WASM)";
    if (bytes[0] === 0x4d && bytes[1] === 0x5a) return "4D 5A (MZ/PE)";
    if (bytes[0] === 0x42 && bytes[1] === 0x58 && bytes[2] === 0x46 && bytes[3] === 0x57) return "42 58 46 57 (BXFW)";
    if (bytes[0] === 0x42 && bytes[1] === 0x58 && bytes[2] === 0x50 && bytes[3] === 0x54) return "42 58 50 54 (BXPT)";
    if (bytes[0] === 0x54 && bytes[1] === 0x4d && bytes[2] === 0x4c && bytes[3] === 0x47) return "54 4D 4C 47 (TMLG)";
    if (detectImageFormatByMagic(bytes) === "svg") return `${hex4} (SVG XML)`;
    const textInfo = detectTextInfo(bytes);
    if (textInfo.isText) return `${hex4} (${textInfo.encoding})`;
    return hex4;
  }

  function detectContainerOrImageMagic(bytes) {
    const img = detectImageFormatByMagic(bytes);
    if (img) return img;
    if (!bytes || bytes.length < 4) return null;
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return "pdf";
    }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))) {
      const zip = parseZipEntries(bytes);
      if (zip) return zip.containerKind || "zip";
      return "zip";
    }
    return null;
  }

  function detectCodeLanguage(name, ext, text) {
    const lowerName = (name || "").toLowerCase();
    const lowerExt = (ext || "").toLowerCase();

    if (lowerExt === "json" || lowerExt === "jsonc") {
      return { id: "json", label: "JSON", isCode: true, isJson: true };
    }
    if (lowerExt === "ts" || lowerExt === "tsx") {
      return { id: "typescript", label: "TypeScript", isCode: true, isJson: false };
    }
    if (lowerExt === "js" || lowerExt === "mjs" || lowerExt === "cjs" || lowerExt === "jsx") {
      return { id: "javascript", label: "JavaScript", isCode: true, isJson: false };
    }
    if (lowerExt === "rs") {
      return { id: "rust", label: "Rust", isCode: true, isJson: false };
    }
    if (lowerExt === "py") {
      return { id: "python", label: "Python", isCode: true, isJson: false };
    }
    if (lowerExt === "css" || lowerExt === "scss") {
      return { id: "css", label: "CSS", isCode: true, isJson: false };
    }
    if (lowerExt === "html" || lowerExt === "htm" || lowerExt === "xml" || lowerExt === "svg") {
      return { id: "markup", label: "Markup", isCode: true, isJson: false };
    }
    if (lowerExt === "sh" || lowerExt === "bash" || lowerExt === "zsh") {
      return { id: "shell", label: "Shell", isCode: true, isJson: false };
    }
    if (lowerExt === "md" || lowerExt === "markdown") {
      return { id: "markdown", label: "Markdown", isCode: true, isJson: false };
    }
    if (lowerName === "makefile" || lowerName === "gnumakefile") {
      return { id: "makefile", label: "Makefile", isCode: true, isJson: false };
    }
    if (lowerName === "dockerfile") {
      return { id: "shell", label: "Dockerfile", isCode: true, isJson: false };
    }

    // Content-based fallback detection for extensionless / generic files
    const trimmed = (text || "").trim();
    if (trimmed.length >= 2 && ((trimmed[0] === "{" && trimmed[trimmed.length - 1] === "}") || (trimmed[0] === "[" && trimmed[trimmed.length - 1] === "]"))) {
      try {
        JSON.parse(trimmed);
        return { id: "json", label: "JSON", isCode: true, isJson: true };
      } catch {
        // Not valid JSON
      }
    }
    if (trimmed.startsWith("#!")) {
      const firstLine = trimmed.split("\n", 1)[0].toLowerCase();
      if (firstLine.includes("python")) return { id: "python", label: "Python", isCode: true, isJson: false };
      if (firstLine.includes("node")) return { id: "javascript", label: "JavaScript", isCode: true, isJson: false };
      return { id: "shell", label: "Shell", isCode: true, isJson: false };
    }

    return { id: "plaintext", label: "Plain Text", isCode: false, isJson: false };
  }

  function formatDosDateTime(dosDate, dosTime) {
    if (!dosDate && !dosTime) return "—";
    const year = ((dosDate >>> 9) & 0x7f) + 1980;
    const month = String(Math.max(1, (dosDate >>> 5) & 0x0f)).padStart(2, "0");
    const day = String(Math.max(1, dosDate & 0x1f)).padStart(2, "0");
    const hour = String((dosTime >>> 11) & 0x1f).padStart(2, "0");
    const min = String((dosTime >>> 5) & 0x3f).padStart(2, "0");
    return `${year}-${month}-${day} ${hour}:${min}`;
  }

  function inferZipEntryKind(name, payload) {
    const lower = (name || "").toLowerCase();
    const extIdx = lower.lastIndexOf(".");
    const ext = extIdx >= 0 ? lower.slice(extIdx + 1) : "";
    if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg"].includes(ext) || detectImageFormatByMagic(payload)) {
      return "image";
    }
    if (ext === "md" || ext === "markdown") return "markdown";
    if (ext === "csv" || ext === "tsv") return "csv";
    const textInfo = detectTextInfo(payload);
    if (textInfo.isText) {
      if (["json", "xml", "rels", "ts", "tsx", "js", "jsx", "rs", "py", "css", "html", "sh"].includes(ext)) {
        return "code";
      }
      return "text";
    }
    return "binary";
  }

  // Parse authentic ZIP Local File Headers, Central Directory & EOCD directly from Uint8Array
  function parseZipEntries(bytes) {
    if (!bytes || bytes.length < 22) return null;
    const hasLfh = bytes.length >= 30 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    const hasEmptyEocd = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x05 && bytes[3] === 0x06;
    if (!hasLfh && !hasEmptyEocd) return null;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dec = new TextDecoder("utf-8", { fatal: false });

    // Locate End of Central Directory (PK\x05\x06) from tail
    let eocdOffset = -1;
    const minEocd = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minEocd; i--) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
        const cLen = view.getUint16(i + 20, true);
        if (i + 22 + cLen <= bytes.length) {
          eocdOffset = i;
          break;
        }
      }
    }

    const entries = [];
    const records = [];
    let centralDirOffset = -1;
    let centralDirSize = 0;
    let archiveComment = "";

    // Parse Local File Headers sequentially
    let offset = 0;
    while (offset + 30 <= bytes.length) {
      const sig = view.getUint32(offset, true);
      if (sig !== 0x04034b50) break;

      const verNeeded = view.getUint16(offset + 4, true);
      const flags = view.getUint16(offset + 6, true);
      const method = view.getUint16(offset + 8, true);
      const dosTime = view.getUint16(offset + 10, true);
      const dosDate = view.getUint16(offset + 12, true);
      const crc = view.getUint32(offset + 14, true);
      const compSize = view.getUint32(offset + 18, true);
      const uncompSize = view.getUint32(offset + 22, true);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);

      const nameStart = offset + 30;
      const dataStart = nameStart + nameLen + extraLen;
      const dataEnd = dataStart + compSize;
      if (dataEnd > bytes.length) break;

      const name = dec.decode(bytes.subarray(nameStart, nameStart + nameLen));
      const compressedPayload = bytes.subarray(dataStart, dataEnd);
      let payload = compressedPayload;
      let decompressOk = true;
      if (method === 8) {
        try {
          payload = inflateRawSync(compressedPayload);
        } catch {
          decompressOk = false;
          payload = compressedPayload;
        }
      }

      const lower = name.toLowerCase();
      const isDir = name.endsWith("/") && uncompSize === 0;
      let category = "meta";
      if (lower.startsWith("ppt/media/") || lower.startsWith("word/media/") || lower.startsWith("xl/media/")) category = "media";
      else if (lower.startsWith("ppt/slides/") && !lower.includes("_rels/")) category = "slides";
      else if (lower.startsWith("ppt/notesslides/")) category = "notes";
      else if (lower.startsWith("word/") && lower.endsWith(".xml") && !lower.includes("styles") && !lower.includes("theme")) category = "content";
      else if (lower.startsWith("xl/worksheets/") || lower === "xl/sharedstrings.xml" || lower === "xl/workbook.xml") category = "content";
      else if (lower.startsWith("docprops/")) category = "props";
      else if (lower.includes("/theme/")) category = "theme";
      else if (lower.endsWith(".rels")) category = "rels";

      const methodLabel = method === 0 ? "Stored" : method === 8 ? "Deflate" : `#${method}`;
      const ratioPct = uncompSize > 0 && compSize < uncompSize ? Math.round((1 - compSize / uncompSize) * 100) : 0;
      const crcHex = "0x" + crc.toString(16).padStart(8, "0").toUpperCase();

      if (!isDir) {
        const entryKind = inferZipEntryKind(name, payload);
        entries.push({
          name,
          category,
          entryKind,
          method,
          methodLabel,
          flags,
          modified: formatDosDateTime(dosDate, dosTime),
          crc: crcHex,
          compressedSize: compSize,
          uncompressedSize: uncompSize,
          ratioPct,
          offset,
          headerSize: dataStart - offset,
          dataStart,
          endOffset: Math.max(offset, dataEnd - 1),
          totalSize: dataEnd - offset,
          compressedPayload,
          payload,
          decompressOk,
        });
      }

      records.push({
        tag: `LFH #${records.length + 1}`,
        kind: "lfh",
        isCritical: true,
        offset,
        totalSize: dataEnd - offset,
        name,
        summary: `${name} · ${methodLabel} (${compSize} -> ${uncompSize} B)`,
        fields: [
          { label: "Entry Path", value: name },
          { label: "Version / Flags", value: `v${(verNeeded / 10).toFixed(1)} · 0x${flags.toString(16).padStart(4, "0").toUpperCase()}` },
          { label: "Compression", value: `${methodLabel} (${compSize} B / ${uncompSize} B)` },
          { label: "CRC-32", value: crcHex },
          { label: "Modified (DOS)", value: formatDosDateTime(dosDate, dosTime) },
          { label: "Data Offset", value: `0x${dataStart.toString(16).padStart(4, "0").toUpperCase()}` },
        ],
        rawParts: [
          { cls: "type", title: "Signature PK\\x03\\x04 (4B)", hex: hexBytesStr(bytes.slice(offset, offset + 4), 4) },
          { cls: "len", title: "Fixed Header (26B)", hex: hexBytesStr(bytes.slice(offset + 4, offset + 30), 26) },
          { cls: "data", title: `File Name (${nameLen}B)`, hex: hexBytesStr(bytes.slice(nameStart, nameStart + nameLen), 24) },
        ],
      });

      offset = dataEnd;
    }

    centralDirOffset = offset;

    // Parse Central Directory & EOCD records if present
    if (eocdOffset >= 0) {
      const cdTotalEntries = view.getUint16(eocdOffset + 10, true);
      centralDirSize = view.getUint32(eocdOffset + 12, true);
      const cdOff = view.getUint32(eocdOffset + 16, true);
      const commentLen = view.getUint16(eocdOffset + 20, true);
      if (cdOff < bytes.length) centralDirOffset = cdOff;
      if (commentLen > 0 && eocdOffset + 22 + commentLen <= bytes.length) {
        archiveComment = dec.decode(bytes.subarray(eocdOffset + 22, eocdOffset + 22 + commentLen));
      }

      if (centralDirSize > 0 && centralDirOffset + centralDirSize <= bytes.length) {
        records.push({
          tag: "CENDIR",
          kind: "cd",
          isCritical: false,
          offset: centralDirOffset,
          totalSize: centralDirSize,
          name: "Central Directory",
          summary: `${cdTotalEntries} directory headers (${centralDirSize} B)`,
          fields: [
            { label: "Signature", value: "50 4B 01 02 (PK\\x01\\x02)" },
            { label: "Directory Entries", value: String(cdTotalEntries) },
            { label: "Directory Size", value: `${centralDirSize} bytes` },
          ],
          rawParts: [
            { cls: "type", title: "Signature (4B)", hex: hexBytesStr(bytes.slice(centralDirOffset, centralDirOffset + 4), 4) },
            { cls: "data", title: `Directory Table (${centralDirSize}B)`, hex: hexBytesStr(bytes.slice(centralDirOffset + 4, centralDirOffset + centralDirSize), 32) },
          ],
        });
      }

      const eocdSize = 22 + commentLen;
      records.push({
        tag: "EOCD",
        kind: "eocd",
        isCritical: true,
        offset: eocdOffset,
        totalSize: eocdSize,
        name: "End of Central Directory",
        summary: `CD @ 0x${centralDirOffset.toString(16).padStart(4, "0").toUpperCase()}${archiveComment ? ` · "${archiveComment}"` : ""}`,
        fields: [
          { label: "Signature", value: "50 4B 05 06 (PK\\x05\\x06)" },
          { label: "Total Entries", value: String(cdTotalEntries) },
          { label: "CD Offset", value: `0x${centralDirOffset.toString(16).padStart(4, "0").toUpperCase()} (${centralDirSize} B)` },
          ...(archiveComment ? [{ label: "Archive Comment", value: archiveComment }] : []),
        ],
        rawParts: [
          { cls: "type", title: "Signature (4B)", hex: "50 4B 05 06" },
          { cls: "len", title: "EOCD Body (18B)", hex: hexBytesStr(bytes.slice(eocdOffset + 4, eocdOffset + 22), 18) },
          ...(commentLen > 0 ? [{ cls: "data", title: `Comment (${commentLen}B)`, hex: hexBytesStr(bytes.slice(eocdOffset + 22, eocdOffset + eocdSize), 24) }] : []),
        ],
      });
    }

    const lowerSet = new Set(entries.map((e) => e.name.toLowerCase()));
    let containerKind = "zip";
    if (lowerSet.has("ppt/presentation.xml")) containerKind = "pptx";
    else if (lowerSet.has("word/document.xml")) containerKind = "docx";
    else if (lowerSet.has("xl/workbook.xml")) containerKind = "xlsx";

    const totalCompressed = entries.reduce((s, e) => s + e.compressedSize, 0);
    const totalUncompressed = entries.reduce((s, e) => s + e.uncompressedSize, 0);

    return {
      entries,
      records,
      containerKind,
      archiveComment,
      centralDirOffset,
      centralDirSize,
      eocdOffset,
      totalCompressed,
      totalUncompressed,
      totalBytes: bytes.length,
    };
  }

  // Lightweight, namespace-tolerant XML element parser (works identically in Browser & Node)
  function decodeXmlEntities(str) {
    if (!str) return "";
    return str
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&amp;/g, "&");
  }

  function parseXmlSimple(xml) {
    const root = { tag: "#root", local: "#root", attrs: {}, children: [] };
    if (!xml) return root;
    const stack = [root];
    const tokenRe = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[\s\S]*?>|<\/([a-zA-Z0-9_:-]+)\s*>|<([a-zA-Z0-9_:-]+)((?:\s+[a-zA-Z0-9_:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = tokenRe.exec(xml)) !== null) {
      const cur = stack[stack.length - 1];
      if (m[1] !== undefined) {
        cur.children.push({ tag: "#text", text: m[1] });
      } else if (m[2] !== undefined) {
        const closeTag = m[2];
        for (let s = stack.length - 1; s > 0; s--) {
          if (stack[s].tag === closeTag) {
            stack.length = s;
            break;
          }
        }
      } else if (m[3] !== undefined) {
        const tag = m[3];
        const colonIdx = tag.indexOf(":");
        const local = colonIdx >= 0 ? tag.slice(colonIdx + 1) : tag;
        const attrs = {};
        const attrStr = m[4] || "";
        const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let am;
        while ((am = attrRe.exec(attrStr)) !== null) {
          const aName = am[1];
          const aVal = decodeXmlEntities(am[2] !== undefined ? am[2] : am[3]);
          attrs[aName] = aVal;
          const aColon = aName.indexOf(":");
          if (aColon >= 0 && attrs[aName.slice(aColon + 1)] === undefined) {
            attrs[aName.slice(aColon + 1)] = aVal;
          }
        }
        const el = { tag, local, attrs, children: [] };
        cur.children.push(el);
        if (!m[5]) stack.push(el);
      } else if (m[6] !== undefined) {
        cur.children.push({ tag: "#text", text: decodeXmlEntities(m[6]) });
      }
    }
    return root;
  }

  function findXmlNodes(node, localName, out = []) {
    if (!node || !node.children) return out;
    for (const c of node.children) {
      if (c.local === localName) out.push(c);
      if (c.children) findXmlNodes(c, localName, out);
    }
    return out;
  }

  function findFirstXmlChild(node, localName) {
    if (!node || !node.children) return null;
    for (const c of node.children) {
      if (c.local === localName) return c;
    }
    return null;
  }

  function collectXmlText(node) {
    if (!node) return "";
    if (node.tag === "#text") return node.text || "";
    if (!node.children) return "";
    let s = "";
    for (const c of node.children) {
      if (c.local === "tab") s += "\t";
      else if (c.local === "br" || c.local === "cr") s += "\n";
      else s += collectXmlText(c);
    }
    return s;
  }

  function parseOoxmlCommonProps(zip) {
    const dec = new TextDecoder("utf-8", { fatal: false });
    const byLower = new Map(zip.entries.map((e) => [e.name.toLowerCase(), e]));
    const coreXml = byLower.has("docprops/core.xml") ? dec.decode(byLower.get("docprops/core.xml").payload) : "";
    const appXml = byLower.has("docprops/app.xml") ? dec.decode(byLower.get("docprops/app.xml").payload) : "";

    const externalLinks = [];
    for (const entry of zip.entries) {
      if (!entry.name.toLowerCase().endsWith(".rels")) continue;
      const relTree = parseXmlSimple(dec.decode(entry.payload));
      for (const rel of findXmlNodes(relTree, "Relationship")) {
        if ((rel.attrs.TargetMode || "").toLowerCase() === "external" && rel.attrs.Target) {
          externalLinks.push({ source: entry.name, target: rel.attrs.Target });
        }
      }
    }

    const hasMacros = zip.entries.some((e) => e.name.toLowerCase().includes("vbaproject.bin"));
    const mediaEntries = zip.entries.filter((e) => e.category === "media");

    return {
      title: decodeXmlEntities(extractXmlTag(coreXml, "dc:title")),
      creator: decodeXmlEntities(extractXmlTag(coreXml, "dc:creator")),
      lastModifiedBy: decodeXmlEntities(extractXmlTag(coreXml, "cp:lastModifiedBy")),
      revision: extractXmlTag(coreXml, "cp:revision"),
      created: extractXmlTag(coreXml, "dcterms:created").replace("T", " ").replace("Z", ""),
      modified: extractXmlTag(coreXml, "dcterms:modified").replace("T", " ").replace("Z", ""),
      application: decodeXmlEntities(extractXmlTag(appXml, "Application")),
      appVersion: extractXmlTag(appXml, "AppVersion"),
      pages: Number(extractXmlTag(appXml, "Pages") || 0),
      words: Number(extractXmlTag(appXml, "Words") || 0),
      characters: Number(extractXmlTag(appXml, "Characters") || 0),
      externalLinks,
      hasMacros,
      mediaEntries,
    };
  }

  // Parse authentic OOXML DOCX package into semantic blocks, outline & assets
  function parseDocxPackage(bytes, lang = "zh-CN") {
    const zip = parseZipEntries(bytes);
    const byLower = zip ? new Map(zip.entries.map((e) => [e.name.toLowerCase(), e])) : null;
    const docEntry = byLower ? byLower.get("word/document.xml") : null;
    if (!zip || !docEntry) {
      return makeParseError(
        "docx",
        bytes,
        "50 4B 03 04 (OOXML word/document.xml)",
        "该文件不是有效的 DOCX (OOXML Word) 文档，未找到 word/document.xml。",
        "File is not a valid DOCX (OOXML Word) package: missing word/document.xml.",
        lang
      );
    }

    const dec = new TextDecoder("utf-8", { fatal: false });
    const relsMap = new Map();
    const relsEntry = byLower.get("word/_rels/document.xml.rels");
    if (relsEntry) {
      const relTree = parseXmlSimple(dec.decode(relsEntry.payload));
      for (const rel of findXmlNodes(relTree, "Relationship")) {
        if (rel.attrs.Id && rel.attrs.Target) {
          relsMap.set(rel.attrs.Id, {
            target: rel.attrs.Target,
            external: (rel.attrs.TargetMode || "").toLowerCase() === "external",
          });
        }
      }
    }

    const docTree = parseXmlSimple(dec.decode(docEntry.payload));
    const bodyNode = findXmlNodes(docTree, "body")[0];
    const blocks = [];
    const outline = [];
    let paragraphCount = 0;
    let tableCount = 0;
    let imageCount = 0;
    let charCount = 0;

    function parseParagraphRuns(pNode, inheritedHref = "") {
      const runs = [];
      const images = [];
      if (!pNode || !pNode.children) return { runs, images };

      for (const child of pNode.children) {
        if (child.local === "hyperlink") {
          const rId = child.attrs["r:id"] || child.attrs.id || "";
          const rel = relsMap.get(rId);
          const href = rel ? rel.target : "";
          const sub = parseParagraphRuns(child, href);
          runs.push(...sub.runs);
          images.push(...sub.images);
        } else if (child.local === "r") {
          const rPr = findFirstXmlChild(child, "rPr");
          const bold = Boolean(rPr && findFirstXmlChild(rPr, "b"));
          const italic = Boolean(rPr && findFirstXmlChild(rPr, "i"));
          const underline = Boolean(rPr && findFirstXmlChild(rPr, "u"));
          const rStyleNode = rPr ? findFirstXmlChild(rPr, "rStyle") : null;
          const rStyle = rStyleNode ? (rStyleNode.attrs.val || "").toLowerCase() : "";
          const code = rStyle.includes("code") || rStyle.includes("mono");

          const blips = findXmlNodes(child, "blip");
          const docPr = findXmlNodes(child, "docPr")[0];
          for (const blip of blips) {
            const embedId = blip.attrs["r:embed"] || blip.attrs.embed || "";
            const rel = relsMap.get(embedId);
            if (rel && !rel.external) {
              const normPath = rel.target.startsWith("/")
                ? rel.target.slice(1)
                : `word/${rel.target.replace(/^\.\//, "")}`;
              const mediaEntry = byLower.get(normPath.toLowerCase()) || null;
              images.push({
                path: mediaEntry ? mediaEntry.name : normPath,
                alt: (docPr && (docPr.attrs.descr || docPr.attrs.name)) || normPath.split("/").pop(),
                entry: mediaEntry,
              });
            }
          }

          let text = "";
          for (const tNode of findXmlNodes(child, "t")) {
            text += collectXmlText(tNode);
          }
          if (text) {
            charCount += text.length;
            runs.push({ text, bold, italic, underline, code, href: inheritedHref });
          }
        }
      }
      return { runs, images };
    }

    if (bodyNode && bodyNode.children) {
      for (const el of bodyNode.children) {
        if (el.local === "p") {
          const pPr = findFirstXmlChild(el, "pPr");
          const pStyleNode = pPr ? findFirstXmlChild(pPr, "pStyle") : null;
          const styleVal = pStyleNode ? pStyleNode.attrs.val || "" : "";
          const numPr = pPr ? findFirstXmlChild(pPr, "numPr") : null;
          const ilvlNode = numPr ? findFirstXmlChild(numPr, "ilvl") : null;
          const listLevel = ilvlNode ? Number(ilvlNode.attrs.val || 0) : 0;

          const { runs, images } = parseParagraphRuns(el);
          const plainText = runs.map((r) => r.text).join("").trim();

          let headingLevel = 0;
          const hm = styleVal.match(/^(?:Heading|标题)\s*([1-6])$/i);
          if (hm) headingLevel = Number(hm[1]);
          else if (/^Title$/i.test(styleVal)) headingLevel = 1;
          else if (/^Subtitle$/i.test(styleVal)) headingLevel = 2;

          if (plainText) {
            paragraphCount++;
            if (headingLevel > 0) {
              const id = `docx-h-${outline.length + 1}`;
              outline.push({ id, level: Math.min(4, headingLevel), text: plainText });
              blocks.push({ type: "heading", id, level: Math.min(4, headingLevel), runs, text: plainText });
            } else if (numPr) {
              blocks.push({ type: "list-item", level: listLevel, runs, text: plainText });
            } else {
              blocks.push({ type: "paragraph", runs, text: plainText });
            }
          }

          for (const img of images) {
            imageCount++;
            blocks.push({ type: "image", ...img });
          }
        } else if (el.local === "tbl") {
          const rows = [];
          for (const tr of el.children.filter((c) => c.local === "tr")) {
            const cells = [];
            for (const tc of tr.children.filter((c) => c.local === "tc")) {
              const cellRuns = [];
              for (const cp of tc.children.filter((c) => c.local === "p")) {
                const parsedP = parseParagraphRuns(cp);
                if (cellRuns.length > 0 && parsedP.runs.length > 0) {
                  cellRuns.push({ text: "\n" });
                }
                cellRuns.push(...parsedP.runs);
              }
              cells.push({
                runs: cellRuns,
                text: cellRuns.map((r) => r.text).join("").trim(),
              });
            }
            if (cells.length > 0) rows.push(cells);
          }
          if (rows.length > 0) {
            tableCount++;
            blocks.push({ type: "table", rows });
          }
        }
      }
    }

    const common = parseOoxmlCommonProps(zip);
    return {
      ok: true,
      format: "docx",
      zip,
      docEntry,
      blocks,
      outline,
      stats: {
        paragraphs: paragraphCount,
        tables: tableCount,
        images: imageCount,
        words: common.words || Math.max(1, Math.round(charCount / 2.2)),
        pages: common.pages || 1,
      },
      meta: common,
    };
  }

  // Convert Excel column letters (A, B, ..., Z, AA) <-> 0-based index
  function excelColToIndex(colLetters) {
    let n = 0;
    for (let i = 0; i < colLetters.length; i++) {
      n = n * 26 + (colLetters.charCodeAt(i) - 64);
    }
    return Math.max(0, n - 1);
  }

  function indexToExcelCol(idx) {
    let n = idx + 1;
    let s = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  // Parse authentic OOXML XLSX workbook into read-only multi-sheet grids + cached formula cells
  function parseXlsxPackage(bytes, lang = "zh-CN") {
    const zip = parseZipEntries(bytes);
    const byLower = zip ? new Map(zip.entries.map((e) => [e.name.toLowerCase(), e])) : null;
    const wbEntry = byLower ? byLower.get("xl/workbook.xml") : null;
    if (!zip || !wbEntry) {
      return makeParseError(
        "xlsx",
        bytes,
        "50 4B 03 04 (OOXML xl/workbook.xml)",
        "该文件不是有效的 XLSX (OOXML Excel) 工作簿，未找到 xl/workbook.xml。",
        "File is not a valid XLSX (OOXML Excel) workbook: missing xl/workbook.xml.",
        lang
      );
    }

    const dec = new TextDecoder("utf-8", { fatal: false });
    const sharedStrings = [];
    const sstEntry = byLower.get("xl/sharedstrings.xml");
    if (sstEntry) {
      const sstTree = parseXmlSimple(dec.decode(sstEntry.payload));
      for (const si of findXmlNodes(sstTree, "si")) {
        sharedStrings.push(collectXmlText(si));
      }
    }

    const wbRels = new Map();
    const wbRelsEntry = byLower.get("xl/_rels/workbook.xml.rels");
    if (wbRelsEntry) {
      const relTree = parseXmlSimple(dec.decode(wbRelsEntry.payload));
      for (const rel of findXmlNodes(relTree, "Relationship")) {
        if (rel.attrs.Id && rel.attrs.Target) {
          const target = rel.attrs.Target.startsWith("/")
            ? rel.attrs.Target.slice(1)
            : `xl/${rel.attrs.Target.replace(/^\.\//, "")}`;
          wbRels.set(rel.attrs.Id, target);
        }
      }
    }

    const wbTree = parseXmlSimple(dec.decode(wbEntry.payload));
    const sheetNodes = findXmlNodes(wbTree, "sheet");
    const sheets = [];

    sheetNodes.forEach((sn, sIdx) => {
      const name = sn.attrs.name || `Sheet${sIdx + 1}`;
      const rId = sn.attrs["r:id"] || sn.attrs.id || "";
      const targetPath = wbRels.get(rId) || `xl/worksheets/sheet${sIdx + 1}.xml`;
      const sheetEntry = byLower.get(targetPath.toLowerCase()) || null;
      if (!sheetEntry) return;

      const wsTree = parseXmlSimple(dec.decode(sheetEntry.payload));
      const rowNodes = findXmlNodes(wsTree, "row");
      const cellMap = new Map();
      let maxRow = 0;
      let maxCol = 0;
      let formulaCount = 0;
      let cellCount = 0;

      rowNodes.forEach((rn, rFallback) => {
        const rowIdx = rn.attrs.r ? Math.max(0, Number(rn.attrs.r) - 1) : rFallback;
        let nextCol = 0;
        for (const cn of rn.children.filter((c) => c.local === "c")) {
          let colIdx = nextCol;
          let coord = cn.attrs.r || "";
          const cm = coord.match(/^([A-Z]+)(\d+)$/i);
          if (cm) {
            colIdx = excelColToIndex(cm[1].toUpperCase());
          } else {
            coord = `${indexToExcelCol(colIdx)}${rowIdx + 1}`;
          }
          nextCol = colIdx + 1;

          const tAttr = cn.attrs.t || "n";
          const fNode = findFirstXmlChild(cn, "f");
          const vNode = findFirstXmlChild(cn, "v");
          const isNode = findFirstXmlChild(cn, "is");
          const formula = fNode ? collectXmlText(fNode).trim() : "";
          const rawV = vNode ? collectXmlText(vNode) : "";

          let displayValue = rawV;
          let kind = "number";
          let sstIndex = null;

          if (tAttr === "s") {
            sstIndex = Number(rawV);
            displayValue = sharedStrings[sstIndex] !== undefined ? sharedStrings[sstIndex] : rawV;
            kind = "sharedString";
          } else if (tAttr === "inlineStr") {
            displayValue = isNode ? collectXmlText(isNode) : rawV;
            kind = "string";
          } else if (tAttr === "str" || tAttr === "e") {
            displayValue = rawV;
            kind = tAttr === "e" ? "error" : "string";
          } else if (tAttr === "b") {
            displayValue = rawV === "1" || rawV.toLowerCase() === "true" ? "TRUE" : "FALSE";
            kind = "boolean";
          } else if (rawV === "" && !formula) {
            displayValue = "";
            kind = "empty";
          } else {
            kind = "number";
          }

          if (formula) formulaCount++;
          if (displayValue !== "" || formula) cellCount++;
          maxRow = Math.max(maxRow, rowIdx + 1);
          maxCol = Math.max(maxCol, colIdx + 1);

          cellMap.set(`${rowIdx}:${colIdx}`, {
            coord: coord.toUpperCase(),
            row: rowIdx,
            col: colIdx,
            kind,
            displayValue,
            rawValue: rawV,
            formula,
            sstIndex,
          });
        }
      });

      const rowCount = Math.max(maxRow, 1);
      const colCount = Math.max(maxCol, 1);
      const colHeaders = Array.from({ length: colCount }, (_, c) => indexToExcelCol(c));
      const rows = [];
      for (let r = 0; r < rowCount; r++) {
        const rowCells = [];
        for (let c = 0; c < colCount; c++) {
          const hit = cellMap.get(`${r}:${c}`);
          rowCells.push(
            hit || {
              coord: `${colHeaders[c]}${r + 1}`,
              row: r,
              col: c,
              kind: "empty",
              displayValue: "",
              rawValue: "",
              formula: "",
              sstIndex: null,
            }
          );
        }
        rows.push(rowCells);
      }

      sheets.push({
        index: sheets.length,
        name,
        xmlPath: sheetEntry.name,
        entry: sheetEntry,
        rowCount,
        colCount,
        colHeaders,
        rows,
        cellCount,
        formulaCount,
      });
    });

    if (sheets.length === 0) {
      return makeParseError(
        "xlsx",
        bytes,
        "50 4B 03 04 (OOXML xl/worksheets/sheet*.xml)",
        "XLSX 工作簿中未找到可解析的工作表数据。",
        "No readable worksheet XML found inside XLSX workbook.",
        lang
      );
    }

    return {
      ok: true,
      format: "xlsx",
      zip,
      sheets,
      sharedStringCount: sharedStrings.length,
      meta: parseOoxmlCommonProps(zip),
    };
  }

  // Parse CSV / TSV bytes with delimiter auto-sniffing, RFC 4180 quotes & exact disk byte offsets
  function parseCsvBytes(bytes, opts = {}) {
    const lang = opts.lang || "zh-CN";
    const textInfo = detectTextInfo(bytes);
    if (!textInfo.isText) {
      return makeParseError(
        "csv",
        bytes,
        "UTF-8 / ASCII Delimited Text",
        "文件包含二进制非文本字节，无法按 CSV 表格解析。",
        "File contains binary non-text bytes and cannot be parsed as CSV.",
        lang
      );
    }

    const text = decodeTextBytes(bytes, textInfo);
    const isUtf16 = textInfo.encoding === "UTF-16 LE" || textInfo.encoding === "UTF-16 BE";
    const encoder = new TextEncoder();

    // Auto-detect delimiter from first 12 lines when delimiter === "auto"
    let delimiter = opts.delimiter && opts.delimiter !== "auto" ? opts.delimiter : "";
    if (!delimiter) {
      const sampleLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 12);
      const candidates = [",", "\t", ";", "|"];
      let bestScore = -1;
      delimiter = ",";
      for (const cand of candidates) {
        if (sampleLines.length === 0) break;
        const counts = sampleLines.map((line) => {
          let inQ = false;
          let c = 0;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') inQ = !inQ;
            else if (!inQ && ch === cand) c++;
          }
          return c;
        });
        const first = counts[0];
        if (first <= 0) continue;
        const consistent = counts.filter((c) => c === first).length;
        const score = consistent * 10 + first;
        if (score > bestScore) {
          bestScore = score;
          delimiter = cand;
        }
      }
    }

    const records = [];
    let curRow = [];
    let curCell = "";
    let inQuotes = false;
    let recordStartChar = 0;
    let recordLine = 1;
    let curLine = 1;
    let byteCursor = textInfo.bomLength || 0;
    let lastMeasuredChar = 0;

    function charByteOffset(charPos) {
      if (charPos > lastMeasuredChar) {
        const chunk = text.slice(lastMeasuredChar, charPos);
        byteCursor += isUtf16 ? chunk.length * 2 : encoder.encode(chunk).length;
        lastMeasuredChar = charPos;
      }
      return byteCursor;
    }

    function pushRecord(endCharExcl) {
      if (curRow.length === 0 && curCell === "" && endCharExcl <= recordStartChar) return;
      curRow.push(curCell);
      const startByte = charByteOffset(recordStartChar);
      const rawEndByte = charByteOffset(endCharExcl);
      const endByte = Math.min(Math.max(startByte, rawEndByte - 1), Math.max(0, bytes.length - 1));
      records.push({
        lineNumber: recordLine,
        cells: curRow,
        startByte,
        endByte,
      });
      curRow = [];
      curCell = "";
    }

    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            curCell += '"';
            i += 2;
            continue;
          }
          inQuotes = false;
          i++;
          continue;
        }
        if (ch === "\n") curLine++;
        curCell += ch;
        i++;
        continue;
      }

      if (ch === '"' && curCell.length === 0) {
        inQuotes = true;
        i++;
        continue;
      }
      if (ch === delimiter) {
        curRow.push(curCell);
        curCell = "";
        i++;
        continue;
      }
      if (ch === "\r" || ch === "\n") {
        const recEnd = i;
        if (ch === "\r" && text[i + 1] === "\n") i += 2;
        else i += 1;
        pushRecord(recEnd);
        curLine++;
        recordStartChar = i;
        recordLine = curLine;
        continue;
      }
      curCell += ch;
      i++;
    }

    if (inQuotes || curCell.length > 0 || curRow.length > 0) {
      pushRecord(text.length);
    }

    const maxCols = records.reduce((m, r) => Math.max(m, r.cells.length), 0);
    for (const r of records) {
      while (r.cells.length < maxCols) r.cells.push("");
    }

    const hasHeader = opts.hasHeader !== false;
    const headers =
      hasHeader && records.length > 0
        ? records[0].cells.map((h, idx) => h.trim() || `Col ${idx + 1}`)
        : Array.from({ length: maxCols }, (_, idx) => indexToExcelCol(idx));
    const dataRows = hasHeader && records.length > 0 ? records.slice(1) : records;

    const colTypes = Array.from({ length: maxCols }, (_, colIdx) => {
      let nonEmpty = 0;
      let numeric = 0;
      for (const r of dataRows) {
        const v = (r.cells[colIdx] || "").trim();
        if (!v) continue;
        nonEmpty++;
        if (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v)) numeric++;
      }
      return nonEmpty > 0 && numeric === nonEmpty ? "number" : "text";
    });

    return {
      ok: true,
      format: "csv",
      textInfo,
      delimiter,
      hasHeader,
      colCount: maxCols,
      headers,
      HeaderRecord: hasHeader && records.length > 0 ? records[0] : null,
      rows: dataRows,
      totalRecords: records.length,
      colTypes,
    };
  }

  // Parse Markdown bytes into GFM blocks + TOC outline with exact disk byte offsets
  function parseMarkdownBytes(bytes, lang = "zh-CN") {
    const textInfo = detectTextInfo(bytes);
    if (!textInfo.isText) {
      return makeParseError(
        "md",
        bytes,
        "UTF-8 Markdown Text",
        "文件包含二进制非文本字节，无法按 Markdown 文档渲染。",
        "File contains binary non-text bytes and cannot be rendered as Markdown.",
        lang
      );
    }

    const text = decodeTextBytes(bytes, textInfo);
    const isUtf16 = textInfo.encoding === "UTF-16 LE" || textInfo.encoding === "UTF-16 BE";
    const encoder = new TextEncoder();
    const lines = [];
    let byteCursor = textInfo.bomLength || 0;
    let pos = 0;

    while (pos <= text.length) {
      let end = pos;
      while (end < text.length && text.charCodeAt(end) !== 10) end++;
      const hasCr = end > pos && text.charCodeAt(end - 1) === 13;
      const content = text.slice(pos, hasCr ? end - 1 : end);
      const rawSlice = text.slice(pos, end < text.length ? end + 1 : end);
      const rawBytes = isUtf16 ? rawSlice.length * 2 : encoder.encode(rawSlice).length;
      const contentBytes = isUtf16 ? content.length * 2 : encoder.encode(content).length;
      const startByte = byteCursor;
      const endByte = Math.min(Math.max(startByte, startByte + Math.max(contentBytes, 1) - 1), Math.max(0, bytes.length - 1));
      lines.push({ number: lines.length + 1, content, startByte, endByte });
      byteCursor += rawBytes;
      if (end >= text.length) break;
      pos = end + 1;
      if (pos === text.length) break;
    }

    const blocks = [];
    const toc = [];
    let li = 0;

    const splitTableRow = (raw) => {
      let s = raw.trim();
      if (s.startsWith("|")) s = s.slice(1);
      if (s.endsWith("|")) s = s.slice(0, -1);
      return s.split("|").map((c) => c.trim());
    };

    const isTableSep = (raw) => {
      const trimmed = raw.trim();
      if (!trimmed.includes("|")) return false;
      const cells = splitTableRow(trimmed);
      return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
    };

    while (li < lines.length) {
      const cur = lines[li];
      const trimmed = cur.content.trim();

      if (!trimmed) {
        li++;
        continue;
      }

      // Fenced code block
      const fenceMatch = cur.content.match(/^\s*(`{3,}|~{3,})\s*([a-zA-Z0-9_+-]*)\s*$/);
      if (fenceMatch) {
        const fence = fenceMatch[1];
        const codeLang = (fenceMatch[2] || "").toLowerCase();
        const startLine = cur;
        const codeLines = [];
        li++;
        let endLine = startLine;
        while (li < lines.length) {
          endLine = lines[li];
          if (lines[li].content.trim().startsWith(fence)) {
            li++;
            break;
          }
          codeLines.push(lines[li].content);
          li++;
        }
        blocks.push({
          type: "code",
          lang: codeLang,
          code: codeLines.join("\n"),
          codeLines,
          lineNumber: startLine.number,
          startByte: startLine.startByte,
          endByte: endLine.endByte,
        });
        continue;
      }

      // ATX Heading
      const hMatch = cur.content.match(/^(#{1,6})\s+(.+?)\s*#*$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const hText = hMatch[2].trim();
        const id = `md-h-${toc.length + 1}`;
        const item = {
          type: "heading",
          id,
          level,
          text: hText,
          lineNumber: cur.number,
          startByte: cur.startByte,
          endByte: cur.endByte,
        };
        blocks.push(item);
        if (level <= 3) toc.push(item);
        li++;
        continue;
      }

      // Horizontal rule
      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        blocks.push({ type: "hr", lineNumber: cur.number, startByte: cur.startByte, endByte: cur.endByte });
        li++;
        continue;
      }

      // GFM Table
      if (cur.content.includes("|") && li + 1 < lines.length && isTableSep(lines[li + 1].content)) {
        const headers = splitTableRow(cur.content);
        const aligns = splitTableRow(lines[li + 1].content).map((c) => {
          if (c.startsWith(":") && c.endsWith(":")) return "center";
          if (c.endsWith(":")) return "right";
          return "left";
        });
        const startLine = cur;
        let endLine = lines[li + 1];
        li += 2;
        const rows = [];
        while (li < lines.length && lines[li].content.trim().includes("|")) {
          endLine = lines[li];
          rows.push(splitTableRow(lines[li].content));
          li++;
        }
        blocks.push({
          type: "table",
          headers,
          aligns,
          rows,
          lineNumber: startLine.number,
          startByte: startLine.startByte,
          endByte: endLine.endByte,
        });
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(cur.content)) {
        const startLine = cur;
        let endLine = cur;
        const qLines = [];
        while (li < lines.length && /^\s*>\s?/.test(lines[li].content)) {
          endLine = lines[li];
          qLines.push(lines[li].content.replace(/^\s*>\s?/, ""));
          li++;
        }
        blocks.push({
          type: "blockquote",
          text: qLines.join("\n"),
          lineNumber: startLine.number,
          startByte: startLine.startByte,
          endByte: endLine.endByte,
        });
        continue;
      }

      // Bullet / Task / Ordered List
      const ulMatch = cur.content.match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
      if (ulMatch) {
        const ordered = /\d+\./.test(ulMatch[1]);
        const startLine = cur;
        let endLine = cur;
        const items = [];
        while (li < lines.length) {
          const m = lines[li].content.match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
          if (!m) break;
          endLine = lines[li];
          let body = m[2];
          let task = false;
          let checked = false;
          const tm = body.match(/^\[([ xX])\]\s+(.*)$/);
          if (tm) {
            task = true;
            checked = tm[1].toLowerCase() === "x";
            body = tm[2];
          }
          items.push({
            text: body,
            task,
            checked,
            lineNumber: lines[li].number,
            startByte: lines[li].startByte,
            endByte: lines[li].endByte,
          });
          li++;
        }
        blocks.push({
          type: "list",
          ordered,
          items,
          lineNumber: startLine.number,
          startByte: startLine.startByte,
          endByte: endLine.endByte,
        });
        continue;
      }

      // Paragraph
      const startLine = cur;
      let endLine = cur;
      const pLines = [];
      while (li < lines.length) {
        const l = lines[li].content;
        const lt = l.trim();
        if (
          !lt ||
          /^(#{1,6})\s+/.test(l) ||
          /^\s*(`{3,}|~{3,})/.test(l) ||
          /^\s*>\s?/.test(l) ||
          /^\s*([-*+]|\d+\.)\s+/.test(l) ||
          (l.includes("|") && li + 1 < lines.length && isTableSep(lines[li + 1].content))
        ) {
          break;
        }
        endLine = lines[li];
        pLines.push(lt);
        li++;
      }
      blocks.push({
        type: "paragraph",
        text: pLines.join(" "),
        lineNumber: startLine.number,
        startByte: startLine.startByte,
        endByte: endLine.endByte,
      });
    }

    const wordMatches = text.match(/[\u4e00-\u9fa5]|[a-zA-Z0-9_]+/g);
    return {
      ok: true,
      format: "md",
      textInfo,
      text,
      lineCount: lines.length,
      wordCount: wordMatches ? wordMatches.length : 0,
      blocks,
      toc,
    };
  }

  // Decode PDF literal string escapes (\(, \), \\, \n, \r, \t)
  function decodePdfString(raw) {
    return raw
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")")
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t")
      .replace(/\\\\/g, "\\");
  }

  // Parse authentic PDF 1.x/2.0 binary: %PDF header, indirect objects, page streams, xref & trailer
  function parsePdfBytes(bytes, lang = "zh-CN") {
    const isEn = lang === "en";
    if (
      !bytes ||
      bytes.length < 16 ||
      bytes[0] !== 0x25 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x44 ||
      bytes[3] !== 0x46 ||
      bytes[4] !== 0x2d
    ) {
      return makeParseError(
        "pdf",
        bytes,
        "25 50 44 46 2D (%PDF-1.x)",
        "文件头不是有效的 PDF 签名 (25 50 44 46 2D / \"%PDF-\")，无法解析页面或对象表。",
        "Header does not start with valid PDF signature (25 50 44 46 2D / \"%PDF-\").",
        lang
      );
    }

    const latin = new TextDecoder("latin1").decode(bytes);
    const verMatch = latin.slice(0, 24).match(/^%PDF-(\d+\.\d+)/);
    const version = verMatch ? verMatch[1] : "1.4";
    const firstNl = latin.indexOf("\n");
    const secondNl = firstNl >= 0 ? latin.indexOf("\n", firstNl + 1) : -1;
    const headerLen = secondNl > 0 && latin[firstNl + 1] === "%" ? secondNl + 1 : Math.max(8, firstNl + 1);

    const objects = [];
    const objById = new Map();
    const objRe = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)endobj/g;
    let m;
    while ((m = objRe.exec(latin)) !== null) {
      const id = Number(m[1]);
      const gen = Number(m[2]);
      const offset = m.index;
      const totalSize = m[0].length;
      const inner = m[3];

      const streamMarker = inner.indexOf("stream");
      const endStreamMarker = streamMarker >= 0 ? inner.lastIndexOf("endstream") : -1;
      const dictPart = streamMarker >= 0 ? inner.slice(0, streamMarker) : inner;
      let streamText = "";
      let streamByteLen = 0;
      if (streamMarker >= 0 && endStreamMarker > streamMarker) {
        let sStart = streamMarker + 6;
        if (inner[sStart] === "\r") sStart++;
        if (inner[sStart] === "\n") sStart++;
        let sEnd = endStreamMarker;
        if (inner[sEnd - 1] === "\n") sEnd--;
        if (inner[sEnd - 1] === "\r") sEnd--;
        streamText = inner.slice(sStart, Math.max(sStart, sEnd));
        streamByteLen = Math.max(0, sEnd - sStart);
      }

      const typeMatch = dictPart.match(/\/Type\s*\/([A-Za-z0-9_+-]+)/);
      const subMatch = dictPart.match(/\/Subtype\s*\/([A-Za-z0-9_+-]+)/);
      const filterMatch = dictPart.match(/\/Filter\s*\/([A-Za-z0-9_+-]+)/);
      const baseFontMatch = dictPart.match(/\/BaseFont\s*\/([A-Za-z0-9_+-]+)/);
      const objType = typeMatch ? typeMatch[1] : streamMarker >= 0 ? "Stream" : dictPart.includes("/Title") ? "Info" : "Dict";

      let category = "meta";
      if (objType === "Page" || objType === "Pages") category = "page";
      else if (streamMarker >= 0) category = "stream";
      else if (objType === "Font") category = "font";

      const fields = [
        { label: isEn ? "Object ID" : "对象编号", value: `${id} ${gen} obj` },
        { label: isEn ? "Type" : "对象类型", value: subMatch ? `/${objType} (/${subMatch[1]})` : `/${objType}` },
      ];
      if (baseFontMatch) fields.push({ label: "BaseFont", value: `/${baseFontMatch[1]}` });
      if (filterMatch) fields.push({ label: "Filter", value: `/${filterMatch[1]}` });
      if (streamMarker >= 0) fields.push({ label: isEn ? "Stream Payload" : "流数据长度", value: `${streamByteLen} bytes` });

      let summary = `/${objType}`;
      if (baseFontMatch) summary = `/Font · ${baseFontMatch[1]}`;
      else if (objType === "Page") {
        const mb = dictPart.match(/\/MediaBox\s*\[\s*([\d.\s-]+)\]/);
        summary = mb ? `/Page · MediaBox [${mb[1].trim()}]` : "/Page";
      } else if (streamMarker >= 0) {
        summary = filterMatch ? `Stream (/${filterMatch[1]}, ${streamByteLen} B)` : `Stream (${streamByteLen} B)`;
      } else if (objType === "Info") {
        const tm = dictPart.match(/\/Title\s*\(([^)]*)\)/);
        summary = tm ? `/Info · "${decodePdfString(tm[1])}"` : "/Info Dictionary";
      } else if (objType === "Catalog") {
        summary = "/Catalog (Document Root)";
      }

      const objRec = {
        id,
        gen,
        tag: `${id} ${gen} obj`,
        objType,
        category,
        isCritical: objType === "Catalog" || objType === "Page" || streamMarker >= 0,
        offset,
        totalSize,
        endOffset: offset + totalSize - 1,
        dictPart: dictPart.trim(),
        hasStream: streamMarker >= 0,
        filter: filterMatch ? filterMatch[1] : "",
        baseFont: baseFontMatch ? baseFontMatch[1] : "",
        streamText,
        streamByteLen,
        summary,
        fields,
      };
      objects.push(objRec);
      objById.set(id, objRec);
    }

    // Extract /Info metadata if present
    const infoObj = objects.find((o) => o.objType === "Info" || o.dictPart.includes("/Producer") || o.dictPart.includes("/Title"));
    const readPdfDictStr = (dict, key) => {
      if (!dict) return "";
      const r = new RegExp(`\\/${key}\\s*\\(((?:\\\\.|[^\\\\)])*)\\)`);
      const hit = dict.match(r);
      return hit ? decodePdfString(hit[1]) : "";
    };
    const info = {
      title: readPdfDictStr(infoObj && infoObj.dictPart, "Title"),
      author: readPdfDictStr(infoObj && infoObj.dictPart, "Author"),
      creator: readPdfDictStr(infoObj && infoObj.dictPart, "Creator"),
      producer: readPdfDictStr(infoObj && infoObj.dictPart, "Producer"),
      creationDate: readPdfDictStr(infoObj && infoObj.dictPart, "CreationDate").replace(/^D:/, ""),
    };

    // Reconstruct readable pages from /Page objects + their /Contents stream
    const pageObjs = objects.filter((o) => o.objType === "Page");
    const pages = pageObjs.map((pObj, idx) => {
      const mbMatch = pObj.dictPart.match(/\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/);
      const widthPt = mbMatch ? Math.round(Number(mbMatch[3]) - Number(mbMatch[1])) : 595;
      const heightPt = mbMatch ? Math.round(Number(mbMatch[4]) - Number(mbMatch[2])) : 842;

      // Map font aliases (/F1 7 0 R) -> font names
      const fontAliases = new Map();
      const fontBlockMatch = pObj.dictPart.match(/\/Font\s*<<([\s\S]*?)>>/);
      if (fontBlockMatch) {
        const fRe = /\/([A-Za-z0-9_]+)\s+(\d+)\s+\d+\s+R/g;
        let fm;
        while ((fm = fRe.exec(fontBlockMatch[1])) !== null) {
          const fTarget = objById.get(Number(fm[2]));
          fontAliases.set(fm[1], fTarget && fTarget.baseFont ? fTarget.baseFont : fm[1]);
        }
      }

      const cRefMatch = pObj.dictPart.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
      const streamObj = cRefMatch ? objById.get(Number(cRefMatch[1])) : null;
      const textLines = [];

      if (streamObj && streamObj.streamText && !streamObj.filter) {
        const btRe = /BT([\s\S]*?)ET/g;
        let bm;
        while ((bm = btRe.exec(streamObj.streamText)) !== null) {
          const block = bm[1];
          const tfMatch = block.match(/\/([A-Za-z0-9_]+)\s+([\d.]+)\s+Tf/);
          const fontAlias = tfMatch ? tfMatch[1] : "F1";
          const fontSize = tfMatch ? Number(tfMatch[2]) : 10;
          const fontName = fontAliases.get(fontAlias) || fontAlias;
          const posMatch = block.match(/([\d.-]+)\s+([\d.-]+)\s+Td/) || block.match(/[\d.-]+\s+[\d.-]+\s+[\d.-]+\s+[\d.-]+\s+([\d.-]+)\s+([\d.-]+)\s+Tm/);
          const x = posMatch ? Number(posMatch[1]) : 48;
          const y = posMatch ? Number(posMatch[2]) : 700;

          const parts = [];
          const strRe = /\(((?:\\.|[^\\)])*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
          let sm;
          while ((sm = strRe.exec(block)) !== null) {
            if (sm[1] !== undefined) {
              parts.push(decodePdfString(sm[1]));
            } else if (sm[2] !== undefined) {
              const subRe = /\(((?:\\.|[^\\)])*)\)/g;
              let s2;
              while ((s2 = subRe.exec(sm[2])) !== null) parts.push(decodePdfString(s2[1]));
            }
          }
          const content = parts.join("");
          if (content) {
            const isMono = /courier|mono/i.test(fontName);
            const isBold = /bold/i.test(fontName);
            textLines.push({ text: content, fontSize, isMono, isBold, x, y });
          }
        }
      }

      textLines.sort((a, b) => b.y - a.y || a.x - b.x);
      return {
        pageNumber: idx + 1,
        widthPt,
        heightPt,
        pageObj: pObj,
        streamObj,
        textLines,
      };
    });

    // Locate xref and trailer sections
    const xrefIdx = latin.lastIndexOf("xref");
    const trailerIdx = latin.lastIndexOf("trailer");
    const startxrefMatch = latin.match(/startxref\s+(\d+)/);
    const structureItems = [...objects];

    if (xrefIdx >= 0) {
      const xrefEnd = trailerIdx > xrefIdx ? trailerIdx : bytes.length;
      const xrefText = latin.slice(xrefIdx, xrefEnd).trim();
      const countMatch = xrefText.match(/xref\s+\d+\s+(\d+)/);
      structureItems.push({
        tag: "xref",
        category: "xref",
        isCritical: true,
        offset: xrefIdx,
        totalSize: xrefEnd - xrefIdx,
        endOffset: xrefEnd - 1,
        summary: isEn
          ? `Cross-Reference Table (${countMatch ? countMatch[1] : objects.length + 1} entries)`
          : `交叉引用偏移表 (${countMatch ? countMatch[1] : objects.length + 1} 项索引)`,
        fields: [
          { label: isEn ? "Section" : "结构区段", value: "xref (Byte Offset Index)" },
          { label: isEn ? "Indexed Entries" : "索引对象数", value: countMatch ? countMatch[1] : String(objects.length + 1) },
          { label: isEn ? "Table Offset" : "表起始偏移", value: `0x${xrefIdx.toString(16).padStart(4, "0").toUpperCase()}` },
        ],
        dictPart: xrefText,
      });
    }

    if (trailerIdx >= 0) {
      structureItems.push({
        tag: "trailer",
        category: "xref",
        isCritical: true,
        offset: trailerIdx,
        totalSize: bytes.length - trailerIdx,
        endOffset: bytes.length - 1,
        summary: `startxref ${startxrefMatch ? startxrefMatch[1] : "—"} · %%EOF`,
        fields: [
          { label: "startxref", value: startxrefMatch ? `${startxrefMatch[1]} (0x${Number(startxrefMatch[1]).toString(16).toUpperCase()})` : "—" },
          { label: "EOF Marker", value: latin.trimEnd().endsWith("%%EOF") ? "%%EOF (Valid)" : "Missing %%EOF" },
        ],
        dictPart: latin.slice(trailerIdx).trim(),
      });
    }

    return {
      ok: true,
      format: "pdf",
      version,
      header: {
        tag: `%PDF-${version}`,
        offset: 0,
        length: headerLen,
        hex: hexBytesStr(bytes.slice(0, headerLen), 16),
        title: `PDF ${version} Header (${headerLen} B)`,
      },
      info,
      pages,
      objects,
      structureItems,
      totalBytes: bytes.length,
    };
  }

  function extractXmlTag(xml, tagName) {
    const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
    const m = xml.match(re);
    return m ? m[1].trim() : "";
  }

  function parsePptxMetadata(bytes) {
    const zip = parseZipEntries(bytes);
    if (!zip) return null;
    const dec = new TextDecoder("utf-8", { fatal: false });
    const byName = new Map(zip.entries.map((e) => [e.name, e]));

    const coreXml = byName.has("docProps/core.xml") ? dec.decode(byName.get("docProps/core.xml").payload) : "";
    const appXml = byName.has("docProps/app.xml") ? dec.decode(byName.get("docProps/app.xml").payload) : "";
    const themeXml = byName.has("ppt/theme/theme1.xml") ? dec.decode(byName.get("ppt/theme/theme1.xml").payload) : "";

    const colors = [];
    const colorRegex = /<a:(dk1|lt1|accent\d)><a:srgbClr val="([0-9A-Fa-f]{6})"\s*\/><\/a:\1>/g;
    let cm;
    while ((cm = colorRegex.exec(themeXml)) !== null) {
      colors.push({ role: cm[1], hex: `#${cm[2].toUpperCase()}` });
    }

    const majorFontMatch = themeXml.match(/<a:majorFont>[\s\S]*?<a:latin typeface="([^"]+)"/);
    const minorFontMatch = themeXml.match(/<a:minorFont>[\s\S]*?<a:latin typeface="([^"]+)"/);
    const themeNameMatch = themeXml.match(/<a:theme[^>]*name="([^"]+)"/);

    // Collect external hyperlinks across all .rels files
    const externalLinks = [];
    for (const entry of zip.entries) {
      if (!entry.name.endsWith(".rels")) continue;
      const relXml = dec.decode(entry.payload);
      const linkRegex = /Target="([^"]+)"[^>]*TargetMode="External"/g;
      let lm;
      while ((lm = linkRegex.exec(relXml)) !== null) {
        externalLinks.push({ source: entry.name, target: lm[1] });
      }
    }

    const hasMacros = zip.entries.some((e) => e.name.toLowerCase().includes("vbaproject.bin"));
    const mediaEntries = zip.entries.filter((e) => e.category === "media");

    return {
      title: extractXmlTag(coreXml, "dc:title"),
      creator: extractXmlTag(coreXml, "dc:creator"),
      lastModifiedBy: extractXmlTag(coreXml, "cp:lastModifiedBy"),
      revision: extractXmlTag(coreXml, "cp:revision"),
      created: extractXmlTag(coreXml, "dcterms:created").replace("T", " ").replace("Z", ""),
      modified: extractXmlTag(coreXml, "dcterms:modified").replace("T", " ").replace("Z", ""),
      application: extractXmlTag(appXml, "Application"),
      appVersion: extractXmlTag(appXml, "AppVersion"),
      format: extractXmlTag(appXml, "PresentationFormat") || "16:9",
      slideCount: Number(extractXmlTag(appXml, "Slides") || 0),
      noteCount: Number(extractXmlTag(appXml, "Notes") || 0),
      hiddenSlides: Number(extractXmlTag(appXml, "HiddenSlides") || 0),
      words: Number(extractXmlTag(appXml, "Words") || 0),
      theme: {
        name: themeNameMatch ? themeNameMatch[1] : "",
        majorFont: majorFontMatch ? majorFontMatch[1] : "",
        minorFont: minorFontMatch ? minorFontMatch[1] : "",
        colors,
      },
      externalLinks,
      hasMacros,
      mediaEntries,
      totalBytes: zip.totalBytes,
      entryCount: zip.entries.length,
    };
  }

  global.ByteXplorerMock = {
    createInitialFileSystem,
    parsePngChunks,
    parseImageStructure,
    detectImageFormat,
    detectImageFormatByMagic,
    detectContainerOrImageMagic,
    extractSingleIcoEntryBytes,
    parseZipEntries,
    parsePptxMetadata,
    parseDocxPackage,
    parseXlsxPackage,
    parseCsvBytes,
    parseMarkdownBytes,
    parsePdfBytes,
    detectMagicLabel,
    detectTextInfo,
    decodeTextBytes,
    detectCodeLanguage,
  };
})(window);

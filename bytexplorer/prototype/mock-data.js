(function () {
  "use strict";

  const encoder = new TextEncoder();

  // Standard IEEE 802.3 CRC32 table
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function writeU32BE(buf, offset, val) {
    buf[offset] = (val >>> 24) & 0xff;
    buf[offset + 1] = (val >>> 16) & 0xff;
    buf[offset + 2] = (val >>> 8) & 0xff;
    buf[offset + 3] = val & 0xff;
  }

  function readU32BE(buf, offset) {
    return (
      ((buf[offset] << 24) |
        (buf[offset + 1] << 16) |
        (buf[offset + 2] << 8) |
        buf[offset + 3]) >>>
      0
    );
  }

  function makePngChunk(typeStr, dataBytes) {
    const typeBytes = encoder.encode(typeStr);
    const total = 4 + 4 + dataBytes.length + 4;
    const out = new Uint8Array(total);
    writeU32BE(out, 0, dataBytes.length);
    out.set(typeBytes, 4);
    out.set(dataBytes, 8);
    const crcInput = out.subarray(4, 8 + dataBytes.length);
    writeU32BE(out, 8 + dataBytes.length, crc32(crcInput));
    return out;
  }

  function concatBytes(parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) {
      out.set(p, pos);
      pos += p.length;
    }
    return out;
  }

  function buildMockPngBytes(width, height, textValue, idatLen) {
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const ihdrData = new Uint8Array(13);
    writeU32BE(ihdrData, 0, width);
    writeU32BE(ihdrData, 4, height);
    ihdrData[8] = 8; // bit depth
    ihdrData[9] = 6; // RGBA
    ihdrData[10] = 0;
    ihdrData[11] = 0;
    ihdrData[12] = 0;

    const textBytes = encoder.encode("Software\0" + textValue);
    const idatData = new Uint8Array(idatLen);
    idatData[0] = 0x78;
    idatData[1] = 0x9c;
    for (let i = 2; i < idatLen; i++) {
      idatData[i] = (i * 37 + 19) & 0xff;
    }

    return concatBytes([
      sig,
      makePngChunk("IHDR", ihdrData),
      makePngChunk("tEXt", textBytes),
      makePngChunk("IDAT", idatData),
      makePngChunk("IEND", new Uint8Array(0)),
    ]);
  }

  function parsePngChunks(bytes) {
    if (!bytes || bytes.length < 8) return [];
    const chunks = [];
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const length = readU32BE(bytes, offset);
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      if (offset + 12 + length > bytes.length) break;
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      const storedCrc = readU32BE(bytes, dataEnd);
      const calcCrc = crc32(bytes.subarray(offset + 4, dataEnd));
      chunks.push({
        type,
        offset,
        length,
        totalLength: 12 + length,
        dataStart,
        dataEnd,
        storedCrc,
        calcCrc,
        crcOk: storedCrc === calcCrc,
        data: bytes.subarray(dataStart, dataEnd),
      });
      offset = dataEnd + 4;
      if (type === "IEND") break;
    }
    return chunks;
  }

  function makeBox(typeStr, payloadBytes) {
    const out = new Uint8Array(8 + payloadBytes.length);
    writeU32BE(out, 0, out.length);
    out.set(encoder.encode(typeStr), 4);
    out.set(payloadBytes, 8);
    return out;
  }

  function buildMockMp4HeaderBytes() {
    const ftypPayload = concatBytes([
      encoder.encode("isom"),
      new Uint8Array([0, 0, 2, 0]),
      encoder.encode("isomiso2avc1mp41"),
    ]);
    const ftyp = makeBox("ftyp", ftypPayload);

    const mvhdPayload = new Uint8Array(24);
    mvhdPayload[0] = 0;
    writeU32BE(mvhdPayload, 12, 1000); // timescale
    writeU32BE(mvhdPayload, 16, 252000); // duration = 252s (04:12)
    const mvhd = makeBox("mvhd", mvhdPayload);

    const avccPayload = new Uint8Array([
      0x01, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x0c,
      0x67, 0x64, 0x00, 0x28, 0xac, 0xd9, 0x40, 0x78,
    ]);
    const avcc = makeBox("avcC", avccPayload);
    const trak = makeBox("trak", avcc);
    const moov = makeBox("moov", concatBytes([mvhd, trak]));

    // 64-bit extended size mdat header (size=1 -> 8B largesize)
    const mdatHeader = new Uint8Array(16);
    writeU32BE(mdatHeader, 0, 1);
    mdatHeader.set(encoder.encode("mdat"), 4);
    // 1.8 GB = 1,932,735,283 = 0x00000000_733332B3 (approx)
    writeU32BE(mdatHeader, 8, 0x00000000);
    writeU32BE(mdatHeader, 12, 0x73333200);

    return concatBytes([ftyp, moov, mdatHeader]);
  }

  function buildMockZipHeader(comment) {
    const sig = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]);
    const name = encoder.encode("[Content_Types].xml");
    const tail = encoder.encode("\n<!-- " + comment + " -->\n");
    return concatBytes([sig, name, tail]);
  }

  function buildFirmwareBytes() {
    const buf = new Uint8Array(4096);
    // ELF-like header + readable ASCII banners for search testing
    const magic = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]);
    buf.set(magic, 0);
    const banner = encoder.encode("BYTEXPLORER_FW_V2.4\0ARCH=x86_64\0CRC=OK\0");
    buf.set(banner, 0x20);
    for (let i = 0x60; i < buf.length; i++) {
      buf[i] = ((i * 73) ^ (i >> 2)) & 0xff;
    }
    return buf;
  }

  function cloneUri(uri) {
    return {
      scheme: uri.scheme,
      physicalPath: uri.physicalPath,
      containerChain: (uri.containerChain || []).map((seg) => ({
        providerId: seg.providerId,
        innerPath: seg.innerPath,
      })),
    };
  }

  function uriKey(uri) {
    if (!uri) return "";
    if (uri.scheme === "file" || !uri.containerChain || uri.containerChain.length === 0) {
      return "file::" + uri.physicalPath;
    }
    const chain = uri.containerChain.map((c) => c.providerId + ":" + c.innerPath).join("|");
    return "vfs::" + uri.physicalPath + "::" + chain;
  }

  function formatUriDisplay(uri) {
    if (!uri) return "";
    if (!uri.containerChain || uri.containerChain.length === 0) {
      return uri.physicalPath;
    }
    return (
      uri.physicalPath +
      " :: " +
      uri.containerChain.map((c) => c.innerPath).join(" / ")
    );
  }

  function formatBytes(bytes) {
    if (bytes === null || bytes === undefined) return "—";
    const n = typeof bytes === "bigint" ? Number(bytes) : bytes;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
    return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  }

  function createInitialState() {
    const coverPngBytes = buildMockPngBytes(1920, 1080, "ByteXplorer Wireframe", 96);
    const iconPngBytes = buildMockPngBytes(256, 256, "App Icon", 48);
    const vfsPngBytes = buildMockPngBytes(640, 360, "Slide1 Embedded PNG", 64);
    const mp4HeaderBytes = buildMockMp4HeaderBytes();

    const fsEntries = {
      // Directories
      "D:\\assets": {
        uri: { scheme: "file", physicalPath: "D:\\assets", containerChain: [] },
        name: "assets",
        kind: "dir",
        size: 0n,
        mtimeMs: 1765680000000,
        children: [
          "D:\\assets\\raw",
          "D:\\assets\\slides.pptx",
          "D:\\assets\\cover.png",
          "D:\\assets\\clip.mp4",
          "D:\\assets\\firmware.bin",
        ],
      },
      "D:\\assets\\raw": {
        uri: { scheme: "file", physicalPath: "D:\\assets\\raw", containerChain: [] },
        name: "raw",
        kind: "dir",
        size: 0n,
        mtimeMs: 1765679000000,
        children: ["D:\\assets\\raw\\readme.txt", "D:\\assets\\raw\\sample.dat"],
      },
      "C:\\Users\\Demo\\Desktop": {
        uri: { scheme: "file", physicalPath: "C:\\Users\\Demo\\Desktop", containerChain: [] },
        name: "Desktop",
        kind: "dir",
        size: 0n,
        mtimeMs: 1765678000000,
        children: [
          "C:\\Users\\Demo\\Desktop\\notes.txt",
          "C:\\Users\\Demo\\Desktop\\icon.png",
        ],
      },
      "C:\\Users\\Demo\\Downloads": {
        uri: { scheme: "file", physicalPath: "C:\\Users\\Demo\\Downloads", containerChain: [] },
        name: "Downloads",
        kind: "dir",
        size: 0n,
        mtimeMs: 1765677000000,
        children: [
          "C:\\Users\\Demo\\Downloads\\capture.mp4",
          "C:\\Users\\Demo\\Downloads\\deck-v2.pptx",
        ],
      },

      // Physical Files
      "D:\\assets\\slides.pptx": {
        uri: { scheme: "file", physicalPath: "D:\\assets\\slides.pptx", containerChain: [] },
        name: "slides.pptx",
        ext: ".pptx",
        kind: "file",
        vfsProviderId: "pptx-explorer",
        size: 2516582n,
        mtimeMs: 1765680100000,
        bytes: buildMockZipHeader("slides.pptx OOXML container"),
        pptxMeta: {
          slideCount: 12,
          slides: [
            { index: 1, title: "微内核架构总览", path: "ppt/slides/slide1.xml" },
            { index: 2, title: "Rust 原语与 IPC 边界", path: "ppt/slides/slide2.xml" },
            { index: 3, title: "八大扩展点契约", path: "ppt/slides/slide3.xml" },
          ],
          resources: [
            { innerPath: "ppt/presentation.xml", type: "XML", size: 1840n },
            { innerPath: "ppt/slides/slide1.xml", type: "Slide", size: 4210n },
            { innerPath: "ppt/media/image1.png", type: "Image", size: BigInt(vfsPngBytes.length) },
          ],
        },
        vfsTree: {
          "": ["ppt"],
          "ppt": ["ppt/presentation.xml", "ppt/slides", "ppt/media"],
          "ppt/slides": ["ppt/slides/slide1.xml", "ppt/slides/slide2.xml"],
          "ppt/media": ["ppt/media/image1.png"],
        },
      },
      "D:\\assets\\cover.png": {
        uri: { scheme: "file", physicalPath: "D:\\assets\\cover.png", containerChain: [] },
        name: "cover.png",
        ext: ".png",
        kind: "file",
        size: BigInt(coverPngBytes.length),
        logicalSizeLabel: "142 KB (采样切片)",
        mtimeMs: 1765680200000,
        bytes: coverPngBytes,
        pngDimensions: "1920×1080",
      },
      "D:\\assets\\clip.mp4": {
        uri: { scheme: "file", physicalPath: "D:\\assets\\clip.mp4", containerChain: [] },
        name: "clip.mp4",
        ext: ".mp4",
        kind: "file",
        size: 1932735283n, // 1.80 GB
        mtimeMs: 1765680300000,
        headerBytes: mp4HeaderBytes,
        durationLabel: "04:12",
        durationSec: 252,
        resolution: "1920×1080 · H.264 / AAC",
      },
      "D:\\assets\\firmware.bin": {
        uri: { scheme: "file", physicalPath: "D:\\assets\\firmware.bin", containerChain: [] },
        name: "firmware.bin",
        ext: ".bin",
        kind: "file",
        size: 4096n,
        mtimeMs: 1765680400000,
        bytes: buildFirmwareBytes(),
      },
      "D:\\assets\\raw\\readme.txt": {
        uri: { scheme: "file", physicalPath: "D:\\assets\\raw\\readme.txt", containerChain: [] },
        name: "readme.txt",
        ext: ".txt",
        kind: "file",
        size: 94n,
        mtimeMs: 1765679100000,
        bytes: encoder.encode("ByteXplorer Raw Test Fixture\nMagic: NONE\nUse Core Read-only Hex or Hex Editor.\n"),
      },
      "D:\\assets\\raw\\sample.dat": {
        uri: { scheme: "file", physicalPath: "D:\\assets\\raw\\sample.dat", containerChain: [] },
        name: "sample.dat",
        ext: ".dat",
        kind: "file",
        size: 256n,
        mtimeMs: 1765679200000,
        bytes: new Uint8Array(256).map((_, i) => i),
      },
      "C:\\Users\\Demo\\Desktop\\notes.txt": {
        uri: { scheme: "file", physicalPath: "C:\\Users\\Demo\\Desktop\\notes.txt", containerChain: [] },
        name: "notes.txt",
        ext: ".txt",
        kind: "file",
        size: 62n,
        mtimeMs: 1765678100000,
        bytes: encoder.encode("M1-M5 Milestone Checklist\n- FileUri\n- mountHexSlice\n- 64KB LRU\n"),
      },
      "C:\\Users\\Demo\\Desktop\\icon.png": {
        uri: { scheme: "file", physicalPath: "C:\\Users\\Demo\\Desktop\\icon.png", containerChain: [] },
        name: "icon.png",
        ext: ".png",
        kind: "file",
        size: BigInt(iconPngBytes.length),
        mtimeMs: 1765678200000,
        bytes: iconPngBytes,
        pngDimensions: "256×256",
      },
      "C:\\Users\\Demo\\Downloads\\capture.mp4": {
        uri: { scheme: "file", physicalPath: "C:\\Users\\Demo\\Downloads\\capture.mp4", containerChain: [] },
        name: "capture.mp4",
        ext: ".mp4",
        kind: "file",
        size: 440401920n, // 420 MB
        mtimeMs: 1765677100000,
        headerBytes: mp4HeaderBytes,
        durationLabel: "01:08",
        durationSec: 68,
        resolution: "1280×720 · H.264",
      },
      "C:\\Users\\Demo\\Downloads\\deck-v2.pptx": {
        uri: { scheme: "file", physicalPath: "C:\\Users\\Demo\\Downloads\\deck-v2.pptx", containerChain: [] },
        name: "deck-v2.pptx",
        ext: ".pptx",
        kind: "file",
        vfsProviderId: "pptx-explorer",
        size: 1048576n,
        mtimeMs: 1765677200000,
        bytes: buildMockZipHeader("deck-v2.pptx"),
        pptxMeta: {
          slideCount: 6,
          slides: [
            { index: 1, title: "v2 路线图评审", path: "ppt/slides/slide1.xml" },
          ],
          resources: [
            { innerPath: "ppt/presentation.xml", type: "XML", size: 920n },
            { innerPath: "ppt/media/image1.png", type: "Image", size: BigInt(vfsPngBytes.length) },
          ],
        },
        vfsTree: {
          "": ["ppt"],
          "ppt": ["ppt/presentation.xml", "ppt/slides", "ppt/media"],
          "ppt/slides": ["ppt/slides/slide1.xml"],
          "ppt/media": ["ppt/media/image1.png"],
        },
      },
    };

    const vfsEntries = {
      "ppt/presentation.xml": {
        kind: "file",
        name: "presentation.xml",
        ext: ".xml",
        bytes: encoder.encode(
          '<?xml version="1.0" encoding="UTF-8"?>\n<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">\n  <p:sldIdLst>\n    <p:sldId id="256" r:id="rId2"/>\n    <p:sldId id="257" r:id="rId3"/>\n  </p:sldIdLst>\n</p:presentation>'
        ),
      },
      "ppt/slides/slide1.xml": {
        kind: "file",
        name: "slide1.xml",
        ext: ".xml",
        bytes: encoder.encode(
          '<?xml version="1.0" encoding="UTF-8"?>\n<p:sld>\n  <p:cSld>\n    <p:spTree><p:txBody>ByteXplorer Microkernel</p:txBody></p:spTree>\n  </p:cSld>\n</p:sld>'
        ),
      },
      "ppt/slides/slide2.xml": {
        kind: "file",
        name: "slide2.xml",
        ext: ".xml",
        bytes: encoder.encode('<?xml version="1.0" encoding="UTF-8"?>\n<p:sld><p:cSld>Rust Primitives</p:cSld></p:sld>'),
      },
      "ppt/media/image1.png": {
        kind: "file",
        name: "image1.png",
        ext: ".png",
        bytes: vfsPngBytes,
        pngDimensions: "640×360",
      },
    };

    const plugins = [
      {
        id: "com.bytexplorer.png-inspector",
        name: "PNG Chunk Inspector",
        version: "1.0.0",
        source: "builtin",
        enabled: true,
        epoch: 1,
        permissions: ["fs:read", "fs:write", "ui:preview", "ui:explorer", "worker"],
        previewer: { id: "png-chunks", label: "PNG 结构", priority: 100 },
        explorerColumn: { label: "尺寸" },
      },
      {
        id: "com.bytexplorer.pptx-explorer",
        name: "PPTX / OOXML Explorer",
        version: "1.0.0",
        source: "builtin",
        enabled: true,
        epoch: 1,
        permissions: ["fs:read", "vfs:provide", "ui:preview", "ui:explorer"],
        previewer: { id: "pptx-overview", label: "PPTX 概览", priority: 90 },
        explorerColumn: { label: "页数" },
      },
      {
        id: "com.bytexplorer.media-inspector",
        name: "Media Stream Inspector",
        version: "1.0.0",
        source: "builtin",
        enabled: true,
        epoch: 1,
        permissions: ["fs:read", "media:stream", "ui:preview", "worker"],
        previewer: { id: "media-stream", label: "媒体流", priority: 95 },
        explorerColumn: { label: "时长" },
      },
      {
        id: "com.bytexplorer.hex-editor",
        name: "Hex Editor",
        version: "1.0.0",
        source: "local",
        enabled: true,
        epoch: 1,
        permissions: ["fs:read", "fs:write", "ui:preview", "ui:command"],
        previewer: { id: "hex-editor", label: "Hex 编辑", priority: 1 },
      },
      {
        id: "com.bytexplorer.mono-blueprint",
        name: "Mono Blueprint Theme",
        version: "0.9.0",
        source: "dev",
        enabled: false,
        epoch: 1,
        permissions: ["ui:theme"],
        themeId: "mono-blueprint",
      },
    ];

    const importablePluginTemplate = {
      id: "com.bytexplorer.bin-entropy",
      name: "Binary Entropy Inspector",
      version: "0.4.0",
      source: "local",
      enabled: true,
      epoch: 1,
      permissions: ["fs:read", "ui:preview", "worker"],
      previewer: { id: "bin-entropy", label: "熵值分布", priority: 60 },
    };

    return {
      favorites: [
        { label: "桌面", path: "C:\\Users\\Demo\\Desktop" },
        { label: "下载", path: "C:\\Users\\Demo\\Downloads" },
        { label: "D:\\assets", path: "D:\\assets" },
      ],
      fsEntries,
      vfsEntries,
      plugins,
      importablePluginTemplate,
    };
  }

  function readFileSlice(entry, offsetBigInt, length) {
    if (!entry) return new Uint8Array(0);
    const size = typeof entry.size === "bigint" ? entry.size : BigInt(entry.bytes ? entry.bytes.length : 0);
    if (offsetBigInt >= size || offsetBigInt < 0n) return new Uint8Array(0);

    const remaining = size - offsetBigInt;
    const take = remaining < BigInt(length) ? Number(remaining) : length;
    const out = new Uint8Array(take);

    if (entry.bytes) {
      const start = Number(offsetBigInt);
      out.set(entry.bytes.subarray(start, start + take), 0);
      return out;
    }

    // Synthetic streaming reader for 1.8 GB clip.mp4 supporting 64-bit offsets
    const hdr = entry.headerBytes || new Uint8Array(0);
    for (let i = 0; i < take; i++) {
      const pos = offsetBigInt + BigInt(i);
      if (pos < BigInt(hdr.length)) {
        out[i] = hdr[Number(pos)];
      } else {
        // Deterministic pseudo-mdat NAL pattern
        const m = Number(pos & 0xffn);
        out[i] = ((m * 41) ^ Number((pos >> 8n) & 0xffn)) & 0xff;
      }
    }
    return out;
  }

  window.BX_MOCK = {
    crc32,
    writeU32BE,
    readU32BE,
    makePngChunk,
    buildMockPngBytes,
    parsePngChunks,
    cloneUri,
    uriKey,
    formatUriDisplay,
    formatBytes,
    createInitialState,
    readFileSlice,
  };
})();

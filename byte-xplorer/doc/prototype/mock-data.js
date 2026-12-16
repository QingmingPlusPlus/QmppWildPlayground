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

  // Build authentic ZIP-container bytes representing a PPTX package (supports UTF-8 text or binary Uint8Array)
  function buildMockPptxBytes(entries) {
    const localParts = [];
    const centralParts = [];
    const entryOffsets = {};
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = asciiBytes(entry.name);
      const dataBytes = entry.bytes instanceof Uint8Array ? entry.bytes : asciiBytes(entry.content || "");
      const crc = crc32(dataBytes);
      entryOffsets[entry.name] = offset;

      const localHeader = concatBytes(
        new Uint8Array([0x50, 0x4b, 0x03, 0x04]), // PK\x03\x04
        u16le(20), // version needed
        u16le(0),  // flags
        u16le(0),  // compression: stored
        u16le(0x6240), // mod time
        u16le(0x5d8f), // mod date
        u32le(crc),
        u32le(dataBytes.length),
        u32le(dataBytes.length),
        u16le(nameBytes.length),
        u16le(0),
        nameBytes,
        dataBytes
      );

      const centralHeader = concatBytes(
        new Uint8Array([0x50, 0x4b, 0x01, 0x02]), // PK\x01\x02
        u16le(20),
        u16le(20),
        u16le(0),
        u16le(0),
        u16le(0x6240),
        u16le(0x5d8f),
        u32le(crc),
        u32le(dataBytes.length),
        u32le(dataBytes.length),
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

    const centralDir = concatBytes(...centralParts);
    const eocd = concatBytes(
      new Uint8Array([0x50, 0x4b, 0x05, 0x06]), // PK\x05\x06
      u16le(0),
      u16le(0),
      u16le(entries.length),
      u16le(entries.length),
      u32le(centralDir.length),
      u32le(offset),
      u16le(0)
    );

    return {
      bytes: concatBytes(...localParts, centralDir, eocd),
      entryOffsets,
    };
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
      modified: "2026-12-15 22:40",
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
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "89 50 4E 47 (PNG)";
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return "50 4B 03 04 (ZIP)";
    if (bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) return "00 61 73 6D (WASM)";
    if (bytes[0] === 0x4d && bytes[1] === 0x5a) return "4D 5A (MZ/PE)";
    if (bytes[0] === 0x42 && bytes[1] === 0x58 && bytes[2] === 0x46 && bytes[3] === 0x57) return "42 58 46 57 (BXFW)";
    if (bytes[0] === 0x54 && bytes[1] === 0x4d && bytes[2] === 0x4c && bytes[3] === 0x47) return "54 4D 4C 47 (TMLG)";
    const textInfo = detectTextInfo(bytes);
    if (textInfo.isText) return `${hex4} (${textInfo.encoding})`;
    return hex4;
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

  // Parse authentic ZIP Local File Headers & entries directly from Uint8Array
  function parseZipEntries(bytes) {
    if (!bytes || bytes.length < 30) return null;
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
      return null;
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const dec = new TextDecoder("utf-8", { fatal: false });
    const entries = [];
    let offset = 0;

    while (offset + 30 <= bytes.length) {
      const sig = view.getUint32(offset, true);
      if (sig !== 0x04034b50) break; // stop at Central Directory (PK\x01\x02)

      const method = view.getUint16(offset + 8, true);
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
      const payload = bytes.subarray(dataStart, dataEnd);
      const lower = name.toLowerCase();

      let category = "meta";
      if (lower.startsWith("ppt/media/")) category = "media";
      else if (lower.startsWith("ppt/slides/") && !lower.includes("_rels/")) category = "slides";
      else if (lower.startsWith("ppt/notesslides/")) category = "notes";
      else if (lower.startsWith("docprops/")) category = "props";
      else if (lower.startsWith("ppt/theme/")) category = "theme";
      else if (lower.endsWith(".rels")) category = "rels";

      entries.push({
        name,
        category,
        method,
        methodLabel: method === 0 ? "Stored" : method === 8 ? "Deflate" : `#${method}`,
        crc: "0x" + crc.toString(16).padStart(8, "0").toUpperCase(),
        compressedSize: compSize,
        uncompressedSize: uncompSize,
        offset,
        dataStart,
        endOffset: Math.max(offset, dataEnd - 1),
        totalSize: dataEnd - offset,
        payload,
      });

      offset = dataEnd;
    }

    return {
      entries,
      centralDirOffset: offset,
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
    parseZipEntries,
    parsePptxMetadata,
    detectMagicLabel,
    detectTextInfo,
    decodeTextBytes,
    detectCodeLanguage,
  };
})(window);

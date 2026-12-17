/* ByteXplorer — Interactive Low-Fi Prototype Logic */
(function () {
  "use strict";

  const {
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
  } = window.ByteXplorerMock;

  // ============================================================================
  // Inline Lucide-Style SVG Icons
  // ============================================================================
  const ICONS = {
    chevronRight: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
    folder: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
    folderOpen: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>`,
    fileBinary: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><rect x="8" y="13" width="3" height="5" rx="1"/><path d="M14 13h2v5"/></svg>`,
    fileImage: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><circle cx="10" cy="12" r="1.5"/><path d="m20 17-3.5-3.5a2 2 0 0 0-2.8 0L7 20"/></svg>`,
    fileSlides: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/></svg>`,
    fileCode: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m10 13-2 2 2 2"/><path d="m14 17 2-2-2-2"/></svg>`,
    fileText: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 13H8"/><path d="M16 17H8"/><path d="M16 13h-2"/></svg>`,
    starFilled: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    starOutline: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    xSmall: `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
    check: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`,
    columns: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/></svg>`,
    sortAsc: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`,
    sortDesc: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
    hex: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>`,
    layers: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
    image: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`,
    crosshair: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/></svg>`,
    chevronLeft: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>`,
    chevronRightLg: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>`,
    trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
    edit: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`,
    folderPlus: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 10v6"/><path d="M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
    lock: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    wrapText: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" x2="21" y1="6" y2="6"/><path d="M3 12h15a3 3 0 1 1 0 6h-4"/><polyline points="16 16 14 18 16 20"/><line x1="3" x2="10" y1="18" y2="18"/></svg>`,
    copy: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
    search: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    chevronUp: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`,
    chevronDown: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
    foldAll: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 4 5 5 5-5"/><path d="m7 20 5-5 5 5"/><line x1="4" x2="20" y1="12" y2="12"/></svg>`,
    unfoldAll: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 9 5-5 5 5"/><path d="m7 15 5 5 5-5"/></svg>`,
    braces: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/></svg>`,
    outline: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/></svg>`,
    packageBox: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
    palette: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`,
    notes: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/></svg>`,
    shieldCheck: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>`,
    link: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
    zoomOut: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" x2="19" y1="12" y2="12"/></svg>`,
    zoomIn: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/></svg>`,
    alertCircle: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>`,
    eye: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
    fileDoc: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h8"/><path d="M8 17h5"/><path d="M8 9h2"/></svg>`,
    fileSheet: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><rect x="8" y="12" width="8" height="6" rx="1"/><path d="M12 12v6"/><path d="M8 15h8"/></svg>`,
    filePdf: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M9 17v-5h2a1.5 1.5 0 0 1 0 3H9"/><path d="M14 12h2"/><path d="M14 14.5h1.5"/><path d="M14 12v5"/></svg>`,
    fileArchive: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 7h1"/><path d="M9 10h1"/><path d="M10 13h1"/><rect x="9" y="15" width="2.5" height="3.5" rx="0.6"/></svg>`,
    fileMarkdown: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15V9l2.5 3L12 9v6"/><path d="M17 9v6"/><path d="m15 13 2 2 2-2"/></svg>`,
    tableGrid: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/></svg>`,
    sidebar: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></svg>`,
    officeSuite: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h8"/><path d="M8 17h8"/></svg>`,
  };

  // ============================================================================
  // Internationalization (zh-CN / en)
  // ============================================================================
  const SUPPORTED_LANGUAGES = ["zh-CN", "en"];

  const I18N = {
    "zh-CN": {
      "app.title": "ByteXplorer — 原型",
      "header.settings": "设置",
      "explorer.ariaLabel": "文件浏览器",
      "nav.historyGroup": "目录导航",
      "nav.back": "后退",
      "nav.backAria": "后退 (Alt+Left)",
      "nav.forward": "前进",
      "nav.forwardAria": "前进 (Alt+Right)",
      "nav.up": "向上一级",
      "nav.upAria": "向上一级 (Backspace)",
      "nav.home": "主页",
      "nav.homeAria": "回到主页",
      "nav.homeTitle": "主页 ({name})",
      "nav.breadcrumb": "当前路径",
      "nav.pinCurrent": "收藏当前文件夹到快捷访问",
      "nav.unpinCurrent": "取消收藏当前文件夹",
      "nav.newFolder": "新建文件夹",
      "nav.newFolderTitle": "在当前目录新建文件夹",
      "nav.filterPlaceholder": "过滤...",
      "nav.filterAria": "过滤当前目录文件",
      "nav.filterClear": "清空过滤",
      "qa.ariaLabel": "快捷访问文件夹",
      "qa.empty": "暂无收藏文件夹",
      "qa.editAliasAria": "修改快捷访问别名",
      "qa.unpinAria": "取消收藏 {name}",
      "qa.editAlias": "修改别名",
      "tree.ariaLabel": "文件与文件夹树形列表",
      "tree.colName": "名称",
      "tree.colSize": "大小",
      "tree.colType": "类型",
      "tree.colModified": "修改日期",
      "tree.colMagic": "文件头签名",
      "tree.colMagicLong": "文件头签名 (Magic)",
      "tree.colHint": "点击排序，右键配置列",
      "tree.configColumnsAria": "配置显示列",
      "tree.configColumnsTitle": "配置显示列 (也可右键表头)",
      "tree.showColumnsLabel": "显示列",
      "tree.noMatch": "无匹配文件",
      "tree.emptyFolder": "空文件夹",
      "tree.collapseFolder": "折叠文件夹",
      "tree.expandFolder": "展开文件夹",
      "tree.renameAria": "重命名",
      "type.folder": "文件夹",
      "type.png": "PNG 图像",
      "type.jpg": "JPEG 图像",
      "type.gif": "GIF 动图",
      "type.webp": "WebP 图像",
      "type.bmp": "BMP 位图",
      "type.ico": "ICO 图标",
      "type.svg": "SVG 矢量图",
      "type.pptx": "PPTX 演示文稿",
      "type.docx": "DOCX 文档",
      "type.xlsx": "XLSX 工作簿",
      "type.csv": "CSV 表格",
      "type.pdf": "PDF 文档",
      "type.md": "Markdown 文档",
      "type.zip": "ZIP 压缩包",
      "type.txt": "文本文档",
      "type.bin": "BIN 二进制",
      "type.wasm": "WASM 模块",
      "type.dat": "DAT 数据",
      "type.exe": "EXE 可执行文件",
      "type.json": "JSON 文件",
      "type.ts": "TypeScript 源码",
      "type.js": "JavaScript 源码",
      "type.rs": "Rust 源码",
      "type.py": "Python 源码",
      "type.extFile": "{ext} 文件",
      "type.textNoExt": "文本文件",
      "type.binary": "二进制文件",
      "menu.openFolder": "打开文件夹",
      "menu.expandChildren": "展开子项",
      "menu.collapseChildren": "折叠子项",
      "menu.pin": "收藏到快捷访问",
      "menu.unpin": "取消收藏",
      "menu.editQuickAlias": "修改快捷别名",
      "menu.newSubfolder": "在此新建子文件夹",
      "menu.newFolder": "新建文件夹",
      "menu.rename": "重命名",
      "menu.delete": "删除",
      "menu.smartPreview": "智能预览",
      "menu.viewAs": "查看方式",
      "menu.viewAsAuto": "自动识别",
      "menu.viewAsOffice": "Office 文档",
      "menu.viewAsImages": "图像格式",
      "menu.viewAsHex": "以 Hex 二进制查看",
      "menu.configColumns": "配置显示列",
      "status.items": "{count} 个项目",
      "status.folderItems": "{name} · {count} 项",
      "layout.splitAria": "调整左右分栏宽度",
      "preview.ariaLabel": "文件预览区",
      "preview.emptySelect": "选择左侧文件以预览",
      "preview.tabsAria": "预览视图",
      "preview.folderFiles": "文件数",
      "preview.folderSubfolders": "子文件夹",
      "preview.folderTotalBytes": "总字节",
      "viewer.chunks": "区块结构",
      "viewer.struct.png": "区块结构",
      "viewer.struct.jpeg": "标记段",
      "viewer.struct.gif": "数据块",
      "viewer.struct.webp": "RIFF 区块",
      "viewer.struct.bmp": "位图结构",
      "viewer.struct.ico": "图标目录",
      "viewer.struct.svg": "节点结构",
      "viewer.image": "图像",
      "image.toolbarAria": "图像预览控制栏",
      "image.fit": "适应",
      "image.fitAria": "适应窗口大小",
      "image.actualAria": "原始大小 (100%)",
      "image.zoomOutAria": "缩小",
      "image.zoomInAria": "放大",
      "image.bgCheckerAria": "棋盘格透明背景",
      "image.bgLightAria": "浅色纯色背景",
      "image.bgDarkAria": "深色纯色背景",
      "image.icoSizesAria": "内嵌图标尺寸",
      "image.icoViewInImage": "在图像中查看",
      "override.badge": "手动指定：{format}",
      "override.clearAria": "清除手动格式指定，恢复自动识别",
      "override.rowTitle": "已手动指定按 {format} 查看",
      "override.restored": "已恢复自动识别",
      "override.applied": "已标记按 {format} 查看",
      "error.formatMismatchTitle": "文件格式不匹配（期望 {format}）",
      "error.expectedMagic": "期望文件头",
      "error.actualBytes": "实际起始字节",
      "error.detectedHint": "嗅探识别为",
      "error.restoreAuto": "恢复自动识别",
      "error.switchDetected": "按 {format} 查看",
      "error.openInHex": "以 Hex 查看",
      "error.decodeFailed": "浏览器无法按 {format} 解码该图像数据。",
      "error.pptxInvalid": "该文件不是有效的 PPTX (OOXML ZIP) 演示文稿，无法解析幻灯片或包结构。",
      "viewer.slides": "幻灯片",
      "viewer.pptxOutline": "大纲",
      "viewer.pptxAssets": "资源",
      "viewer.pptxPackage": "包结构",
      "viewer.docxDoc": "文档",
      "viewer.xlsxSheets": "工作表",
      "viewer.csvTable": "表格",
      "viewer.mdDoc": "预览",
      "viewer.pdfPages": "页面",
      "viewer.pdfObjects": "对象结构",
      "viewer.zipFiles": "包内文件",
      "viewer.zipStruct": "容器结构",
      "viewer.text": "文本",
      "viewer.hex": "Hex",
      "text.findPlaceholder": "查找...",
      "text.findAria": "在文本中查找",
      "text.prevMatch": "上一个匹配",
      "text.nextMatch": "下一个匹配",
      "text.wrap": "自动换行",
      "text.copy": "复制",
      "text.copied": "已复制文本内容",
      "text.copyFailed": "复制失败",
      "text.linesCount": "{count} 行",
      "text.charsCount": "{count} 字符",
      "text.emptyFile": "空文本文件",
      "text.locateLineHex": "在 Hex 中定位第 {line} 行",
      "text.locateInHex": "定位到 Hex",
      "text.statusAria": "文本状态栏",
      "text.collapseAll": "全部折叠",
      "text.expandAll": "全部展开",
      "text.jsonPretty": "格式化",
      "text.jsonCompact": "压缩",
      "text.jsonPrettyTitle": "格式化展开为多行 JSON",
      "text.jsonCompactTitle": "压缩为单行 JSON",
      "text.jsonFoldGroupAria": "JSON 折叠与展开",
      "text.foldBlock": "折叠区块",
      "text.unfoldBlock": "展开区块",
      "text.jsonKeys": "{count} 项键值",
      "text.jsonItems": "{count} 个元素",
      "text.langPlain": "纯文本",
      "hex.jumpAria": "跳转到十六进制或十进制偏移",
      "hex.jump": "跳转",
      "hex.offsetRangeError": "偏移超出范围 (0x0000 – {max})",
      "hex.bytesPerRowAria": "每行字节数",
      "hex.inspectorAria": "字节解析条",
      "hex.endianAria": "字节序（大小端）",
      "hex.leTitle": "小端序 (Little-Endian)",
      "hex.beTitle": "大端序 (Big-Endian)",
      "hex.emptyFile": "空文件",
      "png.barMapAria": "PNG 区块字节分布",
      "png.sigButtonAria": "定位 PNG 文件签名",
      "png.chunkTypeLabel": "区块类型",
      "png.critical": "Critical (关键)",
      "png.ancillary": "Ancillary (辅助)",
      "png.locateInHex": "在 Hex 中定位",
      "pptx.thumbsAria": "幻灯片缩略图",
      "pptx.prevSlide": "上一页",
      "pptx.nextSlide": "下一页",
      "pptx.locateZipBytes": "定位字节",
      "pptx.inspectXml": "查看 XML",
      "pptx.notesToggle": "备注",
      "pptx.notesLabel": "演讲者备注",
      "pptx.notesEmpty": "本页无备注",
      "pptx.outlineSearchPlaceholder": "检索全部幻灯片文案与备注...",
      "pptx.outlineSearchAria": "搜索幻灯片大纲",
      "pptx.copyMarkdown": "复制 Markdown",
      "pptx.markdownCopied": "已复制大纲 Markdown",
      "pptx.openSlide": "查看此页",
      "pptx.outlineNoMatch": "无匹配幻灯片内容",
      "pptx.metaAuthor": "作者",
      "pptx.metaModifier": "最后修改",
      "pptx.metaFormat": "画幅比例",
      "pptx.metaStats": "页数 / 字数",
      "pptx.metaApp": "编辑软件",
      "pptx.metaModifiedAt": "修改时间",
      "pptx.themeColors": "主题配色",
      "pptx.themeFonts": "字体方案",
      "pptx.mediaAssets": "内嵌媒体",
      "pptx.mediaEmpty": "无内嵌媒体文件",
      "pptx.mediaRefSlide": "第 {page} 页引用",
      "pptx.securityLinks": "安全与外部引用",
      "pptx.noMacros": "无 VBA 宏",
      "pptx.hasMacros": "含 VBA 宏",
      "pptx.externalLinkCount": "{count} 条外部链接",
      "pptx.packageBarAria": "ZIP 包体积分布",
      "pptx.filterAll": "全部",
      "pptx.filterSlides": "页面",
      "pptx.filterMedia": "媒体",
      "pptx.filterMeta": "配置/XML",
      "pptx.zipEntriesCount": "{count} 个包内文件",
      "pptx.zipSelectEntry": "选择左侧包内文件以预览",
      "pptx.zipCopyColor": "已复制色值 {hex}",
      "pptx.filterContent": "正文",
      "pptx.filterSheets": "工作表",
      "docx.outlineToggle": "大纲",
      "docx.outlineAria": "文档标题大纲",
      "docx.searchPlaceholder": "过滤段落与表格...",
      "docx.searchAria": "过滤 DOCX 文档内容",
      "docx.statsBadge": "{words} 词 · {tables} 表 · {images} 图",
      "docx.metaPagesWords": "页数 / 字数",
      "docx.metaBlocks": "段落 / 表格",
      "docx.noMatch": "无匹配段落或表格",
      "xlsx.filterPlaceholder": "过滤行...",
      "xlsx.filterAria": "过滤当前工作表行",
      "xlsx.sheetTabsAria": "工作表切换",
      "xlsx.gridAria": "只读电子表格数据网格",
      "xlsx.formulaCached": "缓存值",
      "xlsx.sstBadge": "共享串 #{index}",
      "xlsx.cellsStat": "{rows}×{cols} · {formulas} 公式",
      "xlsx.copyTsv": "复制 TSV",
      "xlsx.copiedTsv": "已复制当前工作表 TSV",
      "xlsx.noMatch": "无匹配数据行",
      "csv.filterPlaceholder": "过滤记录...",
      "csv.filterAria": "过滤 CSV 行",
      "csv.delimAuto": "自动 ({delim})",
      "csv.delimAria": "CSV 分隔符",
      "csv.headerToggle": "首行表头",
      "csv.statsBadge": "{rows} 行 × {cols} 列",
      "csv.rowStatus": "第 {row} 行",
      "csv.bomJumpTitle": "定位 BOM 头字节",
      "csv.noMatch": "无匹配记录",
      "md.tocToggle": "目录",
      "md.tocAria": "Markdown 章节目录",
      "md.statsBadge": "{headings} 节 · {words} 词",
      "md.locateBlockHex": "定位区块字节",
      "pdf.thumbsAria": "PDF 页面缩略图",
      "pdf.prevPage": "上一页",
      "pdf.nextPage": "下一页",
      "pdf.nativeToggle": "原生引擎",
      "pdf.nativeToggleTitle": "切换 WebView 原生 PDF 嵌入渲染",
      "pdf.inspectObj": "查看对象",
      "pdf.filterAll": "全部",
      "pdf.filterPages": "页面",
      "pdf.filterStreams": "流数据",
      "pdf.filterMeta": "字体/信息",
      "pdf.filterXref": "xref/尾部",
      "pdf.objectsCount": "{count} 个对象",
      "zip.searchPlaceholder": "过滤包内路径...",
      "zip.searchAria": "过滤压缩包内文件",
      "zip.filterAll": "全部",
      "zip.filterText": "文本/代码",
      "zip.filterImage": "图像",
      "zip.filterBinary": "二进制",
      "zip.summaryBadge": "{count} 文件 · {ratio}",
      "zip.savedPct": "压缩 {pct}%",
      "zip.storedLabel": "无压缩",
      "zip.subPreview": "预览",
      "zip.subSource": "源码",
      "zip.openInFiles": "预览此文件",
      "zip.binarySlice": "提取字节预览 ({size})",
      "zip.noMatch": "无匹配包内文件",
      "plugins.officeGroup": "Office 预览",
      "plugins.docx": "DOCX",
      "plugins.xlsx": "XLSX",
      "plugins.pdf": "PDF 预览",
      "plugins.md": "Markdown 预览",
      "plugins.csv": "CSV 表格预览",
      "plugins.zip": "ZIP 压缩包预览",
      "plugins.officeGroupToggleAria": "全部启用或关闭 Office 预览插件",
      "plugins.officeGroupExpandAria": "展开或收起 Office 格式列表",
      "fs.newFolderDefault": "新建文件夹",
      "toast.nameExists": "名称「{name}」已存在",
      "toast.deleted": "已删除「{name}」",
      "toast.undo": "撤销",
      "toast.defaultFolderUpdated": "已更新默认启动目录",
      "toast.defaultFolderSet": "默认目录已设为「{name}」",
      "toast.settingsReset": "已恢复默认设置",
      "settings.title": "设置",
      "settings.close": "关闭设置",
      "settings.language": "语言",
      "settings.theme": "主题",
      "settings.themeSystem": "跟随系统",
      "settings.themeLight": "浅色",
      "settings.themeDark": "深色",
      "settings.accent": "配色",
      "settings.fontSize": "字号",
      "settings.fontSizeAria": "字号 (px，范围 10-24)",
      "settings.fontSizeDec": "减小字号",
      "settings.fontSizeInc": "增大字号",
      "settings.defaultFolder": "默认目录",
      "settings.setCurrent": "当前",
      "settings.setCurrentTitle": "设为当前所在目录",
      "settings.iconTheme": "图标主题",
      "settings.iconOutline": "线条",
      "settings.iconDuotone": "双色",
      "settings.iconFilled": "面性",
      "settings.iconBadge": "标签",
      "settings.plugins": "插件",
      "plugins.hex": "Hex 预览",
      "plugins.text": "文本预览",
      "plugins.imageGroup": "图像预览",
      "plugins.png": "PNG",
      "plugins.jpeg": "JPEG",
      "plugins.gif": "GIF",
      "plugins.webp": "WebP",
      "plugins.bmp": "BMP",
      "plugins.ico": "ICO",
      "plugins.svg": "SVG",
      "plugins.pptx": "PPTX",
      "plugins.defaultBadge": "默认",
      "plugins.lockedHint": "默认插件，不可关闭",
      "plugins.toggleAria": "启用或关闭 {name}",
      "plugins.groupToggleAria": "全部启用或关闭图像预览插件",
      "plugins.groupExpandAria": "展开或收起图像格式列表",
      "settings.reset": "恢复默认",
      "settings.done": "完成",
    },
    en: {
      "app.title": "ByteXplorer — Prototype",
      "header.settings": "Settings",
      "explorer.ariaLabel": "File Explorer",
      "nav.historyGroup": "Directory Navigation",
      "nav.back": "Back",
      "nav.backAria": "Back (Alt+Left)",
      "nav.forward": "Forward",
      "nav.forwardAria": "Forward (Alt+Right)",
      "nav.up": "Up",
      "nav.upAria": "Up One Level (Backspace)",
      "nav.home": "Home",
      "nav.homeAria": "Go to Home folder",
      "nav.homeTitle": "Home ({name})",
      "nav.breadcrumb": "Current Path",
      "nav.pinCurrent": "Pin current folder to Quick Access",
      "nav.unpinCurrent": "Unpin current folder",
      "nav.newFolder": "New Folder",
      "nav.newFolderTitle": "Create new folder here",
      "nav.filterPlaceholder": "Filter...",
      "nav.filterAria": "Filter files in current folder",
      "nav.filterClear": "Clear filter",
      "qa.ariaLabel": "Quick Access Folders",
      "qa.empty": "No pinned folders",
      "qa.editAliasAria": "Edit Quick Access alias",
      "qa.unpinAria": "Unpin {name}",
      "qa.editAlias": "Edit Alias",
      "tree.ariaLabel": "Files and Folders Tree",
      "tree.colName": "Name",
      "tree.colSize": "Size",
      "tree.colType": "Type",
      "tree.colModified": "Modified",
      "tree.colMagic": "Signature",
      "tree.colMagicLong": "File Header (Magic)",
      "tree.colHint": "Click to sort, right-click to configure columns",
      "tree.configColumnsAria": "Configure columns",
      "tree.configColumnsTitle": "Configure columns (or right-click header)",
      "tree.showColumnsLabel": "Columns",
      "tree.noMatch": "No matching files",
      "tree.emptyFolder": "Empty folder",
      "tree.collapseFolder": "Collapse folder",
      "tree.expandFolder": "Expand folder",
      "tree.renameAria": "Rename",
      "type.folder": "Folder",
      "type.png": "PNG Image",
      "type.jpg": "JPEG Image",
      "type.gif": "GIF Image",
      "type.webp": "WebP Image",
      "type.bmp": "BMP Bitmap",
      "type.ico": "ICO Icon",
      "type.svg": "SVG Vector",
      "type.pptx": "PPTX Deck",
      "type.docx": "DOCX Document",
      "type.xlsx": "XLSX Workbook",
      "type.csv": "CSV Table",
      "type.pdf": "PDF Document",
      "type.md": "Markdown Doc",
      "type.zip": "ZIP Archive",
      "type.txt": "Text Document",
      "type.bin": "BIN Binary",
      "type.wasm": "WASM Module",
      "type.dat": "DAT Data",
      "type.exe": "EXE Executable",
      "type.json": "JSON File",
      "type.ts": "TypeScript Source",
      "type.js": "JavaScript Source",
      "type.rs": "Rust Source",
      "type.py": "Python Source",
      "type.extFile": "{ext} File",
      "type.textNoExt": "Text File",
      "type.binary": "Binary File",
      "menu.openFolder": "Open Folder",
      "menu.expandChildren": "Expand",
      "menu.collapseChildren": "Collapse",
      "menu.pin": "Pin to Quick Access",
      "menu.unpin": "Unpin",
      "menu.editQuickAlias": "Edit Alias",
      "menu.newSubfolder": "New Subfolder",
      "menu.newFolder": "New Folder",
      "menu.rename": "Rename",
      "menu.delete": "Delete",
      "menu.smartPreview": "Smart Preview",
      "menu.viewAs": "View As",
      "menu.viewAsAuto": "Auto-detect",
      "menu.viewAsOffice": "Office Formats",
      "menu.viewAsImages": "Image Formats",
      "menu.viewAsHex": "View as Hex",
      "menu.configColumns": "Columns",
      "status.items": "{count} items",
      "status.itemOne": "1 item",
      "status.folderItems": "{name} · {count} items",
      "status.folderItemOne": "{name} · 1 item",
      "layout.splitAria": "Resize split panes",
      "preview.ariaLabel": "File Preview",
      "preview.emptySelect": "Select a file on the left to preview",
      "preview.tabsAria": "Preview Views",
      "preview.folderFiles": "Files",
      "preview.folderSubfolders": "Subfolders",
      "preview.folderTotalBytes": "Total Size",
      "viewer.chunks": "Chunks",
      "viewer.struct.png": "Chunks",
      "viewer.struct.jpeg": "Segments",
      "viewer.struct.gif": "Blocks",
      "viewer.struct.webp": "RIFF Chunks",
      "viewer.struct.bmp": "Bitmap Layout",
      "viewer.struct.ico": "Icon Directory",
      "viewer.struct.svg": "DOM Structure",
      "viewer.image": "Image",
      "image.toolbarAria": "Image preview controls",
      "image.fit": "Fit",
      "image.fitAria": "Fit image to view",
      "image.actualAria": "Actual size (100%)",
      "image.zoomOutAria": "Zoom out",
      "image.zoomInAria": "Zoom in",
      "image.bgCheckerAria": "Checkerboard transparency background",
      "image.bgLightAria": "Light solid background",
      "image.bgDarkAria": "Dark solid background",
      "image.icoSizesAria": "Embedded icon sizes",
      "image.icoViewInImage": "View in Image",
      "override.badge": "View as: {format}",
      "override.clearAria": "Clear format override and restore auto-detect",
      "override.rowTitle": "Manually viewed as {format}",
      "override.restored": "Restored auto-detection",
      "override.applied": "Marked to view as {format}",
      "error.formatMismatchTitle": "Format Mismatch (Expected {format})",
      "error.expectedMagic": "Expected Header",
      "error.actualBytes": "Actual Leading Bytes",
      "error.detectedHint": "Sniffed As",
      "error.restoreAuto": "Restore Auto-Detect",
      "error.switchDetected": "View as {format}",
      "error.openInHex": "Inspect in Hex",
      "error.decodeFailed": "Browser failed to decode this file as {format}.",
      "error.pptxInvalid": "This file is not a valid PPTX (OOXML ZIP) presentation.",
      "viewer.slides": "Slides",
      "viewer.pptxOutline": "Outline",
      "viewer.pptxAssets": "Assets",
      "viewer.pptxPackage": "Package",
      "viewer.docxDoc": "Document",
      "viewer.xlsxSheets": "Sheets",
      "viewer.csvTable": "Table",
      "viewer.mdDoc": "Preview",
      "viewer.pdfPages": "Pages",
      "viewer.pdfObjects": "Objects",
      "viewer.zipFiles": "Files",
      "viewer.zipStruct": "Structure",
      "viewer.text": "Text",
      "viewer.hex": "Hex",
      "text.findPlaceholder": "Find...",
      "text.findAria": "Find in text",
      "text.prevMatch": "Previous match",
      "text.nextMatch": "Next match",
      "text.wrap": "Word Wrap",
      "text.copy": "Copy",
      "text.copied": "Copied text to clipboard",
      "text.copyFailed": "Failed to copy",
      "text.linesCount": "{count} lines",
      "text.charsCount": "{count} chars",
      "text.emptyFile": "Empty text file",
      "text.locateLineHex": "Locate line {line} in Hex",
      "text.locateInHex": "Locate in Hex",
      "text.statusAria": "Text status bar",
      "text.collapseAll": "Collapse All",
      "text.expandAll": "Expand All",
      "text.jsonPretty": "Pretty",
      "text.jsonCompact": "Compact",
      "text.jsonPrettyTitle": "Format JSON into multi-line view",
      "text.jsonCompactTitle": "Compact JSON into single line",
      "text.jsonFoldGroupAria": "JSON Fold and Expand",
      "text.foldBlock": "Fold block",
      "text.unfoldBlock": "Unfold block",
      "text.jsonKeys": "{count} keys",
      "text.jsonItems": "{count} items",
      "text.langPlain": "Plain Text",
      "hex.jumpAria": "Jump to hex or decimal offset",
      "hex.jump": "Jump",
      "hex.offsetRangeError": "Offset out of range (0x0000 – {max})",
      "hex.bytesPerRowAria": "Bytes per row",
      "hex.inspectorAria": "Byte Inspector",
      "hex.endianAria": "Endianness",
      "hex.leTitle": "Little-Endian",
      "hex.beTitle": "Big-Endian",
      "hex.emptyFile": "Empty file",
      "png.barMapAria": "PNG Chunk Byte Map",
      "png.sigButtonAria": "Locate PNG File Signature",
      "png.chunkTypeLabel": "Chunk Class",
      "png.critical": "Critical",
      "png.ancillary": "Ancillary",
      "png.locateInHex": "Locate in Hex",
      "pptx.thumbsAria": "Slide Thumbnails",
      "pptx.prevSlide": "Previous Slide",
      "pptx.nextSlide": "Next Slide",
      "pptx.locateZipBytes": "Locate Bytes",
      "pptx.inspectXml": "Inspect XML",
      "pptx.notesToggle": "Notes",
      "pptx.notesLabel": "Speaker Notes",
      "pptx.notesEmpty": "No speaker notes",
      "pptx.outlineSearchPlaceholder": "Search slides & notes...",
      "pptx.outlineSearchAria": "Search slide outline",
      "pptx.copyMarkdown": "Copy Markdown",
      "pptx.markdownCopied": "Copied outline Markdown",
      "pptx.openSlide": "Open Slide",
      "pptx.outlineNoMatch": "No matching slides",
      "pptx.metaAuthor": "Author",
      "pptx.metaModifier": "Modified By",
      "pptx.metaFormat": "Aspect Ratio",
      "pptx.metaStats": "Slides / Words",
      "pptx.metaApp": "Application",
      "pptx.metaModifiedAt": "Modified",
      "pptx.themeColors": "Theme Colors",
      "pptx.themeFonts": "Typography",
      "pptx.mediaAssets": "Embedded Media",
      "pptx.mediaEmpty": "No embedded media",
      "pptx.mediaRefSlide": "Used on Slide {page}",
      "pptx.securityLinks": "Security & External Links",
      "pptx.noMacros": "No VBA Macros",
      "pptx.hasMacros": "Contains VBA Macros",
      "pptx.externalLinkCount": "{count} external link(s)",
      "pptx.packageBarAria": "ZIP archive size map",
      "pptx.filterAll": "All",
      "pptx.filterSlides": "Slides",
      "pptx.filterMedia": "Media",
      "pptx.filterMeta": "XML / Meta",
      "pptx.zipEntriesCount": "{count} entries",
      "pptx.zipSelectEntry": "Select an archive entry to inspect",
      "pptx.zipCopyColor": "Copied color {hex}",
      "pptx.filterContent": "Content",
      "pptx.filterSheets": "Sheets",
      "docx.outlineToggle": "Outline",
      "docx.outlineAria": "Document heading outline",
      "docx.searchPlaceholder": "Filter paragraphs & tables...",
      "docx.searchAria": "Filter DOCX document content",
      "docx.statsBadge": "{words} words · {tables} tbl · {images} img",
      "docx.metaPagesWords": "Pages / Words",
      "docx.metaBlocks": "Paragraphs / Tables",
      "docx.noMatch": "No matching paragraphs or tables",
      "xlsx.filterPlaceholder": "Filter rows...",
      "xlsx.filterAria": "Filter worksheet rows",
      "xlsx.sheetTabsAria": "Worksheet tabs",
      "xlsx.gridAria": "Read-only spreadsheet grid",
      "xlsx.formulaCached": "Cached",
      "xlsx.sstBadge": "SST #{index}",
      "xlsx.cellsStat": "{rows}×{cols} · {formulas} fx",
      "xlsx.copyTsv": "Copy TSV",
      "xlsx.copiedTsv": "Copied sheet as TSV",
      "xlsx.noMatch": "No matching rows",
      "csv.filterPlaceholder": "Filter records...",
      "csv.filterAria": "Filter CSV rows",
      "csv.delimAuto": "Auto ({delim})",
      "csv.delimAria": "CSV delimiter",
      "csv.headerToggle": "Header Row",
      "csv.statsBadge": "{rows} rows × {cols} cols",
      "csv.rowStatus": "Row {row}",
      "csv.bomJumpTitle": "Locate BOM bytes in Hex",
      "csv.noMatch": "No matching records",
      "md.tocToggle": "Outline",
      "md.tocAria": "Markdown outline",
      "md.statsBadge": "{headings} sec · {words} words",
      "md.locateBlockHex": "Locate block bytes in Hex",
      "pdf.thumbsAria": "PDF Page Thumbnails",
      "pdf.prevPage": "Previous Page",
      "pdf.nextPage": "Next Page",
      "pdf.nativeToggle": "Native Embed",
      "pdf.nativeToggleTitle": "Toggle browser native PDF embed",
      "pdf.inspectObj": "Inspect Object",
      "pdf.filterAll": "All",
      "pdf.filterPages": "Pages",
      "pdf.filterStreams": "Streams",
      "pdf.filterMeta": "Font / Info",
      "pdf.filterXref": "xref / Tail",
      "pdf.objectsCount": "{count} objects",
      "zip.searchPlaceholder": "Filter archive paths...",
      "zip.searchAria": "Filter files inside archive",
      "zip.filterAll": "All",
      "zip.filterText": "Text / Code",
      "zip.filterImage": "Images",
      "zip.filterBinary": "Binary",
      "zip.summaryBadge": "{count} files · {ratio}",
      "zip.savedPct": "-{pct}%",
      "zip.storedLabel": "Stored",
      "zip.subPreview": "Preview",
      "zip.subSource": "Source",
      "zip.openInFiles": "Preview Entry",
      "zip.binarySlice": "Extracted Bytes ({size})",
      "zip.noMatch": "No matching archive entries",
      "plugins.officeGroup": "Office Preview",
      "plugins.docx": "DOCX",
      "plugins.xlsx": "XLSX",
      "plugins.pptx": "PPTX",
      "plugins.pdf": "PDF Preview",
      "plugins.md": "Markdown Preview",
      "plugins.csv": "CSV Table Preview",
      "plugins.zip": "ZIP Archive Preview",
      "plugins.officeGroupToggleAria": "Toggle all Office preview plugins",
      "plugins.officeGroupExpandAria": "Expand or collapse Office format plugins",
      "fs.newFolderDefault": "New Folder",
      "toast.nameExists": "Name \"{name}\" already exists",
      "toast.deleted": "Deleted \"{name}\"",
      "toast.undo": "Undo",
      "toast.defaultFolderUpdated": "Default startup folder updated",
      "toast.defaultFolderSet": "Default folder set to \"{name}\"",
      "toast.settingsReset": "Settings reset to defaults",
      "settings.title": "Settings",
      "settings.close": "Close settings",
      "settings.language": "Language",
      "settings.theme": "Theme",
      "settings.themeSystem": "System",
      "settings.themeLight": "Light",
      "settings.themeDark": "Dark",
      "settings.accent": "Accent",
      "settings.fontSize": "Font Size",
      "settings.fontSizeAria": "Font size in pixels (10-24)",
      "settings.fontSizeDec": "Decrease font size",
      "settings.fontSizeInc": "Increase font size",
      "settings.defaultFolder": "Default Dir",
      "settings.setCurrent": "Current",
      "settings.setCurrentTitle": "Use current folder",
      "settings.iconTheme": "Icon Theme",
      "settings.iconOutline": "Outline",
      "settings.iconDuotone": "Duotone",
      "settings.iconFilled": "Filled",
      "settings.iconBadge": "Badge",
      "settings.plugins": "Plugins",
      "plugins.hex": "Hex Preview",
      "plugins.text": "Text Preview",
      "plugins.imageGroup": "Image Preview",
      "plugins.png": "PNG",
      "plugins.jpeg": "JPEG",
      "plugins.gif": "GIF",
      "plugins.webp": "WebP",
      "plugins.bmp": "BMP",
      "plugins.ico": "ICO",
      "plugins.svg": "SVG",
      "plugins.defaultBadge": "Default",
      "plugins.lockedHint": "Default plugin, cannot be disabled",
      "plugins.toggleAria": "Toggle {name}",
      "plugins.groupToggleAria": "Toggle all image preview plugins",
      "plugins.groupExpandAria": "Expand or collapse image format plugins",
      "settings.reset": "Reset",
      "settings.done": "Done",
    },
  };

  function t(key, vars) {
    const lang = SUPPORTED_LANGUAGES.includes(state.settings.language) ? state.settings.language : "zh-CN";
    const dict = I18N[lang] || I18N["zh-CN"];
    let template = dict[key];
    if (template === undefined) template = I18N["zh-CN"][key] || key;
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));
  }

  function applyStaticI18n() {
    document.documentElement.lang = state.settings.language;
    document.title = t("app.title");

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
      el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
    });
    document.querySelectorAll("[data-i18n-title]").forEach((el) => {
      el.setAttribute("title", t(el.dataset.i18nTitle));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    });
  }

  const IMAGE_FORMATS = ["png", "jpeg", "gif", "webp", "bmp", "ico", "svg"];
  const OFFICE_FORMATS = ["docx", "xlsx", "pptx"];

  const FORMAT_DISPLAY_NAMES = {
    png: "PNG",
    jpeg: "JPEG",
    gif: "GIF",
    webp: "WebP",
    bmp: "BMP",
    ico: "ICO",
    svg: "SVG",
    docx: "DOCX",
    xlsx: "XLSX",
    pptx: "PPTX",
    pdf: "PDF",
    md: "Markdown",
    csv: "CSV",
    zip: "ZIP",
    text: "Text",
    hex: "Hex",
  };

  const PREVIEW_PLUGINS = [
    { id: "hex", nameKey: "plugins.hex", extBadge: "*", icon: ICONS.hex, isDefault: true, locked: true },
    { id: "text", nameKey: "plugins.text", extBadge: "text/*", icon: ICONS.fileText, isDefault: true, locked: true },
    { id: "png", nameKey: "plugins.png", extBadge: ".png", icon: ICONS.image, group: "image", isDefault: false, locked: false },
    { id: "jpeg", nameKey: "plugins.jpeg", extBadge: ".jpg", icon: ICONS.image, group: "image", isDefault: false, locked: false },
    { id: "gif", nameKey: "plugins.gif", extBadge: ".gif", icon: ICONS.image, group: "image", isDefault: false, locked: false },
    { id: "webp", nameKey: "plugins.webp", extBadge: ".webp", icon: ICONS.image, group: "image", isDefault: false, locked: false },
    { id: "bmp", nameKey: "plugins.bmp", extBadge: ".bmp", icon: ICONS.image, group: "image", isDefault: false, locked: false },
    { id: "ico", nameKey: "plugins.ico", extBadge: ".ico", icon: ICONS.image, group: "image", isDefault: false, locked: false },
    { id: "svg", nameKey: "plugins.svg", extBadge: ".svg", icon: ICONS.image, group: "image", isDefault: false, locked: false },
    { id: "docx", nameKey: "plugins.docx", extBadge: ".docx", icon: ICONS.fileDoc, group: "office", isDefault: false, locked: false },
    { id: "xlsx", nameKey: "plugins.xlsx", extBadge: ".xlsx", icon: ICONS.fileSheet, group: "office", isDefault: false, locked: false },
    { id: "pptx", nameKey: "plugins.pptx", extBadge: ".pptx", icon: ICONS.fileSlides, group: "office", isDefault: false, locked: false },
    { id: "pdf", nameKey: "plugins.pdf", extBadge: ".pdf", icon: ICONS.filePdf, isDefault: false, locked: false },
    { id: "md", nameKey: "plugins.md", extBadge: ".md", icon: ICONS.fileMarkdown, isDefault: false, locked: false },
    { id: "csv", nameKey: "plugins.csv", extBadge: ".csv", icon: ICONS.tableGrid, isDefault: false, locked: false },
    { id: "zip", nameKey: "plugins.zip", extBadge: ".zip", icon: ICONS.fileArchive, isDefault: false, locked: false },
  ];

  // ============================================================================
  // Application State
  // ============================================================================
  const state = {
    root: createInitialFileSystem(),
    currentFolderId: "root",
    history: ["root"],
    historyIndex: 0,
    favorites: [
      { id: "root", alias: "" },
      { id: "dir-docs", alias: "" },
      { id: "dir-assets", alias: "" },
      { id: "dir-decks", alias: "" },
      { id: "dir-firmware", alias: "" },
    ],
    editingAliasId: null,
    expandedIds: new Set(["dir-docs"]),
    selectedId: "file-spec-docx",
    renamingId: null,
    filterQuery: "",

    // Column configuration (default minimal set: Name / Size / Type)
    columns: {
      size: true,
      type: true,
      modified: false,
      magic: false,
    },
    sortBy: "name",
    sortDir: "asc",

    // Right preview state
    activeViewerTab: "docx-doc",
    formatOverrides: new Map(), // fileId -> "hex" | "text" | "docx" | "xlsx" | "pptx" | "pdf" | "zip" | "md" | "csv" | "png" ...
    imageZoomMode: "fit", // "fit" | "manual"
    imageManualZoom: 1,
    imageBackdrop: "checker", // "checker" | "light" | "dark"
    icoSelectedEntryIdx: 0,
    pluginImageGroupOpen: true,
    pluginOfficeGroupOpen: true,
    hexBytesPerRow: 16,
    hexEndian: "LE", // "LE" | "BE"
    hexSelStart: 0,
    hexSelEnd: 0,
    hexDragging: false,
    textWordWrap: false,
    textFindQuery: "",
    textFindIndex: 0,
    textActiveLine: 0,
    textFoldedLines: new Set(),
    textJsonFormat: "raw", // "raw" | "pretty" | "compact"
    expandedChunkIdx: 0,
    activeSlideIndex: 0,
    pptxShowNotes: true,
    pptxOutlineQuery: "",
    pptxSelectedEntry: "ppt/presentation.xml",
    pptxPackageFilter: "all",
    docxShowOutline: true,
    docxSearchQuery: "",
    xlsxSheetIdx: 0,
    xlsxActiveRow: 0,
    xlsxActiveCol: 0,
    xlsxFilterQuery: "",
    csvDelimiter: "auto",
    csvHasHeader: true,
    csvFilterQuery: "",
    csvSortCol: -1,
    csvSortDir: "asc",
    csvActiveRow: 0,
    mdShowToc: true,
    pdfPageIdx: 0,
    pdfZoomMode: "fit",
    pdfManualZoom: 1,
    pdfNativeEmbed: false,
    pdfObjectFilter: "all",
    pdfExpandedObjIdx: 0,
    zipFilterQuery: "",
    zipKindFilter: "all",
    zipSelectedEntry: "",
    zipEntrySubView: "preview", // "preview" | "source"
    zipCollapsedDirs: new Set(),
    imageUrlCache: new Map(),

    // Settings (persisted to localStorage when available)
    settings: {
      language: "zh-CN", // "zh-CN" | "en"
      themeMode: "system", // "system" | "light" | "dark"
      accent: "zinc",      // "zinc" | "slate" | "blue" | "emerald" | "amber"
      fontSize: 13,        // 10..24 (px)
      defaultFolderId: "root",
      iconTheme: "outline", // "outline" | "duotone" | "filled" | "badge"
      plugins: {
        hex: true,  // default plugin: always enabled, cannot be disabled
        text: true, // default plugin: always enabled, cannot be disabled
        png: true,
        jpeg: true,
        gif: true,
        webp: true,
        bmp: true,
        ico: true,
        svg: true,
        docx: true,
        xlsx: true,
        pptx: true,
        pdf: true,
        md: true,
        csv: true,
        zip: true,
      },
    },

    // Undo deleted item snapshot
    lastDeleted: null,
    toastTimer: null,
    idSeq: 100,
  };

  const FONT_SIZE_MIN = 10;
  const FONT_SIZE_MAX = 24;

  function clampFontSize(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return DEFAULT_SETTINGS.fontSize;
    return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(n)));
  }

  const DEFAULT_SETTINGS = {
    language: "zh-CN",
    themeMode: "system",
    accent: "zinc",
    fontSize: 13,
    defaultFolderId: "root",
    iconTheme: "outline",
    plugins: {
      hex: true,
      text: true,
      png: true,
      jpeg: true,
      gif: true,
      webp: true,
      bmp: true,
      ico: true,
      svg: true,
      docx: true,
      xlsx: true,
      pptx: true,
      pdf: true,
      md: true,
      csv: true,
      zip: true,
    },
  };
  const SETTINGS_STORAGE_KEY = "bytexplorer.proto.settings.v1";

  // DOM References
  const els = {
    btnNewFolder: document.getElementById("btn-new-folder"),
    btnSettings: document.getElementById("btn-settings"),
    settingsBackdrop: document.getElementById("settings-backdrop"),
    settingsDialog: document.getElementById("settings-dialog"),
    btnSettingsClose: document.getElementById("btn-settings-close"),
    btnSettingsDone: document.getElementById("btn-settings-done"),
    btnSettingsReset: document.getElementById("btn-settings-reset"),
    settingLanguage: document.getElementById("setting-language"),
    settingThemeGroup: document.getElementById("setting-theme-group"),
    settingAccentGroup: document.getElementById("setting-accent-group"),
    settingFontSize: document.getElementById("setting-font-size"),
    btnFontSizeDec: document.getElementById("btn-font-size-dec"),
    btnFontSizeInc: document.getElementById("btn-font-size-inc"),
    settingDefaultFolder: document.getElementById("setting-default-folder"),
    btnSetCurrentDefault: document.getElementById("btn-set-current-default"),
    settingIconGroup: document.getElementById("setting-icon-group"),
    settingPluginList: document.getElementById("setting-plugin-list"),
    btnBack: document.getElementById("btn-back"),
    btnForward: document.getElementById("btn-forward"),
    btnUp: document.getElementById("btn-up"),
    btnHome: document.getElementById("btn-home"),
    breadcrumbBar: document.getElementById("breadcrumb-bar"),
    btnPinCurrent: document.getElementById("btn-pin-current"),
    filterInput: document.getElementById("filter-input"),
    filterClear: document.getElementById("filter-clear"),
    quickAccessChips: document.getElementById("quick-access-chips"),
    treeTableWrap: document.getElementById("tree-table-wrap"),
    treeTableHead: document.getElementById("tree-table-head"),
    treeTableBody: document.getElementById("tree-table-body"),
    statusLeft: document.getElementById("explorer-status-left"),
    statusRight: document.getElementById("explorer-status-right"),
    workspace: document.getElementById("workspace"),
    paneExplorer: document.getElementById("pane-explorer"),
    panePreview: document.getElementById("pane-preview"),
    splitHandle: document.getElementById("split-handle"),
    previewHeader: document.getElementById("preview-header"),
    previewBody: document.getElementById("preview-body"),
    contextMenu: document.getElementById("context-menu"),
    toastRegion: document.getElementById("toast-region"),
  };

  // ============================================================================
  // Filesystem Helpers
  // ============================================================================
  function findNodeById(id, node = state.root, parent = null) {
    if (node.id === id) return { node, parent };
    if (node.kind === "folder" && node.children) {
      for (const child of node.children) {
        const hit = findNodeById(id, child, node);
        if (hit) return hit;
      }
    }
    return null;
  }

  function getPathNodes(id, node = state.root, trail = []) {
    const next = [...trail, node];
    if (node.id === id) return next;
    if (node.kind === "folder" && node.children) {
      for (const child of node.children) {
        const res = getPathNodes(id, child, next);
        if (res) return res;
      }
    }
    return null;
  }

  function countDescendants(folder) {
    let folders = 0;
    let files = 0;
    let totalBytes = 0;
    function walk(n) {
      if (!n.children) return;
      for (const c of n.children) {
        if (c.kind === "folder") {
          folders++;
          walk(c);
        } else {
          files++;
          totalBytes += c.bytes ? c.bytes.length : 0;
        }
      }
    }
    walk(folder);
    return { folders, files, totalBytes };
  }

  function formatBytes(n) {
    if (n === null || n === undefined) return "—";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatHexOffset(offset) {
    return "0x" + offset.toString(16).padStart(4, "0").toUpperCase();
  }

  function getFileIcon(node, isExpanded) {
    if (state.settings.iconTheme === "badge") {
      if (node.kind === "folder") {
        return `<span class="ext-chip is-dir">DIR</span>`;
      }
      const fallbackTag = !node.ext && detectTextInfo(node.bytes).isText ? "TXT" : "BIN";
      const extLabel = (node.ext || fallbackTag).toUpperCase().slice(0, 4);
      return `<span class="ext-chip">${escapeHtml(extLabel)}</span>`;
    }
    if (node.kind === "folder") return isExpanded ? ICONS.folderOpen : ICONS.folder;
    const ext = (node.ext || "").toLowerCase();
    if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "cur", "svg"].includes(ext)) return ICONS.fileImage;
    if (ext === "pptx" || ext === "ppt") return ICONS.fileSlides;
    if (ext === "docx" || ext === "doc") return ICONS.fileDoc;
    if (ext === "xlsx" || ext === "xls" || ext === "csv" || ext === "tsv") return ICONS.fileSheet;
    if (ext === "pdf") return ICONS.filePdf;
    if (ext === "zip") return ICONS.fileArchive;
    if (ext === "md" || ext === "markdown") return ICONS.fileMarkdown;
    if (ext === "json" || ext === "xml" || ext === "ts" || ext === "tsx" || ext === "js" || ext === "jsx" || ext === "rs" || ext === "py") return ICONS.fileCode;
    if (ext === "txt") return ICONS.fileText;
    const magicFmt = detectContainerOrImageMagic(node.bytes);
    if (magicFmt && IMAGE_FORMATS.includes(magicFmt)) return ICONS.fileImage;
    if (magicFmt === "pdf") return ICONS.filePdf;
    if (magicFmt === "docx") return ICONS.fileDoc;
    if (magicFmt === "xlsx") return ICONS.fileSheet;
    if (magicFmt === "pptx") return ICONS.fileSlides;
    if (magicFmt === "zip") return ICONS.fileArchive;
    if (!ext && detectTextInfo(node.bytes).isText) return ICONS.fileText;
    return ICONS.fileBinary;
  }

  function getFileTypeLabel(node) {
    if (node.kind === "folder") return t("type.folder");
    const ext = (node.ext || "").toLowerCase();
    const knownKey = {
      png: "type.png",
      jpg: "type.jpg",
      jpeg: "type.jpg",
      gif: "type.gif",
      webp: "type.webp",
      bmp: "type.bmp",
      ico: "type.ico",
      svg: "type.svg",
      pptx: "type.pptx",
      docx: "type.docx",
      xlsx: "type.xlsx",
      csv: "type.csv",
      tsv: "type.csv",
      pdf: "type.pdf",
      md: "type.md",
      markdown: "type.md",
      zip: "type.zip",
      txt: "type.txt",
      bin: "type.bin",
      wasm: "type.wasm",
      dat: "type.dat",
      exe: "type.exe",
      json: "type.json",
      ts: "type.ts",
      js: "type.js",
      rs: "type.rs",
      py: "type.py",
    }[ext];
    if (knownKey) return t(knownKey);
    if (ext) return t("type.extFile", { ext: ext.toUpperCase() });
    if (detectTextInfo(node.bytes).isText) return t("type.textNoExt");
    return node.mimeLabel || t("type.binary");
  }

  function inferExt(name) {
    const idx = name.lastIndexOf(".");
    if (idx <= 0 || idx === name.length - 1) return "";
    return name.slice(idx + 1).toLowerCase();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ============================================================================
  // Viewer Registry (Extensible by File Type, Plugin-Aware, Override-Aware)
  // ============================================================================
  function getFormatDisplayName(fmt) {
    if (fmt === "text") return t("viewer.text");
    return FORMAT_DISPLAY_NAMES[fmt] || String(fmt || "").toUpperCase();
  }

  function resolveEffectiveFormat(file) {
    if (!file || file.kind !== "file") return { kind: "hex", format: "hex", isOverride: false };

    const override = state.formatOverrides.get(file.id);
    if (override) {
      if (IMAGE_FORMATS.includes(override)) {
        return { kind: "image", format: override, isOverride: true };
      }
      return { kind: override, format: override, isOverride: true };
    }

    const ext = (file.ext || "").toLowerCase();
    const plugins = state.settings.plugins || DEFAULT_SETTINGS.plugins;

    // 1. Magic-first + extension-fallback for all 7 image formats
    const imgDet = detectImageFormat(file.bytes, ext);
    if (imgDet && plugins[imgDet.format]) {
      return { kind: "image", format: imgDet.format, source: imgDet.source, isOverride: false };
    }

    const magicContainer = detectContainerOrImageMagic(file.bytes);

    // 2. PDF Document (magic-first + .pdf extension)
    if ((magicContainer === "pdf" || ext === "pdf") && plugins.pdf) {
      return { kind: "pdf", format: "pdf", isOverride: false };
    }

    // 3. OOXML Office Suite (DOCX / XLSX / PPTX) & Generic ZIP Archive
    const isDocx = magicContainer === "docx" || (ext === "docx" && !["xlsx", "pptx"].includes(magicContainer));
    if (isDocx) {
      if (plugins.docx) return { kind: "docx", format: "docx", isOverride: false };
      if (plugins.zip) return { kind: "zip", format: "zip", isOverride: false };
    }

    const isXlsx = magicContainer === "xlsx" || (ext === "xlsx" && !["docx", "pptx"].includes(magicContainer));
    if (isXlsx) {
      if (plugins.xlsx) return { kind: "xlsx", format: "xlsx", isOverride: false };
      if (plugins.zip) return { kind: "zip", format: "zip", isOverride: false };
    }

    const isPptx = magicContainer === "pptx" || (ext === "pptx" && !["docx", "xlsx"].includes(magicContainer));
    if (isPptx) {
      if (plugins.pptx && (Array.isArray(file.slides) || magicContainer === "pptx")) {
        return { kind: "pptx", format: "pptx", isOverride: false };
      }
      if (plugins.zip) return { kind: "zip", format: "zip", isOverride: false };
    }

    if ((magicContainer === "zip" || ext === "zip") && plugins.zip) {
      return { kind: "zip", format: "zip", isOverride: false };
    }

    // 4. Content-sniffed Text & Structured Text Formats (Markdown / CSV)
    if (detectTextInfo(file.bytes).isText) {
      if ((ext === "md" || ext === "markdown") && plugins.md) {
        return { kind: "md", format: "md", isOverride: false };
      }
      if ((ext === "csv" || ext === "tsv") && plugins.csv) {
        return { kind: "csv", format: "csv", isOverride: false };
      }
      return { kind: "text", format: "text", isOverride: false };
    }

    return { kind: "hex", format: "hex", isOverride: false };
  }

  function getViewersForFile(file) {
    if (!file || file.kind !== "file") return [];
    const resolved = resolveEffectiveFormat(file);
    const viewers = [];

    if (resolved.kind === "image") {
      const fmt = resolved.format;
      viewers.push(
        { id: "image", label: t("viewer.image"), icon: ICONS.image, format: fmt },
        { id: "structure", label: t(`viewer.struct.${fmt}`), icon: ICONS.layers, format: fmt }
      );
      if (fmt === "svg") {
        viewers.push({ id: "text", label: t("viewer.text"), icon: ICONS.fileText, format: fmt });
      }
    } else if (resolved.kind === "docx") {
      viewers.push(
        { id: "docx-doc", label: t("viewer.docxDoc"), icon: ICONS.fileDoc },
        { id: "docx-assets", label: t("viewer.pptxAssets"), icon: ICONS.palette },
        { id: "ooxml-package", label: t("viewer.pptxPackage"), icon: ICONS.packageBox }
      );
    } else if (resolved.kind === "xlsx") {
      viewers.push(
        { id: "xlsx-sheets", label: t("viewer.xlsxSheets"), icon: ICONS.tableGrid },
        { id: "ooxml-package", label: t("viewer.pptxPackage"), icon: ICONS.packageBox }
      );
    } else if (resolved.kind === "pptx") {
      viewers.push(
        { id: "slides", label: t("viewer.slides"), icon: ICONS.fileSlides },
        { id: "pptx-outline", label: t("viewer.pptxOutline"), icon: ICONS.outline },
        { id: "pptx-assets", label: t("viewer.pptxAssets"), icon: ICONS.palette },
        { id: "pptx-package", label: t("viewer.pptxPackage"), icon: ICONS.packageBox }
      );
    } else if (resolved.kind === "pdf") {
      viewers.push(
        { id: "pdf-pages", label: t("viewer.pdfPages"), icon: ICONS.filePdf },
        { id: "pdf-objects", label: t("viewer.pdfObjects"), icon: ICONS.layers }
      );
    } else if (resolved.kind === "zip") {
      viewers.push(
        { id: "zip-files", label: t("viewer.zipFiles"), icon: ICONS.fileArchive },
        { id: "zip-structure", label: t("viewer.zipStruct"), icon: ICONS.layers }
      );
    } else if (resolved.kind === "md") {
      viewers.push(
        { id: "md-doc", label: t("viewer.mdDoc"), icon: ICONS.fileMarkdown },
        { id: "text", label: t("viewer.text"), icon: ICONS.fileText }
      );
    } else if (resolved.kind === "csv") {
      viewers.push(
        { id: "csv-table", label: t("viewer.csvTable"), icon: ICONS.tableGrid },
        { id: "text", label: t("viewer.text"), icon: ICONS.fileText }
      );
    } else if (resolved.kind === "text") {
      viewers.push({ id: "text", label: t("viewer.text"), icon: ICONS.fileText });
    }

    // Hex is the default fallback plugin (always enabled)
    viewers.push({ id: "hex", label: t("viewer.hex"), icon: ICONS.hex });
    return viewers;
  }

  function setFileFormatOverride(fileId, formatId) {
    if (!formatId || formatId === "auto") {
      const had = state.formatOverrides.delete(fileId);
      selectNode(fileId);
      if (had) showToast(t("override.restored"));
      return;
    }
    state.formatOverrides.set(fileId, formatId);
    selectNode(fileId);
    showToast(t("override.applied", { format: getFormatDisplayName(formatId) }));
  }

  function selectNode(id, preferredTab = null) {
    state.selectedId = id;
    const hit = findNodeById(id);
    if (hit && hit.node.kind === "file") {
      const viewers = getViewersForFile(hit.node);
      state.activeViewerTab =
        preferredTab && viewers.some((v) => v.id === preferredTab)
          ? preferredTab
          : viewers[0].id;
      state.hexSelStart = 0;
      state.hexSelEnd = 0;
      state.textFindQuery = "";
      state.textFindIndex = 0;
      state.textActiveLine = 0;
      state.textFoldedLines = new Set();
      state.textJsonFormat = "raw";
      state.expandedChunkIdx = 0;
      state.imageZoomMode = "fit";
      state.imageManualZoom = 1;
      state.icoSelectedEntryIdx = 0;
      state.activeSlideIndex = 0;
      state.pptxOutlineQuery = "";
      state.pptxSelectedEntry = "";
      state.pptxPackageFilter = "all";
      state.docxSearchQuery = "";
      state.xlsxSheetIdx = 0;
      state.xlsxActiveRow = 0;
      state.xlsxActiveCol = 0;
      state.xlsxFilterQuery = "";
      state.csvDelimiter = "auto";
      state.csvHasHeader = true;
      state.csvFilterQuery = "";
      state.csvSortCol = -1;
      state.csvSortDir = "asc";
      state.csvActiveRow = 0;
      state.pdfPageIdx = 0;
      state.pdfZoomMode = "fit";
      state.pdfManualZoom = 1;
      state.pdfObjectFilter = "all";
      state.pdfExpandedObjIdx = 0;
      state.zipFilterQuery = "";
      state.zipKindFilter = "all";
      state.zipSelectedEntry = "";
      state.zipEntrySubView = "preview";
      state.zipCollapsedDirs = new Set();
    }
    renderTreeTableBody();
    renderStatusBar();
    renderPreview();
  }

  // ============================================================================
  // Navigation & History
  // ============================================================================
  function navigateToFolder(folderId, pushHistory = true) {
    const hit = findNodeById(folderId);
    if (!hit || hit.node.kind !== "folder") return;

    if (pushHistory && state.currentFolderId !== folderId) {
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(folderId);
      state.historyIndex = state.history.length - 1;
    }

    state.currentFolderId = folderId;
    state.filterQuery = "";
    els.filterInput.value = "";
    els.filterClear.hidden = true;

    // Select first child file if available, else first item, else folder itself
    const children = hit.node.children || [];
    const firstFile = children.find((c) => c.kind === "file");
    if (firstFile) {
      selectNode(firstFile.id);
    } else if (children.length > 0) {
      selectNode(children[0].id);
    } else {
      selectNode(folderId);
    }

    renderAll();
  }

  function goBack() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    navigateToFolder(state.history[state.historyIndex], false);
  }

  function goForward() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    navigateToFolder(state.history[state.historyIndex], false);
  }

  function goUp() {
    const hit = findNodeById(state.currentFolderId);
    if (hit && hit.parent) {
      navigateToFolder(hit.parent.id, true);
    }
  }

  function getHomeFolderId() {
    const id = state.settings.defaultFolderId || "root";
    const hit = findNodeById(id);
    return hit && hit.node.kind === "folder" ? hit.node.id : "root";
  }

  function goHome() {
    navigateToFolder(getHomeFolderId(), true);
  }

  function findFavorite(folderId) {
    return state.favorites.find((f) => f.id === folderId) || null;
  }

  function isFavorite(folderId) {
    return state.favorites.some((f) => f.id === folderId);
  }

  function toggleFavorite(folderId) {
    const hit = findNodeById(folderId);
    if (!hit || hit.node.kind !== "folder") return;
    const idx = state.favorites.findIndex((f) => f.id === folderId);
    if (idx >= 0) {
      state.favorites.splice(idx, 1);
      if (state.editingAliasId === folderId) state.editingAliasId = null;
    } else {
      state.favorites.push({ id: folderId, alias: "" });
    }
    renderNav();
    renderQuickAccess();
    renderTreeTableBody();
  }

  function startEditFavoriteAlias(folderId) {
    if (!isFavorite(folderId)) return;
    state.editingAliasId = folderId;
    renderQuickAccess();
    requestAnimationFrame(() => {
      const input = els.quickAccessChips.querySelector(".qa-alias-input");
      if (!input) return;
      input.focus();
      input.select();
    });
  }

  function commitFavoriteAlias(folderId, rawAlias) {
    if (state.editingAliasId !== folderId) return;
    state.editingAliasId = null;
    const fav = findFavorite(folderId);
    const hit = findNodeById(folderId);
    if (fav && hit) {
      const trimmed = rawAlias.trim();
      fav.alias = trimmed && trimmed !== hit.node.name ? trimmed : "";
    }
    renderQuickAccess();
  }

  function cancelFavoriteAlias() {
    state.editingAliasId = null;
    renderQuickAccess();
  }

  // ============================================================================
  // Sorting, Filtering & Flattened Tree Rows
  // ============================================================================
  function compareNodes(a, b) {
    // Always sort folders before files like Windows Explorer
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    const dir = state.sortDir === "asc" ? 1 : -1;

    switch (state.sortBy) {
      case "size": {
        const sa = a.kind === "file" ? (a.bytes ? a.bytes.length : 0) : -1;
        const sb = b.kind === "file" ? (b.bytes ? b.bytes.length : 0) : -1;
        return (sa - sb) * dir || a.name.localeCompare(b.name);
      }
      case "type":
        return getFileTypeLabel(a).localeCompare(getFileTypeLabel(b)) * dir || a.name.localeCompare(b.name);
      case "modified":
        return (a.modified || "").localeCompare(b.modified || "") * dir;
      case "magic": {
        const ma = a.kind === "file" ? detectMagicLabel(a.bytes) : "";
        const mb = b.kind === "file" ? detectMagicLabel(b.bytes) : "";
        return ma.localeCompare(mb) * dir;
      }
      case "name":
      default:
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * dir;
    }
  }

  function matchesFilter(node, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    if (node.name.toLowerCase().includes(q)) return true;
    if (node.kind === "folder" && node.children) {
      return node.children.some((c) => matchesFilter(c, q));
    }
    return false;
  }

  function getVisibleTreeRows() {
    const curHit = findNodeById(state.currentFolderId);
    if (!curHit || !curHit.node.children) return [];
    const rows = [];
    const q = state.filterQuery.trim();

    function collect(nodes, depth) {
      const sorted = [...nodes].sort(compareNodes);
      for (const node of sorted) {
        if (q && !matchesFilter(node, q)) continue;
        const isExpanded = node.kind === "folder" && (q ? true : state.expandedIds.has(node.id));
        rows.push({ node, depth, isExpanded });
        if (isExpanded && node.children && node.children.length > 0) {
          collect(node.children, depth + 1);
        }
      }
    }

    collect(curHit.node.children, 0);
    return rows;
  }

  // ============================================================================
  // File Operations: New Folder, Inline Rename, Delete + Undo Toast
  // ============================================================================
  function createNewFolder(parentFolderId = state.currentFolderId) {
    const hit = findNodeById(parentFolderId);
    if (!hit || hit.node.kind !== "folder") return;
    const parent = hit.node;
    if (!parent.children) parent.children = [];

    let base = t("fs.newFolderDefault");
    let name = base;
    let suffix = 2;
    while (parent.children.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      name = `${base} (${suffix++})`;
    }

    const now = new Date();
    const pad = (v) => String(v).padStart(2, "0");
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const newNode = {
      id: `dir-new-${++state.idSeq}`,
      name,
      kind: "folder",
      modified: stamp,
      children: [],
    };
    parent.children.push(newNode);
    if (parentFolderId !== state.currentFolderId) {
      state.expandedIds.add(parentFolderId);
    }

    state.selectedId = newNode.id;
    state.renamingId = newNode.id;
    renderTreeTableBody();
    renderStatusBar();
    renderPreview();
    focusRenameInput();
  }

  function startRename(nodeId) {
    const hit = findNodeById(nodeId);
    if (!hit || nodeId === "root") return;
    state.renamingId = nodeId;
    renderTreeTableBody();
    focusRenameInput();
  }

  function focusRenameInput() {
    requestAnimationFrame(() => {
      const input = els.treeTableBody.querySelector(".rename-input");
      if (!input) return;
      input.focus();
      const val = input.value;
      const dot = val.lastIndexOf(".");
      if (dot > 0) {
        input.setSelectionRange(0, dot);
      } else {
        input.select();
      }
    });
  }

  function commitRename(nodeId, rawName) {
    if (state.renamingId !== nodeId) return;
    const trimmed = rawName.trim();
    const hit = findNodeById(nodeId);
    state.renamingId = null;

    if (hit && trimmed && trimmed !== hit.node.name) {
      const siblings = (hit.parent && hit.parent.children) || [];
      const dup = siblings.some((s) => s.id !== nodeId && s.name.toLowerCase() === trimmed.toLowerCase());
      if (dup) {
        showToast(t("toast.nameExists", { name: trimmed }));
      } else {
        hit.node.name = trimmed;
        if (hit.node.kind === "file") {
          hit.node.ext = inferExt(trimmed);
        }
      }
    }

    renderNav();
    renderQuickAccess();
    renderTreeTableBody();
    renderPreview();
  }

  function cancelRename() {
    state.renamingId = null;
    renderTreeTableBody();
  }

  function deleteNode(nodeId) {
    if (nodeId === "root") return;
    const hit = findNodeById(nodeId);
    if (!hit || !hit.parent) return;

    const { node, parent } = hit;
    const index = parent.children.findIndex((c) => c.id === nodeId);
    if (index < 0) return;

    // Collect any favorites inside this subtree to restore on undo
    const removedFavs = [];
    function collectIds(n, set) {
      set.add(n.id);
      if (n.children) n.children.forEach((c) => collectIds(c, set));
    }
    const deletedIds = new Set();
    collectIds(node, deletedIds);

    state.favorites = state.favorites.filter((fav) => {
      if (deletedIds.has(fav.id)) {
        removedFavs.push({ ...fav });
        return false;
      }
      return true;
    });

    parent.children.splice(index, 1);

    state.lastDeleted = {
      node,
      parentId: parent.id,
      index,
      removedFavs,
    };

    if (deletedIds.has(state.currentFolderId)) {
      state.currentFolderId = parent.id;
    }

    const visible = getVisibleTreeRows();
    if (deletedIds.has(state.selectedId)) {
      const nextRow = visible[Math.min(index, visible.length - 1)];
      state.selectedId = nextRow ? nextRow.node.id : state.currentFolderId;
    }

    renderAll();
    showToast(t("toast.deleted", { name: node.name }), {
      actionLabel: t("toast.undo"),
      onAction: undoLastDelete,
    });
  }

  function undoLastDelete() {
    if (!state.lastDeleted) return;
    const { node, parentId, index, removedFavs } = state.lastDeleted;
    const parentHit = findNodeById(parentId);
    if (!parentHit || parentHit.node.kind !== "folder") return;

    parentHit.node.children.splice(Math.min(index, parentHit.node.children.length), 0, node);
    for (const fav of removedFavs) {
      if (!isFavorite(fav.id)) state.favorites.push(fav);
    }
    state.lastDeleted = null;
    selectNode(node.id);
    renderAll();
    clearToast();
  }

  // ============================================================================
  // Toast Notification
  // ============================================================================
  function clearToast() {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    els.toastRegion.innerHTML = "";
  }

  function showToast(message, opts = {}) {
    clearToast();
    const toast = document.createElement("div");
    toast.className = "toast";

    const text = document.createElement("span");
    text.textContent = message;
    toast.appendChild(text);

    if (opts.actionLabel && opts.onAction) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-outline";
      btn.textContent = opts.actionLabel;
      btn.addEventListener("click", opts.onAction);
      toast.appendChild(btn);
    }

    els.toastRegion.appendChild(toast);
    state.toastTimer = setTimeout(clearToast, 5000);
  }

  // ============================================================================
  // Context Menu Engine
  // ============================================================================
  function closeContextMenu() {
    els.contextMenu.classList.remove("is-open");
    els.contextMenu.setAttribute("aria-hidden", "true");
    els.contextMenu.innerHTML = "";
  }

  function renderMenuItemsInto(container, items) {
    for (const item of items) {
      if (item.type === "sep") {
        const sep = document.createElement("div");
        sep.className = "menu-sep";
        container.appendChild(sep);
        continue;
      }
      if (item.type === "label") {
        const lbl = document.createElement("div");
        lbl.className = "menu-label";
        lbl.textContent = item.label;
        container.appendChild(lbl);
        continue;
      }

      if (Array.isArray(item.submenu)) {
        const wrap = document.createElement("div");
        wrap.className = "menu-sub-wrap";

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "menu-item";
        btn.setAttribute("role", "menuitem");
        btn.setAttribute("aria-haspopup", "menu");
        btn.setAttribute("aria-expanded", "false");

        const left = document.createElement("span");
        left.className = "menu-item-left";
        left.innerHTML = `${item.icon || ""}<span>${escapeHtml(item.label)}</span>`;
        btn.appendChild(left);

        const chev = document.createElement("span");
        chev.className = "menu-chevron";
        chev.innerHTML = ICONS.chevronRight;
        btn.appendChild(chev);

        const sub = document.createElement("div");
        sub.className = "context-submenu";
        sub.setAttribute("role", "menu");
        renderMenuItemsInto(sub, item.submenu);

        const openSub = () => {
          container.querySelectorAll(":scope > .menu-sub-wrap > .context-submenu.is-open").forEach((other) => {
            if (other !== sub) {
              other.classList.remove("is-open", "is-flip-left");
              other.previousElementSibling && other.previousElementSibling.classList.remove("is-sub-open");
              other.previousElementSibling && other.previousElementSibling.setAttribute("aria-expanded", "false");
            }
          });
          sub.classList.add("is-open");
          btn.classList.add("is-sub-open");
          btn.setAttribute("aria-expanded", "true");
          const subRect = sub.getBoundingClientRect();
          if (subRect.right > window.innerWidth - 8) {
            sub.classList.add("is-flip-left");
          } else {
            sub.classList.remove("is-flip-left");
          }
          if (subRect.bottom > window.innerHeight - 8) {
            const shift = Math.min(subRect.bottom - window.innerHeight + 12, subRect.top - 8);
            sub.style.top = `${-4 - shift}px`;
          } else {
            sub.style.top = "-4px";
          }
        };

        const closeSub = () => {
          sub.classList.remove("is-open", "is-flip-left");
          btn.classList.remove("is-sub-open");
          btn.setAttribute("aria-expanded", "false");
        };

        wrap.addEventListener("mouseenter", openSub);
        wrap.addEventListener("mouseleave", closeSub);
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (sub.classList.contains("is-open")) closeSub();
          else openSub();
        });

        wrap.appendChild(btn);
        wrap.appendChild(sub);
        container.appendChild(wrap);
        continue;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `menu-item${item.destructive ? " is-destructive" : ""}`;
      btn.setAttribute("role", item.checked !== undefined ? "menuitemcheckbox" : "menuitem");
      if (item.checked !== undefined) {
        btn.setAttribute("aria-checked", String(!!item.checked));
      }
      if (item.disabled) btn.disabled = true;

      const left = document.createElement("span");
      left.className = "menu-item-left";
      if (item.checked !== undefined) {
        left.innerHTML = `<span style="width:14px;display:inline-flex;justify-content:center">${item.checked ? ICONS.check : ""}</span><span>${escapeHtml(item.label)}</span>`;
      } else {
        left.innerHTML = `${item.icon || ""}<span>${escapeHtml(item.label)}</span>`;
      }
      btn.appendChild(left);

      if (item.shortcut) {
        const sc = document.createElement("span");
        sc.className = "menu-shortcut";
        sc.textContent = item.shortcut;
        btn.appendChild(sc);
      }

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!item.keepOpen) closeContextMenu();
        item.onClick && item.onClick();
      });

      container.appendChild(btn);
    }
  }

  function openContextMenu(x, y, items) {
    els.contextMenu.innerHTML = "";
    renderMenuItemsInto(els.contextMenu, items);

    els.contextMenu.classList.add("is-open");
    els.contextMenu.setAttribute("aria-hidden", "false");

    const rect = els.contextMenu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - rect.width - 8);
    const top = Math.min(y, window.innerHeight - rect.height - 8);
    els.contextMenu.style.left = `${Math.max(8, left)}px`;
    els.contextMenu.style.top = `${Math.max(8, top)}px`;
  }

  function openColumnConfigMenu(x, y) {
    const colDefs = [
      { key: "size", label: t("tree.colSize") },
      { key: "type", label: t("tree.colType") },
      { key: "modified", label: t("tree.colModified") },
      { key: "magic", label: t("tree.colMagicLong") },
    ];
    openContextMenu(x, y, [
      { type: "label", label: t("tree.showColumnsLabel") },
      ...colDefs.map((col) => ({
        label: col.label,
        checked: state.columns[col.key],
        keepOpen: true,
        onClick: () => {
          state.columns[col.key] = !state.columns[col.key];
          renderTreeTableHead();
          renderTreeTableBody();
          openColumnConfigMenu(x, y);
        },
      })),
    ]);
  }

  function openRowContextMenu(x, y, node) {
    if (node.kind === "folder") {
      const isExpanded = state.expandedIds.has(node.id);
      const fav = isFavorite(node.id);
      const favMenuItems = [
        {
          label: fav ? t("menu.unpin") : t("menu.pin"),
          icon: fav ? ICONS.starFilled : ICONS.starOutline,
          onClick: () => toggleFavorite(node.id),
        },
      ];
      if (fav) {
        favMenuItems.push({
          label: t("menu.editQuickAlias"),
          icon: ICONS.edit,
          onClick: () => startEditFavoriteAlias(node.id),
        });
      }
      openContextMenu(x, y, [
        {
          label: t("menu.openFolder"),
          icon: ICONS.folderOpen,
          shortcut: "Enter",
          onClick: () => navigateToFolder(node.id, true),
        },
        {
          label: isExpanded ? t("menu.collapseChildren") : t("menu.expandChildren"),
          icon: ICONS.chevronRight,
          onClick: () => {
            if (isExpanded) state.expandedIds.delete(node.id);
            else state.expandedIds.add(node.id);
            renderTreeTableBody();
          },
        },
        { type: "sep" },
        ...favMenuItems,
        {
          label: t("menu.newSubfolder"),
          icon: ICONS.folderPlus,
          onClick: () => createNewFolder(node.id),
        },
        { type: "sep" },
        {
          label: t("menu.rename"),
          icon: ICONS.edit,
          shortcut: "F2",
          onClick: () => startRename(node.id),
        },
        {
          label: t("menu.delete"),
          icon: ICONS.trash,
          shortcut: "Del",
          destructive: true,
          onClick: () => deleteNode(node.id),
        },
      ]);
    } else {
      const currentOverride = state.formatOverrides.get(node.id) || null;
      const viewAsSubmenu = [
        {
          label: t("menu.viewAsAuto"),
          checked: currentOverride === null,
          onClick: () => setFileFormatOverride(node.id, "auto"),
        },
        { type: "sep" },
        {
          label: t("viewer.hex"),
          checked: currentOverride === "hex",
          onClick: () => setFileFormatOverride(node.id, "hex"),
        },
        {
          label: t("viewer.text"),
          checked: currentOverride === "text",
          onClick: () => setFileFormatOverride(node.id, "text"),
        },
        {
          label: "Markdown",
          checked: currentOverride === "md",
          onClick: () => setFileFormatOverride(node.id, "md"),
        },
        {
          label: "CSV",
          checked: currentOverride === "csv",
          onClick: () => setFileFormatOverride(node.id, "csv"),
        },
        {
          label: "PDF",
          checked: currentOverride === "pdf",
          onClick: () => setFileFormatOverride(node.id, "pdf"),
        },
        {
          label: "ZIP",
          checked: currentOverride === "zip",
          onClick: () => setFileFormatOverride(node.id, "zip"),
        },
        { type: "sep" },
        { type: "label", label: t("menu.viewAsOffice") },
        ...OFFICE_FORMATS.map((fmt) => ({
          label: getFormatDisplayName(fmt),
          checked: currentOverride === fmt,
          onClick: () => setFileFormatOverride(node.id, fmt),
        })),
        { type: "sep" },
        { type: "label", label: t("menu.viewAsImages") },
        ...IMAGE_FORMATS.map((fmt) => ({
          label: getFormatDisplayName(fmt),
          checked: currentOverride === fmt,
          onClick: () => setFileFormatOverride(node.id, fmt),
        })),
      ];

      openContextMenu(x, y, [
        {
          label: t("menu.smartPreview"),
          icon: ICONS.layers,
          onClick: () => setFileFormatOverride(node.id, "auto"),
        },
        {
          label: t("menu.viewAs"),
          icon: ICONS.eye,
          submenu: viewAsSubmenu,
        },
        { type: "sep" },
        {
          label: t("menu.rename"),
          icon: ICONS.edit,
          shortcut: "F2",
          onClick: () => startRename(node.id),
        },
        {
          label: t("menu.delete"),
          icon: ICONS.trash,
          shortcut: "Del",
          destructive: true,
          onClick: () => deleteNode(node.id),
        },
      ]);
    }
  }

  // ============================================================================
  // Left Pane Renderers
  // ============================================================================
  function renderNav() {
    els.btnBack.disabled = state.historyIndex <= 0;
    els.btnForward.disabled = state.historyIndex >= state.history.length - 1;

    const curHit = findNodeById(state.currentFolderId);
    els.btnUp.disabled = !curHit || !curHit.parent;

    const homeHit = findNodeById(getHomeFolderId());
    const homeName = homeHit ? homeHit.node.name : "Workspace";
    const homeTitle = t("nav.homeTitle", { name: homeName });
    els.btnHome.title = homeTitle;
    els.btnHome.setAttribute("aria-label", homeTitle);

    const isPinned = isFavorite(state.currentFolderId);
    els.btnPinCurrent.setAttribute("aria-pressed", String(isPinned));
    els.btnPinCurrent.innerHTML = isPinned ? ICONS.starFilled : ICONS.starOutline;
    const pinLabel = isPinned ? t("nav.unpinCurrent") : t("nav.pinCurrent");
    els.btnPinCurrent.title = pinLabel;
    els.btnPinCurrent.setAttribute("aria-label", pinLabel);

    const pathNodes = getPathNodes(state.currentFolderId) || [state.root];
    els.breadcrumbBar.innerHTML = "";
    pathNodes.forEach((n, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "crumb-sep";
        sep.innerHTML = ICONS.chevronRight;
        els.breadcrumbBar.appendChild(sep);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "crumb-btn";
      if (idx === pathNodes.length - 1) btn.setAttribute("aria-current", "location");
      btn.textContent = n.name;
      btn.addEventListener("click", () => navigateToFolder(n.id, true));
      els.breadcrumbBar.appendChild(btn);
    });
  }

  function renderQuickAccess() {
    els.quickAccessChips.innerHTML = "";
    if (state.favorites.length === 0) {
      const empty = document.createElement("span");
      empty.className = "qa-empty";
      empty.textContent = t("qa.empty");
      els.quickAccessChips.appendChild(empty);
      return;
    }

    for (const fav of state.favorites) {
      const favId = fav.id;
      const hit = findNodeById(favId);
      if (!hit || hit.node.kind !== "folder") continue;

      const displayName = fav.alias || hit.node.name;
      const pathNodes = getPathNodes(favId) || [hit.node];
      const fullPath = pathNodes.map((n) => n.name).join(" / ");
      const isEditing = state.editingAliasId === favId;

      const chip = document.createElement("div");
      chip.className = `qa-chip${state.currentFolderId === favId ? " is-active" : ""}${isEditing ? " is-editing" : ""}`;
      chip.setAttribute("role", "listitem");
      chip.tabIndex = 0;
      chip.title = fav.alias ? `${fav.alias} (${fullPath})` : fullPath;

      const label = document.createElement("span");
      label.className = "qa-chip-label";
      const chipIcon =
        state.settings.iconTheme === "badge"
          ? `<span class="ext-chip is-dir">DIR</span>`
          : `<span class="node-icon is-folder" style="margin-right:0">${ICONS.folder}</span>`;

      if (isEditing) {
        label.innerHTML = chipIcon;
        const aliasInput = document.createElement("input");
        aliasInput.type = "text";
        aliasInput.className = "qa-alias-input";
        aliasInput.value = displayName;
        aliasInput.placeholder = hit.node.name;
        aliasInput.setAttribute("aria-label", t("qa.editAliasAria"));
        aliasInput.addEventListener("click", (e) => e.stopPropagation());
        aliasInput.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commitFavoriteAlias(favId, aliasInput.value);
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelFavoriteAlias();
          }
        });
        aliasInput.addEventListener("blur", () => commitFavoriteAlias(favId, aliasInput.value));
        label.appendChild(aliasInput);
        chip.appendChild(label);
      } else {
        label.innerHTML = `${chipIcon}<span class="qa-chip-name">${escapeHtml(displayName)}</span>`;
        chip.appendChild(label);

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "qa-chip-remove";
        removeBtn.setAttribute("aria-label", t("qa.unpinAria", { name: displayName }));
        removeBtn.innerHTML = ICONS.xSmall;
        removeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleFavorite(favId);
        });
        chip.appendChild(removeBtn);

        chip.addEventListener("click", () => navigateToFolder(favId, true));
        chip.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            navigateToFolder(favId, true);
          }
        });
        chip.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openContextMenu(e.clientX, e.clientY, [
            {
              label: t("menu.openFolder"),
              icon: ICONS.folderOpen,
              onClick: () => navigateToFolder(favId, true),
            },
            {
              label: t("qa.editAlias"),
              icon: ICONS.edit,
              onClick: () => startEditFavoriteAlias(favId),
            },
            { type: "sep" },
            {
              label: t("menu.unpin"),
              icon: ICONS.xSmall,
              onClick: () => toggleFavorite(favId),
            },
          ]);
        });
      }

      els.quickAccessChips.appendChild(chip);
    }
  }

  function renderTreeTableHead() {
    const tr = document.createElement("tr");
    const cols = [
      { key: "name", label: t("tree.colName"), cls: "col-name", always: true },
      { key: "size", label: t("tree.colSize"), cls: "col-size" },
      { key: "type", label: t("tree.colType"), cls: "col-type" },
      { key: "modified", label: t("tree.colModified"), cls: "col-modified" },
      { key: "magic", label: t("tree.colMagic"), cls: "col-magic" },
    ];

    for (const col of cols) {
      if (!col.always && !state.columns[col.key]) continue;
      const th = document.createElement("th");
      th.className = col.cls;
      th.title = t("tree.colHint");
      const isSorted = state.sortBy === col.key;
      const sortIcon = isSorted ? (state.sortDir === "asc" ? ICONS.sortAsc : ICONS.sortDesc) : "";
      th.innerHTML = `<span class="th-inner"><span>${escapeHtml(col.label)}</span>${sortIcon}</span>`;
      th.addEventListener("click", () => {
        if (state.sortBy === col.key) {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        } else {
          state.sortBy = col.key;
          state.sortDir = "asc";
        }
        renderTreeTableHead();
        renderTreeTableBody();
      });
      th.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openColumnConfigMenu(e.clientX, e.clientY);
      });
      tr.appendChild(th);
    }

    // Subtle column config icon button on far right of header
    const thAction = document.createElement("th");
    thAction.className = "col-actions";
    const colBtn = document.createElement("button");
    colBtn.type = "button";
    colBtn.className = "btn btn-icon-sm";
    colBtn.setAttribute("aria-label", t("tree.configColumnsAria"));
    colBtn.title = t("tree.configColumnsTitle");
    colBtn.innerHTML = ICONS.columns;
    colBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const rect = colBtn.getBoundingClientRect();
      openColumnConfigMenu(rect.right - 170, rect.bottom + 4);
    });
    thAction.appendChild(colBtn);
    tr.appendChild(thAction);

    els.treeTableHead.innerHTML = "";
    els.treeTableHead.appendChild(tr);
  }

  function renderTreeTableBody() {
    const rows = getVisibleTreeRows();
    els.treeTableBody.innerHTML = "";

    const activeColCount =
      2 +
      (state.columns.size ? 1 : 0) +
      (state.columns.type ? 1 : 0) +
      (state.columns.modified ? 1 : 0) +
      (state.columns.magic ? 1 : 0);

    if (rows.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = activeColCount;
      td.style.textAlign = "center";
      td.style.padding = "28px 12px";
      td.style.color = "var(--muted-foreground)";
      td.textContent = state.filterQuery ? t("tree.noMatch") : t("tree.emptyFolder");
      tr.appendChild(td);
      els.treeTableBody.appendChild(tr);
      return;
    }

    for (const { node, depth, isExpanded } of rows) {
      const tr = document.createElement("tr");
      tr.dataset.nodeId = node.id;
      tr.setAttribute("role", "row");
      tr.setAttribute("aria-level", String(depth + 1));
      tr.setAttribute("aria-selected", String(state.selectedId === node.id));
      if (node.kind === "folder") {
        tr.setAttribute("aria-expanded", String(isExpanded));
      }

      // 1. Name cell (with tree indent + chevron + icon + name/rename input)
      const tdName = document.createElement("td");
      const nameWrap = document.createElement("div");
      nameWrap.className = "cell-name";

      if (depth > 0) {
        const indent = document.createElement("span");
        indent.className = "tree-indent";
        for (let i = 0; i < depth; i++) {
          const guide = document.createElement("span");
          guide.className = "tree-guide";
          indent.appendChild(guide);
        }
        nameWrap.appendChild(indent);
      }

      if (node.kind === "folder") {
        const chev = document.createElement("button");
        chev.type = "button";
        chev.className = `tree-chevron${isExpanded ? " is-expanded" : ""}`;
        chev.setAttribute("aria-label", isExpanded ? t("tree.collapseFolder") : t("tree.expandFolder"));
        chev.innerHTML = ICONS.chevronRight;
        chev.addEventListener("click", (e) => {
          e.stopPropagation();
          if (state.expandedIds.has(node.id)) state.expandedIds.delete(node.id);
          else state.expandedIds.add(node.id);
          renderTreeTableBody();
        });
        nameWrap.appendChild(chev);
      } else {
        const spacer = document.createElement("span");
        spacer.className = "tree-chevron-spacer";
        nameWrap.appendChild(spacer);
      }

      const iconSpan = document.createElement("span");
      iconSpan.className = `node-icon${node.kind === "folder" ? " is-folder" : ""}`;
      iconSpan.innerHTML = getFileIcon(node, isExpanded);
      nameWrap.appendChild(iconSpan);

      if (state.renamingId === node.id) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "input rename-input";
        input.value = node.name;
        input.setAttribute("aria-label", t("tree.renameAria"));
        input.addEventListener("click", (e) => e.stopPropagation());
        input.addEventListener("dblclick", (e) => e.stopPropagation());
        input.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commitRename(node.id, input.value);
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelRename();
          }
        });
        input.addEventListener("blur", () => commitRename(node.id, input.value));
        nameWrap.appendChild(input);
      } else {
        const textSpan = document.createElement("span");
        textSpan.className = "node-name";
        textSpan.textContent = node.name;
        nameWrap.appendChild(textSpan);

        if (node.kind === "file" && state.formatOverrides.has(node.id)) {
          const ovFmt = state.formatOverrides.get(node.id);
          const ovLabel = getFormatDisplayName(ovFmt);
          const pill = document.createElement("span");
          pill.className = "row-override-pill";
          pill.textContent = `→ ${ovLabel}`;
          pill.title = t("override.rowTitle", { format: ovLabel });
          nameWrap.appendChild(pill);
        }
      }

      tdName.appendChild(nameWrap);
      tr.appendChild(tdName);

      // 2. Size
      if (state.columns.size) {
        const td = document.createElement("td");
        td.className = "col-size";
        td.textContent = node.kind === "file" ? formatBytes(node.bytes ? node.bytes.length : 0) : "—";
        tr.appendChild(td);
      }

      // 3. Type
      if (state.columns.type) {
        const td = document.createElement("td");
        td.className = "col-type";
        td.textContent = getFileTypeLabel(node);
        tr.appendChild(td);
      }

      // 4. Modified
      if (state.columns.modified) {
        const td = document.createElement("td");
        td.className = "col-modified";
        td.textContent = node.modified || "—";
        tr.appendChild(td);
      }

      // 5. Magic Bytes
      if (state.columns.magic) {
        const td = document.createElement("td");
        td.className = "col-magic";
        td.textContent = node.kind === "file" ? detectMagicLabel(node.bytes) : "—";
        tr.appendChild(td);
      }

      // Trailing empty action column cell for alignment
      const tdPad = document.createElement("td");
      tr.appendChild(tdPad);

      // Row Interactions
      tr.addEventListener("click", () => {
        if (state.renamingId && state.renamingId !== node.id) {
          cancelRename();
        }
        selectNode(node.id);
      });

      tr.addEventListener("dblclick", () => {
        if (node.kind === "folder") {
          navigateToFolder(node.id, true);
        }
      });

      tr.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (state.selectedId !== node.id) {
          selectNode(node.id);
        }
        openRowContextMenu(e.clientX, e.clientY, node);
      });

      els.treeTableBody.appendChild(tr);
    }
  }

  function renderStatusBar() {
    const curHit = findNodeById(state.currentFolderId);
    const curChildren = (curHit && curHit.node.children) || [];
    const totalCount = curChildren.length;
    els.statusLeft.textContent =
      state.settings.language === "en" && totalCount === 1
        ? t("status.itemOne")
        : t("status.items", { count: totalCount });

    const selHit = findNodeById(state.selectedId);
    if (selHit && selHit.node.kind === "file") {
      els.statusRight.textContent = `${selHit.node.name} · ${formatBytes(selHit.node.bytes.length)}`;
    } else if (selHit && selHit.node.kind === "folder") {
      const subCount = selHit.node.children ? selHit.node.children.length : 0;
      els.statusRight.textContent =
        state.settings.language === "en" && subCount === 1
          ? t("status.folderItemOne", { name: selHit.node.name })
          : t("status.folderItems", { name: selHit.node.name, count: subCount });
    } else {
      els.statusRight.textContent = "";
    }
  }

  // ============================================================================
  // Right Pane Renderers (Header + Hex / PNG Chunks / PNG Image / PPTX Slides)
  // ============================================================================
  function renderPreview() {
    const hit = findNodeById(state.selectedId);
    els.previewHeader.innerHTML = "";
    els.previewBody.innerHTML = "";

    if (!hit) {
      els.previewBody.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("preview.emptySelect"))}</span></div>`;
      return;
    }

    const node = hit.node;
    if (node.kind === "folder") {
      renderFolderPreview(node);
      return;
    }

    const resolved = resolveEffectiveFormat(node);
    const viewers = getViewersForFile(node);
    if (!viewers.some((v) => v.id === state.activeViewerTab)) {
      state.activeViewerTab = viewers[0].id;
    }

    // Preview Header: File Meta + Optional Manual Override Badge + Dynamic shadcn Tabs
    const meta = document.createElement("div");
    meta.className = "preview-file-meta";
    meta.innerHTML = `
      <span class="node-icon">${getFileIcon(node, false)}</span>
      <span class="preview-file-name" title="${escapeHtml(node.name)}">${escapeHtml(node.name)}</span>
      <span class="badge badge-mono">${formatBytes(node.bytes.length)}</span>
      <span class="badge badge-mono badge-outline">${escapeHtml(detectMagicLabel(node.bytes))}</span>
    `;

    if (resolved.isOverride) {
      const ovLabel = getFormatDisplayName(resolved.format);
      const ovBadge = document.createElement("span");
      ovBadge.className = "override-badge";
      ovBadge.innerHTML = `<span>${escapeHtml(t("override.badge", { format: ovLabel }))}</span>`;
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "override-badge-clear";
      clearBtn.setAttribute("aria-label", t("override.clearAria"));
      clearBtn.title = t("override.clearAria");
      clearBtn.innerHTML = ICONS.xSmall;
      clearBtn.addEventListener("click", () => setFileFormatOverride(node.id, "auto"));
      ovBadge.appendChild(clearBtn);
      meta.appendChild(ovBadge);
    }

    els.previewHeader.appendChild(meta);

    const tabList = document.createElement("div");
    tabList.className = "tabs-list";
    tabList.setAttribute("role", "tablist");
    tabList.setAttribute("aria-label", t("preview.tabsAria"));

    for (const v of viewers) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "tab-trigger";
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(state.activeViewerTab === v.id));
      tab.innerHTML = `${v.icon}<span>${v.label}</span>`;
      tab.addEventListener("click", () => {
        state.activeViewerTab = v.id;
        renderPreview();
      });
      tabList.appendChild(tab);
    }
    els.previewHeader.appendChild(tabList);

    // Route to active viewer
    if (state.activeViewerTab === "image" && resolved.kind === "image") {
      renderImageViewer(node, resolved.format);
    } else if (state.activeViewerTab === "structure" && resolved.kind === "image") {
      renderImageStructureViewer(node, resolved.format);
    } else if (state.activeViewerTab === "docx-doc") {
      renderDocxDocViewer(node);
    } else if (state.activeViewerTab === "docx-assets") {
      renderDocxAssetsViewer(node);
    } else if (state.activeViewerTab === "xlsx-sheets") {
      renderXlsxSheetsViewer(node);
    } else if (state.activeViewerTab === "ooxml-package") {
      renderOoxmlPackageViewer(node, resolved.format);
    } else if (state.activeViewerTab === "slides") {
      renderPptxSlidesViewer(node);
    } else if (state.activeViewerTab === "pptx-outline") {
      renderPptxOutlineViewer(node);
    } else if (state.activeViewerTab === "pptx-assets") {
      renderPptxAssetsViewer(node);
    } else if (state.activeViewerTab === "pptx-package") {
      renderOoxmlPackageViewer(node, "pptx");
    } else if (state.activeViewerTab === "pdf-pages") {
      renderPdfPagesViewer(node);
    } else if (state.activeViewerTab === "pdf-objects") {
      renderPdfObjectsViewer(node);
    } else if (state.activeViewerTab === "zip-files") {
      renderZipFilesViewer(node);
    } else if (state.activeViewerTab === "zip-structure") {
      renderZipStructureViewer(node);
    } else if (state.activeViewerTab === "md-doc") {
      renderMarkdownDocViewer(node);
    } else if (state.activeViewerTab === "csv-table") {
      renderCsvTableViewer(node);
    } else if (state.activeViewerTab === "text") {
      renderTextViewer(node);
    } else {
      renderHexViewer(node);
    }
  }

  function renderFolderPreview(folder) {
    const stats = countDescendants(folder);
    els.previewHeader.innerHTML = `
      <div class="preview-file-meta">
        <span class="node-icon is-folder">${getFileIcon(folder, false)}</span>
        <span class="preview-file-name">${escapeHtml(folder.name)}</span>
        <span class="badge">${escapeHtml(t("type.folder"))}</span>
      </div>
      <button id="btn-open-selected-folder" type="button" class="btn btn-outline">${escapeHtml(t("menu.openFolder"))}</button>
    `;
    const openBtn = els.previewHeader.querySelector("#btn-open-selected-folder");
    if (openBtn) {
      openBtn.addEventListener("click", () => navigateToFolder(folder.id, true));
    }

    els.previewBody.innerHTML = `
      <div class="preview-empty">
        <div class="preview-folder-stats">
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(t("preview.folderFiles"))}</div>
            <div class="stat-value">${stats.files}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(t("preview.folderSubfolders"))}</div>
            <div class="stat-value">${stats.folders}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(t("preview.folderTotalBytes"))}</div>
            <div class="stat-value">${formatBytes(stats.totalBytes)}</div>
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // Viewer 1: Default Binary Hex Viewer + Synchronized ASCII + Byte Inspector
  // --------------------------------------------------------------------------
  function renderHexViewer(file, jumpAndFlashOffset = null) {
    const bytes = file.bytes || new Uint8Array(0);
    const bpr = state.hexBytesPerRow;

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group";

    const jumpInput = document.createElement("input");
    jumpInput.type = "text";
    jumpInput.className = "input offset-jump-input";
    jumpInput.placeholder = "0x0000";
    jumpInput.setAttribute("aria-label", t("hex.jumpAria"));

    const jumpBtn = document.createElement("button");
    jumpBtn.type = "button";
    jumpBtn.className = "btn btn-outline";
    jumpBtn.style.height = "24px";
    jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("hex.jump"))}</span>`;

    function doJump() {
      const raw = jumpInput.value.trim();
      if (!raw) return;
      const parsed = raw.toLowerCase().startsWith("0x") ? parseInt(raw, 16) : parseInt(raw, 10);
      if (Number.isNaN(parsed) || parsed < 0 || parsed >= bytes.length) {
        showToast(t("hex.offsetRangeError", { max: formatHexOffset(Math.max(0, bytes.length - 1)) }));
        return;
      }
      state.hexSelStart = parsed;
      state.hexSelEnd = parsed;
      updateHexSelectionVisuals(scroller, bytes);
      updateByteInspector(inspectorValues, bytes);
      scrollToOffsetRow(scroller, parsed, bpr, true);
    }

    jumpBtn.addEventListener("click", doJump);
    jumpInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doJump();
    });

    leftGroup.appendChild(jumpInput);
    leftGroup.appendChild(jumpBtn);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const seg = document.createElement("div");
    seg.className = "seg-control";
    seg.setAttribute("role", "group");
    seg.setAttribute("aria-label", t("hex.bytesPerRowAria"));
    for (const count of [8, 16, 32]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = `${count}B`;
      btn.setAttribute("aria-pressed", String(bpr === count));
      btn.addEventListener("click", () => {
        state.hexBytesPerRow = count;
        renderPreview();
      });
      seg.appendChild(btn);
    }

    const totalBadge = document.createElement("span");
    totalBadge.className = "badge badge-mono badge-outline";
    totalBadge.textContent = `${bytes.length} bytes`;

    rightGroup.appendChild(seg);
    rightGroup.appendChild(totalBadge);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    els.previewBody.appendChild(toolbar);

    // Hex Grid Scroller
    const scroller = document.createElement("div");
    scroller.className = "hex-scroller";

    // Column Header Row
    const headRow = document.createElement("div");
    headRow.className = "hex-header-row";
    const headOffset = document.createElement("span");
    headOffset.className = "hex-offset";
    headOffset.textContent = "OFFSET";
    headRow.appendChild(headOffset);

    const headBytes = document.createElement("span");
    headBytes.className = "hex-bytes";
    for (let c = 0; c < bpr; c++) {
      const h = document.createElement("span");
      h.className = `hex-byte${c > 0 && c % 8 === 7 && c !== bpr - 1 ? " is-mid-gap" : ""}`;
      h.textContent = c.toString(16).padStart(2, "0").toUpperCase();
      headBytes.appendChild(h);
    }
    headRow.appendChild(headBytes);

    const headAscii = document.createElement("span");
    headAscii.className = "hex-ascii";
    headAscii.textContent = "ASCII";
    headRow.appendChild(headAscii);
    scroller.appendChild(headRow);

    // Data Rows
    const frag = document.createDocumentFragment();
    for (let rowStart = 0; rowStart < bytes.length; rowStart += bpr) {
      const rowEl = document.createElement("div");
      rowEl.className = "hex-row";
      rowEl.dataset.rowStart = String(rowStart);

      const offEl = document.createElement("span");
      offEl.className = "hex-offset";
      offEl.textContent = rowStart.toString(16).padStart(8, "0").toUpperCase();
      rowEl.appendChild(offEl);

      const bytesCol = document.createElement("span");
      bytesCol.className = "hex-bytes";

      const asciiCol = document.createElement("span");
      asciiCol.className = "hex-ascii";

      for (let i = 0; i < bpr; i++) {
        const idx = rowStart + i;
        const midGap = i > 0 && i % 8 === 7 && i !== bpr - 1 ? " is-mid-gap" : "";

        if (idx < bytes.length) {
          const b = bytes[idx];
          const bEl = document.createElement("span");
          bEl.className = `hex-byte${midGap}${b === 0 ? " is-zero" : ""}`;
          bEl.dataset.idx = String(idx);
          bEl.textContent = b.toString(16).padStart(2, "0").toUpperCase();
          bytesCol.appendChild(bEl);

          const printable = b >= 0x20 && b <= 0x7e;
          const aEl = document.createElement("span");
          aEl.className = `ascii-char${printable ? "" : " is-nonprint"}`;
          aEl.dataset.idx = String(idx);
          aEl.textContent = printable ? String.fromCharCode(b) : ".";
          asciiCol.appendChild(aEl);
        } else {
          const padB = document.createElement("span");
          padB.className = `hex-byte${midGap}`;
          padB.textContent = "  ";
          bytesCol.appendChild(padB);

          const padA = document.createElement("span");
          padA.className = "ascii-char";
          padA.textContent = " ";
          asciiCol.appendChild(padA);
        }
      }

      rowEl.appendChild(bytesCol);
      rowEl.appendChild(asciiCol);
      frag.appendChild(rowEl);
    }
    scroller.appendChild(frag);
    els.previewBody.appendChild(scroller);

    // Bottom Compact Byte Inspector Bar
    const inspector = document.createElement("div");
    inspector.className = "byte-inspector";
    inspector.setAttribute("aria-label", t("hex.inspectorAria"));

    const inspectorValues = document.createElement("div");
    inspectorValues.className = "inspector-values";
    inspector.appendChild(inspectorValues);

    const endianSeg = document.createElement("div");
    endianSeg.className = "seg-control inspector-endian";
    endianSeg.setAttribute("role", "group");
    endianSeg.setAttribute("aria-label", t("hex.endianAria"));
    for (const mode of [
      { id: "LE", label: "LE", title: t("hex.leTitle") },
      { id: "BE", label: "BE", title: t("hex.beTitle") },
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = mode.label;
      btn.title = mode.title;
      btn.setAttribute("aria-pressed", String(state.hexEndian === mode.id));
      btn.addEventListener("click", () => {
        if (state.hexEndian === mode.id) return;
        state.hexEndian = mode.id;
        endianSeg.querySelectorAll(".seg-btn").forEach((b) => {
          b.setAttribute("aria-pressed", String(b.textContent === state.hexEndian));
        });
        updateByteInspector(inspectorValues, bytes);
      });
      endianSeg.appendChild(btn);
    }
    inspector.appendChild(endianSeg);
    els.previewBody.appendChild(inspector);

    // Synchronized Hover & Click/Drag Selection
    let lastHoverIdx = -1;

    function setHover(idx) {
      if (lastHoverIdx === idx) return;
      if (lastHoverIdx >= 0) {
        scroller.querySelectorAll(`[data-idx="${lastHoverIdx}"]`).forEach((el) => el.classList.remove("is-hovered"));
      }
      lastHoverIdx = idx;
      if (idx >= 0) {
        scroller.querySelectorAll(`[data-idx="${idx}"]`).forEach((el) => el.classList.add("is-hovered"));
      }
    }

    scroller.addEventListener("mousemove", (e) => {
      const target = e.target.closest("[data-idx]");
      if (!target) {
        setHover(-1);
        return;
      }
      const idx = Number(target.dataset.idx);
      setHover(idx);
      if (state.hexDragging) {
        state.hexSelEnd = idx;
        updateHexSelectionVisuals(scroller, bytes);
        updateByteInspector(inspectorValues, bytes);
      }
    });

    scroller.addEventListener("mouseleave", () => setHover(-1));

    scroller.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const target = e.target.closest("[data-idx]");
      if (!target) return;
      const idx = Number(target.dataset.idx);
      state.hexDragging = true;
      if (e.shiftKey) {
        state.hexSelEnd = idx;
      } else {
        state.hexSelStart = idx;
        state.hexSelEnd = idx;
      }
      updateHexSelectionVisuals(scroller, bytes);
      updateByteInspector(inspectorValues, bytes);
    });

    updateHexSelectionVisuals(scroller, bytes);
    updateByteInspector(inspectorValues, bytes);

    if (jumpAndFlashOffset !== null) {
      requestAnimationFrame(() => scrollToOffsetRow(scroller, jumpAndFlashOffset, bpr, true));
    }
  }

  function updateHexSelectionVisuals(scroller, bytes) {
    if (!bytes.length) return;
    const min = Math.max(0, Math.min(state.hexSelStart, state.hexSelEnd));
    const max = Math.min(bytes.length - 1, Math.max(state.hexSelStart, state.hexSelEnd));

    scroller.querySelectorAll(".is-selected, .is-in-range").forEach((el) => {
      el.classList.remove("is-selected", "is-in-range");
    });

    for (let i = min; i <= max; i++) {
      const cls = i === min ? "is-selected" : "is-in-range";
      scroller.querySelectorAll(`[data-idx="${i}"]`).forEach((el) => el.classList.add(cls));
    }
  }

  function scrollToOffsetRow(scroller, offset, bpr, flash) {
    const rowStart = Math.floor(offset / bpr) * bpr;
    const rowEl = scroller.querySelector(`.hex-row[data-row-start="${rowStart}"]`);
    if (!rowEl) return;
    rowEl.scrollIntoView({ block: "center", behavior: "smooth" });
    if (flash) {
      rowEl.classList.remove("is-flash");
      void rowEl.offsetWidth;
      rowEl.classList.add("is-flash");
    }
  }

  function updateByteInspector(inspector, bytes) {
    if (!bytes.length) {
      inspector.innerHTML = `<span class="inspector-key">${escapeHtml(t("hex.emptyFile"))}</span>`;
      return;
    }

    const min = Math.max(0, Math.min(state.hexSelStart, state.hexSelEnd));
    const max = Math.min(bytes.length - 1, Math.max(state.hexSelStart, state.hexSelEnd));
    const selLen = max - min + 1;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    const isLE = state.hexEndian === "LE";
    const u8 = bytes[min];
    const bin8 = u8.toString(2).padStart(8, "0");
    const u16 = min + 2 <= bytes.length ? view.getUint16(min, isLE) : "—";
    const u32 = min + 4 <= bytes.length ? view.getUint32(min, isLE) : "—";

    const slice = bytes.slice(min, Math.min(max + 1, min + 16));
    let utf8Str = "";
    try {
      utf8Str = new TextDecoder("utf-8", { fatal: false })
        .decode(slice)
        .replace(/[\x00-\x1f\x7f]/g, "·");
    } catch {
      utf8Str = "—";
    }

    const rangeLabel =
      selLen > 1
        ? `${formatHexOffset(min)}–${formatHexOffset(max)} (${selLen} B)`
        : `${formatHexOffset(min)} (${min})`;

    inspector.innerHTML = `
      <span class="inspector-item"><span class="inspector-key">Offset</span><span class="inspector-val">${rangeLabel}</span></span>
      <span class="inspector-item"><span class="inspector-key">Bin</span><span class="inspector-val">${bin8}</span></span>
      <span class="inspector-item"><span class="inspector-key">UInt8</span><span class="inspector-val">${u8}</span></span>
      <span class="inspector-item"><span class="inspector-key">UInt16</span><span class="inspector-val">${u16}</span></span>
      <span class="inspector-item"><span class="inspector-key">UInt32</span><span class="inspector-val">${u32}</span></span>
      <span class="inspector-item"><span class="inspector-key">UTF-8</span><span class="inspector-val">"${escapeHtml(utf8Str)}"</span></span>
    `;
  }

  function jumpToHexRange(file, start, end) {
    state.activeViewerTab = "hex";
    state.hexSelStart = start;
    state.hexSelEnd = end;
    // Re-render header tabs and hex body with auto-scroll & flash
    const hit = findNodeById(file.id);
    if (!hit) return;
    renderPreview();
    const scroller = els.previewBody.querySelector(".hex-scroller");
    if (scroller) {
      requestAnimationFrame(() => scrollToOffsetRow(scroller, start, state.hexBytesPerRow, true));
    }
  }

  // --------------------------------------------------------------------------
  // Viewer 1b: Default Text Preview Plugin (Syntax Highlight + JSON Folding)
  // --------------------------------------------------------------------------
  const CODE_KEYWORDS = {
    typescript: new Set([
      "import", "export", "from", "type", "interface", "class", "extends", "implements",
      "const", "let", "var", "function", "return", "if", "else", "for", "while", "switch",
      "case", "break", "continue", "async", "await", "new", "as", "in", "of", "typeof",
      "try", "catch", "finally", "throw", "true", "false", "null", "undefined", "void",
    ]),
    javascript: new Set([
      "import", "export", "from", "class", "extends", "const", "let", "var", "function",
      "return", "if", "else", "for", "while", "switch", "case", "break", "continue",
      "async", "await", "new", "in", "of", "typeof", "try", "catch", "finally", "throw",
      "true", "false", "null", "undefined",
    ]),
    rust: new Set([
      "use", "pub", "fn", "let", "mut", "const", "static", "struct", "enum", "impl",
      "trait", "mod", "match", "if", "else", "for", "while", "loop", "return", "break",
      "continue", "in", "as", "where", "async", "await", "move", "ref", "self", "Self",
      "true", "false", "Some", "None", "Ok", "Err",
    ]),
    python: new Set([
      "import", "from", "as", "def", "class", "return", "if", "elif", "else", "for",
      "while", "in", "not", "and", "or", "with", "try", "except", "finally", "raise",
      "pass", "break", "continue", "async", "await", "True", "False", "None", "lambda",
    ]),
    shell: new Set([
      "if", "then", "else", "elif", "fi", "for", "do", "done", "while", "case", "esac",
      "function", "export", "local", "return", "exit", "echo", "cd", "FROM", "RUN",
      "COPY", "WORKDIR", "ENV", "CMD", "ENTRYPOINT",
    ]),
  };

  const RUST_PRIMITIVES = new Set([
    "u8", "u16", "u32", "u64", "usize", "i8", "i16", "i32", "i64", "isize",
    "f32", "f64", "bool", "char", "str", "String", "Vec", "Option", "Result",
  ]);

  function computeJsonFoldRegions(lines) {
    const regions = new Map();
    const stack = [];
    let inString = false;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const s = lines[lineIdx].content;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inString) {
          if (ch === "\\") {
            i++;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          if (stack.length > 0 && stack[stack.length - 1].expectValue) {
            stack[stack.length - 1].itemCount++;
            stack[stack.length - 1].expectValue = false;
          }
          inString = true;
        } else if (ch === "{" || ch === "[") {
          if (stack.length > 0 && stack[stack.length - 1].expectValue) {
            stack[stack.length - 1].itemCount++;
            stack[stack.length - 1].expectValue = false;
          }
          stack.push({
            startLine: lineIdx,
            openChar: ch,
            closeChar: ch === "{" ? "}" : "]",
            itemCount: 0,
            expectValue: true,
          });
        } else if (ch === "}" || ch === "]") {
          const top = stack.pop();
          if (top && top.closeChar === ch && lineIdx > top.startLine) {
            regions.set(top.startLine, {
              startLine: top.startLine,
              endLine: lineIdx,
              openChar: top.openChar,
              closeChar: top.closeChar,
              itemCount: top.itemCount,
            });
          }
        } else if (ch === ",") {
          if (stack.length > 0) {
            stack[stack.length - 1].expectValue = true;
          }
        } else if (!/\s/.test(ch) && ch !== ":") {
          if (stack.length > 0 && stack[stack.length - 1].expectValue) {
            stack[stack.length - 1].itemCount++;
            stack[stack.length - 1].expectValue = false;
          }
        }
      }
    }
    return regions;
  }

  function tokenizeJsonLine(content) {
    const tokens = [];
    const n = content.length;
    let i = 0;

    while (i < n) {
      const ch = content[i];

      if (/\s/.test(ch)) {
        let j = i + 1;
        while (j < n && /\s/.test(content[j])) j++;
        tokens.push({ cls: "", text: content.slice(i, j) });
        i = j;
        continue;
      }

      if (ch === '"') {
        let j = i + 1;
        while (j < n) {
          if (content[j] === "\\") j += 2;
          else if (content[j] === '"') { j++; break; }
          else j++;
        }
        let k = j;
        while (k < n && /\s/.test(content[k])) k++;
        const isKey = k < n && content[k] === ":";
        tokens.push({ cls: isKey ? "tok-json-key" : "tok-json-string", text: content.slice(i, j) });
        i = j;
        continue;
      }

      if (ch === "-" || (ch >= "0" && ch <= "9")) {
        const m = content.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
        if (m) {
          tokens.push({ cls: "tok-json-number", text: m[0] });
          i += m[0].length;
          continue;
        }
      }

      if (content.startsWith("true", i) && !/[a-zA-Z0-9_]/.test(content[i + 4] || "")) {
        tokens.push({ cls: "tok-json-boolean", text: "true" });
        i += 4;
        continue;
      }
      if (content.startsWith("false", i) && !/[a-zA-Z0-9_]/.test(content[i + 5] || "")) {
        tokens.push({ cls: "tok-json-boolean", text: "false" });
        i += 5;
        continue;
      }
      if (content.startsWith("null", i) && !/[a-zA-Z0-9_]/.test(content[i + 4] || "")) {
        tokens.push({ cls: "tok-json-null", text: "null" });
        i += 4;
        continue;
      }

      if ("{}[]:,".includes(ch)) {
        tokens.push({ cls: "tok-punct", text: ch });
        i++;
        continue;
      }

      tokens.push({ cls: "", text: ch });
      i++;
    }

    return tokens;
  }

  function tokenizeCodeLine(content, langId, mlState) {
    if (langId === "json") return tokenizeJsonLine(content);
    if (langId === "plaintext") return [{ cls: "", text: content }];

    const tokens = [];
    const n = content.length;

    // Makefile dedicated lightweight highlighting
    if (langId === "makefile") {
      if (/^\s*#/.test(content)) {
        return [{ cls: "tok-comment", text: content }];
      }
      if (/^\t/.test(content)) {
        // Recipe command line: highlight $(VAR) and flags
        const parts = content.split(/(\$\([^)]+\)|--?[a-zA-Z0-9-]+)/g);
        for (const p of parts) {
          if (!p) continue;
          if (p.startsWith("$(")) tokens.push({ cls: "tok-attr", text: p });
          else if (p.startsWith("-")) tokens.push({ cls: "tok-number", text: p });
          else tokens.push({ cls: "", text: p });
        }
        return tokens;
      }
      const varAssign = content.match(/^([A-Za-z_][A-Za-z0-9_]*)(\s*(?::=|\?=|\+=|=))(.*)$/);
      if (varAssign) {
        return [
          { cls: "tok-attr", text: varAssign[1] },
          { cls: "tok-punct", text: varAssign[2] },
          { cls: "tok-string", text: varAssign[3] },
        ];
      }
      const targetMatch = content.match(/^(\.?[A-Za-z0-9_.-]+)(:)(.*)$/);
      if (targetMatch) {
        const isSpecial = targetMatch[1].startsWith(".");
        return [
          { cls: isSpecial ? "tok-keyword" : "tok-fn", text: targetMatch[1] },
          { cls: "tok-punct", text: targetMatch[2] },
          { cls: "tok-type", text: targetMatch[3] },
        ];
      }
      return [{ cls: "", text: content }];
    }

    if (langId === "markdown") {
      if (/^#{1,6}\s/.test(content)) return [{ cls: "tok-keyword", text: content }];
      if (/^\s*[-*+]\s/.test(content)) {
        const m = content.match(/^(\s*[-*+]\s)(.*)$/);
        return [{ cls: "tok-punct", text: m[1] }, { cls: "", text: m[2] }];
      }
      return [{ cls: "", text: content }];
    }

    if (langId === "markup") {
      let k = 0;
      while (k < n) {
        if (content[k] === "<") {
          const close = content.indexOf(">", k);
          const end = close === -1 ? n : close + 1;
          const tagChunk = content.slice(k, end);
          // Tokenize inside tag: <tagName attr="val" />
          const tagMatch = tagChunk.match(/^(<\/?|\<\?)([a-zA-Z0-9_:-]+)([\s\S]*?)(\??\/?>)$/);
          if (tagMatch) {
            tokens.push({ cls: "tok-punct", text: tagMatch[1] });
            tokens.push({ cls: "tok-keyword", text: tagMatch[2] });
            const attrPart = tagMatch[3];
            let a = 0;
            while (a < attrPart.length) {
              const am = attrPart.slice(a).match(/^(\s+)([a-zA-Z0-9_:-]+)(=)("[^"]*"|'[^']*')/);
              if (am) {
                tokens.push({ cls: "", text: am[1] });
                tokens.push({ cls: "tok-attr", text: am[2] });
                tokens.push({ cls: "tok-punct", text: am[3] });
                tokens.push({ cls: "tok-string", text: am[4] });
                a += am[0].length;
              } else {
                tokens.push({ cls: "", text: attrPart[a] });
                a++;
              }
            }
            tokens.push({ cls: "tok-punct", text: tagMatch[4] });
          } else {
            tokens.push({ cls: "tok-punct", text: tagChunk });
          }
          k = end;
        } else {
          const nextLt = content.indexOf("<", k);
          const stop = nextLt === -1 ? n : nextLt;
          tokens.push({ cls: "", text: content.slice(k, stop) });
          k = stop;
        }
      }
      return tokens;
    }

    const kwSet = CODE_KEYWORDS[langId] || CODE_KEYWORDS.typescript;
    const hashComment = langId === "python" || langId === "shell";
    const slashComment = langId === "typescript" || langId === "javascript" || langId === "rust" || langId === "css";
    let i = 0;

    while (i < n) {
      if (mlState.inBlockComment) {
        const closeIdx = content.indexOf("*/", i);
        if (closeIdx === -1) {
          tokens.push({ cls: "tok-comment", text: content.slice(i) });
          return tokens;
        }
        tokens.push({ cls: "tok-comment", text: content.slice(i, closeIdx + 2) });
        mlState.inBlockComment = false;
        i = closeIdx + 2;
        continue;
      }

      const ch = content[i];

      if (/\s/.test(ch)) {
        let j = i + 1;
        while (j < n && /\s/.test(content[j])) j++;
        tokens.push({ cls: "", text: content.slice(i, j) });
        i = j;
        continue;
      }

      if (slashComment && content.startsWith("/*", i)) {
        const closeIdx = content.indexOf("*/", i + 2);
        if (closeIdx === -1) {
          tokens.push({ cls: "tok-comment", text: content.slice(i) });
          mlState.inBlockComment = true;
          return tokens;
        }
        tokens.push({ cls: "tok-comment", text: content.slice(i, closeIdx + 2) });
        i = closeIdx + 2;
        continue;
      }

      if (slashComment && content.startsWith("//", i)) {
        tokens.push({ cls: "tok-comment", text: content.slice(i) });
        return tokens;
      }

      if (hashComment && ch === "#") {
        tokens.push({ cls: "tok-comment", text: content.slice(i) });
        return tokens;
      }

      // Rust attributes #[...]
      if (langId === "rust" && content.startsWith("#[", i)) {
        const end = content.indexOf("]", i + 2);
        const stop = end === -1 ? n : end + 1;
        tokens.push({ cls: "tok-attr", text: content.slice(i, stop) });
        i = stop;
        continue;
      }

      // Rust lifetimes ('static, 'a)
      if (langId === "rust" && ch === "'" && /[a-zA-Z_]/.test(content[i + 1] || "") && content[i + 2] !== "'") {
        let j = i + 1;
        while (j < n && /[a-zA-Z0-9_]/.test(content[j])) j++;
        tokens.push({ cls: "tok-attr", text: content.slice(i, j) });
        i = j;
        continue;
      }

      // Strings
      if (ch === '"' || ch === "'" || ch === "`") {
        let j = i + 1;
        while (j < n) {
          if (content[j] === "\\") j += 2;
          else if (content[j] === ch) { j++; break; }
          else j++;
        }
        tokens.push({ cls: "tok-string", text: content.slice(i, j) });
        i = j;
        continue;
      }

      // Numbers (hex / binary / float / int)
      if ((ch >= "0" && ch <= "9") && (i === 0 || !/[a-zA-Z0-9_]/.test(content[i - 1]))) {
        const m = content.slice(i).match(/^(?:0x[0-9a-fA-F_]+|0b[01_]+|\d[\d_]*(?:\.[\d_]+)?)/);
        if (m) {
          tokens.push({ cls: "tok-number", text: m[0] });
          i += m[0].length;
          continue;
        }
      }

      // Identifiers / Keywords / Types / Function Calls
      if (/[a-zA-Z_$]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[a-zA-Z0-9_$]/.test(content[j])) j++;
        const word = content.slice(i, j);
        let cls = "";
        if (kwSet.has(word)) {
          cls = "tok-keyword";
        } else if (langId === "rust" && RUST_PRIMITIVES.has(word)) {
          cls = "tok-type";
        } else if (content[j] === "(" || (langId === "rust" && content[j] === "!")) {
          cls = "tok-fn";
        } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) {
          cls = /^[A-Z0-9_]+$/.test(word) && word.length > 1 ? "tok-number" : "tok-type";
        }
        tokens.push({ cls, text: word });
        i = j;
        continue;
      }

      if ("{}[]():;,.<>+-*/=!&|".includes(ch)) {
        tokens.push({ cls: "tok-punct", text: ch });
        i++;
        continue;
      }

      tokens.push({ cls: "", text: ch });
      i++;
    }

    return tokens;
  }

  function appendHighlightedLine(codeEl, tokens, lineText, lowerQuery, matchState) {
    if (!lineText) {
      codeEl.textContent = " ";
      return;
    }

    // Collect match ranges on the raw line text
    const matchRanges = [];
    if (lowerQuery) {
      const hay = lineText.toLowerCase();
      let pos = 0;
      let hit = hay.indexOf(lowerQuery, pos);
      while (hit !== -1) {
        matchRanges.push({
          start: hit,
          end: hit + lowerQuery.length,
          index: matchState.running++,
        });
        pos = hit + lowerQuery.length;
        hit = hay.indexOf(lowerQuery, pos);
      }
    }

    const appendPiece = (text, cls, matchObj) => {
      if (!text) return;
      if (matchObj) {
        const mark = document.createElement("mark");
        const isCur = matchObj.index === matchState.target;
        mark.className = `text-match${isCur ? " is-current" : ""}${cls ? ` ${cls}` : ""}`;
        mark.textContent = text;
        if (isCur && !matchState.currentEl) {
          matchState.currentEl = mark;
        }
        codeEl.appendChild(mark);
      } else if (cls) {
        const span = document.createElement("span");
        span.className = cls;
        span.textContent = text;
        codeEl.appendChild(span);
      } else {
        codeEl.appendChild(document.createTextNode(text));
      }
    };

    let cursor = 0;
    let mIdx = 0;
    for (const tok of tokens) {
      const tokStart = cursor;
      const tokEnd = cursor + tok.text.length;
      cursor = tokEnd;

      if (matchRanges.length === 0) {
        appendPiece(tok.text, tok.cls, null);
        continue;
      }

      let segPos = tokStart;
      while (mIdx < matchRanges.length && matchRanges[mIdx].end <= tokStart) {
        mIdx++;
      }

      let k = mIdx;
      while (k < matchRanges.length && matchRanges[k].start < tokEnd) {
        const mr = matchRanges[k];
        const overlapStart = Math.max(segPos, mr.start);
        const overlapEnd = Math.min(tokEnd, mr.end);
        if (overlapStart > segPos) {
          appendPiece(lineText.slice(segPos, overlapStart), tok.cls, null);
        }
        if (overlapEnd > overlapStart) {
          appendPiece(lineText.slice(overlapStart, overlapEnd), tok.cls, mr);
        }
        segPos = overlapEnd;
        if (mr.end <= tokEnd) k++;
        else break;
      }

      if (segPos < tokEnd) {
        appendPiece(lineText.slice(segPos, tokEnd), tok.cls, null);
      }
    }
  }

  function splitTextLinesWithByteRanges(bytes, textInfo) {
    const text = decodeTextBytes(bytes, textInfo);
    if (!text) return { text: "", lines: [] };

    const isUtf16 = textInfo.encoding === "UTF-16 LE" || textInfo.encoding === "UTF-16 BE";
    const encoder = new TextEncoder();
    const lines = [];
    let byteCursor = textInfo.bomLength || 0;
    let i = 0;

    while (i <= text.length) {
      let lineEnd = i;
      while (lineEnd < text.length && text.charCodeAt(lineEnd) !== 10) {
        lineEnd++;
      }
      const hasCr = lineEnd > i && text.charCodeAt(lineEnd - 1) === 13;
      const content = text.slice(i, hasCr ? lineEnd - 1 : lineEnd);
      const rawLine = text.slice(i, lineEnd < text.length ? lineEnd + 1 : lineEnd);
      const rawByteLen = isUtf16 ? rawLine.length * 2 : encoder.encode(rawLine).length;
      const contentByteLen = isUtf16 ? content.length * 2 : encoder.encode(content).length;
      const startByte = byteCursor;
      const endByte = Math.min(
        Math.max(startByte, startByte + Math.max(contentByteLen, 1) - 1),
        Math.max(0, bytes.length - 1)
      );

      lines.push({
        number: lines.length + 1,
        content,
        startByte,
        endByte,
      });

      byteCursor += rawByteLen;
      if (lineEnd >= text.length) break;
      i = lineEnd + 1;
      if (i === text.length) {
        // Trailing newline creates no extra phantom line in preview
        break;
      }
    }

    return { text, lines };
  }

  function renderTextViewer(file) {
    const bytes = file.bytes || new Uint8Array(0);
    const textInfo = detectTextInfo(bytes);
    const rawSplit = splitTextLinesWithByteRanges(bytes, textInfo);
    const rawText = rawSplit.text;
    const lang = detectCodeLanguage(file.name, file.ext, rawText);

    // Check if valid JSON so we can support Pretty / Compact toggle as well as block fold/expand
    let parsedJson = null;
    let isValidJson = false;
    if (lang.isJson && rawText.trim().length > 0) {
      try {
        parsedJson = JSON.parse(rawText);
        isValidJson = true;
      } catch {
        isValidJson = false;
      }
    }

    let displayText = rawText;
    let lines = rawSplit.lines;
    let isReformatted = false;

    if (isValidJson && state.textJsonFormat === "pretty") {
      displayText = JSON.stringify(parsedJson, null, 2);
      lines = splitTextLinesWithByteRanges(new TextEncoder().encode(displayText), {
        encoding: "UTF-8",
        bomLength: 0,
      }).lines;
      isReformatted = displayText.trim() !== rawText.trim();
    } else if (isValidJson && state.textJsonFormat === "compact") {
      displayText = JSON.stringify(parsedJson);
      lines = splitTextLinesWithByteRanges(new TextEncoder().encode(displayText), {
        encoding: "UTF-8",
        bomLength: 0,
      }).lines;
      isReformatted = displayText.trim() !== rawText.trim();
    }

    const text = displayText;
    const isCurrentlyCompact = isValidJson && lines.length <= 1;
    const foldRegions = lang.isJson ? computeJsonFoldRegions(lines) : new Map();
    const hasFolds = foldRegions.size > 0;

    // Pre-tokenize all lines once per render so multiline comments stay accurate even when folding
    const mlState = { inBlockComment: false };
    const lineTokens = lines.map((line) => tokenizeCodeLine(line.content, lang.id, mlState));

    state.textActiveLine = Math.max(0, Math.min(state.textActiveLine, Math.max(0, lines.length - 1)));

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar text-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group text-find-group";

    const findWrap = document.createElement("div");
    findWrap.className = "text-find-wrap";
    findWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;

    const findInput = document.createElement("input");
    findInput.type = "text";
    findInput.className = "input text-find-input";
    findInput.placeholder = t("text.findPlaceholder");
    findInput.value = state.textFindQuery;
    findInput.setAttribute("aria-label", t("text.findAria"));
    findInput.autocomplete = "off";
    findWrap.appendChild(findInput);

    const matchBadge = document.createElement("span");
    matchBadge.className = "text-find-count";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-icon-sm btn-outline";
    prevBtn.setAttribute("aria-label", t("text.prevMatch"));
    prevBtn.title = t("text.prevMatch");
    prevBtn.innerHTML = ICONS.chevronUp;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-icon-sm btn-outline";
    nextBtn.setAttribute("aria-label", t("text.nextMatch"));
    nextBtn.title = t("text.nextMatch");
    nextBtn.innerHTML = ICONS.chevronDown;

    leftGroup.appendChild(findWrap);
    leftGroup.appendChild(matchBadge);
    leftGroup.appendChild(prevBtn);
    leftGroup.appendChild(nextBtn);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    let collapseAllBtn = null;
    let expandAllBtn = null;
    if (hasFolds) {
      const foldGroup = document.createElement("div");
      foldGroup.className = "json-fold-actions";
      foldGroup.setAttribute("role", "group");
      foldGroup.setAttribute("aria-label", t("text.jsonFoldGroupAria"));

      collapseAllBtn = document.createElement("button");
      collapseAllBtn.type = "button";
      collapseAllBtn.className = "btn btn-outline text-toolbar-btn";
      collapseAllBtn.title = t("text.collapseAll");
      collapseAllBtn.innerHTML = `${ICONS.foldAll}<span>${escapeHtml(t("text.collapseAll"))}</span>`;

      expandAllBtn = document.createElement("button");
      expandAllBtn.type = "button";
      expandAllBtn.className = "btn btn-outline text-toolbar-btn";
      expandAllBtn.title = t("text.expandAll");
      expandAllBtn.innerHTML = `${ICONS.unfoldAll}<span>${escapeHtml(t("text.expandAll"))}</span>`;

      foldGroup.appendChild(collapseAllBtn);
      foldGroup.appendChild(expandAllBtn);
      rightGroup.appendChild(foldGroup);
    }

    if (isValidJson) {
      const formatBtn = document.createElement("button");
      formatBtn.type = "button";
      formatBtn.className = "btn btn-outline text-toolbar-btn";
      formatBtn.setAttribute("aria-pressed", String(isReformatted));
      if (isCurrentlyCompact) {
        formatBtn.title = t("text.jsonPrettyTitle");
        formatBtn.innerHTML = `${ICONS.braces}<span>${escapeHtml(t("text.jsonPretty"))}</span>`;
      } else {
        formatBtn.title = t("text.jsonCompactTitle");
        formatBtn.innerHTML = `${ICONS.braces}<span>${escapeHtml(t("text.jsonCompact"))}</span>`;
      }
      formatBtn.addEventListener("click", () => {
        state.textFoldedLines.clear();
        state.textActiveLine = 0;
        if (isCurrentlyCompact) {
          state.textJsonFormat = rawSplit.lines.length > 1 ? "raw" : "pretty";
        } else {
          state.textJsonFormat = "compact";
        }
        renderPreview();
      });
      rightGroup.appendChild(formatBtn);
    }

    const wrapBtn = document.createElement("button");
    wrapBtn.type = "button";
    wrapBtn.className = "btn btn-outline text-toolbar-btn";
    wrapBtn.setAttribute("aria-pressed", String(state.textWordWrap));
    wrapBtn.title = t("text.wrap");
    wrapBtn.innerHTML = `${ICONS.wrapText}<span>${escapeHtml(t("text.wrap"))}</span>`;

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-outline text-toolbar-btn";
    copyBtn.title = t("text.copy");
    copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(t("text.copy"))}</span>`;
    copyBtn.disabled = text.length === 0;
    copyBtn.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        showToast(t("text.copied"));
      } catch {
        showToast(t("text.copyFailed"));
      }
    });

    rightGroup.appendChild(wrapBtn);
    rightGroup.appendChild(copyBtn);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    els.previewBody.appendChild(toolbar);

    // Scrollable Text Body
    const scroller = document.createElement("div");
    scroller.className = `text-scroller${state.textWordWrap ? " is-wrapped" : ""}${hasFolds ? " has-fold-gutter" : ""}`;
    els.previewBody.appendChild(scroller);

    // Compact Status Bar
    const statusBar = document.createElement("div");
    statusBar.className = "byte-inspector text-statusbar";
    statusBar.setAttribute("aria-label", t("text.statusAria"));

    const statusValues = document.createElement("div");
    statusValues.className = "inspector-values";
    statusBar.appendChild(statusValues);

    const locateBtn = document.createElement("button");
    locateBtn.type = "button";
    locateBtn.className = "btn btn-outline text-toolbar-btn";
    locateBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("text.locateInHex"))}</span>`;
    locateBtn.disabled = bytes.length === 0;
    locateBtn.addEventListener("click", () => {
      const active = !isReformatted ? lines[state.textActiveLine] : null;
      if (active) {
        jumpToHexRange(file, active.startByte, active.endByte);
      } else {
        jumpToHexRange(file, 0, Math.max(0, bytes.length - 1));
      }
    });
    statusBar.appendChild(locateBtn);
    els.previewBody.appendChild(statusBar);

    let matchCount = 0;

    function toggleFoldAt(lineIdx) {
      const region = foldRegions.get(lineIdx);
      if (!region) return;
      if (state.textFoldedLines.has(lineIdx)) {
        state.textFoldedLines.delete(lineIdx);
      } else {
        state.textFoldedLines.add(lineIdx);
        if (state.textActiveLine > lineIdx && state.textActiveLine <= region.endLine) {
          state.textActiveLine = lineIdx;
        }
      }
      renderLines(false);
    }

    function syncFoldButtons() {
      if (!collapseAllBtn || !expandAllBtn) return;
      const allKeys = Array.from(foldRegions.keys());
      const allFolded = allKeys.length > 0 && allKeys.every((k) => state.textFoldedLines.has(k));
      const anyFolded = state.textFoldedLines.size > 0;
      collapseAllBtn.disabled = allFolded;
      expandAllBtn.disabled = !anyFolded;
    }

    if (collapseAllBtn && expandAllBtn) {
      collapseAllBtn.addEventListener("click", () => {
        const allKeys = Array.from(foldRegions.keys());
        const nonRootKeys = allKeys.filter((k) => k > 0);
        const allNonRootFolded = nonRootKeys.length > 0 && nonRootKeys.every((k) => state.textFoldedLines.has(k));
        const targets = nonRootKeys.length > 0 && !allNonRootFolded ? nonRootKeys : allKeys;
        for (const k of targets) state.textFoldedLines.add(k);
        // Keep active line visible if it fell inside a collapsed block
        for (const [startLine, region] of foldRegions.entries()) {
          if (state.textFoldedLines.has(startLine) && state.textActiveLine > startLine && state.textActiveLine <= region.endLine) {
            state.textActiveLine = startLine;
          }
        }
        renderLines(false);
      });

      expandAllBtn.addEventListener("click", () => {
        if (state.textFoldedLines.size === 0) return;
        state.textFoldedLines.clear();
        renderLines(false);
      });
    }

    function unfoldAncestorsOfLine(targetLineIdx) {
      if (!hasFolds || state.textFoldedLines.size === 0) return;
      for (const [startLine, region] of foldRegions.entries()) {
        if (state.textFoldedLines.has(startLine) && targetLineIdx > startLine && targetLineIdx <= region.endLine) {
          state.textFoldedLines.delete(startLine);
        }
      }
    }

    function updateStatusBar() {
      const active = lines[state.textActiveLine];
      const offsetText =
        active && !isReformatted
          ? `${formatHexOffset(active.startByte)}–${formatHexOffset(active.endByte)}`
          : "—";
      const linePos = active ? `Ln ${active.number}` : "Ln 0";
      const langLabel = lang.id === "plaintext" ? t("text.langPlain") : lang.label;
      statusValues.innerHTML = `
        <span class="inspector-item"><span class="badge badge-mono">${escapeHtml(langLabel)}</span></span>
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(textInfo.encoding || "UTF-8")}</span></span>
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(textInfo.lineEnding)}</span></span>
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(t("text.linesCount", { count: lines.length }))}</span></span>
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(t("text.charsCount", { count: text.length }))}</span></span>
        <span class="inspector-item"><span class="inspector-key">${linePos}</span><span class="inspector-val">${offsetText}</span></span>
      `;
    }

    function renderLines(scrollToMatch) {
      scroller.innerHTML = "";
      syncFoldButtons();

      if (lines.length === 0) {
        scroller.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("text.emptyFile"))}</span></div>`;
        matchCount = 0;
        matchBadge.textContent = "";
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        updateStatusBar();
        return;
      }

      const query = state.textFindQuery;
      const lowerQuery = query.toLowerCase();

      // Count total matches and track each match's line so we can unfold hidden matches automatically
      const matchLines = [];
      if (lowerQuery) {
        for (let li = 0; li < lines.length; li++) {
          const hay = lines[li].content.toLowerCase();
          let pos = 0;
          while ((pos = hay.indexOf(lowerQuery, pos)) !== -1) {
            matchLines.push(li);
            pos += lowerQuery.length;
          }
        }
      }

      matchCount = matchLines.length;
      if (matchCount > 0) {
        state.textFindIndex = ((state.textFindIndex % matchCount) + matchCount) % matchCount;
        matchBadge.textContent = `${state.textFindIndex + 1}/${matchCount}`;
        prevBtn.disabled = false;
        nextBtn.disabled = false;
        if (scrollToMatch) {
          unfoldAncestorsOfLine(matchLines[state.textFindIndex]);
          syncFoldButtons();
        }
      } else {
        state.textFindIndex = 0;
        matchBadge.textContent = query ? "0/0" : "";
        prevBtn.disabled = true;
        nextBtn.disabled = true;
      }

      const frag = document.createDocumentFragment();
      const matchState = { running: 0, target: state.textFindIndex, currentEl: null };

      for (let idx = 0; idx < lines.length; idx++) {
        const lineIdx = idx;
        const line = lines[lineIdx];
        const region = foldRegions.get(lineIdx) || null;
        const isFolded = Boolean(region && state.textFoldedLines.has(lineIdx));

        const row = document.createElement("div");
        row.className = `text-line${lineIdx === state.textActiveLine ? " is-active" : ""}${isFolded ? " is-folded" : ""}`;
        row.dataset.lineIdx = String(lineIdx);

        const numBtn = document.createElement("button");
        numBtn.type = "button";
        numBtn.className = "text-line-num";
        numBtn.textContent = String(line.number);
        numBtn.title = t("text.locateLineHex", { line: line.number });
        numBtn.setAttribute("aria-label", t("text.locateLineHex", { line: line.number }));
        numBtn.disabled = isReformatted;
        numBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (!isReformatted) {
            jumpToHexRange(file, line.startByte, line.endByte);
          }
        });
        row.appendChild(numBtn);

        if (hasFolds) {
          if (region) {
            const foldBtn = document.createElement("button");
            foldBtn.type = "button";
            foldBtn.className = `text-fold-btn${isFolded ? " is-collapsed" : ""}`;
            foldBtn.setAttribute("aria-expanded", String(!isFolded));
            foldBtn.setAttribute("aria-label", isFolded ? t("text.unfoldBlock") : t("text.foldBlock"));
            foldBtn.title = isFolded ? t("text.unfoldBlock") : t("text.foldBlock");
            foldBtn.innerHTML = ICONS.chevronDown;
            foldBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              toggleFoldAt(lineIdx);
            });
            row.appendChild(foldBtn);
          } else {
            const spacer = document.createElement("span");
            spacer.className = "text-fold-spacer";
            row.appendChild(spacer);
          }
        }

        const codeEl = document.createElement("span");
        codeEl.className = "text-line-code";
        appendHighlightedLine(codeEl, lineTokens[lineIdx], line.content, lowerQuery, matchState);

        if (isFolded && region) {
          const summaryLabel =
            region.openChar === "{"
              ? t("text.jsonKeys", { count: region.itemCount })
              : t("text.jsonItems", { count: region.itemCount });
          const endLineText = lines[region.endLine].content.trim();
          const trailingComma = endLineText.endsWith(",") ? "," : "";
          const pill = document.createElement("button");
          pill.type = "button";
          pill.className = "json-fold-pill";
          pill.title = t("text.unfoldBlock");
          pill.textContent = `… ${summaryLabel} ${region.closeChar}${trailingComma}`;
          pill.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleFoldAt(lineIdx);
          });
          codeEl.appendChild(pill);
        }

        row.addEventListener("click", () => {
          if (state.textActiveLine === lineIdx) return;
          const prevActive = scroller.querySelector(".text-line.is-active");
          if (prevActive) prevActive.classList.remove("is-active");
          state.textActiveLine = lineIdx;
          row.classList.add("is-active");
          updateStatusBar();
        });

        if (region) {
          row.addEventListener("dblclick", () => {
            toggleFoldAt(lineIdx);
          });
        }

        row.appendChild(codeEl);
        frag.appendChild(row);

        // Skip folded interior lines (and advance running match count for hidden lines)
        if (isFolded && region) {
          if (lowerQuery) {
            for (let skipped = lineIdx + 1; skipped <= region.endLine; skipped++) {
              const hay = lines[skipped].content.toLowerCase();
              let pos = 0;
              while ((pos = hay.indexOf(lowerQuery, pos)) !== -1) {
                matchState.running++;
                pos += lowerQuery.length;
              }
            }
          }
          idx = region.endLine;
        }
      }

      scroller.appendChild(frag);
      updateStatusBar();

      if (scrollToMatch && matchState.currentEl) {
        matchState.currentEl.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }

    findInput.addEventListener("input", () => {
      state.textFindQuery = findInput.value;
      state.textFindIndex = 0;
      renderLines(true);
    });

    findInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && matchCount > 0) {
        e.preventDefault();
        state.textFindIndex += e.shiftKey ? -1 : 1;
        renderLines(true);
      } else if (e.key === "Escape" && state.textFindQuery) {
        e.stopPropagation();
        state.textFindQuery = "";
        state.textFindIndex = 0;
        findInput.value = "";
        renderLines(false);
      }
    });

    prevBtn.addEventListener("click", () => {
      if (matchCount <= 0) return;
      state.textFindIndex--;
      renderLines(true);
    });

    nextBtn.addEventListener("click", () => {
      if (matchCount <= 0) return;
      state.textFindIndex++;
      renderLines(true);
    });

    wrapBtn.addEventListener("click", () => {
      state.textWordWrap = !state.textWordWrap;
      wrapBtn.setAttribute("aria-pressed", String(state.textWordWrap));
      scroller.classList.toggle("is-wrapped", state.textWordWrap);
    });

    renderLines(false);
  }

  // --------------------------------------------------------------------------
  // Viewer 2: PNG Chunk Structure Viewer (Linked to Exact Binary Offsets)
  // --------------------------------------------------------------------------
  // --------------------------------------------------------------------------
  // Shared Graceful Format Error Renderer (Never Crashes on Wrong/Corrupt Bytes)
  // --------------------------------------------------------------------------
  function renderFormatErrorState(file, opts) {
    const {
      expectedFormat,
      reason,
      expectedMagic,
      foundHex,
      detectedMagicFormat,
      mountTarget = els.previewBody,
    } = opts;
    const fmtLabel = getFormatDisplayName(expectedFormat);
    const hasOverride = state.formatOverrides.has(file.id);

    const wrap = document.createElement("div");
    wrap.className = "format-error-state";
    wrap.setAttribute("role", "alert");

    const iconEl = document.createElement("div");
    iconEl.className = "format-error-icon";
    iconEl.innerHTML = ICONS.alertCircle;
    wrap.appendChild(iconEl);

    const titleEl = document.createElement("div");
    titleEl.className = "format-error-title";
    titleEl.textContent = t("error.formatMismatchTitle", { format: fmtLabel });
    wrap.appendChild(titleEl);

    const reasonEl = document.createElement("div");
    reasonEl.className = "format-error-reason";
    reasonEl.textContent = reason;
    wrap.appendChild(reasonEl);

    const compare = document.createElement("div");
    compare.className = "format-error-compare";
    if (expectedMagic) {
      compare.innerHTML += `
        <div class="format-error-row">
          <span class="format-error-row-label">${escapeHtml(t("error.expectedMagic"))}</span>
          <span class="format-error-row-val">${escapeHtml(expectedMagic)}</span>
        </div>
      `;
    }
    compare.innerHTML += `
      <div class="format-error-row">
        <span class="format-error-row-label">${escapeHtml(t("error.actualBytes"))}</span>
        <span class="format-error-row-val">${escapeHtml(foundHex || detectMagicLabel(file.bytes))}</span>
      </div>
    `;
    if (detectedMagicFormat && detectedMagicFormat !== expectedFormat) {
      compare.innerHTML += `
        <div class="format-error-row">
          <span class="format-error-row-label">${escapeHtml(t("error.detectedHint"))}</span>
          <span class="format-error-row-val">${escapeHtml(getFormatDisplayName(detectedMagicFormat))}</span>
        </div>
      `;
    }
    wrap.appendChild(compare);

    const actions = document.createElement("div");
    actions.className = "format-error-actions";

    if (hasOverride) {
      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "btn btn-primary";
      restoreBtn.textContent = t("error.restoreAuto");
      restoreBtn.addEventListener("click", () => setFileFormatOverride(file.id, "auto"));
      actions.appendChild(restoreBtn);
    }

    if (detectedMagicFormat && detectedMagicFormat !== expectedFormat) {
      const switchBtn = document.createElement("button");
      switchBtn.type = "button";
      switchBtn.className = "btn btn-outline";
      switchBtn.textContent = t("error.switchDetected", { format: getFormatDisplayName(detectedMagicFormat) });
      switchBtn.addEventListener("click", () => setFileFormatOverride(file.id, detectedMagicFormat));
      actions.appendChild(switchBtn);
    }

    const hexBtn = document.createElement("button");
    hexBtn.type = "button";
    hexBtn.className = "btn btn-outline";
    hexBtn.innerHTML = `${ICONS.hex}<span>${escapeHtml(t("error.openInHex"))}</span>`;
    hexBtn.addEventListener("click", () => {
      const end = file.bytes && file.bytes.length > 0 ? Math.min(15, file.bytes.length - 1) : 0;
      jumpToHexRange(file, 0, end);
    });
    actions.appendChild(hexBtn);

    wrap.appendChild(actions);
    mountTarget.appendChild(wrap);
  }

  // --------------------------------------------------------------------------
  // Viewer 2: Universal Image Binary / DOM Structure Viewer (7 Image Formats)
  // --------------------------------------------------------------------------
  function renderImageStructureViewer(file, format) {
    const parsed = parseImageStructure(format, file.bytes, state.settings.language);
    if (!parsed || !parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: format,
        reason: parsed ? parsed.reason : t("error.decodeFailed", { format: getFormatDisplayName(format) }),
        expectedMagic: parsed ? parsed.expectedMagic : "",
        foundHex: parsed ? parsed.foundHex : "",
        detectedMagicFormat: parsed ? parsed.detectedMagicFormat : detectImageFormatByMagic(file.bytes),
      });
      return;
    }

    const totalLen = Math.max(1, file.bytes.length);
    const container = document.createElement("div");
    container.className = "chunks-view";

    // Proportional Visual Byte Map Bar
    const barMap = document.createElement("div");
    barMap.className = "chunk-bar-map";
    barMap.setAttribute("aria-label", `${getFormatDisplayName(format)} ${t(`viewer.struct.${format}`)}`);

    if (parsed.signature) {
      const sig = parsed.signature;
      const sigSeg = document.createElement("div");
      sigSeg.className = "chunk-bar-seg is-critical";
      sigSeg.style.flexGrow = String(Math.max(sig.length, totalLen * 0.03));
      sigSeg.title = sig.title;
      sigSeg.addEventListener("click", () => jumpToHexRange(file, sig.offset, sig.offset + sig.length - 1));
      barMap.appendChild(sigSeg);
    }

    parsed.items.forEach((item, idx) => {
      const seg = document.createElement("div");
      seg.className = `chunk-bar-seg${item.isCritical ? " is-critical" : ""}${state.expandedChunkIdx === idx ? " is-active" : ""}`;
      seg.style.flexGrow = String(Math.max(item.totalSize, totalLen * 0.04));
      seg.title = `${item.tag} (${item.totalSize} B)`;
      seg.addEventListener("click", () => {
        state.expandedChunkIdx = idx;
        renderPreview();
      });
      barMap.appendChild(seg);
    });
    container.appendChild(barMap);

    // Structure Item Cards
    const list = document.createElement("div");
    list.className = "chunk-list";

    if (parsed.signature) {
      const sig = parsed.signature;
      const sigCard = document.createElement("div");
      sigCard.className = "chunk-card";
      const sigEnd = sig.offset + sig.length - 1;
      sigCard.innerHTML = `
        <button type="button" class="chunk-card-header" aria-label="${escapeHtml(sig.title)}">
          <span class="chunk-header-left">
            <span class="chunk-type-tag is-critical">${escapeHtml(sig.tag)}</span>
            <span class="chunk-summary" style="font-family:var(--font-mono)">${escapeHtml(sig.hex)}</span>
          </span>
          <span class="chunk-header-right">
            <span>${formatHexOffset(sig.offset)}–${formatHexOffset(sigEnd)}</span>
            <span>${sig.length} B</span>
          </span>
        </button>
      `;
      sigCard.querySelector("button").addEventListener("click", () => jumpToHexRange(file, sig.offset, sigEnd));
      list.appendChild(sigCard);
    }

    parsed.items.forEach((item, idx) => {
      const isExpanded = state.expandedChunkIdx === idx;
      const card = document.createElement("div");
      card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;

      const endOffset = Math.max(item.offset, item.offset + item.totalSize - 1);
      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "chunk-card-header";
      headerBtn.setAttribute("aria-expanded", String(isExpanded));
      headerBtn.innerHTML = `
        <span class="chunk-header-left">
          <span class="chunk-type-tag${item.isCritical ? " is-critical" : ""}">${escapeHtml(item.tag)}</span>
          <span class="chunk-summary">${escapeHtml(item.summary)}</span>
        </span>
        <span class="chunk-header-right">
          <span>${formatHexOffset(item.offset)}–${formatHexOffset(endOffset)}</span>
          <span>${item.totalSize} B</span>
        </span>
      `;
      headerBtn.addEventListener("click", () => {
        state.expandedChunkIdx = isExpanded ? -1 : idx;
        renderPreview();
      });
      card.appendChild(headerBtn);

      if (isExpanded) {
        const body = document.createElement("div");
        body.className = "chunk-card-body";

        if (item.fields && item.fields.length > 0) {
          const fieldsGrid = document.createElement("div");
          fieldsGrid.className = "chunk-fields";
          for (const f of item.fields) {
            const fEl = document.createElement("div");
            fEl.className = "chunk-field";
            fEl.innerHTML = `<span class="chunk-field-label">${escapeHtml(f.label)}</span><span class="chunk-field-val">${escapeHtml(f.value)}</span>`;
            fieldsGrid.appendChild(fEl);
          }
          body.appendChild(fieldsGrid);
        }

        // Color swatches (e.g., GIF Global Color Table)
        if (Array.isArray(item.swatches) && item.swatches.length > 0) {
          const swWrap = document.createElement("div");
          swWrap.className = "chunk-swatches";
          item.swatches.forEach(([r, g, b], si) => {
            const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0").toUpperCase()).join("")}`;
            const chip = document.createElement("span");
            chip.className = "chunk-swatch-chip";
            chip.innerHTML = `<span class="chunk-swatch-dot" style="background:${hex}"></span><span>#${si} ${hex}</span>`;
            swWrap.appendChild(chip);
          });
          body.appendChild(swWrap);
        }

        if (Array.isArray(item.rawParts) && item.rawParts.length > 0) {
          const rawStrip = document.createElement("div");
          rawStrip.className = "chunk-raw-strip";
          rawStrip.innerHTML = item.rawParts
            .map((p) => `<span class="chunk-raw-part-${p.cls}" title="${escapeHtml(p.title)}">${escapeHtml(p.hex)}</span>`)
            .join(" ");
          body.appendChild(rawStrip);
        }

        const actions = document.createElement("div");
        actions.className = "chunk-card-actions";

        // Shortcut for ICO entries to preview that exact size in Image tab
        if (format === "ico" && (item.tag.startsWith("DIR #") || item.tag.startsWith("IMG #"))) {
          const entryNum = parseInt(item.tag.split("#")[1], 10) - 1;
          if (!Number.isNaN(entryNum) && entryNum >= 0) {
            const viewBtn = document.createElement("button");
            viewBtn.type = "button";
            viewBtn.className = "btn btn-outline";
            viewBtn.innerHTML = `${ICONS.image}<span>${escapeHtml(t("image.icoViewInImage"))}</span>`;
            viewBtn.addEventListener("click", () => {
              state.icoSelectedEntryIdx = entryNum;
              state.activeViewerTab = "image";
              renderPreview();
            });
            actions.appendChild(viewBtn);
          }
        }

        const jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.className = "btn btn-outline";
        jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("png.locateInHex"))}</span>`;
        jumpBtn.addEventListener("click", () => jumpToHexRange(file, item.offset, endOffset));
        actions.appendChild(jumpBtn);
        body.appendChild(actions);

        card.appendChild(body);
      }

      list.appendChild(card);
    });

    container.appendChild(list);
    els.previewBody.appendChild(container);
  }

  // --------------------------------------------------------------------------
  // Viewer 3: Universal Image Canvas (Zoom, Backdrop, ICO Multi-Size, GIF Info)
  // --------------------------------------------------------------------------
  const IMAGE_ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 16];

  function renderImageViewer(file, format) {
    const parsed = parseImageStructure(format, file.bytes, state.settings.language);
    if (!parsed || !parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: format,
        reason: parsed ? parsed.reason : t("error.decodeFailed", { format: getFormatDisplayName(format) }),
        expectedMagic: parsed ? parsed.expectedMagic : "",
        foundHex: parsed ? parsed.foundHex : "",
        detectedMagicFormat: parsed ? parsed.detectedMagicFormat : detectImageFormatByMagic(file.bytes),
      });
      return;
    }

    const root = document.createElement("div");
    root.className = "image-viewer-root";

    // Determine rendered payload (supports ICO individual entry selection!)
    const icoEntries = parsed.summaryMeta && parsed.summaryMeta.icoEntries;
    let activeIcoEntry = null;
    let blobCacheKey = `${file.id}:${format}`;
    let renderBytes = file.bytes;
    let renderMime = parsed.mime || "application/octet-stream";

    if (format === "ico" && Array.isArray(icoEntries) && icoEntries.length > 0) {
      state.icoSelectedEntryIdx = Math.max(0, Math.min(state.icoSelectedEntryIdx, icoEntries.length - 1));
      activeIcoEntry = icoEntries[state.icoSelectedEntryIdx];
      const extracted = extractSingleIcoEntryBytes(file.bytes, activeIcoEntry);
      renderBytes = extracted.bytes;
      renderMime = extracted.mime;
      blobCacheKey = `${file.id}:ico:${state.icoSelectedEntryIdx}`;
    }

    const url = getCachedBlobUrl(blobCacheKey, renderBytes, renderMime);

    // Top compact toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "image-toolbar";
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", t("image.toolbarAria"));

    const leftGroup = document.createElement("div");
    leftGroup.className = "image-toolbar-group";

    const modeSeg = document.createElement("div");
    modeSeg.className = "seg-control";
    modeSeg.setAttribute("role", "group");

    const fitBtn = document.createElement("button");
    fitBtn.type = "button";
    fitBtn.className = "seg-btn";
    fitBtn.textContent = t("image.fit");
    fitBtn.title = t("image.fitAria");
    fitBtn.setAttribute("aria-label", t("image.fitAria"));
    fitBtn.setAttribute("aria-pressed", String(state.imageZoomMode === "fit"));

    const actualBtn = document.createElement("button");
    actualBtn.type = "button";
    actualBtn.className = "seg-btn";
    actualBtn.textContent = "1:1";
    actualBtn.title = t("image.actualAria");
    actualBtn.setAttribute("aria-label", t("image.actualAria"));
    actualBtn.setAttribute("aria-pressed", String(state.imageZoomMode === "manual" && Math.abs(state.imageManualZoom - 1) < 0.001));

    modeSeg.appendChild(fitBtn);
    modeSeg.appendChild(actualBtn);

    const zoomStepper = document.createElement("div");
    zoomStepper.className = "zoom-stepper";

    const zoomOutBtn = document.createElement("button");
    zoomOutBtn.type = "button";
    zoomOutBtn.className = "zoom-step-btn";
    zoomOutBtn.innerHTML = ICONS.zoomOut;
    zoomOutBtn.title = t("image.zoomOutAria");
    zoomOutBtn.setAttribute("aria-label", t("image.zoomOutAria"));

    const zoomReadout = document.createElement("span");
    zoomReadout.className = "zoom-readout";
    zoomReadout.textContent = "—";

    const zoomInBtn = document.createElement("button");
    zoomInBtn.type = "button";
    zoomInBtn.className = "zoom-step-btn";
    zoomInBtn.innerHTML = ICONS.zoomIn;
    zoomInBtn.title = t("image.zoomInAria");
    zoomInBtn.setAttribute("aria-label", t("image.zoomInAria"));

    zoomStepper.appendChild(zoomOutBtn);
    zoomStepper.appendChild(zoomReadout);
    zoomStepper.appendChild(zoomInBtn);

    leftGroup.appendChild(modeSeg);
    leftGroup.appendChild(zoomStepper);

    // ICO Multi-Size Switcher right in toolbar
    if (format === "ico" && Array.isArray(icoEntries) && icoEntries.length > 1) {
      const icoSeg = document.createElement("div");
      icoSeg.className = "seg-control";
      icoSeg.setAttribute("role", "group");
      icoSeg.setAttribute("aria-label", t("image.icoSizesAria"));
      icoEntries.forEach((entry, ei) => {
        const eb = document.createElement("button");
        eb.type = "button";
        eb.className = "seg-btn";
        eb.textContent = `${entry.width}×${entry.height} (${entry.encoding === "PNG" ? "PNG" : "DIB"})`;
        eb.setAttribute("aria-pressed", String(state.icoSelectedEntryIdx === ei));
        eb.addEventListener("click", () => {
          if (state.icoSelectedEntryIdx === ei) return;
          state.icoSelectedEntryIdx = ei;
          renderPreview();
        });
        icoSeg.appendChild(eb);
      });
      leftGroup.appendChild(icoSeg);
    }

    const rightGroup = document.createElement("div");
    rightGroup.className = "image-toolbar-group";

    const bgSeg = document.createElement("div");
    bgSeg.className = "seg-control";
    bgSeg.setAttribute("role", "group");

    const bgDefs = [
      { id: "checker", cls: "bg-swatch-checker", aria: t("image.bgCheckerAria") },
      { id: "light", cls: "bg-swatch-light", aria: t("image.bgLightAria") },
      { id: "dark", cls: "bg-swatch-dark", aria: t("image.bgDarkAria") },
    ];
    const bgButtons = bgDefs.map((bg) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn bg-swatch-btn";
      btn.title = bg.aria;
      btn.setAttribute("aria-label", bg.aria);
      btn.setAttribute("aria-pressed", String(state.imageBackdrop === bg.id));
      btn.innerHTML = `<span class="bg-swatch ${bg.cls}" aria-hidden="true"></span>`;
      btn.addEventListener("click", () => {
        state.imageBackdrop = bg.id;
        canvasFrame.dataset.backdrop = bg.id;
        bgButtons.forEach((b, bi) => b.setAttribute("aria-pressed", String(bgDefs[bi].id === bg.id)));
      });
      bgSeg.appendChild(btn);
      return btn;
    });

    rightGroup.appendChild(bgSeg);
    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    root.appendChild(toolbar);

    // Main stage
    const stage = document.createElement("div");
    stage.className = "image-preview-wrap";
    stage.tabIndex = 0;

    const stageInner = document.createElement("div");
    stageInner.className = "image-stage-inner";

    const canvasFrame = document.createElement("div");
    canvasFrame.className = "image-canvas-frame";
    canvasFrame.dataset.backdrop = state.imageBackdrop;

    const imgEl = document.createElement("img");
    imgEl.alt = file.name;
    imgEl.src = url;
    canvasFrame.appendChild(imgEl);
    stageInner.appendChild(canvasFrame);
    stage.appendChild(stageInner);
    root.appendChild(stage);

    // Bottom status bar
    const statusbar = document.createElement("div");
    statusbar.className = "image-statusbar";

    const metaGroup = document.createElement("div");
    metaGroup.className = "footer-group";

    if (activeIcoEntry) {
      const entryBadge = document.createElement("span");
      entryBadge.className = "badge badge-mono";
      entryBadge.textContent = `${activeIcoEntry.width} × ${activeIcoEntry.height} · ${activeIcoEntry.bpp}-bit ${activeIcoEntry.encoding}`;
      metaGroup.appendChild(entryBadge);

      const entrySizeBadge = document.createElement("span");
      entrySizeBadge.className = "badge badge-mono badge-outline";
      entrySizeBadge.textContent = formatBytes(activeIcoEntry.payloadSize);
      metaGroup.appendChild(entrySizeBadge);
    } else if (parsed.summaryMeta && parsed.summaryMeta.badges) {
      parsed.summaryMeta.badges.forEach((b, bi) => {
        const badge = document.createElement("span");
        badge.className = `badge badge-mono${bi > 0 ? " badge-outline" : ""}`;
        badge.textContent = b;
        metaGroup.appendChild(badge);
      });
    }

    if (parsed.summaryMeta && parsed.summaryMeta.countLabel) {
      const cntBadge = document.createElement("span");
      cntBadge.className = "badge badge-mono badge-outline";
      cntBadge.textContent = parsed.summaryMeta.countLabel;
      metaGroup.appendChild(cntBadge);
    }

    const statusActions = document.createElement("div");
    statusActions.className = "status-actions";

    const structBtn = document.createElement("button");
    structBtn.type = "button";
    structBtn.className = "btn btn-outline";
    structBtn.innerHTML = `${ICONS.layers}<span>${escapeHtml(t(`viewer.struct.${format}`))}</span>`;
    structBtn.addEventListener("click", () => {
      state.activeViewerTab = "structure";
      renderPreview();
    });

    const hexBtn = document.createElement("button");
    hexBtn.type = "button";
    hexBtn.className = "btn btn-outline";
    hexBtn.innerHTML = `${ICONS.hex}<span>Hex</span>`;
    hexBtn.addEventListener("click", () => {
      if (activeIcoEntry) {
        jumpToHexRange(file, activeIcoEntry.payloadOffset, activeIcoEntry.payloadOffset + activeIcoEntry.payloadSize - 1);
      } else {
        const end = parsed.signature ? parsed.signature.length - 1 : Math.min(15, Math.max(0, file.bytes.length - 1));
        jumpToHexRange(file, 0, end);
      }
    });

    statusActions.appendChild(structBtn);
    statusActions.appendChild(hexBtn);
    statusbar.appendChild(metaGroup);
    statusbar.appendChild(statusActions);
    root.appendChild(statusbar);

    els.previewBody.appendChild(root);

    // Dynamic zoom layout logic
    let natW = (activeIcoEntry && activeIcoEntry.width) || (parsed.summaryMeta && parsed.summaryMeta.width) || 0;
    let natH = (activeIcoEntry && activeIcoEntry.height) || (parsed.summaryMeta && parsed.summaryMeta.height) || 0;
    let effectiveZoom = 1;

    function computeFitScale() {
      if (natW <= 0 || natH <= 0) return 1;
      const availW = Math.max(120, (stage.clientWidth || 420) - 76);
      const availH = Math.max(120, (stage.clientHeight || 320) - 76);
      const fitScale = Math.min(availW / natW, availH / natH);
      const maxDim = Math.max(natW, natH);
      if (format !== "svg" && maxDim < 128) {
        const targetCap = Math.min(240, availW, availH);
        const intScale = Math.floor(targetCap / maxDim);
        return Math.max(1, Math.min(intScale, 12, fitScale));
      }
      if (format === "svg") {
        return Math.min(1.5, fitScale);
      }
      return Math.min(1, fitScale);
    }

    function applyZoom() {
      if (natW <= 0 || natH <= 0) return;
      effectiveZoom = state.imageZoomMode === "fit" ? computeFitScale() : state.imageManualZoom;
      const dispW = Math.max(1, Math.round(natW * effectiveZoom));
      const dispH = Math.max(1, Math.round(natH * effectiveZoom));
      imgEl.style.width = `${dispW}px`;
      imgEl.style.height = `${dispH}px`;

      const shouldPixelate =
        format !== "svg" && (effectiveZoom >= 2 || (natW <= 64 && natH <= 64 && effectiveZoom >= 1));
      imgEl.classList.toggle("is-pixelated", shouldPixelate);

      zoomReadout.textContent = `${Math.max(1, Math.round(effectiveZoom * 100))}%`;
      fitBtn.setAttribute("aria-pressed", String(state.imageZoomMode === "fit"));
      actualBtn.setAttribute("aria-pressed", String(state.imageZoomMode === "manual" && Math.abs(state.imageManualZoom - 1) < 0.001));
      zoomOutBtn.disabled = effectiveZoom <= IMAGE_ZOOM_STEPS[0] + 0.001;
      zoomInBtn.disabled = effectiveZoom >= IMAGE_ZOOM_STEPS[IMAGE_ZOOM_STEPS.length - 1] - 0.001;
    }

    function stepZoom(dir) {
      let next = effectiveZoom;
      if (dir > 0) {
        next = IMAGE_ZOOM_STEPS.find((s) => s > effectiveZoom + 0.01) || IMAGE_ZOOM_STEPS[IMAGE_ZOOM_STEPS.length - 1];
      } else {
        for (let i = IMAGE_ZOOM_STEPS.length - 1; i >= 0; i--) {
          if (IMAGE_ZOOM_STEPS[i] < effectiveZoom - 0.01) {
            next = IMAGE_ZOOM_STEPS[i];
            break;
          }
        }
        if (next === effectiveZoom) next = IMAGE_ZOOM_STEPS[0];
      }
      state.imageZoomMode = "manual";
      state.imageManualZoom = next;
      applyZoom();
    }

    fitBtn.addEventListener("click", () => {
      state.imageZoomMode = "fit";
      applyZoom();
    });
    actualBtn.addEventListener("click", () => {
      state.imageZoomMode = "manual";
      state.imageManualZoom = 1;
      applyZoom();
    });
    zoomOutBtn.addEventListener("click", () => stepZoom(-1));
    zoomInBtn.addEventListener("click", () => stepZoom(1));
    imgEl.addEventListener("dblclick", () => {
      if (state.imageZoomMode === "fit") {
        state.imageZoomMode = "manual";
        state.imageManualZoom = 1;
      } else {
        state.imageZoomMode = "fit";
      }
      applyZoom();
    });
    stage.addEventListener("wheel", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      stepZoom(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    stage.addEventListener("keydown", (e) => {
      if (e.key === "+" || e.key === "=") { e.preventDefault(); stepZoom(1); }
      else if (e.key === "-") { e.preventDefault(); stepZoom(-1); }
      else if (e.key === "0") { e.preventDefault(); state.imageZoomMode = "fit"; applyZoom(); }
      else if (e.key === "1") { e.preventDefault(); state.imageZoomMode = "manual"; state.imageManualZoom = 1; applyZoom(); }
    });

    imgEl.addEventListener("load", () => {
      if (imgEl.naturalWidth > 0) natW = imgEl.naturalWidth;
      if (imgEl.naturalHeight > 0) natH = imgEl.naturalHeight;
      applyZoom();
    });
    imgEl.addEventListener("error", () => {
      stage.innerHTML = "";
      renderFormatErrorState(file, {
        expectedFormat: format,
        reason: t("error.decodeFailed", { format: getFormatDisplayName(format) }),
        expectedMagic: getFormatDisplayName(format),
        foundHex: detectMagicLabel(file.bytes),
        detectedMagicFormat: detectImageFormatByMagic(file.bytes),
        mountTarget: stage,
      });
    });

    if (natW > 0 && natH > 0) {
      requestAnimationFrame(applyZoom);
    }
  }

  // --------------------------------------------------------------------------
  // Viewer 4: PPTX Suite (Slides + Notes, Outline, Assets & Theme, ZIP Package)
  // --------------------------------------------------------------------------
  function copyPlainText(text, successMsg) {
    const finish = () => showToast(successMsg || t("text.copied"));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(finish).catch(() => showToast(t("text.copyFailed")));
    } else {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        finish();
      } catch {
        showToast(t("text.copyFailed"));
      }
    }
  }

  function getCachedBlobUrl(cacheKey, bytes, mimeType) {
    let url = state.imageUrlCache.get(cacheKey);
    if (!url) {
      url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
      state.imageUrlCache.set(cacheKey, url);
    }
    return url;
  }

  function formatXmlPretty(xml) {
    const cleaned = xml.replace(/>\s*</g, "><").trim();
    const parts = cleaned.replace(/(>)(<)(\/?)/g, "$1\n$2$3").split("\n");
    let indent = 0;
    const out = [];
    for (const raw of parts) {
      const line = raw.trim();
      if (!line) continue;
      const isClose = /^<\/[^>]+>$/.test(line);
      const isSelfClose = /\/>$/.test(line) || /^<\?/.test(line);
      const isInlinePair = /^<[^/!?][^>]*>.*<\/[^>]+>$/.test(line);
      if (isClose) indent = Math.max(0, indent - 1);
      out.push("  ".repeat(indent) + line);
      if (!isClose && !isSelfClose && !isInlinePair && /^<[^!?]/.test(line)) {
        indent++;
      }
    }
    return out.join("\n");
  }

  function renderPptxSlidesViewer(file) {
    const slides = file.slides || [];
    if (!slides.length) {
      renderFormatErrorState(file, {
        expectedFormat: "pptx",
        reason: t("error.pptxInvalid"),
        expectedMagic: "50 4B 03 04 (ZIP / OOXML PPTX)",
        foundHex: detectMagicLabel(file.bytes),
        detectedMagicFormat: detectImageFormatByMagic(file.bytes),
      });
      return;
    }

    state.activeSlideIndex = Math.max(0, Math.min(state.activeSlideIndex, slides.length - 1));
    const slide = slides[state.activeSlideIndex];

    const layout = document.createElement("div");
    layout.className = "pptx-layout";

    // Left Thumbnail Strip
    const thumbs = document.createElement("div");
    thumbs.className = "pptx-thumbs";
    thumbs.setAttribute("aria-label", t("pptx.thumbsAria"));

    slides.forEach((s, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slide-thumb";
      if (idx === state.activeSlideIndex) btn.setAttribute("aria-current", "page");
      btn.innerHTML = `
        <div class="slide-thumb-preview">
          <div class="slide-thumb-title">${escapeHtml(s.title)}</div>
          <div class="slide-thumb-bars">
            <div class="slide-thumb-bar" style="width:76%"></div>
            <div class="slide-thumb-bar" style="width:52%"></div>
          </div>
        </div>
        <div class="slide-thumb-meta">
          <span>#${String(idx + 1).padStart(2, "0")}</span>
          <span>slide${idx + 1}.xml</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        state.activeSlideIndex = idx;
        renderPreview();
      });
      thumbs.appendChild(btn);
    });
    layout.appendChild(thumbs);

    // Main Slide Stage + Speaker Notes + Controls
    const stageWrap = document.createElement("div");
    stageWrap.className = "pptx-stage-wrap";

    const stage = document.createElement("div");
    stage.className = "pptx-stage";

    let bodyHtml = "";
    if (slide.layout === "cover") {
      bodyHtml = `<div class="slide-subtitle">${escapeHtml(slide.subtitle || "")}</div>`;
    } else if (slide.layout === "flow") {
      bodyHtml = `
        <div class="slide-flow">
          ${(slide.nodes || [])
            .map((n, i) => `<div class="slide-flow-node">${escapeHtml(n)}</div>${i < slide.nodes.length - 1 ? `<span class="slide-flow-arrow">→</span>` : ""}`)
            .join("")}
        </div>
      `;
    } else if (slide.layout === "metrics") {
      bodyHtml = `
        <div class="slide-grid">
          ${(slide.metrics || [])
            .map((m) => `<div class="slide-box"><div class="slide-box-num">${escapeHtml(m.num)}</div><div class="slide-box-label">${escapeHtml(m.label)}</div></div>`)
            .join("")}
        </div>
      `;
    } else if (slide.layout === "bullets") {
      bodyHtml = `
        <ul class="slide-bullets">
          ${(slide.bullets || []).map((b) => `<li>${escapeHtml(b)}</li>`).join("")}
        </ul>
      `;
    }

    const canvas = document.createElement("article");
    canvas.className = "slide-canvas";
    canvas.innerHTML = `
      <div>
        <div class="slide-kicker">${escapeHtml(slide.kicker)}</div>
        <div class="slide-title">${escapeHtml(slide.title)}</div>
        ${bodyHtml}
      </div>
      <div class="slide-footer">
        <span>${escapeHtml(slide.meta)}</span>
        <span>${slide.index} / ${slides.length}</span>
      </div>
    `;
    stage.appendChild(canvas);
    stageWrap.appendChild(stage);

    // Collapsible Speaker Notes Drawer
    if (state.pptxShowNotes) {
      const notesPanel = document.createElement("div");
      notesPanel.className = "pptx-notes-drawer";
      notesPanel.innerHTML = `
        <span class="pptx-notes-tag">${ICONS.notes}<span>${escapeHtml(t("pptx.notesLabel"))}</span></span>
        <span class="pptx-notes-text">${escapeHtml(slide.notes || t("pptx.notesEmpty"))}</span>
      `;
      stageWrap.appendChild(notesPanel);
    }

    // Bottom Navigation, Notes Toggle & Package/Hex Linkage Bar
    const controls = document.createElement("div");
    controls.className = "pptx-controls";

    const navGroup = document.createElement("div");
    navGroup.className = "hex-toolbar-group";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-icon-sm btn-outline";
    prevBtn.setAttribute("aria-label", t("pptx.prevSlide"));
    prevBtn.disabled = state.activeSlideIndex <= 0;
    prevBtn.innerHTML = ICONS.chevronLeft;
    prevBtn.addEventListener("click", () => {
      state.activeSlideIndex--;
      renderPreview();
    });

    const pageIndicator = document.createElement("span");
    pageIndicator.className = "badge badge-mono badge-outline";
    pageIndicator.textContent = `${state.activeSlideIndex + 1} / ${slides.length}`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-icon-sm btn-outline";
    nextBtn.setAttribute("aria-label", t("pptx.nextSlide"));
    nextBtn.disabled = state.activeSlideIndex >= slides.length - 1;
    nextBtn.innerHTML = ICONS.chevronRightLg;
    nextBtn.addEventListener("click", () => {
      state.activeSlideIndex++;
      renderPreview();
    });

    const notesBtn = document.createElement("button");
    notesBtn.type = "button";
    notesBtn.className = "btn btn-outline text-toolbar-btn";
    notesBtn.setAttribute("aria-pressed", String(state.pptxShowNotes));
    notesBtn.innerHTML = `${ICONS.notes}<span>${escapeHtml(t("pptx.notesToggle"))}</span>`;
    notesBtn.addEventListener("click", () => {
      state.pptxShowNotes = !state.pptxShowNotes;
      renderPreview();
    });

    navGroup.appendChild(prevBtn);
    navGroup.appendChild(pageIndicator);
    navGroup.appendChild(nextBtn);
    navGroup.appendChild(notesBtn);

    const xmlGroup = document.createElement("div");
    xmlGroup.className = "hex-toolbar-group";

    const inspectXmlBtn = document.createElement("button");
    inspectXmlBtn.type = "button";
    inspectXmlBtn.className = "btn btn-outline text-toolbar-btn";
    inspectXmlBtn.innerHTML = `${ICONS.packageBox}<span>${escapeHtml(t("pptx.inspectXml"))}</span>`;
    inspectXmlBtn.addEventListener("click", () => {
      state.pptxSelectedEntry = slide.xmlPath;
      state.pptxPackageFilter = "all";
      state.activeViewerTab = "pptx-package";
      renderPreview();
    });

    const hexJumpBtn = document.createElement("button");
    hexJumpBtn.type = "button";
    hexJumpBtn.className = "btn btn-outline text-toolbar-btn";
    hexJumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("pptx.locateZipBytes"))}</span>`;
    hexJumpBtn.addEventListener("click", () => {
      const start = typeof slide.offset === "number" ? slide.offset : 0;
      jumpToHexRange(file, start, Math.min(file.bytes.length - 1, start + 29));
    });

    xmlGroup.appendChild(inspectXmlBtn);
    xmlGroup.appendChild(hexJumpBtn);

    controls.appendChild(navGroup);
    controls.appendChild(xmlGroup);
    stageWrap.appendChild(controls);

    layout.appendChild(stageWrap);
    els.previewBody.appendChild(layout);
  }

  // --------------------------------------------------------------------------
  // Viewer 4b: PPTX Outline & Speaker Notes Extractor (Searchable + Copy MD)
  // --------------------------------------------------------------------------
  function getSlidePlainBullets(slide) {
    const items = [];
    if (slide.subtitle) items.push(slide.subtitle);
    if (Array.isArray(slide.nodes)) items.push(slide.nodes.join(" → "));
    if (Array.isArray(slide.metrics)) {
      for (const m of slide.metrics) items.push(`${m.num} — ${m.label}`);
    }
    if (Array.isArray(slide.bullets)) {
      for (const b of slide.bullets) items.push(b);
    }
    return items;
  }

  function buildPptxMarkdown(file) {
    const slides = file.slides || [];
    const lines = [`# ${file.name}`, ""];
    for (const s of slides) {
      lines.push(`## ${String(s.index).padStart(2, "0")}. ${s.title}`);
      for (const item of getSlidePlainBullets(s)) {
        lines.push(`- ${item}`);
      }
      if (s.notes) {
        lines.push(`> ${s.notes}`);
      }
      lines.push("");
    }
    return lines.join("\n");
  }

  function renderPptxOutlineViewer(file) {
    const slides = file.slides || [];
    if (!slides.length) {
      renderFormatErrorState(file, {
        expectedFormat: "pptx",
        reason: t("error.pptxInvalid"),
        expectedMagic: "50 4B 03 04 (ZIP / OOXML PPTX)",
        foundHex: detectMagicLabel(file.bytes),
        detectedMagicFormat: detectImageFormatByMagic(file.bytes),
      });
      return;
    }

    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar text-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group";

    const searchWrap = document.createElement("div");
    searchWrap.className = "text-find-wrap";
    searchWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;

    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "input pptx-outline-search";
    searchInput.placeholder = t("pptx.outlineSearchPlaceholder");
    searchInput.value = state.pptxOutlineQuery;
    searchInput.setAttribute("aria-label", t("pptx.outlineSearchAria"));
    searchInput.autocomplete = "off";
    searchWrap.appendChild(searchInput);
    leftGroup.appendChild(searchWrap);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const copyMdBtn = document.createElement("button");
    copyMdBtn.type = "button";
    copyMdBtn.className = "btn btn-outline text-toolbar-btn";
    copyMdBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(t("pptx.copyMarkdown"))}</span>`;
    copyMdBtn.addEventListener("click", () => {
      copyPlainText(buildPptxMarkdown(file), t("pptx.markdownCopied"));
    });
    rightGroup.appendChild(copyMdBtn);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    els.previewBody.appendChild(toolbar);

    const listWrap = document.createElement("div");
    listWrap.className = "pptx-outline-list";
    els.previewBody.appendChild(listWrap);

    function renderCards() {
      listWrap.innerHTML = "";
      const q = state.pptxOutlineQuery.trim().toLowerCase();
      let shown = 0;

      slides.forEach((s, idx) => {
        const points = getSlidePlainBullets(s);
        const haystack = [s.title, ...points, s.notes || ""].join("\n").toLowerCase();
        if (q && !haystack.includes(q)) return;
        shown++;

        const card = document.createElement("article");
        card.className = "pptx-outline-card";

        const header = document.createElement("div");
        header.className = "pptx-outline-card-head";
        header.innerHTML = `
          <div class="pptx-outline-title-wrap">
            <span class="badge badge-mono">#${String(s.index).padStart(2, "0")}</span>
            <span class="pptx-outline-title">${escapeHtml(s.title)}</span>
          </div>
          <button type="button" class="btn btn-outline text-toolbar-btn">${escapeHtml(t("pptx.openSlide"))}</button>
        `;
        header.querySelector("button").addEventListener("click", () => {
          state.activeSlideIndex = idx;
          state.activeViewerTab = "slides";
          renderPreview();
        });
        card.appendChild(header);

        if (points.length > 0) {
          const ul = document.createElement("ul");
          ul.className = "pptx-outline-points";
          for (const p of points) {
            const li = document.createElement("li");
            li.textContent = p;
            ul.appendChild(li);
          }
          card.appendChild(ul);
        }

        if (s.notes) {
          const noteEl = document.createElement("div");
          noteEl.className = "pptx-outline-note";
          noteEl.innerHTML = `${ICONS.notes}<span>${escapeHtml(s.notes)}</span>`;
          card.appendChild(noteEl);
        }

        listWrap.appendChild(card);
      });

      if (shown === 0) {
        listWrap.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("pptx.outlineNoMatch"))}</span></div>`;
      }
    }

    searchInput.addEventListener("input", () => {
      state.pptxOutlineQuery = searchInput.value;
      renderCards();
    });

    renderCards();
  }

  // --------------------------------------------------------------------------
  // Viewer 4c: PPTX Metadata, Theme Palette, Embedded Media & External Links
  // --------------------------------------------------------------------------
  function renderPptxAssetsViewer(file) {
    const meta = parsePptxMetadata(file.bytes);
    if (!meta) {
      renderFormatErrorState(file, {
        expectedFormat: "pptx",
        reason: t("error.pptxInvalid"),
        expectedMagic: "50 4B 03 04 (ZIP / OOXML PPTX)",
        foundHex: detectMagicLabel(file.bytes),
        detectedMagicFormat: detectImageFormatByMagic(file.bytes),
      });
      return;
    }

    const slides = file.slides || [];
    const wrap = document.createElement("div");
    wrap.className = "pptx-assets-view";

    // 1. Compact Document Properties Grid
    const propsCard = document.createElement("div");
    propsCard.className = "pptx-panel-card";
    const propItems = [
      { label: t("pptx.metaAuthor"), value: meta.creator || "—" },
      { label: t("pptx.metaModifier"), value: meta.lastModifiedBy ? `${meta.lastModifiedBy} (r${meta.revision || 1})` : "—" },
      { label: t("pptx.metaFormat"), value: meta.format || "16:9" },
      { label: t("pptx.metaStats"), value: `${meta.slideCount || slides.length} / ${meta.words || "—"}` },
      { label: t("pptx.metaApp"), value: meta.application || "—" },
      { label: t("pptx.metaModifiedAt"), value: meta.modified || file.modified || "—" },
    ];
    propsCard.innerHTML = `
      <div class="chunk-fields">
        ${propItems
          .map(
            (p) =>
              `<div class="chunk-field"><span class="chunk-field-label">${escapeHtml(p.label)}</span><span class="chunk-field-val">${escapeHtml(p.value)}</span></div>`
          )
          .join("")}
      </div>
    `;
    wrap.appendChild(propsCard);

    // 2. Theme Color Palette & Typography (parsed from ppt/theme/theme1.xml)
    if (meta.theme && (meta.theme.colors.length > 0 || meta.theme.majorFont)) {
      const themeCard = document.createElement("div");
      themeCard.className = "pptx-panel-card";

      const themeTop = document.createElement("div");
      themeTop.className = "pptx-panel-row";
      themeTop.innerHTML = `
        <span class="pptx-panel-tag">${ICONS.palette}<span>${escapeHtml(t("pptx.themeColors"))} · ${escapeHtml(meta.theme.name || "Theme")}</span></span>
        <span class="footer-group">
          ${meta.theme.majorFont ? `<span class="badge badge-mono">${escapeHtml(meta.theme.majorFont)}</span>` : ""}
          ${meta.theme.minorFont ? `<span class="badge badge-mono badge-outline">${escapeHtml(meta.theme.minorFont)}</span>` : ""}
        </span>
      `;
      themeCard.appendChild(themeTop);

      const swatchRow = document.createElement("div");
      swatchRow.className = "pptx-theme-swatches";
      for (const c of meta.theme.colors) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pptx-color-chip";
        btn.title = `${c.role}: ${c.hex}`;
        btn.innerHTML = `
          <span class="pptx-color-dot" style="background:${c.hex}"></span>
          <span class="pptx-color-role">${escapeHtml(c.role)}</span>
          <span class="pptx-color-hex">${escapeHtml(c.hex)}</span>
        `;
        btn.addEventListener("click", () => {
          copyPlainText(c.hex, t("pptx.zipCopyColor", { hex: c.hex }));
        });
        swatchRow.appendChild(btn);
      }
      themeCard.appendChild(swatchRow);
      wrap.appendChild(themeCard);
    }

    // 3. Embedded Media Assets Gallery (extracted directly from ZIP ppt/media/*)
    const mediaCard = document.createElement("div");
    mediaCard.className = "pptx-panel-card";
    const mediaBytesTotal = meta.mediaEntries.reduce((sum, e) => sum + e.compressedSize, 0);
    const mediaPct = meta.totalBytes > 0 ? Math.round((mediaBytesTotal / meta.totalBytes) * 100) : 0;

    const mediaHead = document.createElement("div");
    mediaHead.className = "pptx-panel-row";
    mediaHead.innerHTML = `
      <span class="pptx-panel-tag">${ICONS.image}<span>${escapeHtml(t("pptx.mediaAssets"))}</span></span>
      <span class="badge badge-mono badge-outline">${meta.mediaEntries.length} · ${formatBytes(mediaBytesTotal)} (${mediaPct}%)</span>
    `;
    mediaCard.appendChild(mediaHead);

    if (meta.mediaEntries.length === 0) {
      const empty = document.createElement("div");
      empty.className = "qa-empty";
      empty.textContent = t("pptx.mediaEmpty");
      mediaCard.appendChild(empty);
    } else {
      const mediaGrid = document.createElement("div");
      mediaGrid.className = "pptx-media-grid";
      for (const entry of meta.mediaEntries) {
        const isPng = entry.name.toLowerCase().endsWith(".png");
        const parsedPng = isPng ? parsePngChunks(entry.payload, state.settings.language) : null;
        const ihdr = parsedPng && parsedPng.chunks.find((c) => c.type === "IHDR");
        const imgUrl = isPng ? getCachedBlobUrl(`${file.id}:${entry.name}`, entry.payload, "image/png") : "";
        const refSlideIdx = slides.findIndex((s) => Array.isArray(s.mediaRefs) && s.mediaRefs.includes(entry.name));
        const shortName = entry.name.split("/").pop();

        const mItem = document.createElement("div");
        mItem.className = "pptx-media-card";
        mItem.innerHTML = `
          <div class="pptx-media-thumb">
            ${imgUrl ? `<img src="${imgUrl}" alt="${escapeHtml(shortName)}" />` : ICONS.fileBinary}
          </div>
          <div class="pptx-media-info">
            <div class="pptx-media-name" title="${escapeHtml(entry.name)}">${escapeHtml(shortName)}</div>
            <div class="pptx-media-sub">${escapeHtml(ihdr ? ihdr.summary : entry.methodLabel)} · ${formatBytes(entry.uncompressedSize)}</div>
            <div class="pptx-media-actions">
              ${refSlideIdx >= 0 ? `<button type="button" class="btn btn-outline text-toolbar-btn" data-action="slide">${escapeHtml(t("pptx.mediaRefSlide", { page: refSlideIdx + 1 }))}</button>` : ""}
              <button type="button" class="btn btn-outline text-toolbar-btn" data-action="hex">${ICONS.crosshair}<span>Hex</span></button>
            </div>
          </div>
        `;
        const slideBtn = mItem.querySelector('[data-action="slide"]');
        if (slideBtn) {
          slideBtn.addEventListener("click", () => {
            state.activeSlideIndex = refSlideIdx;
            state.activeViewerTab = "slides";
            renderPreview();
          });
        }
        mItem.querySelector('[data-action="hex"]').addEventListener("click", () => {
          jumpToHexRange(file, entry.offset, entry.endOffset);
        });
        mediaGrid.appendChild(mItem);
      }
      mediaCard.appendChild(mediaGrid);
    }
    wrap.appendChild(mediaCard);

    // 4. Security & External References Check (VBA Macros + External Hyperlinks)
    const secCard = document.createElement("div");
    secCard.className = "pptx-panel-card";
    secCard.innerHTML = `
      <div class="pptx-panel-row">
        <span class="pptx-panel-tag">${ICONS.shieldCheck}<span>${escapeHtml(t("pptx.securityLinks"))}</span></span>
        <span class="footer-group">
          <span class="badge ${meta.hasMacros ? "badge-solid" : "badge-outline"}">${escapeHtml(meta.hasMacros ? t("pptx.hasMacros") : t("pptx.noMacros"))}</span>
          <span class="badge badge-mono badge-outline">${escapeHtml(t("pptx.externalLinkCount", { count: meta.externalLinks.length }))}</span>
        </span>
      </div>
    `;
    if (meta.externalLinks.length > 0) {
      const linkList = document.createElement("div");
      linkList.className = "pptx-links-list";
      for (const lk of meta.externalLinks) {
        const row = document.createElement("div");
        row.className = "pptx-link-row";
        row.innerHTML = `
          <span class="pptx-link-target">${ICONS.link}<span>${escapeHtml(lk.target)}</span></span>
          <span class="badge badge-mono badge-outline">${escapeHtml(lk.source.split("/").pop())}</span>
        `;
        linkList.appendChild(row);
      }
      secCard.appendChild(linkList);
    }
    wrap.appendChild(secCard);

    els.previewBody.appendChild(wrap);
  }

  // --------------------------------------------------------------------------
  // Shared Inline Content Renderer (Archive Entries, Markdown Inline, Hex Dump)
  // --------------------------------------------------------------------------
  function inferEntryImageMime(name, payload) {
    const magicFmt = detectImageFormatByMagic(payload);
    const lower = (name || "").toLowerCase();
    if (magicFmt === "png" || lower.endsWith(".png")) return "image/png";
    if (magicFmt === "jpeg" || lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (magicFmt === "gif" || lower.endsWith(".gif")) return "image/gif";
    if (magicFmt === "webp" || lower.endsWith(".webp")) return "image/webp";
    if (magicFmt === "bmp" || lower.endsWith(".bmp")) return "image/bmp";
    if (magicFmt === "ico" || lower.endsWith(".ico")) return "image/x-icon";
    if (magicFmt === "svg" || lower.endsWith(".svg")) return "image/svg+xml";
    return "";
  }

  function appendInlineMarkdown(parent, text) {
    if (!text) return;
    const tokenRe = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(~~[^~]+~~)|(\[([^\]]+)\]\(([^)]+)\))/g;
    let last = 0;
    let m;
    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > last) {
        parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      }
      if (m[1]) {
        const code = document.createElement("code");
        code.className = "doc-inline-code";
        code.textContent = m[1].slice(1, -1);
        parent.appendChild(code);
      } else if (m[2]) {
        const strong = document.createElement("strong");
        strong.textContent = m[2].slice(2, -2);
        parent.appendChild(strong);
      } else if (m[3]) {
        const em = document.createElement("em");
        em.textContent = m[3].slice(1, -1);
        parent.appendChild(em);
      } else if (m[4]) {
        const del = document.createElement("del");
        del.textContent = m[4].slice(2, -2);
        parent.appendChild(del);
      } else if (m[5]) {
        const span = document.createElement("span");
        span.className = "doc-inline-link";
        span.title = m[7];
        span.innerHTML = `${ICONS.link}<span>${escapeHtml(m[6])}</span>`;
        parent.appendChild(span);
      }
      last = m.index + m[0].length;
    }
    if (last < text.length) {
      parent.appendChild(document.createTextNode(text.slice(last)));
    }
  }

  function renderMarkdownBlocksDom(blocks, opts = {}) {
    const { onJumpByteRange = null } = opts;
    const article = document.createElement("article");
    article.className = "doc-reader-sheet";

    const attachByteJump = (blockEl, block) => {
      if (!onJumpByteRange || typeof block.startByte !== "number") return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "doc-block-hex-btn";
      btn.title = `${t("md.locateBlockHex")} (${formatHexOffset(block.startByte)})`;
      btn.setAttribute("aria-label", `${t("md.locateBlockHex")} ${formatHexOffset(block.startByte)}`);
      btn.innerHTML = `${ICONS.crosshair}<span>${formatHexOffset(block.startByte)}</span>`;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        onJumpByteRange(block.startByte, block.endByte);
      });
      blockEl.appendChild(btn);
    };

    for (const b of blocks) {
      if (b.type === "heading") {
        const h = document.createElement("div");
        const lvl = Math.min(4, Math.max(1, b.level));
        h.className = `doc-block doc-heading doc-h${lvl}`;
        h.id = b.id || "";
        h.setAttribute("role", "heading");
        h.setAttribute("aria-level", String(lvl));
        const txt = document.createElement("span");
        appendInlineMarkdown(txt, b.text);
        h.appendChild(txt);
        attachByteJump(h, b);
        article.appendChild(h);
      } else if (b.type === "paragraph") {
        const p = document.createElement("p");
        p.className = "doc-block doc-paragraph";
        appendInlineMarkdown(p, b.text);
        attachByteJump(p, b);
        article.appendChild(p);
      } else if (b.type === "blockquote") {
        const q = document.createElement("blockquote");
        q.className = "doc-block doc-blockquote";
        const inner = document.createElement("span");
        appendInlineMarkdown(inner, b.text);
        q.appendChild(inner);
        attachByteJump(q, b);
        article.appendChild(q);
      } else if (b.type === "hr") {
        const hr = document.createElement("hr");
        hr.className = "doc-hr";
        article.appendChild(hr);
      } else if (b.type === "list") {
        const listEl = document.createElement(b.ordered ? "ol" : "ul");
        listEl.className = `doc-block doc-list${b.items.some((it) => it.task) ? " is-task-list" : ""}`;
        for (const it of b.items) {
          const li = document.createElement("li");
          li.className = `doc-list-item${it.task ? " is-task" : ""}`;
          if (it.task) {
            const box = document.createElement("span");
            box.className = `doc-task-box${it.checked ? " is-checked" : ""}`;
            box.setAttribute("role", "checkbox");
            box.setAttribute("aria-checked", String(it.checked));
            box.innerHTML = it.checked ? ICONS.check : "";
            li.appendChild(box);
          }
          const body = document.createElement("span");
          appendInlineMarkdown(body, it.text);
          li.appendChild(body);
          listEl.appendChild(li);
        }
        attachByteJump(listEl, b);
        article.appendChild(listEl);
      } else if (b.type === "table") {
        const wrap = document.createElement("div");
        wrap.className = "doc-block doc-table-wrap";
        const tbl = document.createElement("table");
        tbl.className = "doc-table";
        const thead = document.createElement("thead");
        const htr = document.createElement("tr");
        b.headers.forEach((cell, ci) => {
          const th = document.createElement("th");
          th.style.textAlign = b.aligns[ci] || "left";
          appendInlineMarkdown(th, cell);
          htr.appendChild(th);
        });
        thead.appendChild(htr);
        tbl.appendChild(thead);

        const tbody = document.createElement("tbody");
        for (const row of b.rows) {
          const tr = document.createElement("tr");
          b.headers.forEach((_, ci) => {
            const td = document.createElement("td");
            td.style.textAlign = b.aligns[ci] || "left";
            appendInlineMarkdown(td, row[ci] || "");
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        }
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);
        attachByteJump(wrap, b);
        article.appendChild(wrap);
      } else if (b.type === "code") {
        const codeCard = document.createElement("div");
        codeCard.className = "doc-block doc-code-card";
        const langInfo = detectCodeLanguage(`snippet.${b.lang || "txt"}`, b.lang || "", b.code);
        const head = document.createElement("div");
        head.className = "doc-code-head";
        head.innerHTML = `<span class="badge badge-mono badge-outline">${escapeHtml(b.lang || "text")}</span>`;

        const headActions = document.createElement("div");
        headActions.className = "footer-group";
        const cpBtn = document.createElement("button");
        cpBtn.type = "button";
        cpBtn.className = "btn btn-icon-sm";
        cpBtn.title = t("text.copy");
        cpBtn.setAttribute("aria-label", t("text.copy"));
        cpBtn.innerHTML = ICONS.copy;
        cpBtn.addEventListener("click", () => copyPlainText(b.code));
        headActions.appendChild(cpBtn);

        if (onJumpByteRange && typeof b.startByte === "number") {
          const hxBtn = document.createElement("button");
          hxBtn.type = "button";
          hxBtn.className = "btn btn-outline text-toolbar-btn";
          hxBtn.style.height = "20px";
          hxBtn.innerHTML = `${ICONS.crosshair}<span>${formatHexOffset(b.startByte)}</span>`;
          hxBtn.addEventListener("click", () => onJumpByteRange(b.startByte, b.endByte));
          headActions.appendChild(hxBtn);
        }
        head.appendChild(headActions);
        codeCard.appendChild(head);

        const pre = document.createElement("div");
        pre.className = "doc-code-lines";
        const mlState = { inBlockComment: false };
        b.codeLines.forEach((ln, idx) => {
          const row = document.createElement("div");
          row.className = "text-line";
          const num = document.createElement("span");
          num.className = "text-line-num";
          num.textContent = String(idx + 1);
          const codeEl = document.createElement("span");
          codeEl.className = "text-line-code";
          const tokens = tokenizeCodeLine(ln, langInfo.id, mlState);
          appendHighlightedLine(codeEl, tokens, ln, "", { running: 0, target: -1, currentEl: null });
          row.appendChild(num);
          row.appendChild(codeEl);
          pre.appendChild(row);
        });
        codeCard.appendChild(pre);
        article.appendChild(codeCard);
      }
    }
    return article;
  }

  function renderMiniBinaryDump(bytes, maxBytes = 256) {
    const wrap = document.createElement("div");
    wrap.className = "zip-bin-preview";
    const bar = document.createElement("div");
    bar.className = "zip-bin-head";
    bar.innerHTML = `
      <span class="badge badge-mono">${escapeHtml(detectMagicLabel(bytes))}</span>
      <span class="badge badge-mono badge-outline">${escapeHtml(t("zip.binarySlice", { size: formatBytes(bytes.length) }))}</span>
    `;
    wrap.appendChild(bar);

    const scroller = document.createElement("div");
    scroller.className = "hex-scroller zip-mini-hex";
    const limit = Math.min(bytes.length, maxBytes);
    const bpr = 16;
    for (let rowStart = 0; rowStart < limit; rowStart += bpr) {
      const rowEl = document.createElement("div");
      rowEl.className = "hex-row";
      const offEl = document.createElement("span");
      offEl.className = "hex-offset";
      offEl.textContent = rowStart.toString(16).padStart(6, "0").toUpperCase();
      const hexParts = [];
      let asc = "";
      for (let i = 0; i < bpr; i++) {
        const idx = rowStart + i;
        if (idx < limit) {
          const b = bytes[idx];
          hexParts.push(b.toString(16).padStart(2, "0").toUpperCase());
          asc += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".";
        } else {
          hexParts.push("  ");
          asc += " ";
        }
      }
      const hexEl = document.createElement("span");
      hexEl.className = "zip-mini-hex-bytes";
      hexEl.textContent = hexParts.join(" ");
      const ascEl = document.createElement("span");
      ascEl.className = "hex-ascii";
      ascEl.textContent = asc;
      rowEl.appendChild(offEl);
      rowEl.appendChild(hexEl);
      rowEl.appendChild(ascEl);
      scroller.appendChild(rowEl);
    }
    wrap.appendChild(scroller);
    return wrap;
  }

  function renderHighlightedTextBox(rawText, fileName) {
    const lower = (fileName || "").toLowerCase();
    const ext = inferExt(lower);
    const formatted = lower.endsWith(".xml") || lower.endsWith(".rels")
      ? formatXmlPretty(rawText)
      : rawText;
    const lang = lower.endsWith(".rels")
      ? { id: "markup" }
      : detectCodeLanguage(fileName, ext, formatted);
    const lines = formatted.split(/\r?\n/);
    if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();

    const codeBox = document.createElement("div");
    codeBox.className = "text-scroller pptx-xml-scroller";
    const mlState = { inBlockComment: false };
    lines.forEach((lineText, li) => {
      const row = document.createElement("div");
      row.className = "text-line";
      const num = document.createElement("span");
      num.className = "text-line-num";
      num.textContent = String(li + 1);
      const code = document.createElement("span");
      code.className = "text-line-code";
      const tokens = tokenizeCodeLine(lineText, lang.id, mlState);
      appendHighlightedLine(code, tokens, lineText, "", { running: 0, target: -1, currentEl: null });
      row.appendChild(num);
      row.appendChild(code);
      codeBox.appendChild(row);
    });
    return codeBox;
  }

  function renderArchiveEntryInspectorBody(inspBody, cachePrefix, entry, allowSubToggle = false) {
    inspBody.innerHTML = "";
    const imgMime = inferEntryImageMime(entry.name, entry.payload);
    if (imgMime) {
      const imgUrl = getCachedBlobUrl(`${cachePrefix}:${entry.name}`, entry.payload, imgMime);
      const parsedPng = imgMime === "image/png" ? parsePngChunks(entry.payload, state.settings.language) : null;
      const ihdr = parsedPng && parsedPng.chunks.find((c) => c.type === "IHDR");
      inspBody.innerHTML = `
        <div class="image-preview-wrap">
          <div class="image-stage-inner">
            <div class="image-canvas-frame">
              <img src="${imgUrl}" class="is-pixelated" style="min-width:96px;max-width:260px;height:auto" alt="${escapeHtml(entry.name)}" />
            </div>
            <span class="badge badge-mono">${escapeHtml(ihdr ? ihdr.summary : `${imgMime} · ${formatBytes(entry.uncompressedSize)}`)}</span>
          </div>
        </div>
      `;
      return;
    }

    if (allowSubToggle && entry.entryKind === "markdown" && state.zipEntrySubView === "preview") {
      const parsedMd = parseMarkdownBytes(entry.payload, state.settings.language);
      if (parsedMd.ok) {
        const scroll = document.createElement("div");
        scroll.className = "doc-reader-scroll";
        scroll.appendChild(renderMarkdownBlocksDom(parsedMd.blocks));
        inspBody.appendChild(scroll);
        return;
      }
    }

    if (allowSubToggle && entry.entryKind === "csv" && state.zipEntrySubView === "preview") {
      const parsedCsv = parseCsvBytes(entry.payload, { lang: state.settings.language });
      if (parsedCsv.ok) {
        const gridWrap = document.createElement("div");
        gridWrap.className = "data-grid-wrap";
        const tbl = document.createElement("table");
        tbl.className = "data-grid-table";
        const thead = document.createElement("thead");
        const htr = document.createElement("tr");
        htr.innerHTML = `<th class="grid-row-num">#</th>` + parsedCsv.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
        thead.appendChild(htr);
        tbl.appendChild(thead);
        const tbody = document.createElement("tbody");
        parsedCsv.rows.forEach((r, ri) => {
          const tr = document.createElement("tr");
          tr.innerHTML =
            `<td class="grid-row-num">${ri + 1}</td>` +
            r.cells.map((c, ci) => `<td class="${parsedCsv.colTypes[ci] === "number" ? "is-num" : ""}">${escapeHtml(c)}</td>`).join("");
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        gridWrap.appendChild(tbl);
        inspBody.appendChild(gridWrap);
        return;
      }
    }

    if (detectTextInfo(entry.payload).isText) {
      const rawText = decodeTextBytes(entry.payload);
      inspBody.appendChild(renderHighlightedTextBox(rawText, entry.name));
      return;
    }

    inspBody.appendChild(renderMiniBinaryDump(entry.payload));
  }

  // --------------------------------------------------------------------------
  // Viewer 4d: Unified OOXML (PPTX / DOCX / XLSX) ZIP Package Structure Browser
  // --------------------------------------------------------------------------
  function renderOoxmlPackageViewer(file, expectedFormat = "pptx") {
    const zip = parseZipEntries(file.bytes);
    if (!zip || zip.entries.length === 0) {
      renderFormatErrorState(file, {
        expectedFormat,
        reason: t("error.pptxInvalid"),
        expectedMagic: `50 4B 03 04 (OOXML ${getFormatDisplayName(expectedFormat)})`,
        foundHex: detectMagicLabel(file.bytes),
        detectedMagicFormat: detectContainerOrImageMagic(file.bytes),
      });
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "pptx-pkg-view";

    const topBar = document.createElement("div");
    topBar.className = "pptx-pkg-top";

    const barMap = document.createElement("div");
    barMap.className = "chunk-bar-map";
    barMap.setAttribute("aria-label", t("pptx.packageBarAria"));

    const primaryLabel =
      expectedFormat === "docx"
        ? t("pptx.filterContent")
        : expectedFormat === "xlsx"
        ? t("pptx.filterSheets")
        : t("pptx.filterSlides");

    const filterDefs = [
      { id: "all", label: t("pptx.filterAll") },
      { id: "slides", label: primaryLabel },
      { id: "media", label: t("pptx.filterMedia") },
      { id: "meta", label: t("pptx.filterMeta") },
    ];

    const isPrimaryContent = (entry) =>
      entry.category === "slides" || entry.category === "notes" || entry.category === "content";

    const matchesCategory = (entry, filterId) => {
      if (filterId === "all") return true;
      if (filterId === "slides") return isPrimaryContent(entry);
      if (filterId === "media") return entry.category === "media";
      return !isPrimaryContent(entry) && entry.category !== "media";
    };

    const defaultMainEntry =
      expectedFormat === "docx"
        ? "word/document.xml"
        : expectedFormat === "xlsx"
        ? "xl/workbook.xml"
        : "ppt/presentation.xml";

    const filteredEntries = zip.entries.filter((e) => matchesCategory(e, state.pptxPackageFilter));
    if (!filteredEntries.some((e) => e.name === state.pptxSelectedEntry)) {
      const preferred = filteredEntries.find((e) => e.name.toLowerCase() === defaultMainEntry);
      state.pptxSelectedEntry = preferred
        ? preferred.name
        : filteredEntries[0]
        ? filteredEntries[0].name
        : zip.entries[0].name;
    }

    for (const entry of zip.entries) {
      const seg = document.createElement("div");
      const isMedia = entry.category === "media";
      const isContent = isPrimaryContent(entry);
      seg.className = `chunk-bar-seg${isMedia ? " is-critical" : ""}${isContent ? " is-slide-seg" : ""}${entry.name === state.pptxSelectedEntry ? " is-active" : ""}`;
      seg.style.flexGrow = String(Math.max(entry.totalSize, zip.totalBytes * 0.02));
      seg.title = `${entry.name} (${formatBytes(entry.compressedSize)} / ${formatBytes(entry.uncompressedSize)})`;
      seg.addEventListener("click", () => {
        state.pptxPackageFilter = "all";
        state.pptxSelectedEntry = entry.name;
        renderPreview();
      });
      barMap.appendChild(seg);
    }
    topBar.appendChild(barMap);

    const filterRow = document.createElement("div");
    filterRow.className = "pptx-pkg-filter-row";

    const segGroup = document.createElement("div");
    segGroup.className = "seg-control";
    segGroup.setAttribute("role", "group");
    for (const f of filterDefs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = f.label;
      btn.setAttribute("aria-pressed", String(state.pptxPackageFilter === f.id));
      btn.addEventListener("click", () => {
        state.pptxPackageFilter = f.id;
        renderPreview();
      });
      segGroup.appendChild(btn);
    }

    const countBadge = document.createElement("span");
    countBadge.className = "badge badge-mono badge-outline";
    countBadge.textContent = t("pptx.zipEntriesCount", { count: filteredEntries.length });

    filterRow.appendChild(segGroup);
    filterRow.appendChild(countBadge);
    topBar.appendChild(filterRow);
    wrap.appendChild(topBar);

    const split = document.createElement("div");
    split.className = "pptx-pkg-split";

    const listEl = document.createElement("div");
    listEl.className = "pptx-pkg-list";
    listEl.setAttribute("role", "listbox");

    for (const entry of filteredEntries) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pptx-pkg-item";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(entry.name === state.pptxSelectedEntry));
      const icon = entry.entryKind === "image" ? ICONS.fileImage : ICONS.fileCode;
      btn.innerHTML = `
        <span class="pptx-pkg-item-main">
          <span class="node-icon">${icon}</span>
          <span class="pptx-pkg-path" title="${escapeHtml(entry.name)}">${escapeHtml(entry.name)}</span>
        </span>
        <span class="pptx-pkg-size">${formatBytes(entry.uncompressedSize)}</span>
      `;
      btn.addEventListener("click", () => {
        state.pptxSelectedEntry = entry.name;
        renderPreview();
      });
      listEl.appendChild(btn);
    }

    const inspectorEl = document.createElement("div");
    inspectorEl.className = "pptx-pkg-inspector";

    const selected = zip.entries.find((e) => e.name === state.pptxSelectedEntry) || null;
    if (!selected) {
      inspectorEl.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("pptx.zipSelectEntry"))}</span></div>`;
    } else {
      const inspHead = document.createElement("div");
      inspHead.className = "pptx-pkg-insp-head";
      const ratioText = selected.ratioPct > 0 ? `${selected.methodLabel} -${selected.ratioPct}%` : selected.methodLabel;
      inspHead.innerHTML = `
        <div class="pptx-pkg-insp-meta">
          <span class="pptx-pkg-insp-name" title="${escapeHtml(selected.name)}">${escapeHtml(selected.name)}</span>
          <span class="badge badge-mono">${escapeHtml(ratioText)}</span>
          <span class="badge badge-mono badge-outline">${formatHexOffset(selected.offset)}–${formatHexOffset(selected.endOffset)}</span>
          <span class="badge badge-mono badge-outline">CRC ${selected.crc}</span>
        </div>
        <button type="button" class="btn btn-outline text-toolbar-btn">${ICONS.crosshair}<span>${escapeHtml(t("png.locateInHex"))}</span></button>
      `;
      inspHead.querySelector("button").addEventListener("click", () => {
        jumpToHexRange(file, selected.offset, selected.endOffset);
      });
      inspectorEl.appendChild(inspHead);

      const inspBody = document.createElement("div");
      inspBody.className = "pptx-pkg-insp-body";
      renderArchiveEntryInspectorBody(inspBody, file.id, selected, false);
      inspectorEl.appendChild(inspBody);
    }

    split.appendChild(listEl);
    split.appendChild(inspectorEl);
    wrap.appendChild(split);
    els.previewBody.appendChild(wrap);
  }

  // --------------------------------------------------------------------------
  // Viewer 5: Office DOCX Semantic Reader + Properties & Media Assets
  // --------------------------------------------------------------------------
  function appendDocxRuns(parent, runs) {
    for (const r of runs) {
      if (r.text === "\n") {
        parent.appendChild(document.createElement("br"));
        continue;
      }
      let el;
      if (r.code) {
        el = document.createElement("code");
        el.className = "doc-inline-code";
        el.textContent = r.text;
      } else if (r.href) {
        el = document.createElement("span");
        el.className = "doc-inline-link";
        el.title = r.href;
        el.innerHTML = `${ICONS.link}<span>${escapeHtml(r.text)}</span>`;
      } else {
        el = document.createElement("span");
        if (r.bold) el.style.fontWeight = "600";
        if (r.italic) el.style.fontStyle = "italic";
        if (r.underline) el.style.textDecoration = "underline";
        el.textContent = r.text;
      }
      parent.appendChild(el);
    }
  }

  function renderDocxDocViewer(file) {
    const parsed = parseDocxPackage(file.bytes, state.settings.language);
    if (!parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: "docx",
        reason: parsed.reason,
        expectedMagic: parsed.expectedMagic,
        foundHex: parsed.foundHex,
        detectedMagicFormat: parsed.detectedMagicFormat,
      });
      return;
    }

    const root = document.createElement("div");
    root.className = "doc-viewer-root";

    // Top Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar text-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group";

    if (parsed.outline.length > 0) {
      const outlineBtn = document.createElement("button");
      outlineBtn.type = "button";
      outlineBtn.className = "btn btn-outline text-toolbar-btn";
      outlineBtn.setAttribute("aria-pressed", String(state.docxShowOutline));
      outlineBtn.innerHTML = `${ICONS.sidebar}<span>${escapeHtml(t("docx.outlineToggle"))}</span>`;
      outlineBtn.addEventListener("click", () => {
        state.docxShowOutline = !state.docxShowOutline;
        renderPreview();
      });
      leftGroup.appendChild(outlineBtn);
    }

    const searchWrap = document.createElement("div");
    searchWrap.className = "text-find-wrap";
    searchWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "input text-find-input";
    searchInput.placeholder = t("docx.searchPlaceholder");
    searchInput.value = state.docxSearchQuery;
    searchInput.setAttribute("aria-label", t("docx.searchAria"));
    searchInput.autocomplete = "off";
    searchWrap.appendChild(searchInput);
    leftGroup.appendChild(searchWrap);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const statBadge = document.createElement("span");
    statBadge.className = "badge badge-mono badge-outline";
    statBadge.textContent = t("docx.statsBadge", {
      words: parsed.stats.words,
      tables: parsed.stats.tables,
      images: parsed.stats.images,
    });

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-outline text-toolbar-btn";
    copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(t("text.copy"))}</span>`;
    copyBtn.addEventListener("click", () => {
      const plain = parsed.blocks
        .map((b) => {
          if (b.type === "table") return b.rows.map((r) => r.map((c) => c.text).join("\t")).join("\n");
          return b.text || "";
        })
        .filter(Boolean)
        .join("\n\n");
      copyPlainText(plain);
    });

    rightGroup.appendChild(statBadge);
    rightGroup.appendChild(copyBtn);
    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    root.appendChild(toolbar);

    // Body Split (Optional Outline Rail + Semantic Document Sheet)
    const bodySplit = document.createElement("div");
    bodySplit.className = "doc-split-body";

    const scrollStage = document.createElement("div");
    scrollStage.className = "doc-reader-scroll";

    if (state.docxShowOutline && parsed.outline.length > 0) {
      const rail = document.createElement("nav");
      rail.className = "doc-outline-rail";
      rail.setAttribute("aria-label", t("docx.outlineAria"));
      for (const item of parsed.outline) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `doc-outline-item is-lv-${item.level}`;
        btn.textContent = item.text;
        btn.title = item.text;
        btn.addEventListener("click", () => {
          const target = scrollStage.querySelector(`#${item.id}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        rail.appendChild(btn);
      }
      bodySplit.appendChild(rail);
    }

    function renderBlocks() {
      scrollStage.innerHTML = "";
      const q = state.docxSearchQuery.trim().toLowerCase();
      const sheet = document.createElement("article");
      sheet.className = "doc-reader-sheet";
      let shown = 0;

      for (const b of parsed.blocks) {
        if (q) {
          const hay =
            b.type === "table"
              ? b.rows.map((r) => r.map((c) => c.text).join(" ")).join(" ").toLowerCase()
              : (b.text || b.alt || "").toLowerCase();
          if (!hay.includes(q)) continue;
        }
        shown++;

        if (b.type === "heading") {
          const h = document.createElement("div");
          h.className = `doc-heading doc-h${b.level}`;
          h.id = b.id;
          h.setAttribute("role", "heading");
          h.setAttribute("aria-level", String(b.level));
          appendDocxRuns(h, b.runs);
          sheet.appendChild(h);
        } else if (b.type === "paragraph") {
          const p = document.createElement("p");
          p.className = "doc-paragraph";
          appendDocxRuns(p, b.runs);
          sheet.appendChild(p);
        } else if (b.type === "list-item") {
          const row = document.createElement("div");
          row.className = "doc-bullet-row";
          row.style.paddingLeft = `${14 + b.level * 16}px`;
          const body = document.createElement("span");
          appendDocxRuns(body, b.runs);
          row.appendChild(body);
          sheet.appendChild(row);
        } else if (b.type === "table") {
          const tw = document.createElement("div");
          tw.className = "doc-table-wrap";
          const tbl = document.createElement("table");
          tbl.className = "doc-table";
          b.rows.forEach((rCells, rIdx) => {
            const tr = document.createElement("tr");
            for (const c of rCells) {
              const cellEl = document.createElement(rIdx === 0 ? "th" : "td");
              appendDocxRuns(cellEl, c.runs);
              tr.appendChild(cellEl);
            }
            tbl.appendChild(tr);
          });
          tw.appendChild(tbl);
          sheet.appendChild(tw);
        } else if (b.type === "image" && b.entry) {
          const mime = inferEntryImageMime(b.path, b.entry.payload) || "image/png";
          const imgUrl = getCachedBlobUrl(`${file.id}:${b.path}`, b.entry.payload, mime);
          const fig = document.createElement("figure");
          fig.className = "doc-inline-figure";
          fig.innerHTML = `
            <div class="image-canvas-frame">
              <img src="${imgUrl}" class="is-pixelated" style="min-width:120px;max-width:260px;height:auto" alt="${escapeHtml(b.alt)}" />
            </div>
            <figcaption class="doc-figure-caption">
              <span class="badge badge-mono badge-outline">${escapeHtml(b.path)}</span>
              <button type="button" class="btn btn-outline text-toolbar-btn" style="height:20px">${ICONS.crosshair}<span>Hex</span></button>
            </figcaption>
          `;
          fig.querySelector("button").addEventListener("click", () => {
            jumpToHexRange(file, b.entry.offset, b.entry.endOffset);
          });
          sheet.appendChild(fig);
        }
      }

      if (shown === 0) {
        scrollStage.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("docx.noMatch"))}</span></div>`;
      } else {
        scrollStage.appendChild(sheet);
      }
    }

    searchInput.addEventListener("input", () => {
      state.docxSearchQuery = searchInput.value;
      renderBlocks();
    });

    renderBlocks();
    bodySplit.appendChild(scrollStage);
    root.appendChild(bodySplit);

    // Bottom Package / Hex Linkage Footer
    const footer = document.createElement("div");
    footer.className = "pptx-controls";
    footer.innerHTML = `
      <div class="hex-toolbar-group">
        <span class="badge badge-mono badge-outline">${escapeHtml(parsed.docEntry.name)}</span>
        <span class="badge badge-mono badge-outline">${formatHexOffset(parsed.docEntry.offset)}–${formatHexOffset(parsed.docEntry.endOffset)}</span>
      </div>
      <div class="hex-toolbar-group">
        <button type="button" class="btn btn-outline text-toolbar-btn" data-act="xml">${ICONS.packageBox}<span>${escapeHtml(t("pptx.inspectXml"))}</span></button>
        <button type="button" class="btn btn-outline text-toolbar-btn" data-act="hex">${ICONS.crosshair}<span>${escapeHtml(t("pptx.locateZipBytes"))}</span></button>
      </div>
    `;
    footer.querySelector('[data-act="xml"]').addEventListener("click", () => {
      state.pptxSelectedEntry = parsed.docEntry.name;
      state.pptxPackageFilter = "all";
      state.activeViewerTab = "ooxml-package";
      renderPreview();
    });
    footer.querySelector('[data-act="hex"]').addEventListener("click", () => {
      jumpToHexRange(file, parsed.docEntry.offset, parsed.docEntry.endOffset);
    });
    root.appendChild(footer);

    els.previewBody.appendChild(root);
  }

  function renderDocxAssetsViewer(file) {
    const parsed = parseDocxPackage(file.bytes, state.settings.language);
    if (!parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: "docx",
        reason: parsed.reason,
        expectedMagic: parsed.expectedMagic,
        foundHex: parsed.foundHex,
        detectedMagicFormat: parsed.detectedMagicFormat,
      });
      return;
    }

    const meta = parsed.meta;
    const wrap = document.createElement("div");
    wrap.className = "pptx-assets-view";

    const propsCard = document.createElement("div");
    propsCard.className = "pptx-panel-card";
    const propItems = [
      { label: t("pptx.metaAuthor"), value: meta.creator || "—" },
      { label: t("pptx.metaModifier"), value: meta.lastModifiedBy ? `${meta.lastModifiedBy} (r${meta.revision || 1})` : "—" },
      { label: t("docx.metaPagesWords"), value: `${parsed.stats.pages} / ${parsed.stats.words}` },
      { label: t("docx.metaBlocks"), value: `${parsed.stats.paragraphs} / ${parsed.stats.tables}` },
      { label: t("pptx.metaApp"), value: meta.application || "—" },
      { label: t("pptx.metaModifiedAt"), value: meta.modified || file.modified || "—" },
    ];
    propsCard.innerHTML = `
      <div class="chunk-fields">
        ${propItems
          .map((p) => `<div class="chunk-field"><span class="chunk-field-label">${escapeHtml(p.label)}</span><span class="chunk-field-val">${escapeHtml(p.value)}</span></div>`)
          .join("")}
      </div>
    `;
    wrap.appendChild(propsCard);

    const mediaCard = document.createElement("div");
    mediaCard.className = "pptx-panel-card";
    const mediaBytesTotal = meta.mediaEntries.reduce((sum, e) => sum + e.compressedSize, 0);
    const mediaPct = parsed.zip.totalBytes > 0 ? Math.round((mediaBytesTotal / parsed.zip.totalBytes) * 100) : 0;
    mediaCard.innerHTML = `
      <div class="pptx-panel-row">
        <span class="pptx-panel-tag">${ICONS.image}<span>${escapeHtml(t("pptx.mediaAssets"))}</span></span>
        <span class="badge badge-mono badge-outline">${meta.mediaEntries.length} · ${formatBytes(mediaBytesTotal)} (${mediaPct}%)</span>
      </div>
    `;
    if (meta.mediaEntries.length === 0) {
      const empty = document.createElement("div");
      empty.className = "qa-empty";
      empty.textContent = t("pptx.mediaEmpty");
      mediaCard.appendChild(empty);
    } else {
      const mediaGrid = document.createElement("div");
      mediaGrid.className = "pptx-media-grid";
      for (const entry of meta.mediaEntries) {
        const mime = inferEntryImageMime(entry.name, entry.payload);
        const imgUrl = mime ? getCachedBlobUrl(`${file.id}:${entry.name}`, entry.payload, mime) : "";
        const shortName = entry.name.split("/").pop();
        const mItem = document.createElement("div");
        mItem.className = "pptx-media-card";
        mItem.innerHTML = `
          <div class="pptx-media-thumb">
            ${imgUrl ? `<img src="${imgUrl}" alt="${escapeHtml(shortName)}" />` : ICONS.fileBinary}
          </div>
          <div class="pptx-media-info">
            <div class="pptx-media-name" title="${escapeHtml(entry.name)}">${escapeHtml(shortName)}</div>
            <div class="pptx-media-sub">${escapeHtml(entry.methodLabel)} · ${formatBytes(entry.uncompressedSize)}</div>
            <div class="pptx-media-actions">
              <button type="button" class="btn btn-outline text-toolbar-btn">${ICONS.crosshair}<span>Hex</span></button>
            </div>
          </div>
        `;
        mItem.querySelector("button").addEventListener("click", () => {
          jumpToHexRange(file, entry.offset, entry.endOffset);
        });
        mediaGrid.appendChild(mItem);
      }
      mediaCard.appendChild(mediaGrid);
    }
    wrap.appendChild(mediaCard);

    const secCard = document.createElement("div");
    secCard.className = "pptx-panel-card";
    secCard.innerHTML = `
      <div class="pptx-panel-row">
        <span class="pptx-panel-tag">${ICONS.shieldCheck}<span>${escapeHtml(t("pptx.securityLinks"))}</span></span>
        <span class="footer-group">
          <span class="badge ${meta.hasMacros ? "badge-solid" : "badge-outline"}">${escapeHtml(meta.hasMacros ? t("pptx.hasMacros") : t("pptx.noMacros"))}</span>
          <span class="badge badge-mono badge-outline">${escapeHtml(t("pptx.externalLinkCount", { count: meta.externalLinks.length }))}</span>
        </span>
      </div>
    `;
    if (meta.externalLinks.length > 0) {
      const linkList = document.createElement("div");
      linkList.className = "pptx-links-list";
      for (const lk of meta.externalLinks) {
        const row = document.createElement("div");
        row.className = "pptx-link-row";
        row.innerHTML = `
          <span class="pptx-link-target">${ICONS.link}<span>${escapeHtml(lk.target)}</span></span>
          <span class="badge badge-mono badge-outline">${escapeHtml(lk.source.split("/").pop())}</span>
        `;
        linkList.appendChild(row);
      }
      secCard.appendChild(linkList);
    }
    wrap.appendChild(secCard);

    els.previewBody.appendChild(wrap);
  }

  // --------------------------------------------------------------------------
  // Viewer 6: Office XLSX Multi-Sheet Read-Only Grid + Formula/SST Inspector
  // --------------------------------------------------------------------------
  function renderXlsxSheetsViewer(file) {
    const parsed = parseXlsxPackage(file.bytes, state.settings.language);
    if (!parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: "xlsx",
        reason: parsed.reason,
        expectedMagic: parsed.expectedMagic,
        foundHex: parsed.foundHex,
        detectedMagicFormat: parsed.detectedMagicFormat,
      });
      return;
    }

    state.xlsxSheetIdx = Math.max(0, Math.min(state.xlsxSheetIdx, parsed.sheets.length - 1));
    const sheet = parsed.sheets[state.xlsxSheetIdx];
    state.xlsxActiveRow = Math.max(0, Math.min(state.xlsxActiveRow, sheet.rowCount - 1));
    state.xlsxActiveCol = Math.max(0, Math.min(state.xlsxActiveCol, sheet.colCount - 1));

    const root = document.createElement("div");
    root.className = "doc-viewer-root";

    // Formula / Active Cell Inspector Bar + Filter
    const formulaBar = document.createElement("div");
    formulaBar.className = "xlsx-formula-bar";

    const cellInfoWrap = document.createElement("div");
    cellInfoWrap.className = "xlsx-cell-readout";

    const rightControls = document.createElement("div");
    rightControls.className = "hex-toolbar-group";

    const filterWrap = document.createElement("div");
    filterWrap.className = "text-find-wrap";
    filterWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
    const filterInput = document.createElement("input");
    filterInput.type = "text";
    filterInput.className = "input xlsx-filter-input";
    filterInput.placeholder = t("xlsx.filterPlaceholder");
    filterInput.value = state.xlsxFilterQuery;
    filterInput.setAttribute("aria-label", t("xlsx.filterAria"));
    filterInput.autocomplete = "off";
    filterWrap.appendChild(filterInput);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-outline text-toolbar-btn";
    copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(t("xlsx.copyTsv"))}</span>`;
    copyBtn.addEventListener("click", () => {
      const tsv = sheet.rows.map((r) => r.map((c) => c.displayValue).join("\t")).join("\n");
      copyPlainText(tsv, t("xlsx.copiedTsv"));
    });

    rightControls.appendChild(filterWrap);
    rightControls.appendChild(copyBtn);
    formulaBar.appendChild(cellInfoWrap);
    formulaBar.appendChild(rightControls);
    root.appendChild(formulaBar);

    const gridWrap = document.createElement("div");
    gridWrap.className = "data-grid-wrap";
    gridWrap.tabIndex = 0;
    gridWrap.setAttribute("role", "grid");
    gridWrap.setAttribute("aria-label", t("xlsx.gridAria"));
    root.appendChild(gridWrap);

    function updateFormulaBar() {
      const activeCell = (sheet.rows[state.xlsxActiveRow] && sheet.rows[state.xlsxActiveRow][state.xlsxActiveCol]) || null;
      if (!activeCell) return;
      let metaTag = "";
      if (activeCell.formula) {
        metaTag = `<span class="badge badge-mono">fx</span>`;
      } else if (activeCell.kind === "sharedString" && activeCell.sstIndex !== null) {
        metaTag = `<span class="badge badge-mono badge-outline">${escapeHtml(t("xlsx.sstBadge", { index: activeCell.sstIndex }))}</span>`;
      } else if (activeCell.kind !== "empty") {
        metaTag = `<span class="badge badge-mono badge-outline">${escapeHtml(activeCell.kind)}</span>`;
      }

      const exprHtml = activeCell.formula
        ? `<span class="xlsx-fx-expr">=${escapeHtml(activeCell.formula)}</span><span class="xlsx-fx-cached">${escapeHtml(t("xlsx.formulaCached"))}: ${escapeHtml(activeCell.displayValue)}</span>`
        : `<span class="xlsx-fx-val">${escapeHtml(activeCell.displayValue || "—")}</span>`;

      cellInfoWrap.innerHTML = `
        <span class="badge badge-mono xlsx-coord-badge">${escapeHtml(activeCell.coord)}</span>
        ${metaTag}
        <div class="xlsx-fx-box">${exprHtml}</div>
      `;
    }

    function renderGrid() {
      gridWrap.innerHTML = "";
      const q = state.xlsxFilterQuery.trim().toLowerCase();
      const visibleRows = [];
      sheet.rows.forEach((rCells, rIdx) => {
        if (q && rIdx > 0) {
          const hay = rCells.map((c) => `${c.displayValue} ${c.formula}`).join(" ").toLowerCase();
          if (!hay.includes(q)) return;
        }
        visibleRows.push({ rCells, rIdx });
      });

      if (q && visibleRows.length <= 1 && sheet.rowCount > 1) {
        const firstMatches = sheet.rows[0].map((c) => c.displayValue).join(" ").toLowerCase().includes(q);
        if (!firstMatches) {
          gridWrap.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("xlsx.noMatch"))}</span></div>`;
          updateFormulaBar();
          return;
        }
      }

      const tbl = document.createElement("table");
      tbl.className = "data-grid-table is-spreadsheet";

      const thead = document.createElement("thead");
      const headTr = document.createElement("tr");
      const cornerTh = document.createElement("th");
      cornerTh.className = "grid-row-num is-corner";
      cornerTh.textContent = "";
      headTr.appendChild(cornerTh);

      sheet.colHeaders.forEach((colLabel, cIdx) => {
        const th = document.createElement("th");
        th.className = `xlsx-col-th${cIdx === state.xlsxActiveCol ? " is-active-axis" : ""}`;
        th.dataset.col = String(cIdx);
        th.textContent = colLabel;
        headTr.appendChild(th);
      });
      thead.appendChild(headTr);
      tbl.appendChild(thead);

      const tbody = document.createElement("tbody");
      for (const { rCells, rIdx } of visibleRows) {
        const tr = document.createElement("tr");
        if (rIdx === 0) tr.className = "is-sheet-row1";
        const rowTh = document.createElement("td");
        rowTh.className = `grid-row-num${rIdx === state.xlsxActiveRow ? " is-active-axis" : ""}`;
        rowTh.dataset.row = String(rIdx);
        rowTh.textContent = String(rIdx + 1);
        tr.appendChild(rowTh);

        rCells.forEach((cell, cIdx) => {
          const td = document.createElement("td");
          const isSel = rIdx === state.xlsxActiveRow && cIdx === state.xlsxActiveCol;
          const isNum = cell.kind === "number";
          const isBool = cell.kind === "boolean";
          td.className = `xlsx-cell${isSel ? " is-selected" : ""}${isNum ? " is-num" : ""}${isBool ? " is-bool" : ""}${cell.formula ? " has-formula" : ""}`;
          td.dataset.r = String(rIdx);
          td.dataset.c = String(cIdx);
          td.textContent = cell.displayValue;
          if (cell.formula) {
            td.title = `=${cell.formula} → ${cell.displayValue}`;
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      }
      tbl.appendChild(tbody);
      gridWrap.appendChild(tbl);
      updateFormulaBar();
    }

    function selectCell(r, c) {
      state.xlsxActiveRow = Math.max(0, Math.min(r, sheet.rowCount - 1));
      state.xlsxActiveCol = Math.max(0, Math.min(c, sheet.colCount - 1));
      gridWrap.querySelectorAll(".is-selected").forEach((el) => el.classList.remove("is-selected"));
      gridWrap.querySelectorAll(".is-active-axis").forEach((el) => el.classList.remove("is-active-axis"));
      const cellEl = gridWrap.querySelector(`.xlsx-cell[data-r="${state.xlsxActiveRow}"][data-c="${state.xlsxActiveCol}"]`);
      if (cellEl) {
        cellEl.classList.add("is-selected");
        cellEl.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      const colEl = gridWrap.querySelector(`.xlsx-col-th[data-col="${state.xlsxActiveCol}"]`);
      if (colEl) colEl.classList.add("is-active-axis");
      const rowEl = gridWrap.querySelector(`.grid-row-num[data-row="${state.xlsxActiveRow}"]`);
      if (rowEl) rowEl.classList.add("is-active-axis");
      updateFormulaBar();
    }

    gridWrap.addEventListener("click", (e) => {
      const td = e.target.closest(".xlsx-cell");
      if (!td) return;
      selectCell(Number(td.dataset.r), Number(td.dataset.c));
    });

    gridWrap.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); selectCell(state.xlsxActiveRow + 1, state.xlsxActiveCol); }
      else if (e.key === "ArrowUp") { e.preventDefault(); selectCell(state.xlsxActiveRow - 1, state.xlsxActiveCol); }
      else if (e.key === "ArrowRight") { e.preventDefault(); selectCell(state.xlsxActiveRow, state.xlsxActiveCol + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); selectCell(state.xlsxActiveRow, state.xlsxActiveCol - 1); }
    });

    filterInput.addEventListener("input", () => {
      state.xlsxFilterQuery = filterInput.value;
      renderGrid();
    });

    renderGrid();

    // Bottom Sheet Switcher + XML & Hex Linkage
    const bottomBar = document.createElement("div");
    bottomBar.className = "pptx-controls xlsx-sheet-bar";

    const tabsWrap = document.createElement("div");
    tabsWrap.className = "xlsx-sheet-tabs";
    tabsWrap.setAttribute("role", "tablist");
    tabsWrap.setAttribute("aria-label", t("xlsx.sheetTabsAria"));

    parsed.sheets.forEach((s, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "xlsx-sheet-tab";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(idx === state.xlsxSheetIdx));
      btn.textContent = s.name;
      btn.addEventListener("click", () => {
        state.xlsxSheetIdx = idx;
        state.xlsxActiveRow = 0;
        state.xlsxActiveCol = 0;
        renderPreview();
      });
      tabsWrap.appendChild(btn);
    });

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "hex-toolbar-group";
    actionsWrap.innerHTML = `
      <span class="badge badge-mono badge-outline">${escapeHtml(t("xlsx.cellsStat", { rows: sheet.rowCount, cols: sheet.colCount, formulas: sheet.formulaCount }))}</span>
      <button type="button" class="btn btn-outline text-toolbar-btn" data-act="xml">${ICONS.packageBox}<span>${escapeHtml(t("pptx.inspectXml"))}</span></button>
      <button type="button" class="btn btn-outline text-toolbar-btn" data-act="hex">${ICONS.crosshair}<span>${escapeHtml(t("pptx.locateZipBytes"))}</span></button>
    `;
    actionsWrap.querySelector('[data-act="xml"]').addEventListener("click", () => {
      state.pptxSelectedEntry = sheet.entry.name;
      state.pptxPackageFilter = "all";
      state.activeViewerTab = "ooxml-package";
      renderPreview();
    });
    actionsWrap.querySelector('[data-act="hex"]').addEventListener("click", () => {
      jumpToHexRange(file, sheet.entry.offset, sheet.entry.endOffset);
    });

    bottomBar.appendChild(tabsWrap);
    bottomBar.appendChild(actionsWrap);
    root.appendChild(bottomBar);

    els.previewBody.appendChild(root);
  }

  // --------------------------------------------------------------------------
  // Viewer 7: CSV / TSV Stream Table Viewer (Sortable + Exact Row-to-Hex Jump)
  // --------------------------------------------------------------------------
  function renderCsvTableViewer(file) {
    const delimMap = { auto: "auto", comma: ",", tab: "\t", semicolon: ";", pipe: "|" };
    const parsed = parseCsvBytes(file.bytes, {
      delimiter: delimMap[state.csvDelimiter] || "auto",
      hasHeader: state.csvHasHeader,
      lang: state.settings.language,
    });

    if (!parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: "csv",
        reason: parsed.reason,
        expectedMagic: parsed.expectedMagic,
        foundHex: parsed.foundHex,
        detectedMagicFormat: parsed.detectedMagicFormat,
      });
      return;
    }

    const delimLabel = parsed.delimiter === "\t" ? "Tab" : parsed.delimiter;
    const root = document.createElement("div");
    root.className = "doc-viewer-root";

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar text-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group";

    const filterWrap = document.createElement("div");
    filterWrap.className = "text-find-wrap";
    filterWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
    const filterInput = document.createElement("input");
    filterInput.type = "text";
    filterInput.className = "input text-find-input";
    filterInput.placeholder = t("csv.filterPlaceholder");
    filterInput.value = state.csvFilterQuery;
    filterInput.setAttribute("aria-label", t("csv.filterAria"));
    filterInput.autocomplete = "off";
    filterWrap.appendChild(filterInput);
    leftGroup.appendChild(filterWrap);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const delimSeg = document.createElement("div");
    delimSeg.className = "seg-control";
    delimSeg.setAttribute("role", "group");
    delimSeg.setAttribute("aria-label", t("csv.delimAria"));
    for (const opt of [
      { id: "auto", label: t("csv.delimAuto", { delim: delimLabel }) },
      { id: "comma", label: "," },
      { id: "tab", label: "Tab" },
      { id: "semicolon", label: ";" },
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "seg-btn";
      b.textContent = opt.label;
      b.setAttribute("aria-pressed", String(state.csvDelimiter === opt.id));
      b.addEventListener("click", () => {
        state.csvDelimiter = opt.id;
        state.csvSortCol = -1;
        renderPreview();
      });
      delimSeg.appendChild(b);
    }

    const headerBtn = document.createElement("button");
    headerBtn.type = "button";
    headerBtn.className = "btn btn-outline text-toolbar-btn";
    headerBtn.setAttribute("aria-pressed", String(state.csvHasHeader));
    headerBtn.textContent = t("csv.headerToggle");
    headerBtn.addEventListener("click", () => {
      state.csvHasHeader = !state.csvHasHeader;
      state.csvActiveRow = 0;
      renderPreview();
    });

    rightGroup.appendChild(delimSeg);
    rightGroup.appendChild(headerBtn);
    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    root.appendChild(toolbar);

    // Scrollable Data Grid
    const gridWrap = document.createElement("div");
    gridWrap.className = "data-grid-wrap";
    gridWrap.setAttribute("role", "grid");
    root.appendChild(gridWrap);

    // Bottom Status Bar (Encoding / BOM Jump / Active Row Disk Byte Range)
    const statusBar = document.createElement("div");
    statusBar.className = "byte-inspector text-statusbar";
    const statusValues = document.createElement("div");
    statusValues.className = "inspector-values";
    statusBar.appendChild(statusValues);

    const locateBtn = document.createElement("button");
    locateBtn.type = "button";
    locateBtn.className = "btn btn-outline text-toolbar-btn";
    locateBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("text.locateInHex"))}</span>`;
    statusBar.appendChild(locateBtn);
    root.appendChild(statusBar);

    let currentRows = [];

    function updateCsvStatus() {
      const active = currentRows[state.csvActiveRow] || parsed.rows[0] || parsed.HeaderRecord || null;
      const rangeStr = active ? `${formatHexOffset(active.startByte)}–${formatHexOffset(active.endByte)}` : "—";
      const rowLabel = active ? t("csv.rowStatus", { row: active.lineNumber }) : "—";
      statusValues.innerHTML = `
        <span class="inspector-item"><span class="badge badge-mono">${escapeHtml(t("csv.statsBadge", { rows: parsed.rows.length, cols: parsed.colCount }))}</span></span>
        ${
          parsed.textInfo.hasBom
            ? `<button type="button" class="badge badge-mono csv-bom-btn" title="${escapeHtml(t("csv.bomJumpTitle"))}">${escapeHtml(parsed.textInfo.encoding)} (0x0000)</button>`
            : `<span class="inspector-item"><span class="inspector-val">${escapeHtml(parsed.textInfo.encoding || "UTF-8")}</span></span>`
        }
        <span class="inspector-item"><span class="inspector-val">${escapeHtml(parsed.textInfo.lineEnding)}</span></span>
        <span class="inspector-item"><span class="inspector-key">${escapeHtml(rowLabel)}</span><span class="inspector-val">${rangeStr}</span></span>
      `;
      const bomBtn = statusValues.querySelector(".csv-bom-btn");
      if (bomBtn) {
        bomBtn.addEventListener("click", () => jumpToHexRange(file, 0, Math.max(0, parsed.textInfo.bomLength - 1)));
      }
      locateBtn.onclick = () => {
        if (active) jumpToHexRange(file, active.startByte, active.endByte);
      };
    }

    function renderTable() {
      gridWrap.innerHTML = "";
      const q = state.csvFilterQuery.trim().toLowerCase();
      let rows = parsed.rows.filter((r) => !q || r.cells.some((c) => c.toLowerCase().includes(q)));

      if (state.csvSortCol >= 0 && state.csvSortCol < parsed.colCount) {
        const col = state.csvSortCol;
        const dir = state.csvSortDir === "asc" ? 1 : -1;
        const isNum = parsed.colTypes[col] === "number";
        rows = [...rows].sort((a, b) => {
          const va = a.cells[col] || "";
          const vb = b.cells[col] || "";
          if (isNum) return (Number(va) - Number(vb)) * dir;
          return va.localeCompare(vb, undefined, { numeric: true }) * dir;
        });
      }

      currentRows = rows;
      state.csvActiveRow = Math.max(0, Math.min(state.csvActiveRow, Math.max(0, rows.length - 1)));

      if (rows.length === 0) {
        gridWrap.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("csv.noMatch"))}</span></div>`;
        updateCsvStatus();
        return;
      }

      const tbl = document.createElement("table");
      tbl.className = "data-grid-table";

      const thead = document.createElement("thead");
      const htr = document.createElement("tr");
      const numTh = document.createElement("th");
      numTh.className = "grid-row-num";
      numTh.textContent = "#";
      htr.appendChild(numTh);

      parsed.headers.forEach((h, cIdx) => {
        const th = document.createElement("th");
        th.className = "csv-sortable-th";
        const isSorted = state.csvSortCol === cIdx;
        const sortSvg = isSorted ? (state.csvSortDir === "asc" ? ICONS.sortAsc : ICONS.sortDesc) : "";
        const typeTag = parsed.colTypes[cIdx] === "number" ? "#" : "Aa";
        th.innerHTML = `
          <span class="csv-th-inner">
            <span>${escapeHtml(h)}</span>
            <span class="csv-th-meta"><span class="csv-col-type">${typeTag}</span>${sortSvg}</span>
          </span>
        `;
        th.addEventListener("click", () => {
          if (state.csvSortCol === cIdx) {
            state.csvSortDir = state.csvSortDir === "asc" ? "desc" : "asc";
          } else {
            state.csvSortCol = cIdx;
            state.csvSortDir = "asc";
          }
          renderTable();
        });
        htr.appendChild(th);
      });
      thead.appendChild(htr);
      tbl.appendChild(thead);

      const tbody = document.createElement("tbody");
      rows.forEach((rec, visIdx) => {
        const tr = document.createElement("tr");
        tr.className = visIdx === state.csvActiveRow ? "is-active-row" : "";

        const numTd = document.createElement("td");
        numTd.className = "grid-row-num is-clickable";
        numTd.title = `${t("text.locateLineHex", { line: rec.lineNumber })} (${formatHexOffset(rec.startByte)})`;
        numTd.textContent = String(visIdx + 1);
        numTd.addEventListener("click", (e) => {
          e.stopPropagation();
          jumpToHexRange(file, rec.startByte, rec.endByte);
        });
        tr.appendChild(numTd);

        rec.cells.forEach((cellVal, cIdx) => {
          const td = document.createElement("td");
          if (parsed.colTypes[cIdx] === "number") td.className = "is-num";
          td.textContent = cellVal;
          tr.appendChild(td);
        });

        tr.addEventListener("click", () => {
          state.csvActiveRow = visIdx;
          tbody.querySelectorAll(".is-active-row").forEach((el) => el.classList.remove("is-active-row"));
          tr.classList.add("is-active-row");
          updateCsvStatus();
        });

        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      gridWrap.appendChild(tbl);
      updateCsvStatus();
    }

    filterInput.addEventListener("input", () => {
      state.csvFilterQuery = filterInput.value;
      state.csvActiveRow = 0;
      renderTable();
    });

    renderTable();
    els.previewBody.appendChild(root);
  }

  // --------------------------------------------------------------------------
  // Viewer 8: Markdown GFM Document Reader + TOC Outline + Block-to-Hex Jump
  // --------------------------------------------------------------------------
  function renderMarkdownDocViewer(file) {
    const parsed = parseMarkdownBytes(file.bytes, state.settings.language);
    if (!parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: "md",
        reason: parsed.reason,
        expectedMagic: parsed.expectedMagic,
        foundHex: parsed.foundHex,
        detectedMagicFormat: parsed.detectedMagicFormat,
      });
      return;
    }

    const root = document.createElement("div");
    root.className = "doc-viewer-root";

    const toolbar = document.createElement("div");
    toolbar.className = "hex-toolbar text-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "hex-toolbar-group";

    if (parsed.toc.length > 0) {
      const tocBtn = document.createElement("button");
      tocBtn.type = "button";
      tocBtn.className = "btn btn-outline text-toolbar-btn";
      tocBtn.setAttribute("aria-pressed", String(state.mdShowToc));
      tocBtn.innerHTML = `${ICONS.sidebar}<span>${escapeHtml(t("md.tocToggle"))}</span>`;
      tocBtn.addEventListener("click", () => {
        state.mdShowToc = !state.mdShowToc;
        renderPreview();
      });
      leftGroup.appendChild(tocBtn);
    }

    const statBadge = document.createElement("span");
    statBadge.className = "badge badge-mono badge-outline";
    statBadge.textContent = t("md.statsBadge", {
      headings: parsed.toc.length,
      words: parsed.wordCount,
    });
    leftGroup.appendChild(statBadge);

    const rightGroup = document.createElement("div");
    rightGroup.className = "hex-toolbar-group";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-outline text-toolbar-btn";
    copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(t("text.copy"))}</span>`;
    copyBtn.addEventListener("click", () => copyPlainText(parsed.text));
    rightGroup.appendChild(copyBtn);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    root.appendChild(toolbar);

    const split = document.createElement("div");
    split.className = "doc-split-body";

    const scrollStage = document.createElement("div");
    scrollStage.className = "doc-reader-scroll";

    if (state.mdShowToc && parsed.toc.length > 0) {
      const rail = document.createElement("nav");
      rail.className = "doc-outline-rail";
      rail.setAttribute("aria-label", t("md.tocAria"));
      for (const item of parsed.toc) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `doc-outline-item is-lv-${item.level}`;
        btn.textContent = item.text;
        btn.title = `${item.text} (${formatHexOffset(item.startByte)})`;
        btn.addEventListener("click", () => {
          const target = scrollStage.querySelector(`#${item.id}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        rail.appendChild(btn);
      }
      split.appendChild(rail);
    }

    const renderedSheet = renderMarkdownBlocksDom(parsed.blocks, {
      onJumpByteRange: (start, end) => jumpToHexRange(file, start, end),
    });
    scrollStage.appendChild(renderedSheet);
    split.appendChild(scrollStage);
    root.appendChild(split);

    els.previewBody.appendChild(root);
  }

  // --------------------------------------------------------------------------
  // Viewer 9: PDF Page Preview (Canvas + Native Embed) & Indirect Object Tree
  // --------------------------------------------------------------------------
  function renderPdfPagesViewer(file) {
    const parsed = parsePdfBytes(file.bytes, state.settings.language);
    if (!parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: "pdf",
        reason: parsed.reason,
        expectedMagic: parsed.expectedMagic,
        foundHex: parsed.foundHex,
        detectedMagicFormat: parsed.detectedMagicFormat,
      });
      return;
    }

    const pages = parsed.pages;
    state.pdfPageIdx = Math.max(0, Math.min(state.pdfPageIdx, Math.max(0, pages.length - 1)));
    const curPage = pages[state.pdfPageIdx] || null;

    const root = document.createElement("div");
    root.className = "doc-viewer-root";

    // Top Toolbar
    const toolbar = document.createElement("div");
    toolbar.className = "image-toolbar";

    const leftGroup = document.createElement("div");
    leftGroup.className = "image-toolbar-group";

    if (!state.pdfNativeEmbed) {
      const zoomSeg = document.createElement("div");
      zoomSeg.className = "seg-control";
      zoomSeg.setAttribute("role", "group");
      for (const z of [
        { id: "fit", label: t("image.fit") },
        { id: "1", label: "100%" },
        { id: "1.25", label: "125%" },
      ]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "seg-btn";
        const active = z.id === "fit" ? state.pdfZoomMode === "fit" : state.pdfZoomMode === "manual" && String(state.pdfManualZoom) === z.id;
        b.setAttribute("aria-pressed", String(active));
        b.textContent = z.label;
        b.addEventListener("click", () => {
          if (z.id === "fit") {
            state.pdfZoomMode = "fit";
          } else {
            state.pdfZoomMode = "manual";
            state.pdfManualZoom = Number(z.id);
          }
          renderPreview();
        });
        zoomSeg.appendChild(b);
      }
      leftGroup.appendChild(zoomSeg);
    }

    const verBadge = document.createElement("span");
    verBadge.className = "badge badge-mono badge-outline";
    verBadge.textContent = curPage
      ? `PDF ${parsed.version} · ${curPage.widthPt} × ${curPage.heightPt} pt`
      : `PDF ${parsed.version}`;
    leftGroup.appendChild(verBadge);

    const rightGroup = document.createElement("div");
    rightGroup.className = "image-toolbar-group";

    const nativeBtn = document.createElement("button");
    nativeBtn.type = "button";
    nativeBtn.className = "btn btn-outline text-toolbar-btn";
    nativeBtn.setAttribute("aria-pressed", String(state.pdfNativeEmbed));
    nativeBtn.title = t("pdf.nativeToggleTitle");
    nativeBtn.innerHTML = `${ICONS.eye}<span>${escapeHtml(t("pdf.nativeToggle"))}</span>`;
    nativeBtn.addEventListener("click", () => {
      state.pdfNativeEmbed = !state.pdfNativeEmbed;
      renderPreview();
    });
    rightGroup.appendChild(nativeBtn);

    if (curPage && curPage.textLines.length > 0) {
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "btn btn-outline text-toolbar-btn";
      copyBtn.innerHTML = `${ICONS.copy}<span>${escapeHtml(t("text.copy"))}</span>`;
      copyBtn.addEventListener("click", () => {
        copyPlainText(curPage.textLines.map((l) => l.text).join("\n"));
      });
      rightGroup.appendChild(copyBtn);
    }

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);
    root.appendChild(toolbar);

    if (state.pdfNativeEmbed) {
      const pdfUrl = getCachedBlobUrl(`${file.id}:native-pdf`, file.bytes, "application/pdf");
      const embedWrap = document.createElement("div");
      embedWrap.className = "pdf-native-wrap";
      const embed = document.createElement("embed");
      embed.className = "pdf-native-embed";
      embed.type = "application/pdf";
      embed.src = `${pdfUrl}#toolbar=0&navpanes=0`;
      embedWrap.appendChild(embed);
      root.appendChild(embedWrap);
    } else {
      const layout = document.createElement("div");
      layout.className = "pptx-layout";

      const thumbs = document.createElement("div");
      thumbs.className = "pptx-thumbs pdf-thumbs";
      thumbs.setAttribute("aria-label", t("pdf.thumbsAria"));

      pages.forEach((p, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "slide-thumb";
        if (idx === state.pdfPageIdx) btn.setAttribute("aria-current", "page");
        const lead = p.textLines[0] ? p.textLines[0].text : `Page ${p.pageNumber}`;
        btn.innerHTML = `
          <div class="pdf-thumb-preview">
            <div class="slide-thumb-title">${escapeHtml(lead)}</div>
            <div class="slide-thumb-bars">
              <div class="slide-thumb-bar" style="width:88%"></div>
              <div class="slide-thumb-bar" style="width:72%"></div>
              <div class="slide-thumb-bar" style="width:80%"></div>
              <div class="slide-thumb-bar" style="width:54%"></div>
            </div>
          </div>
          <div class="slide-thumb-meta">
            <span>P.${p.pageNumber}</span>
            <span>${p.pageObj.id} 0 obj</span>
          </div>
        `;
        btn.addEventListener("click", () => {
          state.pdfPageIdx = idx;
          renderPreview();
        });
        thumbs.appendChild(btn);
      });
      layout.appendChild(thumbs);

      const stageWrap = document.createElement("div");
      stageWrap.className = "pptx-stage-wrap";

      const stage = document.createElement("div");
      stage.className = "pdf-stage";

      if (curPage) {
        const sheet = document.createElement("article");
        sheet.className = "pdf-page-sheet";
        if (state.pdfZoomMode === "manual") {
          sheet.style.transform = `scale(${state.pdfManualZoom})`;
          sheet.style.transformOrigin = "top center";
        }

        for (const ln of curPage.textLines) {
          const lineEl = document.createElement("div");
          let cls = "pdf-line-body";
          if (ln.fontSize >= 14) cls = "pdf-line-title";
          else if (ln.fontSize >= 11.5 && ln.isBold) cls = "pdf-line-section";
          else if (ln.y < 80) cls = "pdf-line-footer";
          else if (ln.y > 760 && ln.fontSize <= 9.5) cls = "pdf-line-subhead";
          else if (ln.isMono) cls = "pdf-line-mono";
          lineEl.className = cls;
          lineEl.textContent = ln.text;
          sheet.appendChild(lineEl);
        }
        stage.appendChild(sheet);
      }

      stageWrap.appendChild(stage);

      // Bottom Navigation + Object & Hex Linkage
      const controls = document.createElement("div");
      controls.className = "pptx-controls";

      const navGroup = document.createElement("div");
      navGroup.className = "hex-toolbar-group";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "btn btn-icon-sm btn-outline";
      prevBtn.setAttribute("aria-label", t("pdf.prevPage"));
      prevBtn.disabled = state.pdfPageIdx <= 0;
      prevBtn.innerHTML = ICONS.chevronLeft;
      prevBtn.addEventListener("click", () => {
        state.pdfPageIdx--;
        renderPreview();
      });

      const pageBadge = document.createElement("span");
      pageBadge.className = "badge badge-mono badge-outline";
      pageBadge.textContent = `${pages.length ? state.pdfPageIdx + 1 : 0} / ${pages.length}`;

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn-icon-sm btn-outline";
      nextBtn.setAttribute("aria-label", t("pdf.nextPage"));
      nextBtn.disabled = state.pdfPageIdx >= pages.length - 1;
      nextBtn.innerHTML = ICONS.chevronRightLg;
      nextBtn.addEventListener("click", () => {
        state.pdfPageIdx++;
        renderPreview();
      });

      navGroup.appendChild(prevBtn);
      navGroup.appendChild(pageBadge);
      navGroup.appendChild(nextBtn);

      const linkGroup = document.createElement("div");
      linkGroup.className = "hex-toolbar-group";

      if (curPage) {
        const objBtn = document.createElement("button");
        objBtn.type = "button";
        objBtn.className = "btn btn-outline text-toolbar-btn";
        objBtn.innerHTML = `${ICONS.layers}<span>${escapeHtml(t("pdf.inspectObj"))} (${curPage.pageObj.id} 0 obj)</span>`;
        objBtn.addEventListener("click", () => {
          state.pdfObjectFilter = "all";
          const targetIdx = parsed.structureItems.findIndex((it) => it.tag === curPage.pageObj.tag);
          state.pdfExpandedObjIdx = targetIdx >= 0 ? targetIdx : 0;
          state.activeViewerTab = "pdf-objects";
          renderPreview();
        });

        const hexBtn = document.createElement("button");
        hexBtn.type = "button";
        hexBtn.className = "btn btn-outline text-toolbar-btn";
        hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("pptx.locateZipBytes"))}</span>`;
        hexBtn.addEventListener("click", () => {
          const targetObj = curPage.streamObj || curPage.pageObj;
          jumpToHexRange(file, targetObj.offset, targetObj.endOffset);
        });

        linkGroup.appendChild(objBtn);
        linkGroup.appendChild(hexBtn);
      }

      controls.appendChild(navGroup);
      controls.appendChild(linkGroup);
      stageWrap.appendChild(controls);
      layout.appendChild(stageWrap);
      root.appendChild(layout);
    }

    els.previewBody.appendChild(root);
  }

  function renderPdfObjectsViewer(file) {
    const parsed = parsePdfBytes(file.bytes, state.settings.language);
    if (!parsed.ok) {
      renderFormatErrorState(file, {
        expectedFormat: "pdf",
        reason: parsed.reason,
        expectedMagic: parsed.expectedMagic,
        foundHex: parsed.foundHex,
        detectedMagicFormat: parsed.detectedMagicFormat,
      });
      return;
    }

    const totalLen = Math.max(1, parsed.totalBytes);
    const container = document.createElement("div");
    container.className = "chunks-view";

    const barMap = document.createElement("div");
    barMap.className = "chunk-bar-map";

    const hdr = parsed.header;
    const hdrSeg = document.createElement("div");
    hdrSeg.className = "chunk-bar-seg is-critical";
    hdrSeg.style.flexGrow = String(Math.max(hdr.length, totalLen * 0.03));
    hdrSeg.title = hdr.title;
    hdrSeg.addEventListener("click", () => jumpToHexRange(file, 0, hdr.length - 1));
    barMap.appendChild(hdrSeg);

    parsed.structureItems.forEach((item, idx) => {
      const seg = document.createElement("div");
      seg.className = `chunk-bar-seg${item.isCritical ? " is-critical" : ""}${state.pdfExpandedObjIdx === idx ? " is-active" : ""}`;
      seg.style.flexGrow = String(Math.max(item.totalSize, totalLen * 0.03));
      seg.title = `${item.tag} (${item.totalSize} B)`;
      seg.addEventListener("click", () => {
        state.pdfObjectFilter = "all";
        state.pdfExpandedObjIdx = idx;
        renderPreview();
      });
      barMap.appendChild(seg);
    });
    container.appendChild(barMap);

    // Filter Row
    const filterRow = document.createElement("div");
    filterRow.className = "pptx-pkg-filter-row";
    const segGroup = document.createElement("div");
    segGroup.className = "seg-control";
    segGroup.setAttribute("role", "group");
    const filterDefs = [
      { id: "all", label: t("pdf.filterAll") },
      { id: "page", label: t("pdf.filterPages") },
      { id: "stream", label: t("pdf.filterStreams") },
      { id: "meta", label: t("pdf.filterMeta") },
      { id: "xref", label: t("pdf.filterXref") },
    ];
    for (const f of filterDefs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = f.label;
      btn.setAttribute("aria-pressed", String(state.pdfObjectFilter === f.id));
      btn.addEventListener("click", () => {
        state.pdfObjectFilter = f.id;
        renderPreview();
      });
      segGroup.appendChild(btn);
    }

    const matchesPdfFilter = (it) => {
      if (state.pdfObjectFilter === "all") return true;
      if (state.pdfObjectFilter === "meta") return it.category === "font" || it.category === "meta";
      return it.category === state.pdfObjectFilter;
    };

    const visibleItems = parsed.structureItems
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => matchesPdfFilter(item));

    const countBadge = document.createElement("span");
    countBadge.className = "badge badge-mono badge-outline";
    countBadge.textContent = t("pdf.objectsCount", { count: visibleItems.length });
    filterRow.appendChild(segGroup);
    filterRow.appendChild(countBadge);
    container.appendChild(filterRow);

    const list = document.createElement("div");
    list.className = "chunk-list";

    if (state.pdfObjectFilter === "all") {
      const sigCard = document.createElement("div");
      sigCard.className = "chunk-card";
      sigCard.innerHTML = `
        <button type="button" class="chunk-card-header">
          <span class="chunk-header-left">
            <span class="chunk-type-tag is-critical">${escapeHtml(hdr.tag)}</span>
            <span class="chunk-summary" style="font-family:var(--font-mono)">${escapeHtml(hdr.hex)}</span>
          </span>
          <span class="chunk-header-right">
            <span>0x0000–${formatHexOffset(hdr.length - 1)}</span>
            <span>${hdr.length} B</span>
          </span>
        </button>
      `;
      sigCard.querySelector("button").addEventListener("click", () => jumpToHexRange(file, 0, hdr.length - 1));
      list.appendChild(sigCard);
    }

    for (const { item, idx } of visibleItems) {
      const isExpanded = state.pdfExpandedObjIdx === idx;
      const card = document.createElement("div");
      card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;
      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "chunk-card-header";
      headerBtn.setAttribute("aria-expanded", String(isExpanded));
      headerBtn.innerHTML = `
        <span class="chunk-header-left">
          <span class="chunk-type-tag${item.isCritical ? " is-critical" : ""}">${escapeHtml(item.tag)}</span>
          <span class="chunk-summary">${escapeHtml(item.summary)}</span>
        </span>
        <span class="chunk-header-right">
          <span>${formatHexOffset(item.offset)}–${formatHexOffset(item.endOffset)}</span>
          <span>${item.totalSize} B</span>
        </span>
      `;
      headerBtn.addEventListener("click", () => {
        state.pdfExpandedObjIdx = isExpanded ? -1 : idx;
        renderPreview();
      });
      card.appendChild(headerBtn);

      if (isExpanded) {
        const body = document.createElement("div");
        body.className = "chunk-card-body";
        if (item.fields && item.fields.length > 0) {
          const fg = document.createElement("div");
          fg.className = "chunk-fields";
          for (const f of item.fields) {
            const d = document.createElement("div");
            d.className = "chunk-field";
            d.innerHTML = `<span class="chunk-field-label">${escapeHtml(f.label)}</span><span class="chunk-field-val">${escapeHtml(f.value)}</span>`;
            fg.appendChild(d);
          }
          body.appendChild(fg);
        }

        const snippetText = item.hasStream && item.streamText
          ? `${item.dictPart}\nstream\n${item.streamText.slice(0, 320)}${item.streamText.length > 320 ? "\n…" : ""}`
          : (item.dictPart || "").slice(0, 360);
        if (snippetText) {
          const strip = document.createElement("pre");
          strip.className = "chunk-raw-strip pdf-dict-snippet";
          strip.textContent = snippetText;
          body.appendChild(strip);
        }

        const actions = document.createElement("div");
        actions.className = "chunk-card-actions";
        const jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.className = "btn btn-outline";
        jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("png.locateInHex"))}</span>`;
        jumpBtn.addEventListener("click", () => jumpToHexRange(file, item.offset, item.endOffset));
        actions.appendChild(jumpBtn);
        body.appendChild(actions);
        card.appendChild(body);
      }
      list.appendChild(card);
    }

    container.appendChild(list);
    els.previewBody.appendChild(container);
  }

  // --------------------------------------------------------------------------
  // Viewer 10: Generic ZIP Archive Internal File Preview & Binary Container
  // --------------------------------------------------------------------------
  function buildZipTreeNodes(entries) {
    const root = { name: "", path: "", dirs: new Map(), files: [] };
    for (const entry of entries) {
      const parts = entry.name.split("/").filter(Boolean);
      let cur = root;
      for (let i = 0; i < parts.length - 1; i++) {
        const seg = parts[i];
        const dirPath = cur.path ? `${cur.path}/${seg}` : seg;
        if (!cur.dirs.has(seg)) {
          cur.dirs.set(seg, { name: seg, path: dirPath, dirs: new Map(), files: [] });
        }
        cur = cur.dirs.get(seg);
      }
      cur.files.push({ ...entry, baseName: parts[parts.length - 1] || entry.name });
    }
    return root;
  }

  function flattenZipTree(dirNode, depth, collapsedSet, forceExpand, out = []) {
    const subDirs = [...dirNode.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
    for (const d of subDirs) {
      const isCollapsed = !forceExpand && collapsedSet.has(d.path);
      out.push({ kind: "dir", name: d.name, path: d.path, depth, isCollapsed });
      if (!isCollapsed) {
        flattenZipTree(d, depth + 1, collapsedSet, forceExpand, out);
      }
    }
    const subFiles = [...dirNode.files].sort((a, b) => a.baseName.localeCompare(b.baseName));
    for (const f of subFiles) {
      out.push({ kind: "file", entry: f, baseName: f.baseName, depth });
    }
    return out;
  }

  function getZipEntryIcon(entry) {
    if (entry.entryKind === "image") return ICONS.fileImage;
    if (entry.entryKind === "markdown") return ICONS.fileMarkdown;
    if (entry.entryKind === "csv") return ICONS.fileSheet;
    if (entry.entryKind === "code") return ICONS.fileCode;
    if (entry.entryKind === "text") return ICONS.fileText;
    return ICONS.fileBinary;
  }

  function renderZipFilesViewer(file) {
    const zip = parseZipEntries(file.bytes);
    if (!zip) {
      renderFormatErrorState(file, {
        expectedFormat: "zip",
        reason: state.settings.language === "en"
          ? "Header does not match ZIP signature (50 4B 03 04 / 50 4B 05 06)."
          : "文件头不符合 ZIP 归档签名 (50 4B 03 04 / 50 4B 05 06)，无法解析包内目录。",
        expectedMagic: "50 4B 03 04 (PK\\x03\\x04)",
        foundHex: detectMagicLabel(file.bytes),
        detectedMagicFormat: detectContainerOrImageMagic(file.bytes),
      });
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "pptx-pkg-view";

    // Top Proportional Byte Layout Bar + Search & Kind Filter
    const topBar = document.createElement("div");
    topBar.className = "pptx-pkg-top";

    const barMap = document.createElement("div");
    barMap.className = "chunk-bar-map";
    for (const rec of zip.records) {
      const seg = document.createElement("div");
      const isActiveEntry = rec.kind === "lfh" && rec.name === state.zipSelectedEntry;
      seg.className = `chunk-bar-seg${rec.kind === "eocd" ? " is-critical" : rec.kind === "cd" ? " is-slide-seg" : ""}${isActiveEntry ? " is-active" : ""}`;
      seg.style.flexGrow = String(Math.max(rec.totalSize, zip.totalBytes * 0.025));
      seg.title = `${rec.tag}: ${rec.summary}`;
      seg.addEventListener("click", () => {
        if (rec.kind === "lfh") {
          state.zipKindFilter = "all";
          state.zipFilterQuery = "";
          state.zipSelectedEntry = rec.name;
          renderPreview();
        } else {
          jumpToHexRange(file, rec.offset, Math.max(rec.offset, rec.offset + rec.totalSize - 1));
        }
      });
      barMap.appendChild(seg);
    }
    topBar.appendChild(barMap);

    const filterRow = document.createElement("div");
    filterRow.className = "pptx-pkg-filter-row zip-toolbar-row";

    const leftControls = document.createElement("div");
    leftControls.className = "hex-toolbar-group";

    const searchWrap = document.createElement("div");
    searchWrap.className = "text-find-wrap";
    searchWrap.innerHTML = `<span class="text-find-icon">${ICONS.search}</span>`;
    const searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.className = "input zip-search-input";
    searchInput.placeholder = t("zip.searchPlaceholder");
    searchInput.value = state.zipFilterQuery;
    searchInput.setAttribute("aria-label", t("zip.searchAria"));
    searchInput.autocomplete = "off";
    searchWrap.appendChild(searchInput);
    leftControls.appendChild(searchWrap);

    const segGroup = document.createElement("div");
    segGroup.className = "seg-control";
    segGroup.setAttribute("role", "group");
    for (const f of [
      { id: "all", label: t("zip.filterAll") },
      { id: "text", label: t("zip.filterText") },
      { id: "image", label: t("zip.filterImage") },
      { id: "binary", label: t("zip.filterBinary") },
    ]) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "seg-btn";
      btn.textContent = f.label;
      btn.setAttribute("aria-pressed", String(state.zipKindFilter === f.id));
      btn.addEventListener("click", () => {
        state.zipKindFilter = f.id;
        renderZipMasterDetail();
        segGroup.querySelectorAll(".seg-btn").forEach((b, bi) => {
          b.setAttribute("aria-pressed", String(["all", "text", "image", "binary"][bi] === state.zipKindFilter));
        });
      });
      segGroup.appendChild(btn);
    }
    leftControls.appendChild(segGroup);

    const savedTotalPct =
      zip.totalUncompressed > 0 && zip.totalCompressed < zip.totalUncompressed
        ? Math.round((1 - zip.totalCompressed / zip.totalUncompressed) * 100)
        : 0;
    const summaryBadge = document.createElement("span");
    summaryBadge.className = "badge badge-mono badge-outline";
    summaryBadge.textContent = t("zip.summaryBadge", {
      count: zip.entries.length,
      ratio: savedTotalPct > 0 ? t("zip.savedPct", { pct: savedTotalPct }) : t("zip.storedLabel"),
    });

    filterRow.appendChild(leftControls);
    filterRow.appendChild(summaryBadge);
    topBar.appendChild(filterRow);
    wrap.appendChild(topBar);

    const split = document.createElement("div");
    split.className = "pptx-pkg-split";

    const listEl = document.createElement("div");
    listEl.className = "pptx-pkg-list zip-tree-list";
    listEl.setAttribute("role", "tree");

    const inspectorEl = document.createElement("div");
    inspectorEl.className = "pptx-pkg-inspector";

    split.appendChild(listEl);
    split.appendChild(inspectorEl);
    wrap.appendChild(split);

    function matchesZipEntry(entry) {
      const q = state.zipFilterQuery.trim().toLowerCase();
      if (q && !entry.name.toLowerCase().includes(q)) return false;
      if (state.zipKindFilter === "all") return true;
      if (state.zipKindFilter === "image") return entry.entryKind === "image";
      if (state.zipKindFilter === "binary") return entry.entryKind === "binary";
      return ["text", "code", "markdown", "csv"].includes(entry.entryKind);
    }

    function renderInspector(selected) {
      inspectorEl.innerHTML = "";
      if (!selected) {
        inspectorEl.innerHTML = `<div class="preview-empty"><span>${escapeHtml(t("pptx.zipSelectEntry"))}</span></div>`;
        return;
      }

      const inspHead = document.createElement("div");
      inspHead.className = "pptx-pkg-insp-head";

      const ratioBadge = selected.ratioPct > 0 ? `${selected.methodLabel} -${selected.ratioPct}%` : selected.methodLabel;
      const supportsRichPreview = selected.entryKind === "markdown" || selected.entryKind === "csv";

      const metaSide = document.createElement("div");
      metaSide.className = "pptx-pkg-insp-meta";
      metaSide.innerHTML = `
        <span class="pptx-pkg-insp-name" title="${escapeHtml(selected.name)}">${escapeHtml(selected.name)}</span>
        <span class="badge badge-mono">${escapeHtml(ratioBadge)}</span>
        <span class="badge badge-mono badge-outline">${formatBytes(selected.compressedSize)} → ${formatBytes(selected.uncompressedSize)}</span>
        <span class="badge badge-mono badge-outline">${formatHexOffset(selected.offset)}–${formatHexOffset(selected.endOffset)}</span>
      `;

      const actionSide = document.createElement("div");
      actionSide.className = "hex-toolbar-group";

      if (supportsRichPreview) {
        const subSeg = document.createElement("div");
        subSeg.className = "seg-control";
        for (const m of [
          { id: "preview", label: t("zip.subPreview") },
          { id: "source", label: t("zip.subSource") },
        ]) {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = "seg-btn";
          sb.textContent = m.label;
          sb.setAttribute("aria-pressed", String(state.zipEntrySubView === m.id));
          sb.addEventListener("click", () => {
            state.zipEntrySubView = m.id;
            renderInspector(selected);
          });
          subSeg.appendChild(sb);
        }
        actionSide.appendChild(subSeg);
      }

      if (detectTextInfo(selected.payload).isText) {
        const cpBtn = document.createElement("button");
        cpBtn.type = "button";
        cpBtn.className = "btn btn-icon-sm btn-outline";
        cpBtn.title = t("text.copy");
        cpBtn.setAttribute("aria-label", t("text.copy"));
        cpBtn.innerHTML = ICONS.copy;
        cpBtn.addEventListener("click", () => copyPlainText(decodeTextBytes(selected.payload)));
        actionSide.appendChild(cpBtn);
      }

      const hexBtn = document.createElement("button");
      hexBtn.type = "button";
      hexBtn.className = "btn btn-outline text-toolbar-btn";
      hexBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("png.locateInHex"))}</span>`;
      hexBtn.addEventListener("click", () => jumpToHexRange(file, selected.offset, selected.endOffset));
      actionSide.appendChild(hexBtn);

      inspHead.appendChild(metaSide);
      inspHead.appendChild(actionSide);
      inspectorEl.appendChild(inspHead);

      const inspBody = document.createElement("div");
      inspBody.className = "pptx-pkg-insp-body";
      renderArchiveEntryInspectorBody(inspBody, file.id, selected, true);
      inspectorEl.appendChild(inspBody);
    }

    function renderZipMasterDetail() {
      listEl.innerHTML = "";
      const filtered = zip.entries.filter(matchesZipEntry);
      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="qa-empty" style="padding:16px 8px;text-align:center">${escapeHtml(t("zip.noMatch"))}</div>`;
        renderInspector(null);
        return;
      }

      if (!filtered.some((e) => e.name === state.zipSelectedEntry)) {
        state.zipSelectedEntry = filtered[0].name;
      }

      const treeRoot = buildZipTreeNodes(filtered);
      const forceExpand = Boolean(state.zipFilterQuery.trim()) || state.zipKindFilter !== "all";
      const flatItems = flattenZipTree(treeRoot, 0, state.zipCollapsedDirs, forceExpand);

      for (const item of flatItems) {
        if (item.kind === "dir") {
          const dirBtn = document.createElement("button");
          dirBtn.type = "button";
          dirBtn.className = "pptx-pkg-item zip-dir-item";
          dirBtn.setAttribute("role", "treeitem");
          dirBtn.setAttribute("aria-expanded", String(!item.isCollapsed));
          dirBtn.style.paddingLeft = `${6 + item.depth * 12}px`;
          dirBtn.innerHTML = `
            <span class="pptx-pkg-item-main">
              <span class="zip-dir-chev${item.isCollapsed ? "" : " is-open"}">${ICONS.chevronRight}</span>
              <span class="node-icon is-folder">${item.isCollapsed ? ICONS.folder : ICONS.folderOpen}</span>
              <span class="pptx-pkg-path">${escapeHtml(item.name)}</span>
            </span>
          `;
          dirBtn.addEventListener("click", () => {
            if (state.zipCollapsedDirs.has(item.path)) state.zipCollapsedDirs.delete(item.path);
            else state.zipCollapsedDirs.add(item.path);
            renderZipMasterDetail();
          });
          listEl.appendChild(dirBtn);
        } else {
          const entry = item.entry;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "pptx-pkg-item";
          btn.setAttribute("role", "treeitem");
          btn.setAttribute("aria-selected", String(entry.name === state.zipSelectedEntry));
          btn.style.paddingLeft = `${10 + item.depth * 12}px`;
          btn.innerHTML = `
            <span class="pptx-pkg-item-main">
              <span class="node-icon">${getZipEntryIcon(entry)}</span>
              <span class="pptx-pkg-path" title="${escapeHtml(entry.name)}">${escapeHtml(item.baseName)}</span>
            </span>
            <span class="pptx-pkg-size">${formatBytes(entry.uncompressedSize)}</span>
          `;
          btn.addEventListener("click", () => {
            state.zipSelectedEntry = entry.name;
            renderZipMasterDetail();
          });
          listEl.appendChild(btn);
        }
      }

      const selected = zip.entries.find((e) => e.name === state.zipSelectedEntry) || filtered[0];
      renderInspector(selected);
    }

    searchInput.addEventListener("input", () => {
      state.zipFilterQuery = searchInput.value;
      renderZipMasterDetail();
    });

    renderZipMasterDetail();
    els.previewBody.appendChild(wrap);
  }

  function renderZipStructureViewer(file) {
    const zip = parseZipEntries(file.bytes);
    if (!zip) {
      renderFormatErrorState(file, {
        expectedFormat: "zip",
        reason: state.settings.language === "en"
          ? "Header does not match ZIP signature (50 4B 03 04 / 50 4B 05 06)."
          : "文件头不符合 ZIP 归档签名 (50 4B 03 04 / 50 4B 05 06)。",
        expectedMagic: "50 4B 03 04 (PK\\x03\\x04)",
        foundHex: detectMagicLabel(file.bytes),
        detectedMagicFormat: detectContainerOrImageMagic(file.bytes),
      });
      return;
    }

    const totalLen = Math.max(1, zip.totalBytes);
    const container = document.createElement("div");
    container.className = "chunks-view";

    const barMap = document.createElement("div");
    barMap.className = "chunk-bar-map";
    zip.records.forEach((rec, idx) => {
      const seg = document.createElement("div");
      seg.className = `chunk-bar-seg${rec.isCritical ? " is-critical" : " is-slide-seg"}${state.expandedChunkIdx === idx ? " is-active" : ""}`;
      seg.style.flexGrow = String(Math.max(rec.totalSize, totalLen * 0.03));
      seg.title = `${rec.tag}: ${rec.summary}`;
      seg.addEventListener("click", () => {
        state.expandedChunkIdx = idx;
        renderPreview();
      });
      barMap.appendChild(seg);
    });
    container.appendChild(barMap);

    const list = document.createElement("div");
    list.className = "chunk-list";

    zip.records.forEach((rec, idx) => {
      const isExpanded = state.expandedChunkIdx === idx;
      const endOffset = Math.max(rec.offset, rec.offset + rec.totalSize - 1);
      const card = document.createElement("div");
      card.className = `chunk-card${isExpanded ? " is-expanded" : ""}`;

      const headerBtn = document.createElement("button");
      headerBtn.type = "button";
      headerBtn.className = "chunk-card-header";
      headerBtn.setAttribute("aria-expanded", String(isExpanded));
      headerBtn.innerHTML = `
        <span class="chunk-header-left">
          <span class="chunk-type-tag${rec.isCritical ? " is-critical" : ""}">${escapeHtml(rec.tag)}</span>
          <span class="chunk-summary">${escapeHtml(rec.summary)}</span>
        </span>
        <span class="chunk-header-right">
          <span>${formatHexOffset(rec.offset)}–${formatHexOffset(endOffset)}</span>
          <span>${rec.totalSize} B</span>
        </span>
      `;
      headerBtn.addEventListener("click", () => {
        state.expandedChunkIdx = isExpanded ? -1 : idx;
        renderPreview();
      });
      card.appendChild(headerBtn);

      if (isExpanded) {
        const body = document.createElement("div");
        body.className = "chunk-card-body";

        const fg = document.createElement("div");
        fg.className = "chunk-fields";
        for (const f of rec.fields) {
          const d = document.createElement("div");
          d.className = "chunk-field";
          d.innerHTML = `<span class="chunk-field-label">${escapeHtml(f.label)}</span><span class="chunk-field-val">${escapeHtml(f.value)}</span>`;
          fg.appendChild(d);
        }
        body.appendChild(fg);

        if (rec.rawParts && rec.rawParts.length > 0) {
          const rawStrip = document.createElement("div");
          rawStrip.className = "chunk-raw-strip";
          rawStrip.innerHTML = rec.rawParts
            .map((p) => `<span class="chunk-raw-part-${p.cls}" title="${escapeHtml(p.title)}">${escapeHtml(p.hex)}</span>`)
            .join(" ");
          body.appendChild(rawStrip);
        }

        const actions = document.createElement("div");
        actions.className = "chunk-card-actions";
        if (rec.kind === "lfh" && !rec.name.endsWith("/")) {
          const openEntryBtn = document.createElement("button");
          openEntryBtn.type = "button";
          openEntryBtn.className = "btn btn-outline";
          openEntryBtn.innerHTML = `${ICONS.eye}<span>${escapeHtml(t("zip.openInFiles"))}</span>`;
          openEntryBtn.addEventListener("click", () => {
            state.zipSelectedEntry = rec.name;
            state.zipKindFilter = "all";
            state.zipFilterQuery = "";
            state.activeViewerTab = "zip-files";
            renderPreview();
          });
          actions.appendChild(openEntryBtn);
        }

        const jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.className = "btn btn-outline";
        jumpBtn.innerHTML = `${ICONS.crosshair}<span>${escapeHtml(t("png.locateInHex"))}</span>`;
        jumpBtn.addEventListener("click", () => jumpToHexRange(file, rec.offset, endOffset));
        actions.appendChild(jumpBtn);
        body.appendChild(actions);
        card.appendChild(body);
      }
      list.appendChild(card);
    });

    container.appendChild(list);
    els.previewBody.appendChild(container);
  }

  // ============================================================================
  // Settings Dialog, Language, Plugins, Theme, Palette, Default Folder & Icons
  // ============================================================================
  function loadSettings() {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        const rawPlugins = parsed.plugins && typeof parsed.plugins === "object" ? parsed.plugins : {};
        const mergedPlugins = { ...DEFAULT_SETTINGS.plugins };
        for (const k of Object.keys(DEFAULT_SETTINGS.plugins)) {
          if (k === "hex" || k === "text") {
            mergedPlugins[k] = true;
          } else if (rawPlugins[k] !== undefined) {
            mergedPlugins[k] = Boolean(rawPlugins[k]);
          }
        }
        const language = SUPPORTED_LANGUAGES.includes(parsed.language)
          ? parsed.language
          : DEFAULT_SETTINGS.language;
        const fontSize = clampFontSize(parsed.fontSize);
        state.settings = {
          ...DEFAULT_SETTINGS,
          ...parsed,
          language,
          fontSize,
          plugins: mergedPlugins,
        };
      }
    } catch {
      // Ignore storage restrictions on file://
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state.settings));
    } catch {
      // Ignore storage restrictions
    }
  }

  function collectAllFolders(node = state.root, prefix = "") {
    const pathLabel = prefix ? `${prefix} / ${node.name}` : node.name;
    const list = [{ id: node.id, label: pathLabel }];
    if (node.children) {
      for (const child of node.children) {
        if (child.kind === "folder") {
          list.push(...collectAllFolders(child, pathLabel));
        }
      }
    }
    return list;
  }

  function applySettingsToDocument() {
    const { themeMode, accent, iconTheme } = state.settings;
    const fontSize = clampFontSize(state.settings.fontSize);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const resolvedTheme = themeMode === "system" ? (prefersDark ? "dark" : "light") : themeMode;

    document.documentElement.setAttribute("data-theme", resolvedTheme);
    document.documentElement.setAttribute("data-accent", accent);
    document.documentElement.setAttribute("data-icon-theme", iconTheme);
    document.documentElement.style.setProperty("--ui-font-size", `${fontSize}px`);
    document.documentElement.style.setProperty("--ui-font-sm", `${Math.max(10, fontSize - 1)}px`);
    document.documentElement.style.setProperty("--ui-font-xs", `${Math.max(9, fontSize - 2)}px`);
  }

  function renderPluginSettings() {
    const pluginsState = state.settings.plugins || DEFAULT_SETTINGS.plugins;
    els.settingPluginList.innerHTML = "";

    const renderSinglePluginRow = (plugin) => {
      const enabled = plugin.locked ? true : Boolean(pluginsState[plugin.id]);
      const name = t(plugin.nameKey);

      const item = document.createElement("div");
      item.className = `plugin-item${enabled ? "" : " is-off"}`;

      const info = document.createElement("div");
      info.className = "plugin-item-info";

      const iconEl = document.createElement("span");
      iconEl.className = "plugin-item-icon";
      iconEl.innerHTML = plugin.icon;

      const nameEl = document.createElement("span");
      nameEl.className = "plugin-item-name";
      nameEl.textContent = name;

      const tagsEl = document.createElement("span");
      tagsEl.className = "plugin-item-tags";

      const extBadge = document.createElement("span");
      extBadge.className = "badge badge-mono";
      extBadge.textContent = plugin.extBadge;
      tagsEl.appendChild(extBadge);

      if (plugin.isDefault) {
        const defaultBadge = document.createElement("span");
        defaultBadge.className = "badge badge-outline plugin-lock-badge";
        defaultBadge.innerHTML = `${ICONS.lock}<span>${escapeHtml(t("plugins.defaultBadge"))}</span>`;
        tagsEl.appendChild(defaultBadge);
      }

      info.appendChild(iconEl);
      info.appendChild(nameEl);
      info.appendChild(tagsEl);

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "switch";
      toggleBtn.setAttribute("role", "switch");
      toggleBtn.setAttribute("aria-checked", String(enabled));
      toggleBtn.setAttribute("aria-label", t("plugins.toggleAria", { name }));
      toggleBtn.dataset.pluginId = plugin.id;

      if (plugin.locked) {
        toggleBtn.disabled = true;
        toggleBtn.title = t("plugins.lockedHint");
      }

      const thumb = document.createElement("span");
      thumb.className = "switch-thumb";
      thumb.setAttribute("aria-hidden", "true");
      toggleBtn.appendChild(thumb);

      item.appendChild(info);
      item.appendChild(toggleBtn);
      els.settingPluginList.appendChild(item);
    };

    const groupConfigs = {
      image: {
        openKey: "pluginImageGroupOpen",
        icon: ICONS.image,
        titleKey: "plugins.imageGroup",
        expandAriaKey: "plugins.groupExpandAria",
        toggleAriaKey: "plugins.groupToggleAria",
      },
      office: {
        openKey: "pluginOfficeGroupOpen",
        icon: ICONS.officeSuite,
        titleKey: "plugins.officeGroup",
        expandAriaKey: "plugins.officeGroupExpandAria",
        toggleAriaKey: "plugins.officeGroupToggleAria",
      },
    };
    const renderedGroups = new Set();

    for (const plugin of PREVIEW_PLUGINS) {
      if (plugin.group && groupConfigs[plugin.group]) {
        const gId = plugin.group;
        if (renderedGroups.has(gId)) continue;
        renderedGroups.add(gId);

        const cfg = groupConfigs[gId];
        const isOpen = Boolean(state[cfg.openKey]);
        const members = PREVIEW_PLUGINS.filter((p) => p.group === gId);
        const enabledCount = members.filter((p) => Boolean(pluginsState[p.id])).length;
        const anyEnabled = enabledCount > 0;
        const group = document.createElement("div");
        group.className = `plugin-group${isOpen ? " is-open" : ""}`;

        const header = document.createElement("div");
        header.className = "plugin-group-header";

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "plugin-group-trigger";
        trigger.dataset.pluginGroupToggle = gId;
        trigger.setAttribute("aria-expanded", String(isOpen));
        trigger.setAttribute("aria-label", t(cfg.expandAriaKey));
        trigger.innerHTML = `
          <span class="plugin-group-chevron">${ICONS.chevronRight}</span>
          <span class="plugin-item-icon">${cfg.icon}</span>
          <span class="plugin-item-name">${escapeHtml(t(cfg.titleKey))}</span>
          <span class="plugin-item-tags">
            <span class="badge badge-mono">${enabledCount}/${members.length}</span>
          </span>
        `;

        const masterToggle = document.createElement("button");
        masterToggle.type = "button";
        masterToggle.className = "switch";
        masterToggle.setAttribute("role", "switch");
        masterToggle.setAttribute("aria-checked", String(anyEnabled));
        masterToggle.setAttribute("aria-label", t(cfg.toggleAriaKey));
        masterToggle.dataset.pluginGroupMaster = gId;
        masterToggle.innerHTML = `<span class="switch-thumb" aria-hidden="true"></span>`;

        header.appendChild(trigger);
        header.appendChild(masterToggle);
        group.appendChild(header);

        if (isOpen) {
          const body = document.createElement("div");
          body.className = "plugin-group-body";
          const grid = document.createElement("div");
          grid.className = "plugin-sub-grid";

          for (const subPlugin of members) {
            const on = Boolean(pluginsState[subPlugin.id]);
            const subName = t(subPlugin.nameKey);
            const subItem = document.createElement("div");
            subItem.className = `plugin-sub-item${on ? "" : " is-off"}`;
            subItem.innerHTML = `
              <span class="plugin-sub-left">
                <span class="plugin-sub-name">${escapeHtml(subName)}</span>
                <span class="badge badge-mono badge-outline">${escapeHtml(subPlugin.extBadge)}</span>
              </span>
            `;

            const sw = document.createElement("button");
            sw.type = "button";
            sw.className = "switch switch-sm";
            sw.setAttribute("role", "switch");
            sw.setAttribute("aria-checked", String(on));
            sw.setAttribute("aria-label", t("plugins.toggleAria", { name: subName }));
            sw.dataset.pluginId = subPlugin.id;
            sw.innerHTML = `<span class="switch-thumb" aria-hidden="true"></span>`;
            subItem.appendChild(sw);
            grid.appendChild(subItem);
          }

          body.appendChild(grid);
          group.appendChild(body);
        }

        els.settingPluginList.appendChild(group);
        continue;
      }

      renderSinglePluginRow(plugin);
    }
  }

  function syncSettingsDialogUI() {
    const { language, themeMode, accent, fontSize, defaultFolderId, iconTheme } = state.settings;

    els.settingLanguage.value = language;

    els.settingThemeGroup.querySelectorAll("[data-theme-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.themeMode === themeMode));
    });

    els.settingAccentGroup.querySelectorAll("[data-accent]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.accent === accent));
    });

    const clampedSize = clampFontSize(fontSize);
    els.settingFontSize.value = String(clampedSize);
    els.btnFontSizeDec.disabled = clampedSize <= FONT_SIZE_MIN;
    els.btnFontSizeInc.disabled = clampedSize >= FONT_SIZE_MAX;

    els.settingIconGroup.querySelectorAll("[data-icon-theme]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.iconTheme === iconTheme));
    });

    // Populate folder dropdown dynamically so new/renamed folders appear
    const folders = collectAllFolders();
    els.settingDefaultFolder.innerHTML = "";
    const validId = folders.some((f) => f.id === defaultFolderId) ? defaultFolderId : "root";
    state.settings.defaultFolderId = validId;

    for (const f of folders) {
      const opt = document.createElement("option");
      opt.value = f.id;
      opt.textContent = f.label;
      if (f.id === validId) opt.selected = true;
      els.settingDefaultFolder.appendChild(opt);
    }

    renderPluginSettings();
  }

  function openSettingsDialog() {
    closeContextMenu();
    syncSettingsDialogUI();
    els.settingsBackdrop.hidden = false;
    requestAnimationFrame(() => {
      els.settingLanguage.focus();
    });
  }

  function closeSettingsDialog() {
    if (els.settingsBackdrop.hidden) return;
    els.settingsBackdrop.hidden = true;
    els.btnSettings.focus();
  }

  function initSettings() {
    loadSettings();
    applySettingsToDocument();
    applyStaticI18n();

    // Follow OS theme changes when themeMode === "system"
    if (window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onMqChange = () => {
        if (state.settings.themeMode === "system") applySettingsToDocument();
      };
      if (mq.addEventListener) mq.addEventListener("change", onMqChange);
    }

    els.btnSettings.addEventListener("click", openSettingsDialog);
    els.btnSettingsClose.addEventListener("click", closeSettingsDialog);
    els.btnSettingsDone.addEventListener("click", closeSettingsDialog);

    els.settingsBackdrop.addEventListener("click", (e) => {
      if (e.target === els.settingsBackdrop) closeSettingsDialog();
    });

    els.settingLanguage.addEventListener("change", () => {
      const nextLang = els.settingLanguage.value;
      if (!SUPPORTED_LANGUAGES.includes(nextLang)) return;
      state.settings.language = nextLang;
      saveSettings();
      applyStaticI18n();
      syncSettingsDialogUI();
      renderAll();
    });

    els.settingThemeGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-theme-mode]");
      if (!btn) return;
      state.settings.themeMode = btn.dataset.themeMode;
      applySettingsToDocument();
      syncSettingsDialogUI();
      saveSettings();
    });

    els.settingAccentGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-accent]");
      if (!btn) return;
      state.settings.accent = btn.dataset.accent;
      applySettingsToDocument();
      syncSettingsDialogUI();
      saveSettings();
    });

    const commitFontSize = (rawValue) => {
      state.settings.fontSize = clampFontSize(rawValue);
      applySettingsToDocument();
      syncSettingsDialogUI();
      saveSettings();
    };

    els.settingFontSize.addEventListener("input", () => {
      const raw = els.settingFontSize.value.trim();
      if (raw === "") return;
      const n = Number(raw);
      if (Number.isFinite(n) && n >= FONT_SIZE_MIN && n <= FONT_SIZE_MAX) {
        state.settings.fontSize = Math.round(n);
        applySettingsToDocument();
        els.btnFontSizeDec.disabled = state.settings.fontSize <= FONT_SIZE_MIN;
        els.btnFontSizeInc.disabled = state.settings.fontSize >= FONT_SIZE_MAX;
        saveSettings();
      }
    });

    els.settingFontSize.addEventListener("change", () => {
      commitFontSize(els.settingFontSize.value);
    });

    els.settingFontSize.addEventListener("blur", () => {
      commitFontSize(els.settingFontSize.value);
    });

    els.btnFontSizeDec.addEventListener("click", () => {
      commitFontSize(clampFontSize(state.settings.fontSize) - 1);
    });

    els.btnFontSizeInc.addEventListener("click", () => {
      commitFontSize(clampFontSize(state.settings.fontSize) + 1);
    });

    els.settingIconGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-icon-theme]");
      if (!btn) return;
      state.settings.iconTheme = btn.dataset.iconTheme;
      applySettingsToDocument();
      syncSettingsDialogUI();
      saveSettings();
      renderQuickAccess();
      renderTreeTableBody();
      renderPreview();
    });

    els.settingDefaultFolder.addEventListener("change", () => {
      state.settings.defaultFolderId = els.settingDefaultFolder.value;
      saveSettings();
      renderNav();
      showToast(t("toast.defaultFolderUpdated"));
    });

    els.btnSetCurrentDefault.addEventListener("click", () => {
      state.settings.defaultFolderId = state.currentFolderId;
      syncSettingsDialogUI();
      saveSettings();
      renderNav();
      const hit = findNodeById(state.currentFolderId);
      showToast(t("toast.defaultFolderSet", { name: hit ? hit.node.name : "Workspace" }));
    });

    els.settingPluginList.addEventListener("click", (e) => {
      const expandBtn = e.target.closest("[data-plugin-group-toggle]");
      if (expandBtn) {
        const gId = expandBtn.dataset.pluginGroupToggle;
        if (gId === "office") state.pluginOfficeGroupOpen = !state.pluginOfficeGroupOpen;
        else state.pluginImageGroupOpen = !state.pluginImageGroupOpen;
        renderPluginSettings();
        return;
      }

      const masterBtn = e.target.closest("[data-plugin-group-master]");
      if (masterBtn) {
        const groupName = masterBtn.dataset.pluginGroupMaster;
        const members = PREVIEW_PLUGINS.filter((p) => p.group === groupName && !p.locked);
        const anyOn = members.some((p) => Boolean(state.settings.plugins[p.id]));
        const nextVal = !anyOn;
        for (const p of members) {
          state.settings.plugins[p.id] = nextVal;
        }
        saveSettings();
        renderPluginSettings();
        const selHit = findNodeById(state.selectedId);
        if (selHit && selHit.node.kind === "file" && nextVal && state.activeViewerTab === "hex") {
          const viewers = getViewersForFile(selHit.node);
          if (viewers.length > 0 && viewers[0].id !== "hex") {
            state.activeViewerTab = viewers[0].id;
          }
        }
        renderPreview();
        return;
      }

      const btn = e.target.closest("[data-plugin-id]");
      if (!btn) return;
      const id = btn.dataset.pluginId;
      const pluginDef = PREVIEW_PLUGINS.find((p) => p.id === id);
      if (!pluginDef || pluginDef.locked) return;

      const nextEnabled = !state.settings.plugins[id];
      state.settings.plugins[id] = nextEnabled;
      saveSettings();
      renderPluginSettings();

      const selHit = findNodeById(state.selectedId);
      if (selHit && selHit.node.kind === "file" && nextEnabled && state.activeViewerTab === "hex") {
        const viewers = getViewersForFile(selHit.node);
        if (viewers.length > 0 && viewers[0].id !== "hex") {
          state.activeViewerTab = viewers[0].id;
        }
      }
      renderPreview();
    });

    els.btnSettingsReset.addEventListener("click", () => {
      state.settings = {
        ...DEFAULT_SETTINGS,
        plugins: { ...DEFAULT_SETTINGS.plugins },
      };
      applySettingsToDocument();
      applyStaticI18n();
      syncSettingsDialogUI();
      saveSettings();
      renderAll();
      showToast(t("toast.settingsReset"));
    });

    // Apply default startup folder on initial load if not root
    if (state.settings.defaultFolderId && state.settings.defaultFolderId !== "root") {
      const hit = findNodeById(state.settings.defaultFolderId);
      if (hit && hit.node.kind === "folder") {
        state.currentFolderId = hit.node.id;
        state.history = [hit.node.id];
        state.historyIndex = 0;
        const firstFile = (hit.node.children || []).find((c) => c.kind === "file");
        state.selectedId = firstFile ? firstFile.id : (hit.node.children[0] ? hit.node.children[0].id : hit.node.id);
      }
    }
  }

  function initSplitResizer() {
    let dragging = false;

    function setExplorerRatio(pct) {
      const clamped = Math.max(26, Math.min(72, pct));
      els.paneExplorer.style.flex = `0 0 ${clamped}%`;
    }

    els.splitHandle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      dragging = true;
      els.splitHandle.classList.add("is-dragging");
      document.body.style.cursor = "col-resize";
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const rect = els.workspace.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setExplorerRatio(pct);
    });

    window.addEventListener("mouseup", () => {
      if (dragging) {
        dragging = false;
        els.splitHandle.classList.remove("is-dragging");
        document.body.style.cursor = "";
      }
      state.hexDragging = false;
    });

    els.splitHandle.addEventListener("keydown", (e) => {
      const rect = els.workspace.getBoundingClientRect();
      const curPct = (els.paneExplorer.getBoundingClientRect().width / rect.width) * 100;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setExplorerRatio(curPct - 3);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setExplorerRatio(curPct + 3);
      }
    });
  }

  function initEvents() {
    els.btnBack.addEventListener("click", goBack);
    els.btnForward.addEventListener("click", goForward);
    els.btnUp.addEventListener("click", goUp);
    els.btnHome.addEventListener("click", goHome);
    els.btnPinCurrent.addEventListener("click", () => toggleFavorite(state.currentFolderId));
    els.btnNewFolder.addEventListener("click", () => createNewFolder(state.currentFolderId));

    els.filterInput.addEventListener("input", () => {
      state.filterQuery = els.filterInput.value;
      els.filterClear.hidden = !state.filterQuery;
      renderTreeTableBody();
    });

    els.filterClear.addEventListener("click", () => {
      state.filterQuery = "";
      els.filterInput.value = "";
      els.filterClear.hidden = true;
      renderTreeTableBody();
      els.filterInput.focus();
    });

    // Empty area context menu on tree table
    els.treeTableWrap.addEventListener("contextmenu", (e) => {
      if (e.target.closest("tr")) return;
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY, [
        {
          label: t("menu.newFolder"),
          icon: ICONS.folderPlus,
          onClick: () => createNewFolder(state.currentFolderId),
        },
        { type: "sep" },
        {
          label: t("menu.configColumns"),
          icon: ICONS.columns,
          keepOpen: true,
          onClick: () => openColumnConfigMenu(e.clientX, e.clientY),
        },
      ]);
    });

    // Global click/escape closes context menu and settings dialog
    window.addEventListener("click", closeContextMenu);
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeContextMenu();
        closeSettingsDialog();
        return;
      }
      if (!els.settingsBackdrop.hidden) return;
      if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        goForward();
      }
    });

    // Keyboard navigation inside Explorer Tree-Table
    els.treeTableWrap.addEventListener("keydown", (e) => {
      if (state.renamingId) return;
      const rows = getVisibleTreeRows();
      const idx = rows.findIndex((r) => r.node.id === state.selectedId);
      const curRow = idx >= 0 ? rows[idx] : null;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = rows[Math.min(rows.length - 1, idx + 1)];
        if (next) selectNode(next.node.id);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prev = rows[Math.max(0, idx - 1)];
        if (prev) selectNode(prev.node.id);
      } else if (e.key === "ArrowRight" && curRow && curRow.node.kind === "folder") {
        e.preventDefault();
        if (!state.expandedIds.has(curRow.node.id)) {
          state.expandedIds.add(curRow.node.id);
          renderTreeTableBody();
        }
      } else if (e.key === "ArrowLeft" && curRow) {
        e.preventDefault();
        if (curRow.node.kind === "folder" && state.expandedIds.has(curRow.node.id)) {
          state.expandedIds.delete(curRow.node.id);
          renderTreeTableBody();
        } else {
          const hit = findNodeById(curRow.node.id);
          if (hit && hit.parent && hit.parent.id !== state.currentFolderId) {
            selectNode(hit.parent.id);
          }
        }
      } else if (e.key === "Enter" && curRow && curRow.node.kind === "folder") {
        e.preventDefault();
        navigateToFolder(curRow.node.id, true);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        goUp();
      } else if (e.key === "F2" && curRow) {
        e.preventDefault();
        startRename(curRow.node.id);
      } else if (e.key === "Delete" && curRow) {
        e.preventDefault();
        deleteNode(curRow.node.id);
      }
    });
  }

  function renderAll() {
    renderNav();
    renderQuickAccess();
    renderTreeTableHead();
    renderTreeTableBody();
    renderStatusBar();
    renderPreview();
  }

  // Bootstrap
  initSettings();
  initSplitResizer();
  initEvents();
  selectNode(state.selectedId);
  renderAll();
})();

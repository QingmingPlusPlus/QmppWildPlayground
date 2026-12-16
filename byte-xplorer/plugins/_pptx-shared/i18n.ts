import type { PreviewLocale } from "../../src/types/plugin";

export interface PptxMessages {
  loading: string;
  emptyFile: string;
  oversize: (sizeLabel: string, limitLabel: string) => string;
  invalidTitle: string;
  invalidReason: string;
  expectedMagicLabel: string;
  actualBytesLabel: string;
  readFailedTitle: string;
  inspectInHex: string;
  locateInHex: string;
  // Slides view
  slidesToolbarAria: string;
  thumbsAria: string;
  stageAria: string;
  prevSlide: string;
  nextSlide: string;
  notesToggle: string;
  notesLabel: string;
  notesEmpty: string;
  inspectXml: string;
  locateBytes: string;
  noSlides: string;
  slideNumberLabel: (idx: number) => string;
  // Outline view
  outlineToolbarAria: string;
  outlineSearchPlaceholder: string;
  outlineSearchAria: string;
  clearSearch: string;
  copyMarkdown: string;
  markdownCopied: string;
  copyFailed: string;
  openSlide: string;
  outlineNoMatch: string;
  outlineMatchCount: (shown: number, total: number) => string;
  // Assets view
  metaAuthor: string;
  metaModifier: string;
  metaFormat: string;
  metaStats: string;
  metaApp: string;
  metaModifiedAt: string;
  themeColors: string;
  themeFonts: string;
  majorFontLabel: string;
  minorFontLabel: string;
  mediaAssets: string;
  mediaEmpty: string;
  mediaRefSlide: (page: number) => string;
  mediaInspectEntry: string;
  securityLinks: string;
  noMacros: string;
  hasMacros: string;
  externalLinkCount: (count: number) => string;
  colorCopied: (hex: string) => string;
  linkCopied: string;
  copyLink: string;
  // Package view
  packageBarAria: string;
  filterGroupAria: string;
  filterAll: string;
  filterSlides: string;
  filterMedia: string;
  filterMeta: string;
  zipEntriesCount: (count: number) => string;
  zipEntriesListAria: string;
  zipSplitAria: string;
  zipSelectEntry: string;
  zipDecompressing: string;
  zipDecompressFailed: (msg: string) => string;
  zipBinaryPreview: (shown: string, total: string) => string;
  zipTruncatedXml: (shownLines: number, totalLines: number) => string;
  catSlides: string;
  catNotes: string;
  catMedia: string;
  catTheme: string;
  catProps: string;
  catRels: string;
  catMeta: string;
}

const MESSAGES: Record<PreviewLocale, PptxMessages> = {
  en: {
    loading: "Parsing PPTX package…",
    emptyFile: "Empty file (0 B)",
    oversize: (sizeLabel, limitLabel) =>
      `File exceeds ${limitLabel} preview limit (${sizeLabel})`,
    invalidTitle: "Invalid PPTX Presentation",
    invalidReason:
      "This file is not a valid PPTX (OOXML ZIP) presentation.",
    expectedMagicLabel: "Expected Header",
    actualBytesLabel: "Actual Leading Bytes",
    readFailedTitle: "Failed to read file",
    inspectInHex: "Inspect in Hex",
    locateInHex: "Locate in Hex",
    slidesToolbarAria: "Slide controls",
    thumbsAria: "Slide thumbnails",
    stageAria: "Slide stage",
    prevSlide: "Previous slide",
    nextSlide: "Next slide",
    notesToggle: "Notes",
    notesLabel: "Speaker Notes",
    notesEmpty: "No speaker notes",
    inspectXml: "Inspect XML",
    locateBytes: "Locate Bytes",
    noSlides: "No slides found in this presentation",
    slideNumberLabel: (idx) => `Slide ${idx}`,
    outlineToolbarAria: "Outline controls",
    outlineSearchPlaceholder: "Search slides & notes…",
    outlineSearchAria: "Search slide outline",
    clearSearch: "Clear search",
    copyMarkdown: "Copy Markdown",
    markdownCopied: "Copied outline Markdown",
    copyFailed: "Failed to copy",
    openSlide: "Open Slide",
    outlineNoMatch: "No matching slides",
    outlineMatchCount: (shown, total) => `${shown} / ${total}`,
    metaAuthor: "Author",
    metaModifier: "Modified By",
    metaFormat: "Aspect Ratio",
    metaStats: "Slides / Words",
    metaApp: "Application",
    metaModifiedAt: "Modified",
    themeColors: "Theme Colors",
    themeFonts: "Typography",
    majorFontLabel: "Heading",
    minorFontLabel: "Body",
    mediaAssets: "Embedded Media",
    mediaEmpty: "No embedded media",
    mediaRefSlide: (page) => `Slide ${page}`,
    mediaInspectEntry: "Package",
    securityLinks: "Security & External Links",
    noMacros: "No VBA Macros",
    hasMacros: "Contains VBA Macros",
    externalLinkCount: (count) =>
      count === 1 ? "1 external link" : `${count} external links`,
    colorCopied: (hex) => `Copied color ${hex}`,
    linkCopied: "Copied link URL",
    copyLink: "Copy URL",
    packageBarAria: "ZIP archive size map",
    filterGroupAria: "Filter archive entries",
    filterAll: "All",
    filterSlides: "Slides",
    filterMedia: "Media",
    filterMeta: "XML / Meta",
    zipEntriesCount: (count) => (count === 1 ? "1 entry" : `${count} entries`),
    zipEntriesListAria: "ZIP archive entries",
    zipSplitAria: "Resize entry list and preview",
    zipSelectEntry: "Select an archive entry to inspect",
    zipDecompressing: "Decompressing entry…",
    zipDecompressFailed: (msg) => `Unable to decompress entry: ${msg}`,
    zipBinaryPreview: (shown, total) =>
      `Binary payload — showing first ${shown} of ${total}`,
    zipTruncatedXml: (shownLines, totalLines) =>
      `Showing first ${shownLines.toLocaleString("en-US")} of ${totalLines.toLocaleString("en-US")} lines`,
    catSlides: "Slide",
    catNotes: "Notes",
    catMedia: "Media",
    catTheme: "Theme",
    catProps: "Props",
    catRels: "Rels",
    catMeta: "XML",
  },
  "zh-CN": {
    loading: "正在解析 PPTX 包…",
    emptyFile: "空文件 (0 B)",
    oversize: (sizeLabel, limitLabel) =>
      `文件超过 ${limitLabel} 预览上限 (${sizeLabel})`,
    invalidTitle: "无效的 PPTX 演示文稿",
    invalidReason:
      "该文件不是有效的 PPTX (OOXML ZIP) 演示文稿，无法解析幻灯片或包结构。",
    expectedMagicLabel: "期望文件头",
    actualBytesLabel: "实际起始字节",
    readFailedTitle: "读取文件失败",
    inspectInHex: "以 Hex 查看",
    locateInHex: "在 Hex 中定位",
    slidesToolbarAria: "幻灯片控制栏",
    thumbsAria: "幻灯片缩略图",
    stageAria: "幻灯片画布",
    prevSlide: "上一页",
    nextSlide: "下一页",
    notesToggle: "备注",
    notesLabel: "演讲者备注",
    notesEmpty: "本页无备注",
    inspectXml: "查看 XML",
    locateBytes: "定位字节",
    noSlides: "未在此演示文稿中找到幻灯片",
    slideNumberLabel: (idx) => `第 ${idx} 页`,
    outlineToolbarAria: "大纲控制栏",
    outlineSearchPlaceholder: "检索全部幻灯片文案与备注…",
    outlineSearchAria: "搜索幻灯片大纲",
    clearSearch: "清空搜索",
    copyMarkdown: "复制 Markdown",
    markdownCopied: "已复制大纲 Markdown",
    copyFailed: "复制失败",
    openSlide: "查看此页",
    outlineNoMatch: "无匹配幻灯片内容",
    outlineMatchCount: (shown, total) => `${shown} / ${total}`,
    metaAuthor: "作者",
    metaModifier: "最后修改",
    metaFormat: "画幅比例",
    metaStats: "页数 / 字数",
    metaApp: "编辑软件",
    metaModifiedAt: "修改时间",
    themeColors: "主题配色",
    themeFonts: "字体方案",
    majorFontLabel: "标题",
    minorFontLabel: "正文",
    mediaAssets: "内嵌媒体",
    mediaEmpty: "无内嵌媒体文件",
    mediaRefSlide: (page) => `第 ${page} 页`,
    mediaInspectEntry: "包结构",
    securityLinks: "安全与外部引用",
    noMacros: "无 VBA 宏",
    hasMacros: "含 VBA 宏",
    externalLinkCount: (count) => `${count} 条外部链接`,
    colorCopied: (hex) => `已复制色值 ${hex}`,
    linkCopied: "已复制链接地址",
    copyLink: "复制链接",
    packageBarAria: "ZIP 包体积分布",
    filterGroupAria: "筛选包内条目",
    filterAll: "全部",
    filterSlides: "页面",
    filterMedia: "媒体",
    filterMeta: "配置/XML",
    zipEntriesCount: (count) => `${count} 个包内文件`,
    zipEntriesListAria: "ZIP 包内文件列表",
    zipSplitAria: "调整文件列表与预览宽度",
    zipSelectEntry: "选择左侧包内文件以预览",
    zipDecompressing: "正在解压条目…",
    zipDecompressFailed: (msg) => `无法解压该条目：${msg}`,
    zipBinaryPreview: (shown, total) =>
      `二进制负载 — 预览前 ${shown} / 共 ${total}`,
    zipTruncatedXml: (shownLines, totalLines) =>
      `仅显示前 ${shownLines.toLocaleString("en-US")} 行（共 ${totalLines.toLocaleString("en-US")} 行）`,
    catSlides: "页面",
    catNotes: "备注",
    catMedia: "媒体",
    catTheme: "主题",
    catProps: "属性",
    catRels: "关系",
    catMeta: "XML",
  },
  "zh-TW": {
    loading: "正在解析 PPTX 封裝…",
    emptyFile: "空檔案 (0 B)",
    oversize: (sizeLabel, limitLabel) =>
      `檔案超過 ${limitLabel} 預覽上限 (${sizeLabel})`,
    invalidTitle: "無效的 PPTX 簡報",
    invalidReason:
      "此檔案不是有效的 PPTX (OOXML ZIP) 簡報，無法解析投影片或封裝結構。",
    expectedMagicLabel: "預期檔頭",
    actualBytesLabel: "實際起始位元組",
    readFailedTitle: "讀取檔案失敗",
    inspectInHex: "以 Hex 檢視",
    locateInHex: "在 Hex 中定位",
    slidesToolbarAria: "投影片控制列",
    thumbsAria: "投影片縮圖",
    stageAria: "投影片畫布",
    prevSlide: "上一頁",
    nextSlide: "下一頁",
    notesToggle: "備註",
    notesLabel: "講者備註",
    notesEmpty: "本頁無備註",
    inspectXml: "檢視 XML",
    locateBytes: "定位位元組",
    noSlides: "未在此簡報中找到投影片",
    slideNumberLabel: (idx) => `第 ${idx} 頁`,
    outlineToolbarAria: "大綱控制列",
    outlineSearchPlaceholder: "搜尋全部投影片文字與備註…",
    outlineSearchAria: "搜尋投影片大綱",
    clearSearch: "清除搜尋",
    copyMarkdown: "複製 Markdown",
    markdownCopied: "已複製大綱 Markdown",
    copyFailed: "複製失敗",
    openSlide: "檢視此頁",
    outlineNoMatch: "無符合的投影片內容",
    outlineMatchCount: (shown, total) => `${shown} / ${total}`,
    metaAuthor: "作者",
    metaModifier: "最後修改",
    metaFormat: "畫面比例",
    metaStats: "頁數 / 字數",
    metaApp: "編輯軟體",
    metaModifiedAt: "修改時間",
    themeColors: "主題配色",
    themeFonts: "字型方案",
    majorFontLabel: "標題",
    minorFontLabel: "內文",
    mediaAssets: "內嵌媒體",
    mediaEmpty: "無內嵌媒體檔案",
    mediaRefSlide: (page) => `第 ${page} 頁`,
    mediaInspectEntry: "封裝結構",
    securityLinks: "安全性與外部連結",
    noMacros: "無 VBA 巨集",
    hasMacros: "含 VBA 巨集",
    externalLinkCount: (count) => `${count} 個外部連結`,
    colorCopied: (hex) => `已複製色碼 ${hex}`,
    linkCopied: "已複製連結網址",
    copyLink: "複製連結",
    packageBarAria: "ZIP 封裝大小分布",
    filterGroupAria: "篩選封裝項目",
    filterAll: "全部",
    filterSlides: "投影片",
    filterMedia: "媒體",
    filterMeta: "設定/XML",
    zipEntriesCount: (count) => `${count} 個封裝項目`,
    zipEntriesListAria: "ZIP 封裝項目清單",
    zipSplitAria: "調整檔案清單與預覽寬度",
    zipSelectEntry: "選擇左側封裝項目以檢視",
    zipDecompressing: "正在解壓縮項目…",
    zipDecompressFailed: (msg) => `無法解壓縮此項目：${msg}`,
    zipBinaryPreview: (shown, total) =>
      `二進位資料 — 預覽前 ${shown} / 共 ${total}`,
    zipTruncatedXml: (shownLines, totalLines) =>
      `僅顯示前 ${shownLines.toLocaleString("en-US")} 行（共 ${totalLines.toLocaleString("en-US")} 行）`,
    catSlides: "投影片",
    catNotes: "備註",
    catMedia: "媒體",
    catTheme: "主題",
    catProps: "屬性",
    catRels: "關聯",
    catMeta: "XML",
  },
};

export function getPptxMessages(locale: PreviewLocale): PptxMessages {
  return MESSAGES[locale] ?? MESSAGES.en;
}

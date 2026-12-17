import type { PreviewLocale } from "../../src/types/plugin";

export interface OfficeMessages {
  loading: string;
  emptyFile: string;
  oversize: (sizeLabel: string, limitLabel: string) => string;
  readFailedTitle: string;
  expectedMagicLabel: string;
  actualBytesLabel: string;
  inspectInHex: string;
  locateInHex: string;
  copy: string;
  copied: string;
  copyFailed: string;
  hexShort: string;
  inspectXml: string;
  locateZipBytes: string;
  // Error titles / reasons
  invalidDocxTitle: string;
  invalidDocxReason: string;
  invalidXlsxTitle: string;
  invalidXlsxReason: string;
  invalidPdfTitle: string;
  invalidPdfReason: string;
  invalidCsvTitle: string;
  invalidCsvReason: string;
  invalidMdTitle: string;
  invalidMdReason: string;
  invalidZipTitle: string;
  invalidZipReason: string;
  invalidPackageTitle: string;
  invalidPackageReason: (format: string) => string;
  // DOCX
  docxOutlineToggle: string;
  docxOutlineAria: string;
  docxSearchPlaceholder: string;
  docxSearchAria: string;
  docxStatsBadge: (words: number, tables: number, images: number) => string;
  docxNoMatch: string;
  metaAuthor: string;
  metaModifier: string;
  metaPagesWords: string;
  metaBlocks: string;
  metaApp: string;
  metaModifiedAt: string;
  mediaAssets: string;
  mediaEmpty: string;
  securityLinks: string;
  noMacros: string;
  hasMacros: string;
  externalLinkCount: (count: number) => string;
  // XLSX
  xlsxFilterPlaceholder: string;
  xlsxFilterAria: string;
  xlsxCopyTsv: string;
  xlsxCopiedTsv: string;
  xlsxSheetTabsAria: string;
  xlsxGridAria: string;
  xlsxFormulaCached: string;
  xlsxSstBadge: (index: number) => string;
  xlsxCellsStat: (rows: number, cols: number, formulas: number) => string;
  xlsxNoMatch: string;
  // CSV
  csvFilterPlaceholder: string;
  csvFilterAria: string;
  csvDelimAuto: (delim: string) => string;
  csvDelimAria: string;
  csvHeaderToggle: string;
  csvStatsBadge: (rows: number, cols: number) => string;
  csvRowStatus: (row: number) => string;
  csvBomJumpTitle: string;
  csvNoMatch: string;
  // Markdown
  mdTocToggle: string;
  mdTocAria: string;
  mdStatsBadge: (headings: number, words: number) => string;
  mdLocateBlockHex: string;
  // PDF
  pdfThumbsAria: string;
  pdfPrevPage: string;
  pdfNextPage: string;
  pdfNativeToggle: string;
  pdfNativeToggleTitle: string;
  pdfInspectObj: string;
  pdfFilterAll: string;
  pdfFilterPages: string;
  pdfFilterStreams: string;
  pdfFilterMeta: string;
  pdfFilterXref: string;
  pdfObjectsCount: (count: number) => string;
  fit: string;
  // ZIP
  zipSearchPlaceholder: string;
  zipSearchAria: string;
  zipFilterAll: string;
  zipFilterText: string;
  zipFilterImage: string;
  zipFilterBinary: string;
  zipSummaryBadge: (count: number, ratio: string) => string;
  zipSavedPct: (pct: number) => string;
  zipStoredLabel: string;
  zipSubPreview: string;
  zipSubSource: string;
  zipOpenInFiles: string;
  zipBinarySlice: (size: string) => string;
  zipNoMatch: string;
  // Package
  pkgBarAria: string;
  pkgFilterAll: string;
  pkgFilterPrimaryDocx: string;
  pkgFilterPrimaryXlsx: string;
  pkgFilterMedia: string;
  pkgFilterMeta: string;
  pkgEntriesCount: (count: number) => string;
  pkgSelectEntry: string;
  pkgDecompressing: string;
  pkgDecompressFailed: (msg: string) => string;
  pkgBinaryPreview: (shown: string, total: string) => string;
  pkgTruncatedXml: (shownLines: number, totalLines: number) => string;
}

const en: OfficeMessages = {
  loading: "Reading file…",
  emptyFile: "Empty file (0 B)",
  oversize: (sizeLabel, limitLabel) => `File exceeds ${limitLabel} preview limit (${sizeLabel})`,
  readFailedTitle: "Failed to read file",
  expectedMagicLabel: "Expected Header",
  actualBytesLabel: "Actual Leading Bytes",
  inspectInHex: "Inspect in Hex",
  locateInHex: "Locate in Hex",
  copy: "Copy",
  copied: "Copied to clipboard",
  copyFailed: "Failed to copy",
  hexShort: "Hex",
  inspectXml: "Inspect XML",
  locateZipBytes: "Locate Bytes",
  invalidDocxTitle: "Invalid DOCX Document",
  invalidDocxReason: "This file is not a valid DOCX (OOXML Word) package: missing word/document.xml.",
  invalidXlsxTitle: "Invalid XLSX Workbook",
  invalidXlsxReason: "This file is not a valid XLSX (OOXML Excel) workbook: missing xl/workbook.xml.",
  invalidPdfTitle: "Invalid PDF Document",
  invalidPdfReason: "Header does not start with valid PDF signature (25 50 44 46 2D / \"%PDF-\").",
  invalidCsvTitle: "Invalid CSV Table",
  invalidCsvReason: "File contains binary non-text bytes and cannot be parsed as CSV.",
  invalidMdTitle: "Invalid Markdown Document",
  invalidMdReason: "File contains binary non-text bytes and cannot be rendered as Markdown.",
  invalidZipTitle: "Invalid ZIP Archive",
  invalidZipReason: "Header does not match ZIP signature (50 4B 03 04 / 50 4B 05 06).",
  invalidPackageTitle: "Invalid OOXML Package",
  invalidPackageReason: (format) => `This file is not a valid ${format} (OOXML ZIP) package.`,
  docxOutlineToggle: "Outline",
  docxOutlineAria: "Document heading outline",
  docxSearchPlaceholder: "Filter paragraphs & tables...",
  docxSearchAria: "Filter DOCX document content",
  docxStatsBadge: (words, tables, images) => `${words} words · ${tables} tbl · ${images} img`,
  docxNoMatch: "No matching paragraphs or tables",
  metaAuthor: "Author",
  metaModifier: "Modified By",
  metaPagesWords: "Pages / Words",
  metaBlocks: "Paragraphs / Tables",
  metaApp: "Application",
  metaModifiedAt: "Modified",
  mediaAssets: "Embedded Media",
  mediaEmpty: "No embedded media",
  securityLinks: "Security & External Links",
  noMacros: "No VBA Macros",
  hasMacros: "Contains VBA Macros",
  externalLinkCount: (count) => (count === 1 ? "1 external link" : `${count} external links`),
  xlsxFilterPlaceholder: "Filter rows...",
  xlsxFilterAria: "Filter worksheet rows",
  xlsxCopyTsv: "Copy TSV",
  xlsxCopiedTsv: "Copied sheet as TSV",
  xlsxSheetTabsAria: "Worksheet tabs",
  xlsxGridAria: "Read-only spreadsheet grid",
  xlsxFormulaCached: "Cached",
  xlsxSstBadge: (index) => `SST #${index}`,
  xlsxCellsStat: (rows, cols, formulas) => `${rows}×${cols} · ${formulas} fx`,
  xlsxNoMatch: "No matching rows",
  csvFilterPlaceholder: "Filter records...",
  csvFilterAria: "Filter CSV rows",
  csvDelimAuto: (delim) => `Auto (${delim})`,
  csvDelimAria: "CSV delimiter",
  csvHeaderToggle: "Header Row",
  csvStatsBadge: (rows, cols) => `${rows} rows × ${cols} cols`,
  csvRowStatus: (row) => `Row ${row}`,
  csvBomJumpTitle: "Locate BOM bytes in Hex",
  csvNoMatch: "No matching records",
  mdTocToggle: "Outline",
  mdTocAria: "Markdown outline",
  mdStatsBadge: (headings, words) => `${headings} sec · ${words} words`,
  mdLocateBlockHex: "Locate block bytes in Hex",
  pdfThumbsAria: "PDF Page Thumbnails",
  pdfPrevPage: "Previous Page",
  pdfNextPage: "Next Page",
  pdfNativeToggle: "Native Embed",
  pdfNativeToggleTitle: "Toggle browser native PDF embed",
  pdfInspectObj: "Inspect Object",
  pdfFilterAll: "All",
  pdfFilterPages: "Pages",
  pdfFilterStreams: "Streams",
  pdfFilterMeta: "Font / Info",
  pdfFilterXref: "xref / Tail",
  pdfObjectsCount: (count) => (count === 1 ? "1 object" : `${count} objects`),
  fit: "Fit",
  zipSearchPlaceholder: "Filter archive paths...",
  zipSearchAria: "Filter files inside archive",
  zipFilterAll: "All",
  zipFilterText: "Text / Code",
  zipFilterImage: "Images",
  zipFilterBinary: "Binary",
  zipSummaryBadge: (count, ratio) => `${count} files · ${ratio}`,
  zipSavedPct: (pct) => `-${pct}%`,
  zipStoredLabel: "Stored",
  zipSubPreview: "Preview",
  zipSubSource: "Source",
  zipOpenInFiles: "Preview Entry",
  zipBinarySlice: (size) => `Extracted Bytes (${size})`,
  zipNoMatch: "No matching archive entries",
  pkgBarAria: "ZIP archive size map",
  pkgFilterAll: "All",
  pkgFilterPrimaryDocx: "Content",
  pkgFilterPrimaryXlsx: "Sheets",
  pkgFilterMedia: "Media",
  pkgFilterMeta: "XML / Meta",
  pkgEntriesCount: (count) => (count === 1 ? "1 entry" : `${count} entries`),
  pkgSelectEntry: "Select an archive entry to inspect",
  pkgDecompressing: "Decompressing entry…",
  pkgDecompressFailed: (msg) => `Unable to decompress entry: ${msg}`,
  pkgBinaryPreview: (shown, total) => `Binary payload — showing first ${shown} of ${total}`,
  pkgTruncatedXml: (shownLines, totalLines) =>
    `Showing first ${shownLines.toLocaleString("en-US")} of ${totalLines.toLocaleString("en-US")} lines`,
};

const zhCN: OfficeMessages = {
  loading: "正在读取文件…",
  emptyFile: "空文件 (0 B)",
  oversize: (sizeLabel, limitLabel) => `文件超过 ${limitLabel} 预览上限 (${sizeLabel})`,
  readFailedTitle: "读取文件失败",
  expectedMagicLabel: "期望文件头",
  actualBytesLabel: "实际起始字节",
  inspectInHex: "以 Hex 查看",
  locateInHex: "在 Hex 中定位",
  copy: "复制",
  copied: "已复制到剪贴板",
  copyFailed: "复制失败",
  hexShort: "Hex",
  inspectXml: "查看 XML",
  locateZipBytes: "定位字节",
  invalidDocxTitle: "无效的 DOCX 文档",
  invalidDocxReason: "该文件不是有效的 DOCX (OOXML Word) 文档，未找到 word/document.xml。",
  invalidXlsxTitle: "无效的 XLSX 工作簿",
  invalidXlsxReason: "该文件不是有效的 XLSX (OOXML Excel) 工作簿，未找到 xl/workbook.xml。",
  invalidPdfTitle: "无效的 PDF 文档",
  invalidPdfReason: "文件头不是有效的 PDF 签名 (25 50 44 46 2D / \"%PDF-\")，无法解析页面或对象表。",
  invalidCsvTitle: "无效的 CSV 表格",
  invalidCsvReason: "文件包含二进制非文本字节，无法按 CSV 表格解析。",
  invalidMdTitle: "无效的 Markdown 文档",
  invalidMdReason: "文件包含二进制非文本字节，无法按 Markdown 文档渲染。",
  invalidZipTitle: "无效的 ZIP 压缩包",
  invalidZipReason: "文件头不符合 ZIP 归档签名 (50 4B 03 04 / 50 4B 05 06)，无法解析包内目录。",
  invalidPackageTitle: "无效的 OOXML 封装",
  invalidPackageReason: (format) => `该文件不是有效的 ${format} (OOXML ZIP) 封装。`,
  docxOutlineToggle: "大纲",
  docxOutlineAria: "文档标题大纲",
  docxSearchPlaceholder: "过滤段落与表格...",
  docxSearchAria: "过滤 DOCX 文档内容",
  docxStatsBadge: (words, tables, images) => `${words} 词 · ${tables} 表 · ${images} 图`,
  docxNoMatch: "无匹配段落或表格",
  metaAuthor: "作者",
  metaModifier: "最后修改",
  metaPagesWords: "页数 / 字数",
  metaBlocks: "段落 / 表格",
  metaApp: "编辑软件",
  metaModifiedAt: "修改时间",
  mediaAssets: "内嵌媒体",
  mediaEmpty: "无内嵌媒体文件",
  securityLinks: "安全与外部引用",
  noMacros: "无 VBA 宏",
  hasMacros: "含 VBA 宏",
  externalLinkCount: (count) => `${count} 条外部链接`,
  xlsxFilterPlaceholder: "过滤行...",
  xlsxFilterAria: "过滤当前工作表行",
  xlsxCopyTsv: "复制 TSV",
  xlsxCopiedTsv: "已复制当前工作表 TSV",
  xlsxSheetTabsAria: "工作表切换",
  xlsxGridAria: "只读电子表格数据网格",
  xlsxFormulaCached: "缓存值",
  xlsxSstBadge: (index) => `共享串 #${index}`,
  xlsxCellsStat: (rows, cols, formulas) => `${rows}×${cols} · ${formulas} 公式`,
  xlsxNoMatch: "无匹配数据行",
  csvFilterPlaceholder: "过滤记录...",
  csvFilterAria: "过滤 CSV 行",
  csvDelimAuto: (delim) => `自动 (${delim})`,
  csvDelimAria: "CSV 分隔符",
  csvHeaderToggle: "首行表头",
  csvStatsBadge: (rows, cols) => `${rows} 行 × ${cols} 列`,
  csvRowStatus: (row) => `第 ${row} 行`,
  csvBomJumpTitle: "定位 BOM 头字节",
  csvNoMatch: "无匹配记录",
  mdTocToggle: "目录",
  mdTocAria: "Markdown 章节目录",
  mdStatsBadge: (headings, words) => `${headings} 节 · ${words} 词`,
  mdLocateBlockHex: "定位区块字节",
  pdfThumbsAria: "PDF 页面缩略图",
  pdfPrevPage: "上一页",
  pdfNextPage: "下一页",
  pdfNativeToggle: "原生引擎",
  pdfNativeToggleTitle: "切换 WebView 原生 PDF 嵌入渲染",
  pdfInspectObj: "查看对象",
  pdfFilterAll: "全部",
  pdfFilterPages: "页面",
  pdfFilterStreams: "流数据",
  pdfFilterMeta: "字体/信息",
  pdfFilterXref: "xref/尾部",
  pdfObjectsCount: (count) => `${count} 个对象`,
  fit: "适应",
  zipSearchPlaceholder: "过滤包内路径...",
  zipSearchAria: "过滤压缩包内文件",
  zipFilterAll: "全部",
  zipFilterText: "文本/代码",
  zipFilterImage: "图像",
  zipFilterBinary: "二进制",
  zipSummaryBadge: (count, ratio) => `${count} 文件 · ${ratio}`,
  zipSavedPct: (pct) => `压缩 ${pct}%`,
  zipStoredLabel: "无压缩",
  zipSubPreview: "预览",
  zipSubSource: "源码",
  zipOpenInFiles: "预览此文件",
  zipBinarySlice: (size) => `提取字节预览 (${size})`,
  zipNoMatch: "无匹配包内文件",
  pkgBarAria: "ZIP 包体积分布",
  pkgFilterAll: "全部",
  pkgFilterPrimaryDocx: "正文",
  pkgFilterPrimaryXlsx: "工作表",
  pkgFilterMedia: "媒体",
  pkgFilterMeta: "配置/XML",
  pkgEntriesCount: (count) => `${count} 个包内文件`,
  pkgSelectEntry: "选择左侧包内文件以预览",
  pkgDecompressing: "正在解压条目…",
  pkgDecompressFailed: (msg) => `无法解压该条目：${msg}`,
  pkgBinaryPreview: (shown, total) => `二进制负载 — 预览前 ${shown} / 共 ${total}`,
  pkgTruncatedXml: (shownLines, totalLines) =>
    `仅显示前 ${shownLines.toLocaleString("en-US")} 行（共 ${totalLines.toLocaleString("en-US")} 行）`,
};

const zhTW: OfficeMessages = {
  ...zhCN,
  loading: "正在讀取檔案…",
  emptyFile: "空檔案 (0 B)",
  oversize: (sizeLabel, limitLabel) => `檔案超過 ${limitLabel} 預覽上限 (${sizeLabel})`,
  readFailedTitle: "讀取檔案失敗",
  expectedMagicLabel: "預期檔頭",
  actualBytesLabel: "實際起始位元組",
  inspectInHex: "以 Hex 檢視",
  locateInHex: "在 Hex 中定位",
  copy: "複製",
  copied: "已複製到剪貼簿",
  copyFailed: "複製失敗",
  inspectXml: "檢視 XML",
  locateZipBytes: "定位位元組",
  invalidDocxTitle: "無效的 DOCX 文件",
  invalidDocxReason: "此檔案不是有效的 DOCX (OOXML Word) 文件，找不到 word/document.xml。",
  invalidXlsxTitle: "無效的 XLSX 活頁簿",
  invalidXlsxReason: "此檔案不是有效的 XLSX (OOXML Excel) 活頁簿，找不到 xl/workbook.xml。",
  invalidPdfTitle: "無效的 PDF 文件",
  invalidPdfReason: "檔頭不是有效的 PDF 簽章 (25 50 44 46 2D / \"%PDF-\")，無法解析頁面或物件表。",
  invalidCsvTitle: "無效的 CSV 表格",
  invalidCsvReason: "檔案包含二進位非文字位元組，無法按 CSV 表格解析。",
  invalidMdTitle: "無效的 Markdown 文件",
  invalidMdReason: "檔案包含二進位非文字位元組，無法按 Markdown 文件渲染。",
  invalidZipTitle: "無效的 ZIP 壓縮檔",
  invalidZipReason: "檔頭不符合 ZIP 封裝簽章 (50 4B 03 04 / 50 4B 05 06)，無法解析封裝目錄。",
  invalidPackageTitle: "無效的 OOXML 封裝",
  invalidPackageReason: (format) => `此檔案不是有效的 ${format} (OOXML ZIP) 封裝。`,
  docxOutlineToggle: "大綱",
  docxOutlineAria: "文件標題大綱",
  docxSearchPlaceholder: "過濾段落與表格...",
  docxSearchAria: "過濾 DOCX 文件內容",
  docxStatsBadge: (words, tables, images) => `${words} 詞 · ${tables} 表 · ${images} 圖`,
  docxNoMatch: "無符合的段落或表格",
  metaAuthor: "作者",
  metaModifier: "最後修改",
  metaPagesWords: "頁數 / 字數",
  metaBlocks: "段落 / 表格",
  metaApp: "編輯軟體",
  metaModifiedAt: "修改時間",
  mediaAssets: "內嵌媒體",
  mediaEmpty: "無內嵌媒體檔案",
  securityLinks: "安全性與外部連結",
  noMacros: "無 VBA 巨集",
  hasMacros: "含 VBA 巨集",
  externalLinkCount: (count) => `${count} 個外部連結`,
  xlsxFilterPlaceholder: "過濾列...",
  xlsxFilterAria: "過濾目前工作表列",
  xlsxCopyTsv: "複製 TSV",
  xlsxCopiedTsv: "已複製目前工作表 TSV",
  xlsxSheetTabsAria: "工作表切換",
  xlsxGridAria: "唯讀電子表格資料網格",
  xlsxFormulaCached: "快取值",
  xlsxSstBadge: (index) => `共用字串 #${index}`,
  xlsxCellsStat: (rows, cols, formulas) => `${rows}×${cols} · ${formulas} 公式`,
  xlsxNoMatch: "無符合的資料列",
  csvFilterPlaceholder: "過濾記錄...",
  csvFilterAria: "過濾 CSV 列",
  csvDelimAuto: (delim) => `自動 (${delim})`,
  csvDelimAria: "CSV 分隔符",
  csvHeaderToggle: "首列表頭",
  csvStatsBadge: (rows, cols) => `${rows} 列 × ${cols} 欄`,
  csvRowStatus: (row) => `第 ${row} 列`,
  csvBomJumpTitle: "定位 BOM 標頭位元組",
  csvNoMatch: "無符合的記錄",
  mdTocToggle: "目錄",
  mdTocAria: "Markdown 章節目錄",
  mdStatsBadge: (headings, words) => `${headings} 節 · ${words} 詞`,
  mdLocateBlockHex: "定位區塊位元組",
  pdfThumbsAria: "PDF 頁面縮圖",
  pdfPrevPage: "上一頁",
  pdfNextPage: "下一頁",
  pdfNativeToggle: "原生引擎",
  pdfNativeToggleTitle: "切換 WebView 原生 PDF 嵌入渲染",
  pdfInspectObj: "檢視物件",
  pdfFilterAll: "全部",
  pdfFilterPages: "頁面",
  pdfFilterStreams: "串流資料",
  pdfFilterMeta: "字型/資訊",
  pdfFilterXref: "xref/尾部",
  pdfObjectsCount: (count) => `${count} 個物件`,
  fit: "適應",
  zipSearchPlaceholder: "過濾封裝路徑...",
  zipSearchAria: "過濾壓縮檔內檔案",
  zipFilterAll: "全部",
  zipFilterText: "文字/程式碼",
  zipFilterImage: "影像",
  zipFilterBinary: "二進位",
  zipSummaryBadge: (count, ratio) => `${count} 檔案 · ${ratio}`,
  zipSavedPct: (pct) => `壓縮 ${pct}%`,
  zipStoredLabel: "無壓縮",
  zipSubPreview: "預覽",
  zipSubSource: "原始碼",
  zipOpenInFiles: "預覽此檔案",
  zipBinarySlice: (size) => `擷取位元組預覽 (${size})`,
  zipNoMatch: "無符合的封裝檔案",
  pkgBarAria: "ZIP 封裝大小分布",
  pkgFilterAll: "全部",
  pkgFilterPrimaryDocx: "內容",
  pkgFilterPrimaryXlsx: "工作表",
  pkgFilterMedia: "媒體",
  pkgFilterMeta: "設定/XML",
  pkgEntriesCount: (count) => `${count} 個封裝檔案`,
  pkgSelectEntry: "選擇左側封裝檔案以預覽",
  pkgDecompressing: "正在解壓縮項目…",
  pkgDecompressFailed: (msg) => `無法解壓縮此項目：${msg}`,
  pkgBinaryPreview: (shown, total) => `二進位資料 — 預覽前 ${shown} / 共 ${total}`,
  pkgTruncatedXml: (shownLines, totalLines) =>
    `僅顯示前 ${shownLines.toLocaleString("en-US")} 行（共 ${totalLines.toLocaleString("en-US")} 行）`,
};

const MESSAGES: Record<PreviewLocale, OfficeMessages> = {
  en,
  "zh-CN": zhCN,
  "zh-TW": zhTW,
};

export function getOfficeMessages(locale: PreviewLocale): OfficeMessages {
  return MESSAGES[locale] ?? MESSAGES.en;
}

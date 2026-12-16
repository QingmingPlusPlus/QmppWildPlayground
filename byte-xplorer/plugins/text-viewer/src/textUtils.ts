export type LineEndingKind = "LF" | "CRLF" | "CR" | "Mixed" | "—";

export interface TextInfo {
  encoding: string;
  hasBom: boolean;
  bomLength: number;
  lineEnding: LineEndingKind;
}

export interface TextLine {
  number: number;
  content: string;
  startByte: number;
  endByte: number;
}

export interface SplitTextResult {
  text: string;
  lines: TextLine[];
}

export interface DetectedLanguage {
  id: string;
  label: string;
  isCode: boolean;
  isJson: boolean;
}

const utf8Encoder = new TextEncoder();

export function trimIncompleteUtf8Tail(sample: Uint8Array): Uint8Array {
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

export function detectLineEnding(text: string): LineEndingKind {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 13) {
      if (i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
        crlf++;
        i++;
      } else {
        cr++;
      }
    } else if (code === 10) {
      lf++;
    }
  }
  const kinds = (crlf > 0 ? 1 : 0) + (lf > 0 ? 1 : 0) + (cr > 0 ? 1 : 0);
  if (kinds > 1) return "Mixed";
  if (crlf > 0) return "CRLF";
  if (lf > 0) return "LF";
  if (cr > 0) return "CR";
  return "—";
}

export function detectTextInfo(bytes: Uint8Array, isTruncated = false): TextInfo {
  if (bytes.length === 0) {
    return { encoding: "UTF-8", hasBom: false, bomLength: 0, lineEnding: "—" };
  }

  // 1. Check BOM headers
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const payload = isTruncated ? trimIncompleteUtf8Tail(bytes.subarray(3)) : bytes.subarray(3);
    const sample = payload.length > 65536 ? trimIncompleteUtf8Tail(payload.subarray(0, 65536)) : payload;
    const text = new TextDecoder("utf-8", { fatal: false }).decode(sample);
    return {
      encoding: "UTF-8 BOM",
      hasBom: true,
      bomLength: 3,
      lineEnding: detectLineEnding(text),
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    const payload = bytes.subarray(2);
    const sampleLen = Math.min(payload.length, 65536) & ~1;
    const text = new TextDecoder("utf-16le", { fatal: false }).decode(payload.subarray(0, sampleLen));
    return {
      encoding: "UTF-16 LE",
      hasBom: true,
      bomLength: 2,
      lineEnding: detectLineEnding(text),
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const payload = bytes.subarray(2);
    const sampleLen = Math.min(payload.length, 65536) & ~1;
    const text = new TextDecoder("utf-16be", { fatal: false }).decode(payload.subarray(0, sampleLen));
    return {
      encoding: "UTF-16 BE",
      hasBom: true,
      bomLength: 2,
      lineEnding: detectLineEnding(text),
    };
  }

  // 2. Scan full preview buffer for ASCII vs UTF-8
  let asciiOnly = true;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] >= 0x80) {
      asciiOnly = false;
      break;
    }
  }

  const safeBytes = isTruncated ? trimIncompleteUtf8Tail(bytes) : bytes;
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(safeBytes);

  return {
    encoding: asciiOnly ? "ASCII" : "UTF-8",
    hasBom: false,
    bomLength: 0,
    lineEnding: detectLineEnding(decoded),
  };
}

export function decodeTextBytes(
  bytes: Uint8Array,
  info: TextInfo,
  isTruncated = false
): string {
  if (bytes.length === 0) return "";
  const slice = info.bomLength ? bytes.subarray(info.bomLength) : bytes;

  if (info.encoding === "UTF-16 LE") {
    const aligned = isTruncated && (slice.length & 1) === 1 ? slice.subarray(0, slice.length - 1) : slice;
    return new TextDecoder("utf-16le", { fatal: false }).decode(aligned);
  }
  if (info.encoding === "UTF-16 BE") {
    const aligned = isTruncated && (slice.length & 1) === 1 ? slice.subarray(0, slice.length - 1) : slice;
    return new TextDecoder("utf-16be", { fatal: false }).decode(aligned);
  }
  const safeSlice = isTruncated ? trimIncompleteUtf8Tail(slice) : slice;
  return new TextDecoder("utf-8", { fatal: false }).decode(safeSlice);
}

export function splitTextLinesWithByteRanges(
  bytes: Uint8Array,
  textInfo: TextInfo,
  isTruncated = false
): SplitTextResult {
  const text = decodeTextBytes(bytes, textInfo, isTruncated);
  if (!text) return { text: "", lines: [] };

  const isUtf16 = textInfo.encoding === "UTF-16 LE" || textInfo.encoding === "UTF-16 BE";
  const isAscii = textInfo.encoding === "ASCII";
  const maxByteIdx = Math.max(0, bytes.length - 1);
  const lines: TextLine[] = [];
  let byteCursor = textInfo.bomLength || 0;
  let i = 0;

  while (i <= text.length) {
    let lineEnd = i;
    while (lineEnd < text.length) {
      const code = text.charCodeAt(lineEnd);
      if (code === 10 || code === 13) break;
      lineEnd++;
    }

    const content = text.slice(i, lineEnd);
    let nextStart = lineEnd;
    if (lineEnd < text.length) {
      const eolCode = text.charCodeAt(lineEnd);
      if (eolCode === 13 && lineEnd + 1 < text.length && text.charCodeAt(lineEnd + 1) === 10) {
        nextStart = lineEnd + 2;
      } else {
        nextStart = lineEnd + 1;
      }
    }

    const eolCharLen = nextStart - lineEnd;
    let contentByteLen: number;
    let rawByteLen: number;
    if (isUtf16) {
      contentByteLen = content.length * 2;
      rawByteLen = (content.length + eolCharLen) * 2;
    } else if (isAscii) {
      contentByteLen = content.length;
      rawByteLen = content.length + eolCharLen;
    } else {
      contentByteLen = utf8Encoder.encode(content).length;
      rawByteLen = contentByteLen + eolCharLen; // \r and \n are 1 byte each in UTF-8
    }

    const startByte = Math.min(byteCursor, maxByteIdx);
    const endByte = Math.min(
      Math.max(startByte, startByte + Math.max(contentByteLen, 1) - 1),
      maxByteIdx
    );

    lines.push({
      number: lines.length + 1,
      content,
      startByte,
      endByte,
    });

    byteCursor += rawByteLen;
    if (lineEnd >= text.length) break;
    i = nextStart;
    if (i === text.length) {
      // Trailing newline creates no extra phantom line in preview
      break;
    }
  }

  return { text, lines };
}

export function splitStringIntoLines(text: string): TextLine[] {
  if (!text) return [];
  const rawLines = text.split("\n");
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
    rawLines.pop();
  }
  return rawLines.map((content, idx) => ({
    number: idx + 1,
    content: content.endsWith("\r") ? content.slice(0, -1) : content,
    startByte: 0,
    endByte: 0,
  }));
}

export function detectCodeLanguage(
  name: string,
  ext: string,
  text: string
): DetectedLanguage {
  const lowerName = (name || "").toLowerCase();
  let lowerExt = (ext || "").replace(/^\./, "").toLowerCase();
  if (!lowerExt && lowerName.includes(".")) {
    const dotIdx = lowerName.lastIndexOf(".");
    if (dotIdx > 0 && dotIdx < lowerName.length - 1) {
      lowerExt = lowerName.slice(dotIdx + 1);
    }
  }

  if (lowerExt === "json") {
    return { id: "json", label: "JSON", isCode: true, isJson: true };
  }
  if (lowerExt === "jsonc") {
    return { id: "jsonc", label: "JSONC", isCode: true, isJson: true };
  }
  if (lowerExt === "jsonl") {
    return { id: "json", label: "JSONL", isCode: true, isJson: true };
  }
  if (lowerExt === "ts" || lowerExt === "tsx" || lowerExt === "mts" || lowerExt === "cts") {
    return { id: "typescript", label: "TypeScript", isCode: true, isJson: false };
  }
  if (lowerExt === "js" || lowerExt === "jsx" || lowerExt === "mjs" || lowerExt === "cjs") {
    return { id: "javascript", label: "JavaScript", isCode: true, isJson: false };
  }
  if (lowerExt === "rs") {
    return { id: "rust", label: "Rust", isCode: true, isJson: false };
  }
  if (lowerExt === "py") {
    return { id: "python", label: "Python", isCode: true, isJson: false };
  }
  if (lowerExt === "go") {
    return { id: "go", label: "Go", isCode: true, isJson: false };
  }
  if (lowerExt === "java") {
    return { id: "java", label: "Java", isCode: true, isJson: false };
  }
  if (lowerExt === "c" || lowerExt === "h") {
    return { id: "c", label: "C", isCode: true, isJson: false };
  }
  if (lowerExt === "cpp" || lowerExt === "hpp" || lowerExt === "cc") {
    return { id: "cpp", label: "C++", isCode: true, isJson: false };
  }
  if (lowerExt === "cs") {
    return { id: "csharp", label: "C#", isCode: true, isJson: false };
  }
  if (lowerExt === "css" || lowerExt === "scss" || lowerExt === "less") {
    const label = lowerExt === "scss" ? "SCSS" : lowerExt === "less" ? "Less" : "CSS";
    return { id: "css", label, isCode: true, isJson: false };
  }
  if (lowerExt === "html" || lowerExt === "htm") {
    return { id: "markup", label: "HTML", isCode: true, isJson: false };
  }
  if (lowerExt === "xml") {
    return { id: "markup", label: "XML", isCode: true, isJson: false };
  }
  if (lowerExt === "svg") {
    return { id: "markup", label: "SVG", isCode: true, isJson: false };
  }
  if (lowerExt === "vue") {
    return { id: "markup", label: "Vue", isCode: true, isJson: false };
  }
  if (lowerExt === "svelte") {
    return { id: "markup", label: "Svelte", isCode: true, isJson: false };
  }
  if (lowerExt === "yaml" || lowerExt === "yml") {
    return { id: "yaml", label: "YAML", isCode: true, isJson: false };
  }
  if (lowerExt === "toml") {
    return { id: "toml", label: "TOML", isCode: true, isJson: false };
  }
  if (lowerExt === "ini" || lowerExt === "cfg" || lowerExt === "conf" || lowerExt === "env") {
    const label = lowerExt === "env" ? "ENV" : "INI";
    return { id: "ini", label, isCode: true, isJson: false };
  }
  if (lowerExt === "sh" || lowerExt === "bash" || lowerExt === "zsh") {
    return { id: "shell", label: "Shell", isCode: true, isJson: false };
  }
  if (lowerExt === "ps1") {
    return { id: "powershell", label: "PowerShell", isCode: true, isJson: false };
  }
  if (lowerExt === "bat" || lowerExt === "cmd") {
    return { id: "batch", label: "Batch", isCode: true, isJson: false };
  }
  if (lowerExt === "sql") {
    return { id: "sql", label: "SQL", isCode: true, isJson: false };
  }
  if (lowerExt === "graphql") {
    return { id: "graphql", label: "GraphQL", isCode: true, isJson: false };
  }
  if (lowerExt === "md" || lowerExt === "markdown") {
    return { id: "markdown", label: "Markdown", isCode: true, isJson: false };
  }
  if (lowerExt === "csv") {
    return { id: "plaintext", label: "CSV", isCode: false, isJson: false };
  }
  if (lowerExt === "tsv") {
    return { id: "plaintext", label: "TSV", isCode: false, isJson: false };
  }
  if (lowerExt === "log") {
    return { id: "plaintext", label: "Log", isCode: false, isJson: false };
  }

  // Filename-based detection
  if (lowerName === "makefile" || lowerName === "gnumakefile") {
    return { id: "makefile", label: "Makefile", isCode: true, isJson: false };
  }
  if (lowerName === "dockerfile" || lowerName.startsWith("dockerfile.")) {
    return { id: "shell", label: "Dockerfile", isCode: true, isJson: false };
  }
  if (lowerName === ".env" || lowerName.startsWith(".env.")) {
    return { id: "ini", label: "ENV", isCode: true, isJson: false };
  }

  // Content-based fallback detection for extensionless / generic files
  const trimmed = (text || "").trim();
  if (
    trimmed.length >= 2 &&
    trimmed.length <= 1024 * 1024 &&
    ((trimmed[0] === "{" && trimmed[trimmed.length - 1] === "}") ||
      (trimmed[0] === "[" && trimmed[trimmed.length - 1] === "]"))
  ) {
    try {
      JSON.parse(trimmed);
      return { id: "json", label: "JSON", isCode: true, isJson: true };
    } catch {
      // Not valid JSON
    }
  }
  if (trimmed.startsWith("#!")) {
    const firstLine = trimmed.split(/\r?\n/, 1)[0].toLowerCase();
    if (firstLine.includes("python")) {
      return { id: "python", label: "Python", isCode: true, isJson: false };
    }
    if (firstLine.includes("node") || firstLine.includes("deno") || firstLine.includes("bun")) {
      return { id: "javascript", label: "JavaScript", isCode: true, isJson: false };
    }
    if (firstLine.includes("pwsh") || firstLine.includes("powershell")) {
      return { id: "powershell", label: "PowerShell", isCode: true, isJson: false };
    }
    return { id: "shell", label: "Shell", isCode: true, isJson: false };
  }

  return { id: "plaintext", label: "Plain Text", isCode: false, isJson: false };
}

export function formatHexOffset(offset: number, width = 4): string {
  return "0x" + offset.toString(16).padStart(width, "0").toUpperCase();
}

export function formatBytesShort(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) {
    const mb = n / (1024 * 1024);
    return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
  }
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

import type { TextLine } from "./textUtils";

export interface SyntaxToken {
  cls: string;
  text: string;
}

export interface MultilineState {
  inBlockComment: boolean;
}

export interface JsonFoldRegion {
  startLine: number;
  endLine: number;
  openChar: "{" | "[";
  closeChar: "}" | "]";
  itemCount: number;
}

export interface MatchRenderState {
  running: number;
  target: number;
  currentEl: HTMLElement | null;
}

const CODE_KEYWORDS: Record<string, Set<string>> = {
  typescript: new Set([
    "import", "export", "from", "type", "interface", "class", "extends", "implements",
    "const", "let", "var", "function", "return", "if", "else", "for", "while", "do", "switch",
    "case", "default", "break", "continue", "async", "await", "new", "as", "in", "of", "typeof",
    "keyof", "readonly", "enum", "namespace", "abstract", "public", "private", "protected",
    "static", "try", "catch", "finally", "throw", "true", "false", "null", "undefined", "void",
    "never", "unknown", "any", "satisfies", "infer", "declare",
  ]),
  javascript: new Set([
    "import", "export", "from", "class", "extends", "const", "let", "var", "function",
    "return", "if", "else", "for", "while", "do", "switch", "case", "default", "break",
    "continue", "async", "await", "new", "in", "of", "typeof", "instanceof", "try", "catch",
    "finally", "throw", "true", "false", "null", "undefined", "this", "super", "yield",
  ]),
  rust: new Set([
    "use", "pub", "fn", "let", "mut", "const", "static", "struct", "enum", "impl",
    "trait", "mod", "match", "if", "else", "for", "while", "loop", "return", "break",
    "continue", "in", "as", "where", "async", "await", "move", "ref", "self", "Self",
    "super", "crate", "unsafe", "extern", "type", "dyn", "true", "false", "Some", "None",
    "Ok", "Err",
  ]),
  python: new Set([
    "import", "from", "as", "def", "class", "return", "if", "elif", "else", "for",
    "while", "in", "not", "and", "or", "is", "with", "try", "except", "finally", "raise",
    "pass", "break", "continue", "async", "await", "True", "False", "None", "lambda",
    "yield", "global", "nonlocal", "assert", "del", "match", "case",
  ]),
  go: new Set([
    "package", "import", "func", "var", "const", "type", "struct", "interface", "map",
    "chan", "if", "else", "for", "range", "switch", "case", "default", "select", "return",
    "break", "continue", "goto", "fallthrough", "defer", "go", "true", "false", "nil", "iota",
  ]),
  java: new Set([
    "package", "import", "public", "private", "protected", "class", "interface", "enum",
    "record", "extends", "implements", "static", "final", "abstract", "synchronized",
    "volatile", "transient", "native", "void", "return", "if", "else", "for", "while", "do",
    "switch", "case", "default", "break", "continue", "new", "this", "super", "instanceof",
    "try", "catch", "finally", "throw", "throws", "true", "false", "null", "var",
  ]),
  c: new Set([
    "auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else",
    "enum", "extern", "float", "for", "goto", "if", "inline", "int", "long", "register",
    "restrict", "return", "short", "signed", "sizeof", "static", "struct", "switch", "typedef",
    "union", "unsigned", "void", "volatile", "while", "NULL", "true", "false",
  ]),
  cpp: new Set([
    "alignas", "alignof", "auto", "bool", "break", "case", "catch", "char", "class", "const",
    "constexpr", "consteval", "continue", "decltype", "default", "delete", "do", "double",
    "else", "enum", "explicit", "export", "extern", "false", "float", "for", "friend", "goto",
    "if", "inline", "int", "long", "mutable", "namespace", "new", "noexcept", "nullptr",
    "operator", "override", "final", "private", "protected", "public", "return", "short",
    "signed", "sizeof", "static", "struct", "switch", "template", "this", "throw", "true",
    "try", "typedef", "typename", "union", "unsigned", "using", "virtual", "void", "volatile",
    "while",
  ]),
  csharp: new Set([
    "using", "namespace", "public", "private", "protected", "internal", "class", "struct",
    "record", "interface", "enum", "static", "readonly", "const", "abstract", "sealed",
    "virtual", "override", "async", "await", "void", "var", "return", "if", "else", "for",
    "foreach", "while", "do", "switch", "case", "default", "break", "continue", "new", "this",
    "base", "is", "as", "in", "out", "ref", "try", "catch", "finally", "throw", "true",
    "false", "null", "get", "set", "init",
  ]),
  shell: new Set([
    "if", "then", "else", "elif", "fi", "for", "do", "done", "while", "until", "case", "esac",
    "in", "function", "export", "local", "readonly", "return", "exit", "echo", "cd", "set",
    "unset", "source", "FROM", "RUN", "COPY", "ADD", "WORKDIR", "ENV", "ARG", "EXPOSE",
    "CMD", "ENTRYPOINT", "LABEL", "USER", "VOLUME", "HEALTHCHECK",
  ]),
  powershell: new Set([
    "function", "param", "begin", "process", "end", "if", "elseif", "else", "switch", "for",
    "foreach", "while", "do", "until", "break", "continue", "return", "try", "catch", "finally",
    "throw", "class", "enum", "using", "filter", "in", "$true", "$false", "$null",
  ]),
  batch: new Set([
    "echo", "set", "setlocal", "endlocal", "if", "else", "for", "in", "do", "goto", "call",
    "exit", "rem", "not", "exist", "defined", "errorlevel", "off", "on",
  ]),
  sql: new Set([
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE",
    "CREATE", "ALTER", "DROP", "TABLE", "INDEX", "VIEW", "DATABASE", "SCHEMA", "JOIN",
    "INNER", "LEFT", "RIGHT", "FULL", "OUTER", "ON", "AS", "AND", "OR", "NOT", "NULL",
    "IS", "IN", "EXISTS", "BETWEEN", "LIKE", "ORDER", "BY", "GROUP", "HAVING", "LIMIT",
    "OFFSET", "DISTINCT", "UNION", "ALL", "CASE", "WHEN", "THEN", "ELSE", "END", "PRIMARY",
    "KEY", "FOREIGN", "REFERENCES", "CONSTRAINT", "DEFAULT", "TRUE", "FALSE", "ASC", "DESC",
  ]),
  graphql: new Set([
    "query", "mutation", "subscription", "fragment", "on", "type", "interface", "union",
    "enum", "input", "scalar", "extend", "schema", "directive", "implements", "repeatable",
    "true", "false", "null",
  ]),
  css: new Set([
    "important", "from", "to", "and", "or", "not", "only", "screen", "print",
  ]),
};

const LANGUAGE_PRIMITIVES: Record<string, Set<string>> = {
  rust: new Set([
    "u8", "u16", "u32", "u64", "u128", "usize", "i8", "i16", "i32", "i64", "i128", "isize",
    "f32", "f64", "bool", "char", "str", "String", "Vec", "Option", "Result", "Box", "Rc", "Arc",
  ]),
  go: new Set([
    "bool", "byte", "complex64", "complex128", "error", "float32", "float64",
    "int", "int8", "int16", "int32", "int64", "rune", "string",
    "uint", "uint8", "uint16", "uint32", "uint64", "uintptr", "any",
  ]),
  typescript: new Set([
    "string", "number", "boolean", "symbol", "bigint", "object",
  ]),
  csharp: new Set([
    "string", "int", "long", "short", "byte", "bool", "float", "double", "decimal", "char", "object",
  ]),
  java: new Set([
    "int", "long", "short", "byte", "boolean", "float", "double", "char",
  ]),
};

export function computeJsonFoldRegions(lines: TextLine[]): Map<number, JsonFoldRegion> {
  const regions = new Map<number, JsonFoldRegion>();
  const stack: Array<{
    startLine: number;
    openChar: "{" | "[";
    closeChar: "}" | "]";
    itemCount: number;
    expectValue: boolean;
  }> = [];
  let inString = false;
  let inBlockComment = false;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const s = lines[lineIdx].content;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inBlockComment) {
        if (ch === "*" && s[i + 1] === "/") {
          inBlockComment = false;
          i++;
        }
        continue;
      }
      if (inString) {
        if (ch === "\\") {
          i++;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === "/" && s[i + 1] === "/") {
        break;
      }
      if (ch === "/" && s[i + 1] === "*") {
        inBlockComment = true;
        i++;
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

export function tokenizeJsonLine(
  content: string,
  mlState?: MultilineState,
  allowComments = false
): SyntaxToken[] {
  const tokens: SyntaxToken[] = [];
  const n = content.length;
  let i = 0;

  while (i < n) {
    if (allowComments && mlState?.inBlockComment) {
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

    if (allowComments && content.startsWith("//", i)) {
      tokens.push({ cls: "tok-comment", text: content.slice(i) });
      return tokens;
    }

    if (allowComments && content.startsWith("/*", i)) {
      const closeIdx = content.indexOf("*/", i + 2);
      if (closeIdx === -1) {
        tokens.push({ cls: "tok-comment", text: content.slice(i) });
        if (mlState) mlState.inBlockComment = true;
        return tokens;
      }
      tokens.push({ cls: "tok-comment", text: content.slice(i, closeIdx + 2) });
      i = closeIdx + 2;
      continue;
    }

    if (ch === '"') {
      let j = i + 1;
      while (j < n) {
        if (content[j] === "\\") j += 2;
        else if (content[j] === '"') {
          j++;
          break;
        } else {
          j++;
        }
      }
      let k = j;
      while (k < n && /\s/.test(content[k])) k++;
      const isKey = k < n && content[k] === ":";
      tokens.push({
        cls: isKey ? "tok-json-key" : "tok-json-string",
        text: content.slice(i, j),
      });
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

function tokenizeYamlOrTomlValue(val: string): SyntaxToken[] {
  const trimmed = val.trim();
  if (!trimmed) return [{ cls: "", text: val }];

  const leadLen = val.length - val.trimStart().length;
  const lead = val.slice(0, leadLen);
  const rest = val.slice(leadLen);
  const out: SyntaxToken[] = [];
  if (lead) out.push({ cls: "", text: lead });

  // Split trailing # comment if not inside quotes
  let commentIdx = -1;
  let quote: string | null = null;
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (quote) {
      if (ch === "\\" && quote === '"') i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "#" && (i === 0 || /\s/.test(rest[i - 1]))) {
      commentIdx = i;
      break;
    }
  }

  const body = commentIdx >= 0 ? rest.slice(0, commentIdx) : rest;
  const comment = commentIdx >= 0 ? rest.slice(commentIdx) : "";
  const bodyTrim = body.trim();

  if (bodyTrim === "true" || bodyTrim === "false") {
    out.push({ cls: "tok-json-boolean", text: body });
  } else if (bodyTrim === "null" || bodyTrim === "~") {
    out.push({ cls: "tok-json-null", text: body });
  } else if (/^-?(?:0x[0-9a-fA-F_]+|\d[\d_]*(?:\.[\d_]+)?(?:[eE][+-]?\d+)?)$/.test(bodyTrim)) {
    out.push({ cls: "tok-number", text: body });
  } else if (
    (bodyTrim.startsWith('"') && bodyTrim.endsWith('"')) ||
    (bodyTrim.startsWith("'") && bodyTrim.endsWith("'"))
  ) {
    out.push({ cls: "tok-string", text: body });
  } else if (bodyTrim.startsWith("[") || bodyTrim.startsWith("{")) {
    out.push(...tokenizeJsonLine(body));
  } else {
    out.push({ cls: "tok-string", text: body });
  }

  if (comment) out.push({ cls: "tok-comment", text: comment });
  return out;
}

export function tokenizeCodeLine(
  content: string,
  langId: string,
  mlState: MultilineState
): SyntaxToken[] {
  if (langId === "json") return tokenizeJsonLine(content, mlState, false);
  if (langId === "jsonc") return tokenizeJsonLine(content, mlState, true);
  if (langId === "plaintext") return [{ cls: "", text: content }];

  const tokens: SyntaxToken[] = [];
  const n = content.length;

  // Makefile dedicated lightweight highlighting
  if (langId === "makefile") {
    if (/^\s*#/.test(content)) {
      return [{ cls: "tok-comment", text: content }];
    }
    if (/^\t/.test(content)) {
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

  // Markdown
  if (langId === "markdown") {
    if (/^#{1,6}\s/.test(content)) return [{ cls: "tok-keyword", text: content }];
    if (/^\s*```/.test(content)) return [{ cls: "tok-attr", text: content }];
    if (/^\s*>\s?/.test(content)) return [{ cls: "tok-comment", text: content }];
    if (/^\s*(?:[-*+]|\d+\.)\s/.test(content)) {
      const m = content.match(/^(\s*(?:[-*+]|\d+\.)\s)(.*)$/);
      if (m) return [{ cls: "tok-punct", text: m[1] }, { cls: "", text: m[2] }];
    }
    return [{ cls: "", text: content }];
  }

  // YAML
  if (langId === "yaml") {
    if (/^\s*#/.test(content)) return [{ cls: "tok-comment", text: content }];
    if (/^\s*(?:---|\.\.\.)\s*$/.test(content)) return [{ cls: "tok-punct", text: content }];
    const kv = content.match(/^(\s*(?:-\s+)?)([A-Za-z0-9_.-]+|"[^"]+"|'[^']+')(\s*:)(.*)$/);
    if (kv) {
      const out: SyntaxToken[] = [];
      if (kv[1]) out.push({ cls: "tok-punct", text: kv[1] });
      out.push({ cls: "tok-json-key", text: kv[2] });
      out.push({ cls: "tok-punct", text: kv[3] });
      if (kv[4]) out.push(...tokenizeYamlOrTomlValue(kv[4]));
      return out;
    }
    const listItem = content.match(/^(\s*-\s+)(.*)$/);
    if (listItem) {
      return [{ cls: "tok-punct", text: listItem[1] }, ...tokenizeYamlOrTomlValue(listItem[2])];
    }
    return [{ cls: "", text: content }];
  }

  // TOML / INI / ENV
  if (langId === "toml" || langId === "ini") {
    if (/^\s*[#;]/.test(content)) return [{ cls: "tok-comment", text: content }];
    if (/^\s*\[/.test(content)) return [{ cls: "tok-keyword", text: content }];
    const kv = content.match(/^(\s*)([A-Za-z0-9_.-]+|"[^"]+")(\s*=\s*)(.*)$/);
    if (kv) {
      const out: SyntaxToken[] = [];
      if (kv[1]) out.push({ cls: "", text: kv[1] });
      out.push({ cls: "tok-json-key", text: kv[2] });
      out.push({ cls: "tok-punct", text: kv[3] });
      if (kv[4]) out.push(...tokenizeYamlOrTomlValue(kv[4]));
      return out;
    }
    return [{ cls: "", text: content }];
  }

  // Markup (HTML / XML / SVG / Vue / Svelte)
  if (langId === "markup") {
    let k = 0;
    while (k < n) {
      if (mlState.inBlockComment) {
        const closeIdx = content.indexOf("-->", k);
        if (closeIdx === -1) {
          tokens.push({ cls: "tok-comment", text: content.slice(k) });
          return tokens;
        }
        tokens.push({ cls: "tok-comment", text: content.slice(k, closeIdx + 3) });
        mlState.inBlockComment = false;
        k = closeIdx + 3;
        continue;
      }

      if (content.startsWith("<!--", k)) {
        const closeIdx = content.indexOf("-->", k + 4);
        if (closeIdx === -1) {
          tokens.push({ cls: "tok-comment", text: content.slice(k) });
          mlState.inBlockComment = true;
          return tokens;
        }
        tokens.push({ cls: "tok-comment", text: content.slice(k, closeIdx + 3) });
        k = closeIdx + 3;
        continue;
      }

      if (content[k] === "<") {
        const close = content.indexOf(">", k);
        const end = close === -1 ? n : close + 1;
        const tagChunk = content.slice(k, end);
        const tagMatch = tagChunk.match(/^(<\/?|<\?|<!)([a-zA-Z0-9_:-]+)([\s\S]*?)(\??\/?>)$/);
        if (tagMatch) {
          tokens.push({ cls: "tok-punct", text: tagMatch[1] });
          tokens.push({ cls: "tok-keyword", text: tagMatch[2] });
          const attrPart = tagMatch[3];
          let a = 0;
          while (a < attrPart.length) {
            const am = attrPart
              .slice(a)
              .match(/^(\s+)([@:v-]?[a-zA-Z0-9_.:-]+)(=)("[^"]*"|'[^']*'|\{[^}]*\})/);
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

  // Batch files
  if (langId === "batch") {
    if (/^\s*(?:@?rem\b|::)/i.test(content)) {
      return [{ cls: "tok-comment", text: content }];
    }
  }

  const kwSet = CODE_KEYWORDS[langId] || CODE_KEYWORDS.typescript;
  const primSet = LANGUAGE_PRIMITIVES[langId];
  const caseInsensitiveKw = langId === "sql" || langId === "batch" || langId === "powershell";
  const hashComment =
    langId === "python" ||
    langId === "shell" ||
    langId === "powershell" ||
    langId === "graphql";
  const dashComment = langId === "sql";
  const slashComment =
    langId === "typescript" ||
    langId === "javascript" ||
    langId === "rust" ||
    langId === "go" ||
    langId === "java" ||
    langId === "c" ||
    langId === "cpp" ||
    langId === "csharp" ||
    langId === "css";

  let i = 0;

  // C/C++ preprocessor directives (#include, #define, etc.)
  if (!mlState.inBlockComment && (langId === "c" || langId === "cpp") && /^\s*#/.test(content)) {
    const m = content.match(/^(\s*#[a-zA-Z_]+)(.*)$/);
    if (m) {
      return [
        { cls: "tok-attr", text: m[1] },
        { cls: "tok-string", text: m[2] },
      ];
    }
  }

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

    if (dashComment && content.startsWith("--", i)) {
      tokens.push({ cls: "tok-comment", text: content.slice(i) });
      return tokens;
    }

    if (hashComment && ch === "#") {
      tokens.push({ cls: "tok-comment", text: content.slice(i) });
      return tokens;
    }

    // CSS @rules & properties
    if (langId === "css" && ch === "@") {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9_-]/.test(content[j])) j++;
      tokens.push({ cls: "tok-keyword", text: content.slice(i, j) });
      i = j;
      continue;
    }

    if (langId === "css" && ch === "#" && /[0-9a-fA-F]/.test(content[i + 1] || "")) {
      let j = i + 1;
      while (j < n && /[0-9a-fA-F]/.test(content[j])) j++;
      tokens.push({ cls: "tok-number", text: content.slice(i, j) });
      i = j;
      continue;
    }

    // Rust attributes #[...]
    if (langId === "rust" && content.startsWith("#[", i)) {
      const end = content.indexOf("]", i + 2);
      const stop = end === -1 ? n : end + 1;
      tokens.push({ cls: "tok-attr", text: content.slice(i, stop) });
      i = stop;
      continue;
    }

    // Decorators / Annotations (@Component, @Override, @dataclass)
    if (
      (langId === "typescript" || langId === "python" || langId === "java" || langId === "graphql") &&
      ch === "@" &&
      /[a-zA-Z_]/.test(content[i + 1] || "")
    ) {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9_.]/.test(content[j])) j++;
      tokens.push({ cls: "tok-attr", text: content.slice(i, j) });
      i = j;
      continue;
    }

    // Rust lifetimes ('static, 'a)
    if (
      langId === "rust" &&
      ch === "'" &&
      /[a-zA-Z_]/.test(content[i + 1] || "") &&
      content[i + 2] !== "'"
    ) {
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
        else if (content[j] === ch) {
          j++;
          break;
        } else {
          j++;
        }
      }
      tokens.push({ cls: "tok-string", text: content.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers (hex / binary / float / int)
    if (ch >= "0" && ch <= "9" && (i === 0 || !/[a-zA-Z0-9_]/.test(content[i - 1]))) {
      const m = content
        .slice(i)
        .match(/^(?:0x[0-9a-fA-F_]+|0b[01_]+|\d[\d_]*(?:\.[\d_]+)?(?:[a-zA-Z%]+)?)/);
      if (m) {
        tokens.push({ cls: "tok-number", text: m[0] });
        i += m[0].length;
        continue;
      }
    }

    // Identifiers / Keywords / Types / Function Calls
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[a-zA-Z0-9_$-]/.test(content[j])) {
        if (content[j] === "-" && langId !== "css") break;
        j++;
      }
      const word = content.slice(i, j);
      let cls = "";
      const lookupWord = caseInsensitiveKw
        ? langId === "sql"
          ? word.toUpperCase()
          : word.toLowerCase()
        : word;

      if (kwSet.has(lookupWord) || kwSet.has(word)) {
        cls = "tok-keyword";
      } else if (primSet?.has(word)) {
        cls = "tok-type";
      } else if (langId === "css" && content[j] === ":") {
        cls = "tok-attr";
      } else if (content[j] === "(" || (langId === "rust" && content[j] === "!")) {
        cls = "tok-fn";
      } else if (/^[A-Z][a-zA-Z0-9_]*$/.test(word)) {
        cls = /^[A-Z0-9_]+$/.test(word) && word.length > 1 ? "tok-number" : "tok-type";
      } else if ((langId === "powershell" || langId === "shell") && word.startsWith("$")) {
        cls = "tok-attr";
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

export function appendHighlightedLine(
  codeEl: HTMLElement,
  tokens: SyntaxToken[],
  lineText: string,
  lowerQuery: string,
  matchState: MatchRenderState
): void {
  if (!lineText) {
    codeEl.textContent = " ";
    return;
  }

  const matchRanges: Array<{ start: number; end: number; index: number }> = [];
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

  const appendPiece = (
    text: string,
    cls: string,
    matchObj: { start: number; end: number; index: number } | null
  ) => {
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

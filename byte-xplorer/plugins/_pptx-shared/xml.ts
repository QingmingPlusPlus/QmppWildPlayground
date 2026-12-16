export interface XmlToken {
  cls: string;
  text: string;
}

export function formatXmlPretty(xml: string): string {
  const cleaned = xml.replace(/>\s*</g, "><").trim();
  const parts = cleaned.replace(/(>)(<)(\/?)/g, "$1\n$2$3").split("\n");
  let indent = 0;
  const out: string[] = [];

  for (const raw of parts) {
    const line = raw.trim();
    if (!line) continue;
    const isClose = /^<\/[^>]+>$/.test(line);
    const isSelfClose = /\/>$/.test(line) || /^<\?/.test(line) || /^<!--.*-->$/.test(line) || /^<!/.test(line);
    const isInlinePair = /^<[^/!?][^>]*>.*<\/[^>]+>$/.test(line);

    if (isClose) indent = Math.max(0, indent - 1);
    out.push("  ".repeat(indent) + line);
    if (!isClose && !isSelfClose && !isInlinePair && /^<[^/!?]/.test(line)) {
      indent++;
    }
  }
  return out.join("\n");
}

export function tokenizeXmlLine(
  line: string,
  state: { inComment: boolean }
): XmlToken[] {
  const tokens: XmlToken[] = [];
  let i = 0;
  const n = line.length;

  while (i < n) {
    if (state.inComment) {
      const end = line.indexOf("-->", i);
      if (end < 0) {
        tokens.push({ cls: "tok-comment", text: line.slice(i) });
        return tokens;
      }
      tokens.push({ cls: "tok-comment", text: line.slice(i, end + 3) });
      state.inComment = false;
      i = end + 3;
      continue;
    }

    if (line.startsWith("<!--", i)) {
      const end = line.indexOf("-->", i + 4);
      if (end < 0) {
        tokens.push({ cls: "tok-comment", text: line.slice(i) });
        state.inComment = true;
        return tokens;
      }
      tokens.push({ cls: "tok-comment", text: line.slice(i, end + 3) });
      i = end + 3;
      continue;
    }

    const lt = line.indexOf("<", i);
    if (lt < 0) {
      tokens.push({ cls: "", text: line.slice(i) });
      break;
    }

    if (lt > i) {
      tokens.push({ cls: "", text: line.slice(i, lt) });
    }

    // Parse tag starting at lt
    const gt = line.indexOf(">", lt + 1);
    if (gt < 0) {
      tokens.push({ cls: "tok-punct", text: line.slice(lt) });
      break;
    }

    const tagContent = line.slice(lt, gt + 1);
    tokenizeTag(tagContent, tokens);
    i = gt + 1;
  }

  return tokens;
}

function tokenizeTag(tag: string, tokens: XmlToken[]) {
  // Handle <?xml ... ?>
  if (tag.startsWith("<?")) {
    tokens.push({ cls: "tok-punct", text: "<?" });
    const inner = tag.slice(2, tag.endsWith("?>") ? -2 : tag.length);
    const spaceIdx = inner.search(/\s/);
    if (spaceIdx < 0) {
      tokens.push({ cls: "tok-keyword", text: inner });
    } else {
      tokens.push({ cls: "tok-keyword", text: inner.slice(0, spaceIdx) });
      tokenizeAttrs(inner.slice(spaceIdx), tokens);
    }
    if (tag.endsWith("?>")) {
      tokens.push({ cls: "tok-punct", text: "?>" });
    }
    return;
  }

  const isClose = tag.startsWith("</");
  const isSelfClose = tag.endsWith("/>");
  const openDelim = isClose ? "</" : "<";
  const closeDelim = isSelfClose ? "/>" : ">";

  tokens.push({ cls: "tok-punct", text: openDelim });
  const inner = tag.slice(openDelim.length, tag.length - closeDelim.length);
  const nameMatch = /^([^\s/>]+)/.exec(inner);
  if (nameMatch) {
    tokens.push({ cls: "tok-type", text: nameMatch[1] });
    const rest = inner.slice(nameMatch[1].length);
    if (rest) {
      tokenizeAttrs(rest, tokens);
    }
  } else if (inner) {
    tokens.push({ cls: "", text: inner });
  }
  tokens.push({ cls: "tok-punct", text: closeDelim });
}

function tokenizeAttrs(str: string, tokens: XmlToken[]) {
  const re = /(\s+)([\w:.-]+)(=)("[^"]*"|'[^']*')/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(str)) !== null) {
    if (m.index > lastIdx) {
      tokens.push({ cls: "", text: str.slice(lastIdx, m.index) });
    }
    tokens.push({ cls: "", text: m[1] });
    tokens.push({ cls: "tok-attr", text: m[2] });
    tokens.push({ cls: "tok-punct", text: m[3] });
    tokens.push({ cls: "tok-string", text: m[4] });
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < str.length) {
    tokens.push({ cls: "", text: str.slice(lastIdx) });
  }
}

export function formatHexDumpLines(bytes: Uint8Array, maxBytes = 4096): string[] {
  const limit = Math.min(bytes.length, maxBytes);
  const lines: string[] = [];
  for (let offset = 0; offset < limit; offset += 16) {
    const addr = offset.toString(16).padStart(6, "0").toUpperCase();
    const hexParts: string[] = [];
    let ascii = "";
    for (let i = 0; i < 16; i++) {
      if (offset + i < limit) {
        const b = bytes[offset + i];
        hexParts.push(b.toString(16).padStart(2, "0").toUpperCase());
        ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ".";
      } else {
        hexParts.push("  ");
        ascii += " ";
      }
      if (i === 7) hexParts.push("");
    }
    lines.push(`${addr}  ${hexParts.join(" ")}  |${ascii}|`);
  }
  return lines;
}

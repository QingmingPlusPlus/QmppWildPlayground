export interface XmlNode {
  tag: string;
  local: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text?: string;
}

export function decodeXmlEntities(str: string): string {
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

export function parseXmlSimple(xml: string): XmlNode {
  const root: XmlNode = { tag: "#root", local: "#root", attrs: {}, children: [] };
  if (!xml) return root;
  const stack: XmlNode[] = [root];
  const tokenRe =
    /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[\s\S]*?>|<\/([a-zA-Z0-9_:-]+)\s*>|<([a-zA-Z0-9_:-]+)((?:\s+[a-zA-Z0-9_:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(xml)) !== null) {
    const cur = stack[stack.length - 1];
    if (m[1] !== undefined) {
      cur.children.push({ tag: "#text", local: "#text", attrs: {}, children: [], text: m[1] });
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
      const attrs: Record<string, string> = {};
      const attrStr = m[4] || "";
      const attrRe = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(attrStr)) !== null) {
        const aName = am[1];
        const aVal = decodeXmlEntities(am[2] !== undefined ? am[2] : am[3]);
        attrs[aName] = aVal;
        const aColon = aName.indexOf(":");
        if (aColon >= 0 && attrs[aName.slice(aColon + 1)] === undefined) {
          attrs[aName.slice(aColon + 1)] = aVal;
        }
      }
      const el: XmlNode = { tag, local, attrs, children: [] };
      cur.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] !== undefined) {
      cur.children.push({ tag: "#text", local: "#text", attrs: {}, children: [], text: decodeXmlEntities(m[6]) });
    }
  }
  return root;
}

export function findXmlNodes(node: XmlNode | null | undefined, localName: string, out: XmlNode[] = []): XmlNode[] {
  if (!node || !node.children) return out;
  for (const c of node.children) {
    if (c.local === localName) out.push(c);
    if (c.children) findXmlNodes(c, localName, out);
  }
  return out;
}

export function findFirstXmlChild(node: XmlNode | null | undefined, localName: string): XmlNode | null {
  if (!node || !node.children) return null;
  for (const c of node.children) {
    if (c.local === localName) return c;
  }
  return null;
}

export function collectXmlText(node: XmlNode | null | undefined): string {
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

export function extractXmlTag(xml: string, tagName: string): string {
  if (!xml) return "";
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
  const m = xml.match(re);
  return m ? m[1].trim() : "";
}

export function formatIsoDate(raw: string): string {
  if (!raw) return "";
  return raw.replace("T", " ").replace(/\.\d+Z?$/, "").replace(/Z$/, "").trim();
}

export { formatXmlPretty, tokenizeXmlLine, formatHexDumpLines } from "../_pptx-shared/xml";

import { decodeAscii } from "./utils";

export interface ExifTagEntry {
  tag: number;
  name: string;
  value: string;
}

export interface ParsedExifInfo {
  byteOrder: "II (Little-Endian)" | "MM (Big-Endian)";
  tags: ExifTagEntry[];
  make?: string;
  model?: string;
  cameraLabel?: string;
  orientation?: number;
  software?: string;
  dateTime?: string;
}

const IFD0_TAGS: Record<number, string> = {
  0x010f: "Make",
  0x0110: "Model",
  0x0112: "Orientation",
  0x011a: "XResolution",
  0x011b: "YResolution",
  0x0131: "Software",
  0x0132: "DateTime",
  0x013b: "Artist",
  0x8298: "Copyright",
};

const EXIF_SUB_TAGS: Record<number, string> = {
  0x829a: "ExposureTime",
  0x829d: "FNumber",
  0x8827: "ISO",
  0x9003: "DateTimeOriginal",
  0x920a: "FocalLength",
  0xa001: "ColorSpace",
};

const ORIENTATION_NAMES: Record<number, string> = {
  1: "1 (Normal)",
  2: "2 (Flip Horizontal)",
  3: "3 (Rotate 180°)",
  4: "4 (Flip Vertical)",
  5: "5 (Transpose)",
  6: "6 (Rotate 90° CW)",
  7: "7 (Transverse)",
  8: "8 (Rotate 90° CCW)",
};

function readIfdValue(
  bytes: Uint8Array,
  view: DataView,
  le: boolean,
  base: number,
  type: number,
  count: number
): string | null {
  if (count === 0) return null;

  // ASCII string (type 2)
  if (type === 2) {
    const valOff = count <= 4 ? base + 8 : view.getUint32(base + 8, le);
    if (valOff < 0 || valOff + count > bytes.length) return null;
    const str = decodeAscii(bytes, valOff, count).replace(/\0+$/g, "").trim();
    return str || null;
  }

  // SHORT (type 3, uint16)
  if (type === 3 && count === 1) {
    return String(view.getUint16(base + 8, le));
  }

  // LONG (type 4, uint32)
  if (type === 4 && count === 1) {
    return String(view.getUint32(base + 8, le));
  }

  // RATIONAL (type 5, u32 / u32)
  if (type === 5 && count === 1) {
    const valOff = view.getUint32(base + 8, le);
    if (valOff < 0 || valOff + 8 > bytes.length) return null;
    const num = view.getUint32(valOff, le);
    const den = view.getUint32(valOff + 4, le);
    if (den === 0) return null;
    return `${num}/${den}`;
  }

  // SRATIONAL (type 10, i32 / i32)
  if (type === 10 && count === 1) {
    const valOff = view.getUint32(base + 8, le);
    if (valOff < 0 || valOff + 8 > bytes.length) return null;
    const num = view.getInt32(valOff, le);
    const den = view.getInt32(valOff + 4, le);
    if (den === 0) return null;
    return `${num}/${den}`;
  }

  return null;
}

function formatRational(raw: string, kind: "exposure" | "fnumber" | "focal" | "dpi"): string {
  const parts = raw.split("/");
  if (parts.length !== 2) return raw;
  const num = Number(parts[0]);
  const den = Number(parts[1]);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return raw;

  if (kind === "exposure") {
    if (num === 0) return "0 s";
    if (num < den) {
      const recip = Math.round(den / num);
      return `1/${recip} s`;
    }
    const sec = num / den;
    return `${Number.isInteger(sec) ? sec : sec.toFixed(2)} s`;
  }
  if (kind === "fnumber") {
    const f = num / den;
    return `f/${Number.isInteger(f) ? f : f.toFixed(1)}`;
  }
  if (kind === "focal") {
    const mm = num / den;
    return `${Number.isInteger(mm) ? mm : mm.toFixed(1)} mm`;
  }
  const val = num / den;
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

/**
 * Parses a TIFF-formatted EXIF payload (starting at "II" or "MM", or preceded by "Exif\0\0").
 */
export function parseExifTiff(rawBytes: Uint8Array): ParsedExifInfo | null {
  let tiffBytes = rawBytes;
  if (
    tiffBytes.length >= 14 &&
    tiffBytes[0] === 0x45 &&
    tiffBytes[1] === 0x78 &&
    tiffBytes[2] === 0x69 &&
    tiffBytes[3] === 0x66 &&
    tiffBytes[4] === 0x00 &&
    tiffBytes[5] === 0x00
  ) {
    tiffBytes = tiffBytes.subarray(6);
  }

  if (tiffBytes.length < 10) return null;
  const le = tiffBytes[0] === 0x49 && tiffBytes[1] === 0x49;
  const be = tiffBytes[0] === 0x4d && tiffBytes[1] === 0x4d;
  if (!le && !be) return null;

  const view = new DataView(tiffBytes.buffer, tiffBytes.byteOffset, tiffBytes.byteLength);
  if (view.getUint16(2, le) !== 42) return null;

  const ifd0Offset = view.getUint32(4, le);
  if (ifd0Offset + 2 > tiffBytes.length) return null;

  const tags: ExifTagEntry[] = [];
  let make: string | undefined;
  let model: string | undefined;
  let orientation: number | undefined;
  let software: string | undefined;
  let dateTime: string | undefined;
  let exifSubIfdOffset: number | null = null;

  const ifd0Count = Math.min(view.getUint16(ifd0Offset, le), 128);
  for (let i = 0; i < ifd0Count; i++) {
    const base = ifd0Offset + 2 + i * 12;
    if (base + 12 > tiffBytes.length) break;
    const tag = view.getUint16(base, le);
    const type = view.getUint16(base + 2, le);
    const cnt = view.getUint32(base + 4, le);

    if (tag === 0x8769 && (type === 4 || type === 3) && cnt === 1) {
      exifSubIfdOffset = type === 4 ? view.getUint32(base + 8, le) : view.getUint16(base + 8, le);
      continue;
    }

    const name = IFD0_TAGS[tag];
    if (!name) continue;
    const val = readIfdValue(tiffBytes, view, le, base, type, cnt);
    if (val === null) continue;

    if (tag === 0x010f) {
      make = val;
      tags.push({ tag, name, value: val });
    } else if (tag === 0x0110) {
      model = val;
      tags.push({ tag, name, value: val });
    } else if (tag === 0x0112) {
      const n = Number(val);
      orientation = Number.isFinite(n) ? n : undefined;
      tags.push({ tag, name, value: ORIENTATION_NAMES[n] ?? val });
    } else if (tag === 0x011a || tag === 0x011b) {
      tags.push({ tag, name, value: `${formatRational(val, "dpi")} DPI` });
    } else if (tag === 0x0131) {
      software = val;
      tags.push({ tag, name, value: val });
    } else if (tag === 0x0132) {
      dateTime = val;
      tags.push({ tag, name, value: val });
    } else {
      tags.push({ tag, name, value: val });
    }
  }

  // Parse Exif Sub-IFD if present
  if (exifSubIfdOffset !== null && exifSubIfdOffset + 2 <= tiffBytes.length) {
    const subCount = Math.min(view.getUint16(exifSubIfdOffset, le), 128);
    for (let i = 0; i < subCount; i++) {
      const base = exifSubIfdOffset + 2 + i * 12;
      if (base + 12 > tiffBytes.length) break;
      const tag = view.getUint16(base, le);
      const type = view.getUint16(base + 2, le);
      const cnt = view.getUint32(base + 4, le);
      const name = EXIF_SUB_TAGS[tag];
      if (!name) continue;
      const val = readIfdValue(tiffBytes, view, le, base, type, cnt);
      if (val === null) continue;

      if (tag === 0x829a) {
        tags.push({ tag, name, value: formatRational(val, "exposure") });
      } else if (tag === 0x829d) {
        tags.push({ tag, name, value: formatRational(val, "fnumber") });
      } else if (tag === 0x920a) {
        tags.push({ tag, name, value: formatRational(val, "focal") });
      } else if (tag === 0xa001) {
        const cs = val === "1" ? "sRGB" : val === "65535" ? "Uncalibrated" : val;
        tags.push({ tag, name, value: cs });
      } else {
        tags.push({ tag, name, value: val });
      }
    }
  }

  let cameraLabel: string | undefined;
  if (make && model) {
    cameraLabel = model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
  } else if (model) {
    cameraLabel = model;
  } else if (make) {
    cameraLabel = make;
  }

  return {
    byteOrder: le ? "II (Little-Endian)" : "MM (Big-Endian)",
    tags,
    make,
    model,
    cameraLabel,
    orientation,
    software,
    dateTime,
  };
}

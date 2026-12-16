import type { PreviewPluginModule } from "../../../src/types/plugin";
import {
  formatBytes,
  MAX_IMAGE_BYTES,
  readAllFileBytes,
} from "../../_icon-vec-shared/common";
import {
  extractSingleIcoEntryBlob,
  getIcoMessages,
  getIcoReasonText,
  parseIcoBytes,
} from "../../_icon-vec-shared/ico-parser";
import { createImageViewerPlugin } from "../../_icon-vec-shared/image-viewer";

function readRequestedEntryIndex(payload: unknown): number {
  if (payload && typeof payload === "object" && "entryIndex" in payload) {
    const val = (payload as { entryIndex?: unknown }).entryIndex;
    if (typeof val === "number" && Number.isFinite(val)) {
      return Math.trunc(val);
    }
  }
  return 0;
}

const plugin: PreviewPluginModule = createImageViewerPlugin({
  rootClass: "ico-image-root",
  formatLabel: "ICO",
  allowPixelation: true,
  structureViewerId: "ico-directory",
  getStageAria: (locale) => getIcoMessages(locale).stageAria,
  getStructureBtnLabel: (locale) => getIcoMessages(locale).directoryBtn,
  getStructureBtnAria: (locale) => getIcoMessages(locale).directoryBtnAria,
  async load(ctx, isCancelled, notifyUpdate) {
    const fileSize = ctx.file.size;
    if (fileSize <= 0) {
      return { kind: "empty" };
    }

    if (fileSize > MAX_IMAGE_BYTES) {
      return {
        kind: "oversize",
        showStructureBtn: false,
        hexRange: { start: 0, end: 5 },
      };
    }

    const bytes = await readAllFileBytes(fileSize, ctx.file.readSlice, isCancelled, MAX_IMAGE_BYTES);
    if (!bytes || isCancelled()) return { kind: "empty" };
    if (bytes.byteLength === 0) return { kind: "empty" };

    const parsed = parseIcoBytes(bytes, fileSize);
    if (!parsed.ok) {
      return {
        kind: "mismatch",
        expectedHeader: parsed.expectedHeader,
        actualBytesHex: parsed.actualBytesHex,
        getReason: (locale) => getIcoReasonText(parsed.reasonKey, locale),
      };
    }

    const { info } = parsed;
    const requestedIdx = readRequestedEntryIndex(ctx.payload);
    let selectedIdx = Math.max(0, Math.min(requestedIdx, info.entries.length - 1));

    const entryBlobs = new Map<number, Blob>();
    function getEntryBlob(idx: number): Blob {
      let blob = entryBlobs.get(idx);
      if (!blob) {
        blob = extractSingleIcoEntryBlob(bytes!, info.entries[idx]);
        entryBlobs.set(idx, blob);
      }
      return blob;
    }

    const switcherOptions = info.entries.map((entry) => {
      const codecShort = entry.encoding === "PNG" ? "PNG" : "DIB";
      return {
        label: `${entry.width}×${entry.height} ${codecShort}`,
        title: `${entry.width} × ${entry.height} · ${entry.effectiveBpp}-bit ${entry.encoding} (${formatBytes(entry.payloadSize)})`,
      };
    });

    return {
      kind: "ready",
      getSnapshot(locale) {
        const m = getIcoMessages(locale);
        const entry = info.entries[selectedIdx];
        const hexStart = entry.payloadInBounds ? entry.payloadOffset : entry.dirOffset;
        const hexEnd = entry.payloadInBounds
          ? entry.payloadOffset + entry.payloadSize - 1
          : entry.dirOffset + 15;

        return {
          blob: getEntryBlob(selectedIdx),
          blobKey: `ico-entry-${selectedIdx}`,
          fallbackWidth: entry.width,
          fallbackHeight: entry.height,
          badges: [
            {
              text: `${entry.width} × ${entry.height} · ${entry.effectiveBpp}-bit ${entry.encoding}`,
              primary: true,
            },
            { text: formatBytes(entry.payloadSize) },
            { text: m.entriesCount(info.entries.length) },
            { text: formatBytes(fileSize) },
          ],
          hexRange: { start: hexStart, end: hexEnd },
          switcher:
            info.entries.length > 1
              ? {
                  ariaLabel: m.sizesAria,
                  activeIndex: selectedIdx,
                  options: switcherOptions,
                  onSelect(nextIdx) {
                    if (nextIdx === selectedIdx) return;
                    selectedIdx = Math.max(0, Math.min(nextIdx, info.entries.length - 1));
                    notifyUpdate();
                  },
                }
              : undefined,
        };
      },
    };
  },
});

export default plugin;

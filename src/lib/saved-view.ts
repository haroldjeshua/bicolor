import { oklchChannels } from "./color";
import type { SavedItem } from "./storage";

export interface SavedDayGroup {
  label: string;
  items: SavedItem[];
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function dayLabel(date: Date, now: Date): string {
  if (dayKey(date) === dayKey(now)) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(yesterday)) return "Yesterday";

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Group saved items by local calendar day, newest day first. Input order
 * (storage keeps newest first) is preserved inside each day.
 */
export function groupItemsByDay(
  items: SavedItem[],
  now: Date = new Date(),
): SavedDayGroup[] {
  const groups = new Map<string, SavedDayGroup>();

  for (const item of items) {
    const date = new Date(item.createdAt);
    const key = Number.isNaN(date.getTime()) ? "unknown" : dayKey(date);
    const label = Number.isNaN(date.getTime())
      ? "Unknown date"
      : dayLabel(date, now);

    const group = groups.get(key);
    if (group) group.items.push(item);
    else groups.set(key, { label, items: [item] });
  }

  return [...groups.values()];
}

const HEX_IN_TEXT = /#[0-9a-f]{3,8}\b/i;

/**
 * A representative color string for hue ordering: the item's own value
 * (any model for colors, the seed for palettes), else the first hex found
 * in a gradient value or in the restore URL.
 */
export function representativeColor(item: SavedItem): string | null {
  if (item.value) {
    if (oklchChannels(item.value)) return item.value;
    const inValue = item.value.match(HEX_IN_TEXT);
    if (inValue) return inValue[0];
  }

  const queryIndex = item.url.indexOf("?");
  if (queryIndex >= 0) {
    const params = new URLSearchParams(item.url.slice(queryIndex));
    const fromUrl = params.get("color") ?? params.get("seed");
    if (fromUrl) return fromUrl;
  }

  return item.url.match(HEX_IN_TEXT)?.[0] ?? null;
}

/** OKLCH hue (0–360) of an item, or null when achromatic/unparseable. */
export function representativeHue(item: SavedItem): number | null {
  const color = representativeColor(item);
  if (!color) return null;

  const channels = oklchChannels(color);
  // Achromatic colors have no meaningful hue; they sort last.
  if (!channels || channels.c < 0.01) return null;

  return ((channels.h % 360) + 360) % 360;
}

/** Spectrum order: by hue ascending, achromatic/unparseable last. */
export function sortItemsByHue(items: SavedItem[]): SavedItem[] {
  return items
    .map((item) => ({ item, hue: representativeHue(item) }))
    .sort((a, b) => {
      if (a.hue === null && b.hue === null) return 0;
      if (a.hue === null) return 1;
      if (b.hue === null) return -1;
      return a.hue - b.hue;
    })
    .map(({ item }) => item);
}

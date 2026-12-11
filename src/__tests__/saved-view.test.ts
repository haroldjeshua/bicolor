import { describe, it, expect } from "vitest";
import {
	groupItemsByDay,
	representativeColor,
	representativeHue,
	sortItemsByHue,
} from "@/lib/saved-view";
import type { SavedItem } from "@/lib/storage";

function item(partial: Partial<SavedItem> & { id: string }): SavedItem {
	return {
		type: "color",
		label: partial.id,
		url: "/picker?color=%23111111",
		createdAt: "2026-12-11T10:00:00.000Z",
		...partial,
	};
}

describe("groupItemsByDay", () => {
	const now = new Date(2026, 11, 11, 15, 0, 0);

	it("groups by local day with Today/Yesterday labels, newest day first", () => {
		const items = [
			item({ id: "a", createdAt: new Date(2026, 11, 11, 9).toISOString() }),
			item({ id: "b", createdAt: new Date(2026, 11, 11, 12).toISOString() }),
			item({ id: "c", createdAt: new Date(2026, 11, 10, 8).toISOString() }),
			item({ id: "d", createdAt: new Date(2026, 10, 3, 8).toISOString() }),
		];

		const groups = groupItemsByDay(items, now);

		expect(groups.map((g) => g.label)).toEqual(["Today", "Yesterday", "Nov 3, 2026"]);
		expect(groups[0].items.map((i) => i.id)).toEqual(["a", "b"]);
		expect(groups[1].items.map((i) => i.id)).toEqual(["c"]);
	});

	it("puts unparseable dates in an Unknown date group", () => {
		const groups = groupItemsByDay([item({ id: "x", createdAt: "nope" })], now);
		expect(groups).toHaveLength(1);
		expect(groups[0].label).toBe("Unknown date");
	});
});

describe("representativeColor / representativeHue", () => {
	it("uses the stored value for colors in any model", () => {
		expect(representativeColor(item({ id: "a", value: "oklch(0.6 0.15 30)" }))).toBe("oklch(0.6 0.15 30)");
	});

	it("uses the seed for palettes and the first hex for gradients", () => {
		expect(representativeColor(item({ id: "p", type: "palette", value: "#00ff00" }))).toBe("#00ff00");
		expect(
			representativeColor(item({ id: "g", type: "gradient", value: "linear-gradient(90deg, #ff0000, #0000ff)" })),
		).toBe("#ff0000");
	});

	it("falls back to the restore URL", () => {
		expect(representativeColor(item({ id: "u", url: "/palette?seed=%23ff0000" }))).toBe("#ff0000");
	});

	it("returns null hue for achromatic colors", () => {
		expect(representativeHue(item({ id: "gray", value: "#808080" }))).toBeNull();
		expect(representativeHue(item({ id: "red", value: "#ff0000" }))).not.toBeNull();
	});
});

describe("sortItemsByHue", () => {
	it("orders by hue with achromatic items last", () => {
		const items = [
			item({ id: "blue", value: "#0000ff" }),
			item({ id: "gray", value: "#808080" }),
			item({ id: "red", value: "#ff0000" }),
			item({ id: "green", value: "#00ff00" }),
		];

		expect(sortItemsByHue(items).map((i) => i.id)).toEqual(["red", "green", "blue", "gray"]);
	});
});

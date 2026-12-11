import { describe, it, expect } from "vitest";
import { sampleAt, extractDominantColors, rgbaToHex } from "@/lib/image-color";

function solidImage(width: number, height: number, px: (x: number, y: number) => [number, number, number, number]) {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			const [r, g, b, a] = px(x, y);
			data[i] = r;
			data[i + 1] = g;
			data[i + 2] = b;
			data[i + 3] = a;
		}
	}
	return data;
}

describe("rgbaToHex", () => {
	it("formats opaque and alpha colors", () => {
		expect(rgbaToHex(99, 102, 241)).toBe("#6366f1");
		expect(rgbaToHex(99, 102, 241, 128)).toBe("#6366f180");
		expect(rgbaToHex(0, 0, 0)).toBe("#000000");
	});
});

describe("sampleAt", () => {
	it("returns the exact pixel with radius 0", () => {
		const data = solidImage(4, 4, (x, y) => (x === 2 && y === 1 ? [255, 0, 0, 255] : [0, 0, 0, 255]));
		expect(sampleAt(data, 4, 4, 2, 1, 0)).toBe("#ff0000");
		expect(sampleAt(data, 4, 4, 0, 0, 0)).toBe("#000000");
	});

	it("averages a 3x3 neighborhood by default", () => {
		// Center white, all neighbors black -> 255/9 = 28 -> #1c per channel.
		const data = solidImage(3, 3, (x, y) => (x === 1 && y === 1 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
		expect(sampleAt(data, 3, 3, 1, 1)).toBe("#1c1c1c");
	});

	it("clamps out-of-bounds coordinates and handles edges", () => {
		const data = solidImage(2, 2, () => [16, 32, 48, 255]);
		expect(sampleAt(data, 2, 2, -5, 99)).toBe("#102030");
	});

	it("returns null for empty data", () => {
		expect(sampleAt(new Uint8ClampedArray(0), 0, 0, 0, 0)).toBeNull();
	});
});

describe("extractDominantColors", () => {
	it("reports the dominant field and the small accent with coverage", () => {
		// 90% indigo field, 10% amber accent on the right edge.
		const data = solidImage(10, 10, (x) => (x === 9 ? [245, 158, 11, 255] : [99, 102, 241, 255]));
		const colors = extractDominantColors(data, 10, 10, 6);

		expect(colors[0].hex).toBe("#6366f1");
		expect(colors[0].coverage).toBeCloseTo(90, 0);
		expect(colors[1].hex).toBe("#f59e0b");
		expect(colors[1].coverage).toBeCloseTo(10, 0);
	});

	it("skips mostly-transparent pixels", () => {
		const data = solidImage(4, 4, (x) => (x < 2 ? [255, 0, 0, 0] : [0, 0, 255, 255]));
		const colors = extractDominantColors(data, 4, 4, 6);

		expect(colors).toHaveLength(1);
		expect(colors[0].hex).toBe("#0000ff");
		expect(colors[0].coverage).toBeCloseTo(100, 0);
	});

	it("merges near-duplicate buckets", () => {
		// Two reds one step apart quantize near each other and should merge.
		const data = solidImage(4, 4, (x) => (x < 2 ? [200, 30, 30, 255] : [204, 34, 34, 255]));
		const colors = extractDominantColors(data, 4, 4, 6);

		expect(colors).toHaveLength(1);
	});

	it("returns [] for empty or fully transparent data", () => {
		expect(extractDominantColors(new Uint8ClampedArray(0), 0, 0)).toEqual([]);
		const clear = solidImage(2, 2, () => [0, 0, 0, 0]);
		expect(extractDominantColors(clear, 2, 2)).toEqual([]);
	});
});

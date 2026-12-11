import { describe, it, expect } from "vitest";
import { formatFigmaTokens, formatPaletteFigmaTokens, TOKEN_STEPS } from "@/lib/tokens";
import { generatePalette } from "@/lib/color";

describe("formatFigmaTokens", () => {
	it("emits a DTCG color token as color.brand", () => {
		const raw = formatFigmaTokens("#6366f1");
		expect(raw).toBeTruthy();

		const token = JSON.parse(raw!).color.brand;
		expect(token.$type).toBe("color");
		expect(token.$value).toBe("#6366f1");
	});

	it("preserves the source oklch in extensions.bicolor", () => {
		const token = JSON.parse(formatFigmaTokens("#6366f1")!).color.brand;
		expect(token.extensions.bicolor.oklch).toMatch(/^oklch\(/);
	});

	it("accepts oklch input and normalizes $value to hex", () => {
		const token = JSON.parse(formatFigmaTokens("oklch(0.55 0.18 260)")!).color.brand;
		expect(token.$value).toMatch(/^#[0-9a-f]{6}$/);
		expect(token.extensions.bicolor.oklch).toMatch(/^oklch\(/);
	});

	it("keeps alpha in the hex value", () => {
		const token = JSON.parse(formatFigmaTokens("#6366f180")!).color.brand;
		expect(token.$value).toBe("#6366f180");
	});

	it("returns null for unparseable input", () => {
		expect(formatFigmaTokens("not-a-color")).toBeNull();
		expect(formatFigmaTokens("")).toBeNull();
	});
});

describe("formatPaletteFigmaTokens", () => {
	it("emits one token per step, labeled 50-950", () => {
		const { steps } = generatePalette("#6366f1");
		const brand = JSON.parse(formatPaletteFigmaTokens(steps)).color.brand;

		expect(Object.keys(brand)).toEqual(TOKEN_STEPS.map(String));
		for (const step of TOKEN_STEPS) {
			expect(brand[step].$type).toBe("color");
			expect(brand[step].$value).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/i);
		}
	});

	it("matches each step's hex and oklch", () => {
		const { steps, seedStep } = generatePalette("#6366f1");
		const brand = JSON.parse(formatPaletteFigmaTokens(steps)).color.brand;
		const seedToken = brand[TOKEN_STEPS[seedStep]];

		expect(seedToken.$value).toBe(steps[seedStep].hex);
		expect(seedToken.extensions.bicolor.oklch).toBe(steps[seedStep].oklch);
	});

	it("returns {} for an empty palette", () => {
		expect(formatPaletteFigmaTokens([])).toBe("{}");
	});
});

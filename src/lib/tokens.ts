import { parse, serialize, type PaletteStep } from "./color";

/** Tailwind-style step labels for the 11-stop palette ramp. */
export const TOKEN_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

/**
 * A single DTCG color token. `$value` is hex (alpha included when the color
 * has it) because that is what Figma/Tokens Studio consume; the source oklch
 * string rides along under `extensions.bicolor` so the oklch-first value
 * survives the round trip.
 */
function colorToken(value: string, oklch: string | null) {
	return {
		$value: value,
		$type: "color" as const,
		...(oklch ? { extensions: { bicolor: { oklch } } } : {}),
	};
}

/** Figma/Tokens Studio (DTCG) token JSON for one color, as `color.brand`. */
export function formatFigmaTokens(color: string): string | null {
	const parsed = parse(color);
	if (!parsed) return null;

	const hex = serialize(parsed, "hex");
	if (!hex) return null;

	return JSON.stringify(
		{ color: { brand: colorToken(hex, serialize(parsed, "oklch")) } },
		null,
		2,
	);
}

/** Figma/Tokens Studio (DTCG) token JSON for a palette, as `color.brand.<step>`. */
export function formatPaletteFigmaTokens(steps: PaletteStep[]): string {
	if (steps.length === 0) return "{}";

	const brand = Object.fromEntries(
		steps.map((step, i) => [
			String(TOKEN_STEPS[i] ?? step.index),
			colorToken(step.hex, step.oklch || null),
		]),
	);

	return JSON.stringify({ color: { brand } }, null, 2);
}

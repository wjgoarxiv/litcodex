// src/brand-ink.ts — the colours of the LIT brand pill, shared by the plain HUD line and the cards.
//
// The pill runs the Tokyo Night stops from cyan through blue and magenta to red. Each letter takes the hue of the
// cell under it, deepened until it reads at 4.5:1 or better against that cell (tone-on-tone ink). Pure colour math.

/** Tokyo Night stops, as 0xRRGGBB: #7dcfff → #7aa2f7 → #bb9af7 → #f7768e. */
export const BRAND_STOPS: readonly number[] = [0x7dcfff, 0x7aa2f7, 0xbb9af7, 0xf7768e];

const rgbOf = (color: number): [number, number, number] => [(color >> 16) & 255, (color >> 8) & 255, color & 255];

/** WCAG 2 contrast between two colours. */
export function contrastRatio(a: number, b: number): number {
	const light = (color: number): number => {
		const [r, g, b2] = rgbOf(color).map((value) => {
			const c = value / 255;
			return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
		}) as [number, number, number];
		return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
	};
	const [high, low] = [light(a), light(b)].sort((x, y) => y - x) as [number, number];
	return (high + 0.05) / (low + 0.05);
}

function hueOf(color: number): number {
	const [x, y, z] = rgbOf(color).map((value) => value / 255) as [number, number, number];
	const max = Math.max(x, y, z);
	const spread = max - Math.min(x, y, z);
	if (spread === 0) return 0;
	const h = max === x ? ((y - z) / spread) % 6 : max === y ? (z - x) / spread + 2 : (x - y) / spread + 4;
	return (h * 60 + 360) % 360;
}

function fromHsl(h: number, s: number, l: number): number {
	const a = s * Math.min(l, 1 - l);
	const f = (n: number): number => {
		const k = (n + h / 30) % 12;
		return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
	};
	return (f(0) << 16) | (f(8) << 8) | f(4);
}

/** The entry of the 256-colour palette nearest to a colour; the 16 a theme owns are left out. */
export function nearest256(red: number, green: number, blue: number): number {
	const level = (value: number): number => (value < 48 ? 0 : value < 115 ? 1 : Math.floor((value - 35) / 40));
	const value = (at: number): number => (at === 0 ? 0 : 55 + at * 40);
	const cube = [red, green, blue].map(level) as [number, number, number];
	const step = Math.max(0, Math.min(23, Math.round(((red + green + blue) / 3 - 8) / 10)));
	const far = (r: number, g: number, b: number): number => (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2;
	const grey = 8 + step * 10;
	return far(grey, grey, grey) < far(value(cube[0]), value(cube[1]), value(cube[2]))
		? 232 + step
		: 16 + 36 * cube[0] + 6 * cube[1] + cube[2];
}

/** The colour a 256-colour terminal draws for `color`. */
function in256Colour(color: number): number {
	const index = nearest256(...rgbOf(color));
	if (index >= 232) return (8 + (index - 232) * 10) * 0x010101;
	const level = (at: number): number => (at === 0 ? 0 : 55 + at * 40);
	const at = index - 16;
	return (level(Math.floor(at / 36)) << 16) | (level(Math.floor(at / 6) % 6) << 8) | level(at % 6);
}

/**
 * The letter ink for a pill cell: the cell's own hue at lightness `start`, deepened until it reads at 4.5:1, both
 * as drawn and as a 256-colour terminal draws the pair.
 */
export function toneInk(fill: number, start = 0.4): number {
	for (let step = 0; step < 40; step += 1) {
		const ink = fromHsl(hueOf(fill), 0.95, start - step * 0.01);
		if (contrastRatio(ink, fill) >= 4.5 && contrastRatio(in256Colour(ink), in256Colour(fill)) >= 4.5) return ink;
	}
	return 0x000000;
}

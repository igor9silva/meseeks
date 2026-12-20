import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const asset = (path: string) => readFileSync(resolve(import.meta.dirname, '../public/static', path));
const dimensions = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

for (const name of ['site', 'translate']) {
	test(`${name} delivers both install sizes for ordinary and maskable icons`, () => {
		const manifest = JSON.parse(asset(name + '.webmanifest').toString());
		const icons = new Set<string>();
		for (const { src, sizes, purpose } of manifest.icons) {
			const path = new URL(src, 'https://localhost').pathname;
			expect(path.startsWith('/static/')).toBe(true);
			expect(dimensions(asset(path.slice('/static/'.length))).join('x')).toBe(sizes);
			icons.add(`${purpose}:${sizes}`);
		}
		expect(icons).toEqual(new Set(['any:192x192', 'maskable:192x192', 'any:512x512', 'maskable:512x512']));
	});
}

test('iPhone exports have the native dimensions', () => {
	expect(dimensions(asset('apple-touch-icon.png'))).toEqual([180, 180]);
	expect(dimensions(asset('logo-dark-1290.png'))).toEqual([1290, 1290]);
	expect(dimensions(asset('wallpaper-dark.png'))).toEqual([1290, 2796]);
});

for (const theme of ['dark', 'light']) {
	test(`${theme} favicon contains a PNG at each advertised scale`, () => {
		const ico = asset(`favicon-${theme}.ico`);
		expect(ico.readUInt16LE(2)).toBe(1);
		expect(ico.readUInt16LE(4)).toBe(4);
		for (const [i, size] of [16, 32, 48, 64].entries()) {
			const entry = 6 + 16 * i;
			const offset = ico.readUInt32LE(entry + 12);
			const png = ico.subarray(offset, offset + ico.readUInt32LE(entry + 8));
			expect([ico[entry], ico[entry + 1]]).toEqual([size, size]);
			expect(dimensions(png)).toEqual([size, size]);
		}
	});
}

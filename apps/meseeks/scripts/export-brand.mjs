// Run with Bun and librsvg's rsvg-convert. The approved SVG stays byte-for-byte intact.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../public/static');
const mark = readFileSync(resolve(root, 'PRO-04-prata.svg'), 'utf8');
const ink = '#09090b';
function raster(width, { height = width, scale = 0.76, background = '', plate = '', radius = 0 } = {}) {
	const size = width * scale;
	const inset = (width - size) / 2;
	const rect = (fill, margin, r) =>
		fill
			? `<rect x="${margin}" y="${margin}" width="${width - 2 * margin}" height="${height - 2 * margin}" fill="${fill}" rx="${r}"/>`
			: '';
	const input = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><linearGradient id="glass" x2="0" y2="1"><stop stop-color="#343438"/><stop offset="1" stop-color="#080809"/></linearGradient></defs>
    ${rect(background, 0, width * radius)}${rect(plate, width * 0.08, width * 0.22)}
    <g transform="translate(${inset} ${(height - size) / 2}) scale(${size / 512})">${mark}</g></svg>`;
	return execFileSync('rsvg-convert', [], { input, maxBuffer: 16 * 1024 * 1024 });
}
const save = (file, data) => writeFileSync(resolve(root, file), data);
for (const size of [192, 512, 1024, 2048]) {
	save(`logo-dark-${size}.png`, raster(size, { background: ink }));
	save(`logo-light-${size}.png`, raster(size, { background: '#f4f4f5', plate: '#29292d' }));
	save(`logo-glass/logo-dark-${size}.png`, raster(size, { background: 'url(#glass)', radius: 0.225 }));
}
save('logo-dark-1290.png', raster(1290, { background: ink }));
save('wallpaper-dark.png', raster(1290, { height: 2796, scale: 0.66, background: ink }));
save('apple-touch-icon.png', raster(180, { background: ink }));
save('../github/logo.png', raster(192, { background: ink, radius: 0.225 }));

// ICO directory followed by one PNG per device scale.
for (const theme of ['dark', 'light']) {
	const sizes = [16, 32, 48, 64];
	const directory = Buffer.alloc(6 + 16 * sizes.length);
	directory.writeUInt16LE(1, 2);
	directory.writeUInt16LE(sizes.length, 4);
	let offset = directory.length;
	const images = sizes.map((size, i) => {
		const png = raster(size, theme === 'dark' ? { scale: 1 } : { scale: 0.9, background: '#252529', radius: 0.22 });
		const entry = 6 + i * 16;
		directory[entry] = directory[entry + 1] = size;
		directory.writeUInt16LE(1, entry + 4);
		directory.writeUInt16LE(32, entry + 6);
		directory.writeUInt32LE(png.length, entry + 8);
		directory.writeUInt32LE(offset, entry + 12);
		offset += png.length;
		return png;
	});
	save(`favicon-${theme}.ico`, Buffer.concat([directory, ...images]));
}

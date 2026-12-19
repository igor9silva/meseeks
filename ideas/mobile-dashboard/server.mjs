import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';

const local = Object.values(networkInterfaces())
	.flat()
	.filter((i) => i.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address));
const phone = process.argv.includes('--iphone');
const host = phone ? local[0]?.address : '127.0.0.1';
if (!host) throw Error('Conecte o Mac a uma rede Wi-Fi privada para testar no iPhone.');
const base = phone ? '/' + randomBytes(16).toString('hex') + '/' : '/';
const files = new Map(
	['index.html', 'style.css', 'app.mjs', 'model.mjs', 'cards.mjs'].map((file) => [
		file === 'index.html' ? base : base + file,
		{
			type: file.endsWith('html') ? 'text/html' : file.endsWith('css') ? 'text/css' : 'text/javascript',
			body: readFileSync(new URL(file, import.meta.url)),
		},
	]),
);
createServer((req, res) => {
	const file = files.get(req.url);
	if (!file || !['HEAD', 'GET'].includes(req.method)) return res.writeHead(404).end();
	res.writeHead(200, {
		'Content-Type': file.type + '; charset=utf-8',
		'Cache-Control': 'no-store',
		'Referrer-Policy': 'no-referrer',
		'Content-Security-Policy':
			"default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
	});
	res.end(file.body);
}).listen(4186, host, () => {
	console.log('Painel local em http://' + host + ':4186' + base);
	if (!phone)
		console.log(
			'Para testar no iPhone na mesma rede, execute em outro terminal: node ' + process.argv[1] + ' --iphone',
		);
});

import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { readEmail, ReviewContent } from './ReviewContent';
import { readReport, TaskReport } from './TaskReport';

const mail = [
	'De · Print shop',
	'Conta · studio@example.test',
	'https://mail.google.com/mail/u/?authuser=studio%40example.test#all/fe312',
	'> <b>Check the cover.</b>',
	'> Minha sugestão',
	'> Line three',
	'Minha leitura · The quote is complete.',
	'Minha sugestão',
	'Archive the quote.',
].join('\n');

test('mail quotes stay literal and separate from advice and the decision', () => {
	const read = readEmail(mail)!;
	expect(read.sender).toBe('Print shop');
	expect(read.account).toBe('studio@example.test');
	expect(read.note).toBe('The quote is complete.');
	expect(read.proposal).toBe('Archive the quote.');
	const html = renderToStaticMarkup(<ReviewContent {...read} />);
	expect(html).toContain('&lt;b&gt;Check the cover.&lt;/b&gt;');
	expect(html.indexOf('Line three')).toBeLessThan(html.indexOf('</blockquote>'));
	expect(html.indexOf('</blockquote>')).toBeLessThan(html.indexOf(read.note!));
	expect(html.indexOf(read.note!)).toBeLessThan(html.indexOf(read.proposal));
	expect(readEmail(mail.replace('mail.google.com', 'mail.google.com.invalid'))).toBeUndefined();
	expect(readEmail('Previous unstructured text')).toBeUndefined();
	expect(readEmail(mail.replace('> Line three', 'Line three'))).toBeUndefined();
});

test('reports preserve ownership, titles, priority, and date without turning input into arbitrary links', () => {
	const url = 'https://ticktick.com/webapp/#p/inbox123/tasks/a07';
	const report = [
		'TickTick · 01/01',
		'## Owner',
		'🟠 [Check proofs](' + url + ') · Studio · 03/01 — Date changed.',
		'## Following',
		'🔵 [Print](' + url + 'b) · Studio · 07/01 — Added.',
	].join('\n');
	expect(readReport(report)?.groups.map((g) => g.name)).toEqual(['Owner', 'Following']);
	const html = renderToStaticMarkup(<TaskReport body={report} />);
	expect(html).toContain('href="' + url + '"');
	expect(html).toContain('aria-label="Média"');
	expect(html).toContain('Studio · 03/01');
	const unknown = report.replace('ticktick.com', 'ticktick.com.invalid');
	const fallback = renderToStaticMarkup(<TaskReport body={unknown} />);
	expect(fallback).not.toContain('href=');
	expect(fallback).toContain('Date changed.');
});

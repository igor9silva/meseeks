import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReviewCard } from './Cards';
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
	expect(html).not.toContain('Trecho original');
	expect(html).toContain('&lt;b&gt;Check the cover.&lt;/b&gt;');
	expect(html.indexOf('Line three')).toBeLessThan(html.indexOf('</blockquote>'));
	expect(html.indexOf('</blockquote>')).toBeLessThan(html.indexOf(read.note!));
	expect(html.indexOf(read.note!)).toBeLessThan(html.indexOf(read.proposal));
	expect(readEmail(mail.replace('mail.google.com', 'mail.google.com.invalid'))).toBeUndefined();
	expect(readEmail('Previous unstructured text')).toBeUndefined();
	expect(readEmail(mail.replace('> Line three', 'Line three'))).toBeUndefined();
});

test('only an open email can offer SPAM and chat resolutions are read-only', () => {
	const answer = { title: 'Proofs', body: mail, decision: 'open', comment: '' } as const;
	const props = { answer, data: null, save: () => undefined };
	const current = renderToStaticMarkup(<ReviewCard {...props} kind="email-review" />);
	for (const label of ['OK', 'Comentar', 'SPAM']) expect(current).toContain(label);
	expect(current).toContain('Descadastrar desta lista e mover para Spam');
	expect(renderToStaticMarkup(<ReviewCard {...props} kind="thread-proposal" />)).not.toContain('SPAM');
	const closed = renderToStaticMarkup(<ReviewCard {...props} kind="email-review" stage="done" />);
	expect(closed).toContain('Resolvido no chat');
	expect(closed).not.toContain('<button');
});

test('a standalone decision cannot be edited or mistaken for a mail or thread proposal', () => {
	const answer = { title: 'Print', body: 'Prepare a preview.', decision: 'open', comment: '' } as const;
	const html = renderToStaticMarkup(<ReviewCard kind="action" data={null} answer={answer} save={() => undefined} />);
	expect(html).toContain('Prepare a preview.');
	expect(html).toContain('Minha sugestão');
	expect(html).toContain('OK');
	expect(html).toContain('Comment');
	for (const text of ['<textarea', 'SPAM', 'Email', 'New conversation']) expect(html).not.toContain(text);
});

test('private actions separate context, trusted task links and the effect of OK, including in history', () => {
	const task = 'https://ticktick.com/webapp/#p/inbox123/tasks/abc123';
	const render = (body: string) => {
		const answer = { title: 'Review', body, decision: 'open', comment: '' } as const;
		return renderToStaticMarkup(<ReviewCard kind="action" data={null} answer={answer} />);
	};
	for (const sep of [' ', '\nMinha sugestão\n']) {
		const html = render('Context.' + sep + 'O OK move a tarefa.\n' + task);
		expect(html).toContain('href="' + task + '"');
		expect(html.match(/Minha sugestão/g)).toHaveLength(1);
		expect(html.indexOf('Context.')).toBeLessThan(html.indexOf('Minha sugestão'));
		expect(html.indexOf('O OK move a tarefa.')).toBeGreaterThan(html.indexOf('Minha sugestão'));
	}
	const other = render('O OK autoriza um teste.\nhttps://example.test/other');
	expect(other).toContain('https://example.test/other');
	expect(other).not.toContain('href=');
	expect(render('Context.\nMinha sugestão\n')).toContain('Context.');
});

test('thread proposals explain the effect of OK without changing the editable prompt', () => {
	const answer = { title: 'Proofs', body: 'Review page two.', decision: 'open', comment: '' } as const;
	const html = renderToStaticMarkup(
		<ReviewCard kind="thread-proposal" data={null} answer={answer} save={() => undefined} />,
	);
	expect(html).toContain('Minha sugestão');
	expect(html).toContain('O OK aprova abrir a conversa');
	expect(html.match(/Review page two\./g)).toHaveLength(1);
});

test('reports preserve ownership, titles, priority, and date without turning input into arbitrary links', () => {
	const url = 'https://ticktick.com/webapp/#p/inbox123/tasks/a07';
	const report = [
		'TickTick · 01/01',
		'## Owner',
		'🟡 [Check proofs](' + url + ') · Studio · 03/01 — Date changed.',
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

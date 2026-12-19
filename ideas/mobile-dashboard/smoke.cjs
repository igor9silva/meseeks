const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const profile = mkdtempSync(tmpdir() + '/dashboard-');
const url = process.env.DASHBOARD_URL || 'http://127.0.0.1:4186/';
const launch = () =>
	chromium.launchPersistentContext(profile, {
		...devices['iPhone 13'],
		defaultBrowserType: 'chromium',
		deviceScaleFactor: 1,
		executablePath: process.env.CHROMIUM,
	});
let browser, page;
async function open() {
	browser = await launch();
	page = browser.pages()[0];
	page.setDefaultTimeout(2500);
	page.on('pageerror', (err) => {
		throw err;
	});
	await page.goto(url);
	await page.waitForSelector('article');
}
async function shot(name) {
	if (process.env.EVIDENCE) await page.screenshot({ path: process.env.EVIDENCE + '/' + name + '.png' });
}
const get = (s) => page.locator(s);
const thread = 'main [data-id=thread-proposal]',
	mail = 'main [data-id=email-review]';
const click = (action, root = '') => get(root + ' [data-action=' + action + ']').click();
const count = async (action, n) =>
	assert.equal(await get('[data-action=' + action + '] .count').innerText(), String(n));
async function check() {
	await open();
	await page.setViewportSize({ width: 390, height: 844 });
	await shot('painel');
	await click('focus-title', thread);
	assert.equal(await page.evaluate(() => document.activeElement.dataset.field), 'title');
	await click('updates');
	await shot('mudancas');
	await get('[data-id=task-changes]').scrollIntoViewIfNeeded();
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	await shot('tarefas');
	await count('updates', 3);
	assert.match(await get('.task').last().innerText(), /Aguardar orçamento/);
	await page.reload();
	await count('updates', 3);
	await click('updates');
	await click('mark');
	await count('updates', 0);
	await get('summary').click();
	assert.equal(await get('details .event').count(), 3);
	await page.reload();
	await count('updates', 0);
	await count('decisions', 2);
	await click('decisions');
	await get(mail + ' a').click();
	await page.waitForSelector('dialog[open]');
	assert.match(await get('dialog').innerText(), /Artigo fictício/);
	await click('close');
	await click('approve', thread);
	await click('write', mail);
	const comment = 'Peça a prova em papel fosco.';
	await get(mail + ' textarea').pressSequentially(comment);
	assert.equal(await get(mail + ' button[data-action=approve]').count(), 0);
	assert.equal(await get(mail + ' .proposal').isVisible(), false);
	await count('decisions', 0);
	await browser.close();
	await open();
	await count('decisions', 0);
	await count('updates', 2);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	await shot('comentario');
	assert.equal(await get(mail + ' textarea').inputValue(), comment);
	assert.match(await get(thread).innerText(), /OK/);
	await get(thread + ' [data-field=title]').fill('Busca no estúdio');
	await get(thread + ' [data-field=prompt]').fill('Busque pelas etiquetas de cada tarefa.');
	await count('decisions', 1);
	await click('staff');
	assert.equal(await get(thread).count(), 0);
	await click('home', 'nav');
	await click('approve', thread);
	await click('staff');
	assert.match(await get(thread).innerText(), /Busca no estúdio/);
	for (const action of ['receive', 'start', 'fail']) await click(action, thread);
	await shot('falha');
	await page.reload();
	assert.match(await get(thread).innerText(), /Falha/);
	await click('staff');
	for (const action of ['retry', 'finish']) await click(action, thread);
	for (const action of ['receive', 'start']) await click(action, mail);
	const response = 'Solicitar a prova em papel fosco.';
	await get(mail + ' textarea').fill(response);
	await click('finish', mail);
	await click('home', 'nav');
	await count('decisions', 1);
	assert.match(await get(thread).innerText(), /Conversa criada/);
	assert.ok((await get(mail).innerText()).includes(response));
	await page.setViewportSize({ width: 390, height: 844 });
	await shot('retorno');
	await click('history', mail);
	assert.ok((await get('dialog').innerText()).includes(comment));
	await click('close');
	await click('lab');
	await get('#component').selectOption('email-review');
	await get('#property').selectOption('subject');
	await get('[data-field=prop]').fill('Teste de assunto');
	await click('compare');
	assert.equal(
		await get('main h3')
			.allTextContents()
			.then((x) => x.filter((s) => s === 'Teste de assunto').length),
		2,
	);
	await page.setViewportSize({ width: 920, height: 740 });
	const positions = await get('#previews article').evaluateAll((cards) =>
		cards.map((card) => card.getBoundingClientRect().top),
	);
	assert.equal(positions[0], positions[1]);
	await shot('catalogo');
	for (const width of [320, 375, 430, 1024]) {
		await page.setViewportSize({ width, height: 800 });
		for (const id of ['thread-proposal', 'task-changes', 'calendar', 'email-review']) {
			await get('#component').selectOption(id);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
		}
	}
	await click('home', 'nav');
	assert.ok(!(await get(mail).innerText()).includes('Teste de assunto'));
	await click('approve', mail);
	await page.reload();
	await count('decisions', 0);
	await click('history', mail);
	assert.ok((await get('dialog').innerText()).includes(comment));
	await click('close');
	await click('reopen', mail);
	await click('write', mail);
	await get(mail + ' textarea').fill('Revisar');
	await get(mail + ' textarea').fill('');
	assert.equal(await get(mail + ' .proposal').isVisible(), true);
	assert.equal(await get(mail + ' button[data-action=approve]').isVisible(), true);
	await page.evaluate(() => {
		Storage.prototype.setItem = () => {
			throw new Error('quota');
		};
	});
	await get(mail + ' textarea').fill('Falha ao salvar');
	assert.equal(await get('#warning').isVisible(), true);
	assert.equal(await get(mail + ' button[data-action=approve]').isVisible(), false);
	console.log(
		'Passed: marker, reopen, revisions, delivery, failure, retry, return, history, catalog isolation, viewport widths.',
	);
}
check()
	.catch((err) => {
		console.error(err);
		process.exitCode = 1;
	})
	.finally(() => browser?.close());

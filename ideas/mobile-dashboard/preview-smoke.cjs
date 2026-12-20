// Run against a local copy of the PRO frontend connected to the isolated branch Preview.
// PLAYWRIGHT can point to an existing Playwright installation outside the monorepo.
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const origin = 'http://localhost:4217';
const evidence = process.env.EVIDENCE;

async function scroll(page, cdp) {
	if (!cdp) {
		// Mobile WebKit in Playwright does not implement wheel or touch swipes.
		await page.getByRole('tabpanel').focus();
		await page.keyboard.press('PageDown');
		return;
	}
	const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 160, y }] : [] });
	await touch('touchStart', 490);
	for (let y = 470; y >= 90; y -= 20) {
		await touch('touchMove', y);
		await page.waitForTimeout(15);
	}
	await touch('touchEnd');
}

async function test(engine) {
	const browser = await engine.launch(engine === chromium ? { executablePath: process.env.CHROMIUM } : {});
	const context = await browser.newContext({
		...devices['iPhone 13'],
		colorScheme: 'dark',
		deviceScaleFactor: 1,
		viewport: { width: 393, height: 650 },
	});
	const page = await context.newPage();
	const cdp = engine === chromium ? await context.newCDPSession(page) : null;
	const shot = async (label) => {
		await page.waitForTimeout(300);
		if (evidence) await page.screenshot({ path: evidence + '/' + engine.name() + '-dashboard-' + label + '.png' });
	};
	const button = (name) => page.getByRole('button', { name, exact: true });
	const tab = (name) => page.getByRole('tab', { name });
	page.setDefaultTimeout(45000);
	try {
		await page.goto(origin + '/painel');
		await page.waitForURL(origin + '/dashboard');
		await button('Continue anonymously').click();
		await button('Load examples').click();
		await tab(/Decisions 2/).waitFor();
		const card = page.locator('[data-kind=thread-proposal]').first();
		const cardColor = () => card.evaluate((el) => getComputedStyle(el).backgroundColor);
		const darkColor = await cardColor();
		await shot('decisions');
		await tab(/Changes 4/).click();
		const viewport = page.locator('main > .overflow-auto');
		const lastChange = page.getByRole('tabpanel').locator('section').last();
		await page.locator('[data-kind=task-changes]').waitFor();
		await shot('before');
		const before = await viewport.evaluate((el) => ({
			offset: el.scrollTop,
			range: el.scrollHeight - el.clientHeight,
		}));
		assert.ok(before.range > 100, 'fixture must overflow');
		for (let i = 0; i < 5; i++) {
			await scroll(page, cdp);
			await page.waitForTimeout(400);
			if (await viewport.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop < 2)) break;
		}
		const after = await viewport.evaluate((el) => el.scrollTop);
		console.log(engine.name(), { before, after });
		assert.ok(after > before.offset && after >= before.range - 2, 'must reach the end by scrolling');
		const bottom = await lastChange.boundingBox();
		const port = await viewport.boundingBox();
		assert.ok(bottom.y + bottom.height <= port.y + port.height + 1);
		await shot('after');
		await page.reload();
		await tab(/Changes 4/).click();
		await button('Mark as seen').click();
		await tab(/Changes 0/).waitFor();
		await tab(/Decisions 2/).click();
		await page.emulateMedia({ colorScheme: 'light' });
		await page.waitForSelector('html[data-theme="default-light"]', { state: 'attached' });
		await shot('light');
		assert.notEqual(await cardColor(), darkColor);
		await tab('Catalog').click();
		await page.getByRole('combobox', { name: 'Component' }).click();
		await page.getByRole('option', { name: 'email-review' }).click();
		await page.getByLabel('Value', { exact: true }).fill('Catalog example');
		await button('Compare').click();
		assert.equal(await page.locator('#previews').getByText('Catalog example', { exact: true }).count(), 2);
		await shot('catalog');
		await tab(/Decisions 2/).click();
		assert.ok(!(await page.locator('main').innerText()).includes('Catalog example'));
		console.log(engine.name(), 'passed');
	} catch (err) {
		console.log(engine.name(), (await page.locator('body').innerText()).slice(0, 450));
		await shot('failure');
		throw err;
	} finally {
		await browser.close();
	}
}
Promise.allSettled([test(webkit), test(chromium)]).then((results) => {
	for (const result of results)
		if (result.status === 'rejected') {
			console.error(result.reason);
			process.exitCode = 1;
		}
});

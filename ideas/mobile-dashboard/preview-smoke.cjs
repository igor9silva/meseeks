// Run against a local copy of the PRO frontend connected to the isolated branch Preview.
// PLAYWRIGHT can point to an existing Playwright installation outside the monorepo.
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const origin = 'http://localhost:4217';
const evidence = process.env.EVIDENCE;

async function checkHomeScreen(page, title, startUrl) {
	const manifest = page.locator('head link[rel="manifest"]');
	assert.equal(await manifest.count(), 1);
	assert.equal(await manifest.getAttribute('crossorigin'), 'use-credentials');
	assert.equal(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content'), title);
	const url = new URL(await manifest.getAttribute('href'), page.url());
	assert.equal(url.origin, origin);
	const response = await page.request.get(url.href);
	assert.equal(response.status(), 200);
	const app = await response.json();
	assert.equal(app.short_name, title);
	assert.equal(new URL(app.start_url, url).href, origin + startUrl);
	if (startUrl === '/dashboard') {
		assert.equal(app.id, '/dashboard');
		assert.equal(app.display, 'standalone');
		assert.equal(app.scope, '/dashboard');
	}
	return app.start_url;
}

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
		await page.goto(origin + '/');
		await checkHomeScreen(page, 'Meseeks', '/');
		await page.goto(origin + '/translate');
		await checkHomeScreen(page, 'Translate', '/translate');
		await page.goto(origin + '/painel');
		await page.waitForURL(origin + '/dashboard');
		await button('Continue anonymously').waitFor();
		const startUrl = await checkHomeScreen(page, 'Dashboard', '/dashboard');
		await button('Continue anonymously').click();
		await button('Load examples').waitFor();
		await page.goto(origin + startUrl);
		await button('Load examples').waitFor();
		await checkHomeScreen(page, 'Dashboard', '/dashboard');
		console.log(engine.name(), 'home screen routes passed');
		await button('Load examples').click();
		await tab(/Decisions 2/).waitFor();
		const card = page.locator('[data-kind=thread-proposal]').first();
		const cardColor = () => card.evaluate((el) => getComputedStyle(el).backgroundColor);
		const darkColor = await cardColor();
		await shot('decisions');
		await tab(/Changes 4/).click();
		const viewport = page.locator('main > .overflow-auto');
		const changes = page.getByRole('list', { name: 'Changes, newest first' });
		const lastChange = changes.locator(':scope > li').last();
		await page.locator('[data-kind=task-changes]').waitFor();
		const calendar = page.locator('.agenda-shell');
		assert.equal(await calendar.locator('tbody tr').count(), 5);
		assert.equal(await calendar.locator('td').count(), 35);
		assert.equal(await calendar.locator('td[aria-current=date] button').count(), 3);
		assert.equal(await calendar.locator('td[data-empty=true]:visible').count(), 0);
		assert.ok(await calendar.locator('.weekday:visible').first().isVisible());
		await calendar.locator('button').first().click();
		await calendar.getByText('Print shop', { exact: true }).waitFor();
		await shot('before');
		await calendar.locator('button').first().click();
		assert.ok(await viewport.evaluate((el) => el.scrollWidth <= el.clientWidth));
		const tasks = page.locator('[data-kind=task-changes]');
		assert.ok((await tasks.innerText()).endsWith('Waiting for the print shop'));
		await tasks.scrollIntoViewIfNeeded();
		await shot('tasks');
		await viewport.evaluate((el) => (el.scrollTop = 0));
		const before = await viewport.evaluate((el) => ({
			offset: el.scrollTop,
			range: el.scrollHeight - el.clientHeight,
		}));
		assert.ok(before.range > 100, 'fixture must overflow');
		for (let i = 0; i < 12; i++) {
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
		const line = page.getByRole('separator', { name: 'Last read' });
		const entries = changes.locator(':scope > li');
		const setLastRead = (index) =>
			entries
				.nth(index)
				.getByRole('button', { name: /^Set last read/ })
				.click();
		await setLastRead(0);
		await tab(/Changes 0/).waitFor();
		await line.waitFor();
		assert.equal(await changes.locator(':scope > li').count(), 4);
		await page.reload();
		await tab(/Changes 0/).click();
		await line.waitFor();
		assert.equal(await changes.locator(':scope > li').count(), 4);
		await setLastRead(2);
		await tab(/Changes 2/).waitFor();
		await entries.nth(2).getByRole('separator').waitFor();
		await setLastRead(1);
		await tab(/Changes 1/).waitFor();
		await changes.getByRole('button', { name: /^Clear marker/ }).click();
		await tab(/Changes 4/).waitFor();
		assert.equal(await line.count(), 0);
		assert.equal(await tab(/Messages/).count(), 0);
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
		await button('Compare').click();
		await page.getByRole('combobox', { name: 'Component' }).click();
		await page.getByRole('option', { name: 'calendar' }).click();
		await page.getByLabel('Value', { exact: true }).fill('Paper samples');
		await calendar
			.getByText(/Paper samples/)
			.first()
			.waitFor();
		await shot('calendar-mobile');
		const property = page.getByRole('combobox', { name: 'Property' });
		await property.click();
		await page.getByRole('option', { name: 'Today' }).click();
		const value = page.getByRole('combobox', { name: 'Value' });
		await value.click();
		await page.getByRole('option', { name: 'Free day' }).click();
		assert.ok(await calendar.locator('td[aria-current=date]').isVisible());
		assert.equal(await calendar.locator('td[aria-current=date] button').count(), 0);
		await value.click();
		await page.getByRole('option', { name: 'Three events' }).click();
		await page.setViewportSize({ width: 1440, height: 1100 });
		await calendar.locator('thead').waitFor();
		assert.equal(await calendar.locator('td:visible').count(), 35);
		const width = await viewport.evaluate((el) => el.clientWidth);
		const cardWidth = (await page.locator('#previews [data-kind=calendar]').boundingBox()).width;
		console.log(engine.name(), { width, cardWidth });
		assert.ok(width > 900 && cardWidth >= width - 50, 'dashboard should fill the PRO content area');
		await shot('calendar-wide');
		await button('Compare').click();
		assert.equal(await page.locator('#previews [data-kind=calendar]').count(), 2);
		assert.equal(
			await page
				.locator('#previews')
				.getByText(/Paper samples/)
				.count(),
			2,
		);
		await page.setViewportSize({ width: 1060, height: 900 });
		await calendar.locator('thead').waitFor({ state: 'hidden' });
		assert.ok(await viewport.evaluate((el) => el.scrollWidth <= el.clientWidth));
		await shot('calendar-compare');
		await page.setViewportSize({ width: 393, height: 650 });
		await tab(/Decisions 2/).click();
		assert.ok(!(await page.locator('main').innerText()).includes('Catalog example'));
		// only the isolated simulation above has editable sample requests.
		for (let version = 2; version <= 14; version++) {
			await card.getByLabel('Title', { exact: true }).fill('Scroll check ' + version);
			await card.getByRole('button', { name: 'v' + version + ' · History' }).waitFor();
		}
		await viewport.evaluate((el) => (el.scrollTop = 0));
		await tab(/Changes 17/).click();
		await entries.first().waitFor();
		assert.ok((await entries.count()) < 17);
		for (const index of [7, 15]) {
			await entries.nth(index).scrollIntoViewIfNeeded();
			await entries.nth(index + 1).waitFor();
		}
		assert.equal(await entries.count(), 17);
		assert.equal(await line.count(), 0);
		await setLastRead(0);
		await tab(/Changes 0/).waitFor();
		await setLastRead(16);
		await tab(/Changes 16/).waitFor();
		await entries.last().getByRole('separator').waitFor();
		assert.equal(await entries.count(), 17);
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

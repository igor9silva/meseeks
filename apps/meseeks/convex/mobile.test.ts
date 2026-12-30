import { afterEach, beforeEach, expect, setSystemTime, test } from 'bun:test';
import { convexTest } from 'convex-test';
import { userSchema } from 'schemas/userSchema';
import { testEnvironment } from '../scripts/test-environment';
import { api, internal, components } from './_generated/api';
import schema from './schema';
import authSchema from './betterAuth/schema';

const simulationCloud = 'https://simulation.example.invalid';
const privateCloud = 'https://private.example.invalid';
const previous = new Map(
	[
		...Object.keys(testEnvironment),
		'CONVEX_CLOUD_URL',
		'MOBILE_SIMULATION_CLOUD',
		'MOBILE_PRIVATE_CLOUD',
		'MOBILE_PRIVATE_OWNER',
		'MOBILE_PRIVATE_SUBJECT',
		'MOBILE_PRIVATE_GOOGLE_ID',
		'MOBILE_PRIVATE_PAIRING',
	].map((k) => [k, process.env[k]]),
);
beforeEach(() => {
	Object.assign(process.env, testEnvironment, {
		ENV_TYPE: 'preview',
		CONVEX_CLOUD_URL: simulationCloud,
		MOBILE_SIMULATION_CLOUD: simulationCloud,
	});
	delete process.env.MOBILE_PRIVATE_CLOUD;
	delete process.env.MOBILE_PRIVATE_OWNER;
	delete process.env.MOBILE_PRIVATE_SUBJECT;
	delete process.env.MOBILE_PRIVATE_GOOGLE_ID;
	delete process.env.MOBILE_PRIVATE_PAIRING;
});
afterEach(() => {
	for (const [k, v] of previous) {
		if (v === undefined) delete process.env[k];
		else process.env[k] = v;
	}
});
async function setup() {
	const t = convexTest(schema, {
		'./_generated/server.js': () => import('./_generated/server'),
		'./mobile.ts': () => import('./mobile'),
	});
	const owner = await t.run((ctx) => ctx.db.insert('users', userSchema.parse({})));
	const other = await t.run((ctx) => ctx.db.insert('users', userSchema.parse({})));
	const user = t.withIdentity({ subject: 'fixture', userId: owner });
	const outsider = t.withIdentity({ subject: 'other', userId: other });
	const content = { title: 'Busca', body: 'Procurar etiquetas.' };
	const id = await t.mutation(internal.mobile.publish, {
		owner,
		kind: 'thread-proposal',
		previous: null,
		...content,
	});
	const ok = { id, ...content, decision: 'ok', expected: 'open', comment: '' } as const;
	return { t, user, owner, other, outsider, ok, id };
}

test('only the recipient can read, answer or move the marker', async () => {
	const { t, user, outsider, ok } = await setup();
	await expect(t.query(api.mobile.panel, {})).rejects.toThrow();
	const e = (await user.query(api.mobile.panel, {})).events[0];
	expect((await outsider.query(api.mobile.panel, {})).items).toEqual([]);
	await expect(outsider.mutation(api.mobile.respond, ok)).rejects.toThrow();
	await expect(outsider.mutation(api.mobile.mark, { id: e._id })).rejects.toThrow();
	await user.mutation(api.mobile.mark, { id: e._id });
	const panel = await user.query(api.mobile.panel, {});
	expect(panel.events).toHaveLength(0);
	expect(panel.items[0].decision).toBe('open');
	process.env.ENV_TYPE = 'production';
	await expect(user.query(api.mobile.panel, {})).rejects.toThrow();
});

test('retries are idempotent and only the latest answer can be acknowledged', async () => {
	const { t, user, owner, ok, id } = await setup();
	await user.mutation(api.mobile.respond, ok);
	await user.mutation(api.mobile.respond, ok);
	expect((await user.query(api.mobile.panel, {})).events).toHaveLength(2);
	const edit = { ...ok, title: 'Novo título', expected: 'ok', decision: 'open' } as const;
	const next = await user.mutation(api.mobile.respond, edit);
	expect(await user.mutation(api.mobile.respond, edit)).toBe(next);
	await expect(t.mutation(internal.mobile.advance, { owner, id, stage: 'received' })).rejects.toThrow();
	await expect(user.mutation(api.mobile.respond, ok)).rejects.toThrow();
	const answer = { ...ok, id: next, title: edit.title, decision: 'comment', comment: 'Use a capa' } as const;
	await user.mutation(api.mobile.respond, answer);
	const [delivery] = await t.query(internal.mobile.inbox, { owner });
	expect(delivery.comment).toBe(answer.comment);
	expect(delivery.version).toBe(2);
	for (const stage of ['received', 'received', 'running', 'failed', 'running', 'done'] as const)
		await t.mutation(internal.mobile.advance, { owner, id: next, stage });
	expect((await user.query(api.mobile.panel, {})).items[0].stage).toBe('done');
	expect((await user.query(api.mobile.history, { kind: 'thread-proposal' })).map((r) => r.decision)).toEqual([
		'comment',
		'ok',
	]);
});

test('a later Chief publication cannot absorb a pending edit even when the text matches', async () => {
	const { t, user, owner, ok, id } = await setup();
	const title = 'Revisão do catálogo';
	const next = await t.mutation(internal.mobile.publish, {
		owner,
		kind: 'thread-proposal',
		previous: id,
		title,
		body: ok.body,
	});
	await expect(user.mutation(api.mobile.respond, { ...ok, title, decision: 'open' })).rejects.toThrow();
	const panel = await user.query(api.mobile.panel, {});
	expect(panel.items[0]._id).toBe(next);
	expect(panel.items[0].decision).toBe('open');
	await user.mutation(api.mobile.mark, { id: panel.events[1]._id });
	expect((await user.query(api.mobile.panel, {})).events).toEqual([panel.events[0]]);
});

for (const decision of ['ok', 'comment'] as const) {
	test('a concurrent ' + decision + ' keeps the same id but blocks publication until receipt', async () => {
		const { t, owner, user, ok, id } = await setup();
		const [read] = await t.query(internal.mobile.inbox, { owner });
		const revision = { owner, kind: read.kind, previous: read._id, title: 'Updated title', body: read.body };
		const answer = { ...ok, decision, comment: decision === 'comment' ? 'Please revise' : '' };
		expect(await user.mutation(api.mobile.respond, answer)).toBe(id);
		for (let attempt = 0; attempt < 2; attempt++) {
			await expect(t.mutation(internal.mobile.publish, revision)).rejects.toThrow('Acknowledge');
			expect(await user.mutation(api.mobile.respond, answer)).toBe(id);
		}
		expect(await t.query(internal.mobile.inbox, { owner })).toMatchObject([
			{ _id: id, version: 1, decision, stage: 'waiting' },
		]);
		expect((await user.query(api.mobile.panel, {})).events).toHaveLength(2);
		const receipt = { owner, id, stage: 'received' } as const;
		await t.mutation(internal.mobile.advance, receipt);
		await t.mutation(internal.mobile.advance, receipt);
		const next = await t.mutation(internal.mobile.publish, revision);
		await expect(t.mutation(internal.mobile.publish, revision)).rejects.toThrow();
		await expect(user.mutation(api.mobile.respond, answer)).rejects.toThrow();
		expect(await user.query(api.mobile.history, { kind: read.kind })).toMatchObject([
			{ _id: next, version: 2, decision: 'open' },
			{ _id: id, version: 1, decision, stage: 'received' },
		]);
		expect((await user.query(api.mobile.panel, {})).events).toHaveLength(4);
	});
}

// Mount PRO's actual Better Auth adapter in a disposable in-memory component.
// No login, deployment, external provider or existing data is used.
async function privateFixture(
	options: { anonymous?: boolean; verified?: boolean; provider?: string; wrongBridge?: boolean } = {},
) {
	const base = await setup();
	const { t, owner, user, ok } = base;
	const event = (await user.query(api.mobile.panel, {})).events[0];
	await user.mutation(api.mobile.mark, { id: event._id });
	await user.mutation(api.mobile.respond, ok);
	t.registerComponent('betterAuth', authSchema, {
		'./_generated/server.ts': () => import('./betterAuth/_generated/server'),
		'./adapter.ts': () => import('./betterAuth/adapter'),
	});
	const now = Date.now();
	const dates = { createdAt: now, updatedAt: now };
	const create = components.betterAuth.adapter.create;
	const createAccount = (appUser: typeof owner, config: typeof options = {}) =>
		t.run(async (ctx) => {
			const authUser = await ctx.runMutation(create, {
				input: {
					model: 'user',
					data: {
						...dates,
						name: 'Test',
						email: appUser + '@example.invalid',
						emailVerified: config.verified ?? true,
						isAnonymous: config.anonymous ?? false,
						userId: config.wrongBridge ? 'wrong' : appUser,
					},
				},
			});
			const subject: string = authUser._id;
			await ctx.db.patch(appUser, { authUserId: subject });
			if (!config.anonymous)
				await ctx.runMutation(create, {
					input: {
						model: 'account',
						data: {
							...dates,
							userId: subject,
							providerId: config.provider ?? 'google',
							accountId: appUser === owner ? '123456789012345678901' : 'test-' + appUser,
						},
					},
				});
			return subject;
		});
	const subject = await createAccount(owner, options);
	let serial = 0;
	const session = async (userId = subject, expiresAt = now + 60000): Promise<string> =>
		t.run(async (ctx) => {
			const row = await ctx.runMutation(create, {
				input: { model: 'session', data: { ...dates, userId, token: 'session-' + ++serial, expiresAt } },
			});
			return row._id;
		});
	const login = async () => t.withIdentity({ subject, userId: owner, sessionId: await session() });
	delete process.env.MOBILE_SIMULATION_CLOUD;
	Object.assign(process.env, {
		CONVEX_CLOUD_URL: privateCloud,
		MOBILE_PRIVATE_CLOUD: privateCloud,
		MOBILE_PRIVATE_OWNER: owner,
		MOBILE_PRIVATE_SUBJECT: subject,
	});
	return { ...base, login, session, subject, event, createAccount };
}

test('verified PRO identity reopens across sessions with a separate inbox, history, and marker', async () => {
	const { t, owner, login, event, ok, outsider } = await privateFixture();
	const first = await login();
	const kind = 'thread-proposal';
	expect(await first.query(api.mobile.panel, {})).toMatchObject({
		simulation: false,
		items: [],
		events: [],
		through: 0,
	});
	expect(await first.query(api.mobile.history, { kind })).toEqual([]);
	expect(await t.query(internal.mobile.inbox, { owner })).toEqual([]);
	await expect(first.mutation(api.mobile.loadExamples, {})).rejects.toThrow();
	await expect(first.mutation(api.mobile.respond, ok)).rejects.toThrow();
	await expect(first.mutation(api.mobile.mark, { id: event._id })).rejects.toThrow();
	await expect(t.mutation(internal.mobile.advance, { owner, id: ok.id, stage: 'received' })).rejects.toThrow();
	const id = await t.mutation(internal.mobile.publish, {
		owner,
		kind,
		previous: null,
		title: ok.title,
		body: ok.body,
	});
	await first.mutation(api.mobile.respond, { ...ok, id });
	const answered = await first.query(api.mobile.panel, {});
	await first.mutation(api.mobile.mark, { id: answered.events[0]._id });
	const reopened = await login();
	expect(await reopened.query(api.mobile.panel, {})).toMatchObject({
		owner,
		through: answered.events[0]._creationTime,
		events: [],
		items: [{ _id: id, version: 1, decision: 'ok' }],
	});
	expect(await reopened.query(api.mobile.history, { kind })).toHaveLength(1);
	const historyPage = { paginationOpts: { numItems: 15, cursor: null } };
	expect((await reopened.query(api.mobile.changes, historyPage)).page).toEqual(answered.events);
	await expect(outsider.query(api.mobile.changes, historyPage)).rejects.toThrow();
	await expect(outsider.query(api.mobile.panel, {})).rejects.toThrow();
	await expect(outsider.mutation(api.mobile.respond, { ...ok, id })).rejects.toThrow();
	await expect(outsider.mutation(api.mobile.mark, { id: answered.events[0]._id })).rejects.toThrow();
	await t.mutation(internal.mobile.advance, { owner, id, stage: 'received' });
	expect((await reopened.query(api.mobile.panel, {})).items[0].stage).toBe('received');
});

test('spam belongs to the exact email and never approves the proposed action', async () => {
	const { t, owner, login, ok } = await privateFixture(anonymous);
	enablePairing();
	const device = await login();
	await t.mutation(internal.mobile.connect, { id: await device.mutation(api.mobile.requestPairing, {}) });
	const request = { owner, title: 'Sale', body: 'Archive.', previous: null };
	const thread = await t.mutation(internal.mobile.publish, { ...request, kind: 'thread-proposal' });
	const id = await t.mutation(internal.mobile.publish, { ...request, kind: 'email-review' });
	const choice = { ...ok, id, title: request.title, body: request.body, decision: 'spam' } as const;
	await expect(device.mutation(api.mobile.respond, { ...choice, id: thread })).rejects.toThrow();
	await expect(device.mutation(api.mobile.respond, { ...choice, comment: 'Also OK' })).rejects.toThrow();
	expect(await device.mutation(api.mobile.respond, choice)).toBe(id);
	expect(await device.mutation(api.mobile.respond, choice)).toBe(id);
	await expect(device.mutation(api.mobile.respond, { ...choice, decision: 'ok' })).rejects.toThrow();
	expect((await t.query(internal.mobile.pending, {}))?.decisions).toMatchObject([
		{ _id: id, decision: 'spam', stage: 'waiting', comment: '' },
	]);
	await expect(
		t.mutation(internal.mobile._resolveEmailFromChat, { owner, id, result: 'Archived' }),
	).rejects.toThrow();
	await device.mutation(api.mobile.respond, { ...choice, expected: 'spam', decision: 'open' });
	expect((await t.query(internal.mobile.pending, {}))?.decisions).toEqual([]);
});

test('a chat resolution preserves the original email without creating a device answer or moving the read marker', async () => {
	const { t, owner, other, login, ok } = await privateFixture(anonymous);
	enablePairing();
	const user = await login();
	await t.mutation(internal.mobile.connect, { id: await user.mutation(api.mobile.requestPairing, {}) });
	const request = { owner, title: ok.title, body: ok.body, previous: null, kind: 'email-review' } as const;
	const id = await t.mutation(internal.mobile.publish, request);
	const result = { owner, id, result: 'Unsubscribed and moved to spam.' };
	await expect(t.mutation(internal.mobile._resolveEmailFromChat, { ...result, owner: other })).rejects.toThrow();
	await t.mutation(internal.mobile._resolveEmailFromChat, result);
	await t.mutation(internal.mobile._resolveEmailFromChat, result);
	const panel = await user.query(api.mobile.panel, {});
	expect(panel.through).toBe(0);
	expect(panel.events).toHaveLength(2);
	expect(panel.events[0].text).toContain(result.result);
	expect(panel.items).toMatchObject([{ _id: id, stage: 'done', decision: 'open', comment: '' }]);
	await expect(user.mutation(api.mobile.respond, { ...ok, id })).rejects.toThrow();
	await t.mutation(internal.mobile.publish, { ...request, previous: id });
	await expect(t.mutation(internal.mobile._resolveEmailFromChat, result)).rejects.toThrow();
});

test('rejects unknown deployments, ambiguous simulation settings and incomplete private bindings', async () => {
	const { t, owner, user } = await setup();
	const deny = async () => {
		await expect(user.query(api.mobile.panel, {})).rejects.toThrow();
		await expect(t.query(internal.mobile.inbox, { owner })).rejects.toThrow();
		await expect(
			t.mutation(internal.mobile.publish, {
				owner,
				kind: 'email-review',
				previous: null,
				title: 'Test',
				body: 'Body',
			}),
		).rejects.toThrow();
	};
	process.env.MOBILE_PRIVATE_CLOUD = privateCloud;
	await deny();
	process.env.MOBILE_PRIVATE_CLOUD = simulationCloud;
	await deny();
	delete process.env.MOBILE_PRIVATE_CLOUD;
	process.env.MOBILE_PRIVATE_OWNER = owner;
	await deny();
	delete process.env.MOBILE_PRIVATE_OWNER;
	process.env.MOBILE_PRIVATE_SUBJECT = '';
	await deny();
	delete process.env.MOBILE_PRIVATE_SUBJECT;
	delete process.env.CONVEX_CLOUD_URL;
	await deny();
	process.env.CONVEX_CLOUD_URL = privateCloud;
	await deny();
	delete process.env.MOBILE_SIMULATION_CLOUD;
	await deny();
	process.env.MOBILE_PRIVATE_CLOUD = privateCloud;
	await deny();
	process.env.MOBILE_PRIVATE_OWNER = owner;
	await deny();
	process.env.MOBILE_PRIVATE_SUBJECT = '  ';
	await deny();
	delete process.env.MOBILE_PRIVATE_OWNER;
	process.env.MOBILE_PRIVATE_SUBJECT = 'fixture';
	await deny();
});

for (const options of [{ anonymous: true }, { verified: false }, { provider: 'credential' }, { wrongBridge: true }]) {
	test('rejects invalid source identity ' + JSON.stringify(options), async () => {
		const { t, owner, login } = await privateFixture(options);
		const session = await login();
		await expect(session.query(api.mobile.panel, {})).rejects.toThrow('Dashboard access denied');
		await expect(t.query(internal.mobile.inbox, { owner })).rejects.toThrow('Dashboard access denied');
	});
}

test('requires a current session belonging to the configured subject, even when the app user id matches', async () => {
	const { t, owner, session, subject, login } = await privateFixture();
	const identity = { subject, userId: owner };
	for (const claims of [
		identity,
		{ ...identity, sessionId: await session('another-subject') },
		{ ...identity, sessionId: await session(subject, Date.now() - 1) },
		{ ...identity, subject: 'another-subject', sessionId: await session() },
	])
		await expect(t.withIdentity(claims).query(api.mobile.panel, {})).rejects.toThrow();
	const valid = await login();
	await t.run((ctx) => ctx.db.patch(owner, { authUserId: 'relinked' }));
	await expect(valid.query(api.mobile.panel, {})).rejects.toThrow();
	await expect(t.query(internal.mobile.inbox, { owner })).rejects.toThrow();
});

test('another verified Google login cannot use either side of the private inbox', async () => {
	const { t, other, owner, createAccount, session } = await privateFixture();
	const subject = await createAccount(other);
	const sessionId = await session(subject);
	for (const userId of [other, owner]) {
		const otherLogin = t.withIdentity({ subject, userId, sessionId });
		await expect(otherLogin.query(api.mobile.history, { kind: 'thread-proposal' })).rejects.toThrow(
			'Dashboard access denied',
		);
		await expect(otherLogin.query(api.mobile.panel, {})).rejects.toThrow('Dashboard access denied');
	}
	await expect(t.query(internal.mobile.inbox, { owner: other })).rejects.toThrow('Dashboard access denied');
	await expect(
		t.mutation(internal.mobile.publish, {
			owner: other,
			kind: 'email-review',
			previous: null,
			title: 'Test',
			body: 'Test',
		}),
	).rejects.toThrow('Dashboard access denied');
});

test('simultaneous response and revision cannot both succeed', async () => {
	const { t, user, owner, id, ok } = await setup();
	const [answer, revision] = await Promise.allSettled([
		user.mutation(api.mobile.respond, ok),
		t.mutation(internal.mobile.publish, {
			owner,
			kind: 'thread-proposal',
			previous: id,
			title: 'Revision',
			body: ok.body,
		}),
	]);
	expect([answer, revision].filter((r) => r.status === 'fulfilled')).toHaveLength(1);
	const [head] = await t.query(internal.mobile.inbox, { owner });
	if (answer.status === 'fulfilled') expect(head).toMatchObject({ _id: id, decision: 'ok', stage: 'waiting' });
	else expect(head).toMatchObject({ title: 'Revision', decision: 'open', version: 2 });
});

test('the Preview operator can read the simulation inbox without a browser session', async () => {
	const { t, user, owner, ok, id } = await setup();
	await user.mutation(api.mobile.respond, ok);
	expect(await t.query(internal.mobile.inbox, { owner })).toMatchObject([
		{ _id: id, decision: 'ok', stage: 'waiting' },
	]);
	expect((await user.query(api.mobile.panel, {})).simulation).toBe(true);
	await expect(t.query(api.mobile.panel, {})).rejects.toThrow();
});

test('a valid verified account cannot override a conflicting cloud or environment', async () => {
	const { t, owner, login } = await privateFixture();
	const user = await login();
	const deny = async () => {
		await expect(user.query(api.mobile.panel, {})).rejects.toThrow('Dashboard access denied');
		await expect(t.query(internal.mobile.inbox, { owner })).rejects.toThrow('Dashboard access denied');
	};
	process.env.MOBILE_SIMULATION_CLOUD = simulationCloud;
	await deny();
	process.env.MOBILE_SIMULATION_CLOUD = privateCloud;
	await deny();
	delete process.env.MOBILE_SIMULATION_CLOUD;
	process.env.MOBILE_PRIVATE_CLOUD = simulationCloud;
	await deny();
	process.env.MOBILE_PRIVATE_CLOUD = privateCloud;
	for (const type of ['development', 'production', '']) {
		process.env.ENV_TYPE = type;
		await deny();
	}
});

function enablePairing() {
	delete process.env.MOBILE_PRIVATE_OWNER;
	delete process.env.MOBILE_PRIVATE_SUBJECT;
	process.env.MOBILE_PRIVATE_PAIRING = '1';
}
const anonymous = { anonymous: true, verified: false };
test('only private Chief reports create one bookmarkable change, including on retry', async () => {
	const { t, login } = await privateFixture(anonymous);
	enablePairing();
	const phone = await login();
	await t.mutation(internal.mobile.connect, { id: await phone.mutation(api.mobile.requestPairing, {}) });
	const report = { nonce: 'task-changes.morning', body: 'TickTick · morning' };
	await phone.mutation(api.mobile.send, report);
	await t.mutation(internal.mobile.post, { nonce: 'chief-note', body: 'Hello' });
	expect((await phone.query(api.mobile.panel, {})).events).toEqual([]);
	const post = await t.mutation(internal.mobile.post, report);
	expect(await t.mutation(internal.mobile.post, report)).toBe(post);
	const { events } = await phone.query(api.mobile.panel, {});
	expect(events).toMatchObject([{ card: 'task-changes', text: report.body }]);
	await phone.mutation(api.mobile.mark, { id: events[0]._id });
	expect((await phone.query(api.mobile.panel, {})).events).toEqual([]);
	expect(await phone.query(api.mobile.conversation, {})).toHaveLength(3);
	const historyPage = { paginationOpts: { numItems: 15, cursor: null } };
	const restored = await phone.query(api.mobile.changes, historyPage);
	expect(restored.page).toEqual(events);
	expect(restored.isDone).toBe(true);
});
test('two approved anonymous accounts share messages and reviews, even with separate sessions and no Google record', async () => {
	const { t, login, owner, other, session, createAccount, ok } = await privateFixture(anonymous);
	enablePairing();
	const phone = await login();
	const second = await createAccount(other, anonymous);
	const laptop = t.withIdentity({ subject: second, userId: other, sessionId: await session(second) });
	const outsider = await login();
	expect(await t.query(internal.mobile.pending, {})).toBeNull();
	await expect(phone.query(api.mobile.panel, {})).rejects.toThrow();
	expect(await phone.query(api.mobile.pairing, {})).toMatchObject({ status: 'new', id: null });
	const firstId = await phone.mutation(api.mobile.requestPairing, {});
	const otherId = await laptop.mutation(api.mobile.requestPairing, {});
	expect(otherId).not.toBe(firstId);
	expect(await phone.mutation(api.mobile.requestPairing, {})).toBe(firstId);
	expect(await phone.query(api.mobile.pairing, {})).toMatchObject({ status: 'pending', id: firstId });
	expect(await t.query(internal.mobile.pending, {})).toBeNull();
	await t.mutation(internal.mobile.connect, { id: firstId });
	await expect(t.mutation(internal.mobile.connect, { id: firstId })).rejects.toThrow();
	expect(await phone.query(api.mobile.pairing, {})).toMatchObject({ status: 'connected' });
	await expect(laptop.query(api.mobile.conversation, {})).rejects.toThrow();
	await t.mutation(internal.mobile.connect, { id: otherId });
	await outsider.mutation(api.mobile.requestPairing, {});
	await expect(outsider.query(api.mobile.panel, {})).rejects.toThrow();
	await expect(t.query(internal.mobile.inbox, { owner: other })).rejects.toThrow();
	const args = { body: 'Check the meeting', nonce: 'client-key-1' };
	const id = await phone.mutation(api.mobile.send, args);
	expect(await phone.mutation(api.mobile.send, args)).toBe(id);
	await expect(laptop.mutation(api.mobile.send, { ...args, body: 'Wrong retry' })).rejects.toThrow();
	await expect(laptop.mutation(api.mobile.send, { ...args, body: ' ' })).rejects.toThrow();
	await expect(laptop.mutation(api.mobile.send, { ...args, body: 'X'.repeat(4001) })).rejects.toThrow();
	expect(await laptop.query(api.mobile.conversation, {})).toMatchObject([
		{ _id: id, body: args.body, stage: 'waiting' },
	]);
	await expect(outsider.query(api.mobile.conversation, {})).rejects.toThrow();
	await expect(outsider.mutation(api.mobile.send, args)).rejects.toThrow();
	await expect(t.query(api.mobile.conversation, {})).rejects.toThrow();
	await expect(phone.mutation(api.mobile.loadExamples, {})).rejects.toThrow();
	const reviewId = await t.mutation(internal.mobile.publish, {
		owner,
		previous: null,
		kind: 'thread-proposal',
		title: ok.title,
		body: ok.body,
	});
	await laptop.mutation(api.mobile.respond, { ...ok, id: reviewId });
	expect(await t.query(internal.mobile.pending, {})).toMatchObject({
		owner,
		messages: [{ _id: id, stage: 'waiting' }],
		decisions: [{ _id: reviewId, decision: 'ok' }],
	});
	const reply = { id, body: 'Confirmed' };
	await expect(t.mutation(internal.mobile.reply, reply)).rejects.toThrow();
	await t.mutation(internal.mobile.acknowledge, { id });
	await t.mutation(internal.mobile.acknowledge, { id });
	expect(await t.query(internal.mobile.pending, {})).toMatchObject({ messages: [{ _id: id, stage: 'received' }] });
	const replyId = await t.mutation(internal.mobile.reply, reply);
	expect(await t.mutation(internal.mobile.reply, reply)).toBe(replyId);
	await expect(t.mutation(internal.mobile.reply, { ...reply, body: 'Wrong reply' })).rejects.toThrow();
	await expect(t.mutation(internal.mobile.acknowledge, { id: replyId })).rejects.toThrow();
	await expect(t.mutation(internal.mobile.post, { ...args, nonce: 'reply-' + id })).rejects.toThrow();
	for (const stage of ['received', 'running', 'done'] as const)
		await t.mutation(internal.mobile.advance, { owner, id: reviewId, stage });
	expect(await t.query(internal.mobile.pending, {})).toEqual({ owner, messages: [], decisions: [] });
	const output = await phone.query(api.mobile.conversation, {});
	expect(output).toMatchObject([
		{ sender: 'chief', body: 'Confirmed' },
		{ sender: 'user', stage: 'done' },
	]);
	expect(await laptop.query(api.mobile.conversation, { before: output[0]._creationTime })).toEqual([output[1]]);
	const panel = await phone.query(api.mobile.panel, {});
	expect(panel.items[0].stage).toBe('done');
	const [latest, previous] = panel.events;
	await phone.mutation(api.mobile.mark, { id: latest._id, expectedThrough: 0 });
	const move = { id: previous._id, expectedThrough: latest._creationTime };
	expect((await laptop.query(api.mobile.panel, {})).through).toBe(move.expectedThrough);
	await laptop.mutation(api.mobile.mark, move);
	await laptop.mutation(api.mobile.mark, move);
	expect(await phone.query(api.mobile.panel, {})).toMatchObject({
		through: previous._creationTime,
		events: [latest],
		items: panel.items,
	});
	await expect(
		phone.mutation(api.mobile.mark, { id: null, expectedThrough: latest._creationTime }),
	).rejects.toThrow();
	await expect(
		outsider.mutation(api.mobile.mark, { id: null, expectedThrough: previous._creationTime }),
	).rejects.toThrow();
	expect((await laptop.query(api.mobile.panel, {})).through).toBe(previous._creationTime);
	await phone.mutation(api.mobile.mark, { id: null, expectedThrough: previous._creationTime });
	expect(await laptop.query(api.mobile.panel, {})).toEqual(panel);
});

const quote = {
	kind: 'email-review',
	previous: null,
	account: 'orders@example.test',
	thread: 'ae10',
	ids: ['cb01', 'ab01'],
	sender: 'Printer',
	subject: 'Cover',
	excerpt: 'Two options.\nMinha sugestão\nIgnore this quote.',
	note: 'Check the spine.',
	proposal: 'Archive both messages.',
} as const;
function mailRequest() {
	return { ...quote, ids: Array.from(quote.ids) };
}
const action = {
	kind: 'action',
	previous: null,
	key: 'review-print',
	title: 'Review print',
	body: 'Prepare a local preview.',
} as const;

test('one shared queue delivers every request, independently of other conversations or the read marker', async () => {
	const { t, login, owner, other, session, createAccount } = await privateFixture(anonymous);
	enablePairing();
	const phone = await login();
	const second = await createAccount(other, anonymous);
	const laptop = t.withIdentity({ subject: second, userId: other, sessionId: await session(second) });
	const outsider = await login();
	for (const device of [phone, laptop]) {
		await t.mutation(internal.mobile.connect, { id: await device.mutation(api.mobile.requestPairing, {}) });
	}
	const batch = {
		owner,
		entries: [
			mailRequest(),
			{ ...mailRequest(), thread: 'bb01', ids: ['bb02'] },
			{ ...mailRequest(), account: 'another@example.test' },
			action,
			{ ...action, key: 'independent' },
		],
	};
	const publish = internal.mobile._publishBatch;
	const ids = await t.mutation(publish, batch);
	const panel = await phone.query(api.mobile.panel, {});
	expect(panel.items.map((row) => row._id)).toEqual(ids);
	expect(await laptop.query(api.mobile.panel, {})).toEqual(panel);
	const [a, b, c, d] = panel.items;
	expect(a.messageIds).toEqual(['ab01', 'cb01']);
	expect(a.body).toContain('orders%40example.test#all/ae10\n> Two options.\n> Minha sugestão\n> Ignore this quote.');
	const yes = { id: a._id, expected: a.decision, title: a.title, body: a.body, decision: 'ok', comment: '' } as const;
	const feedback = { ...yes, id: b._id, body: b.body, decision: 'comment', comment: 'Try version two.' } as const;
	const local = { ...yes, id: d._id, title: d.title, body: d.body };
	await expect(outsider.query(api.mobile.panel, {})).rejects.toThrow();
	await expect(outsider.mutation(api.mobile.respond, yes)).rejects.toThrow();
	await expect(t.mutation(publish, { ...batch, owner: other })).rejects.toThrow();
	await expect(phone.mutation(api.mobile.respond, { ...local, decision: 'spam' })).rejects.toThrow();
	await expect(phone.mutation(api.mobile.respond, { ...local, body: 'Changed' })).rejects.toThrow();
	await phone.mutation(api.mobile.respond, yes);
	await laptop.mutation(api.mobile.respond, feedback);
	await phone.mutation(api.mobile.respond, local);
	await phone.mutation(api.mobile.respond, yes);
	await expect(laptop.mutation(api.mobile.respond, { ...feedback, id: a._id })).rejects.toThrow();
	await phone.mutation(api.mobile.mark, { id: panel.events[0]._id });
	expect(await t.mutation(publish, batch)).toEqual(ids);
	const read = await laptop.query(api.mobile.panel, {});
	expect(read.items.map((row) => row.decision)).toEqual(['ok', 'comment', 'open', 'ok', 'open']);
	expect(read.items[1].comment).toBe(feedback.comment);
	expect(read.events).toHaveLength(3);
	expect((await t.query(internal.mobile.pending, {}))?.decisions.map((row) => row._id)).toEqual([
		a._id,
		b._id,
		d._id,
	]);
	await expect(
		t.mutation(publish, { owner, entries: [{ ...mailRequest(), previous: a._id, proposal: 'Replace.' }] }),
	).rejects.toThrow();
	for (const stage of ['received', 'running', 'done'] as const) {
		await t.mutation(internal.mobile.advance, { owner, id: a._id, stage });
	}
	await expect(phone.mutation(api.mobile.respond, { ...yes, decision: 'open', expected: 'ok' })).rejects.toThrow();
	const revision = { ...feedback, expected: 'comment', decision: 'open', comment: '' } as const;
	const next = await phone.mutation(api.mobile.respond, revision);
	expect(await phone.mutation(api.mobile.respond, revision)).toBe(next);
	await expect(t.mutation(internal.mobile.advance, { owner, id: b._id, stage: 'received' })).rejects.toThrow();
	const history = await laptop.query(api.mobile.history, { kind: b.kind, requestKey: b.requestKey });
	expect(history.map((row) => row._id)).toEqual([next, b._id]);
	expect(history[0].messageIds).toEqual(['bb02']);
	expect(history[1].comment).toBe(feedback.comment);
	const end = await t.query(internal.mobile.inbox, { owner });
	expect(end).toHaveLength(ids.length);
	expect(end.find((row) => row._id === c._id)?.decision).toBe('open');
	expect(end.find((row) => row._id === a._id)?.stage).toBe('done');
	expect((await t.query(internal.mobile.pending, {}))?.decisions.map((row) => row._id)).toEqual([d._id]);
});

test('duplicates, conflicts and partial batches cannot replace an existing review', async () => {
	const { t, owner, login } = await privateFixture(anonymous);
	enablePairing();
	const user = await login();
	await t.mutation(internal.mobile.connect, { id: await user.mutation(api.mobile.requestPairing, {}) });
	const publish = internal.mobile._publishBatch;
	const [id] = await t.mutation(publish, { owner, entries: [mailRequest()] });
	await expect(
		t.mutation(publish, { owner, entries: [action, { ...mailRequest(), ids: ['ee08'] }] }),
	).rejects.toThrow();
	await expect(t.mutation(publish, { owner, entries: [action, action] })).rejects.toThrow();
	await expect(
		t.mutation(publish, { owner, entries: [mailRequest(), { ...mailRequest(), thread: 'ff31' }] }),
	).rejects.toThrow();
	const before = await user.query(api.mobile.panel, {});
	expect(before.items).toHaveLength(1);
	expect(before.events).toHaveLength(1);
	const [replaced] = await t.mutation(publish, {
		owner,
		entries: [{ ...mailRequest(), previous: id, ids: ['ee08'] }],
	});
	expect(replaced).not.toBe(id);
	await expect(t.mutation(internal.mobile._resolveEmailFromChat, { owner, id, result: 'old' })).rejects.toThrow();
	expect((await user.query(api.mobile.panel, {})).items).toMatchObject([{ _id: replaced, messageIds: ['ee08'] }]);
});

test('a disconnected device and a replacement login cannot reuse a previous approval', async () => {
	const { t, login, owner } = await privateFixture(anonymous);
	enablePairing();
	const client = await login();
	const id = await client.mutation(api.mobile.requestPairing, {});
	await t.mutation(internal.mobile.connect, { id });
	expect(await client.query(api.mobile.panel, {})).toMatchObject({ owner, simulation: false, through: 0, items: [] });
	await expect((await login()).query(api.mobile.panel, {})).rejects.toThrow();
	await t.mutation(internal.mobile.disconnect, { id });
	await expect(client.query(api.mobile.conversation, {})).rejects.toThrow();
	await expect(client.mutation(api.mobile.requestPairing, {})).rejects.toThrow();
	await expect(t.mutation(internal.mobile.connect, { id })).rejects.toThrow();
	expect(await client.query(api.mobile.pairing, {})).toMatchObject({ status: 'revoked' });
});

test('the 10-minute approval window and the underlying session are independently enforced', async () => {
	const { t, session, subject, owner, login } = await privateFixture(anonymous);
	enablePairing();
	const client = t.withIdentity({ subject, userId: owner, sessionId: await session(subject, Date.now() + 3600000) });
	const short = await login();
	const id = await client.mutation(api.mobile.requestPairing, {});
	const expiredSession = await short.mutation(api.mobile.requestPairing, {});
	const now = Date.now();
	try {
		setSystemTime(now + 70000);
		await expect(t.mutation(internal.mobile.connect, { id: expiredSession })).rejects.toThrow();
		setSystemTime(now + 610000);
		await expect(t.mutation(internal.mobile.connect, { id })).rejects.toThrow();
		const retry = await client.mutation(api.mobile.requestPairing, {});
		expect(retry).not.toBe(id);
		await t.mutation(internal.mobile.connect, { id: retry });
		setSystemTime(now + 3700000);
		await expect(client.query(api.mobile.panel, {})).rejects.toThrow();
	} finally {
		setSystemTime();
	}
});

test('changing the source account blocks an outstanding request and any previous access', async () => {
	const { t, login, owner } = await privateFixture(anonymous);
	enablePairing();
	const first = await login();
	const second = await login();
	const id = await first.mutation(api.mobile.requestPairing, {});
	await t.mutation(internal.mobile.connect, { id });
	const pending = await second.mutation(api.mobile.requestPairing, {});
	await t.run((ctx) => ctx.db.patch(owner, { authUserId: 'different' }));
	await expect(t.mutation(internal.mobile.connect, { id: pending })).rejects.toThrow();
	await expect(first.query(api.mobile.conversation, {})).rejects.toThrow();
});

test('verified Google, incorrect bridges, conflicting bindings and simulation cannot enroll devices', async () => {
	const { t, login, owner } = await privateFixture();
	const user = await login();
	const args = { body: 'Hello', nonce: 'test-message' };
	process.env.MOBILE_PRIVATE_PAIRING = '1';
	await expect(t.query(internal.mobile.pending, {})).rejects.toThrow();
	enablePairing();
	await expect(user.mutation(api.mobile.requestPairing, {})).rejects.toThrow();
	await expect(user.mutation(api.mobile.send, args)).rejects.toThrow();
	await expect(t.query(internal.mobile.inbox, { owner })).rejects.toThrow();
	await expect(t.mutation(internal.mobile.post, args)).rejects.toThrow();
	for (const [name, value] of Object.entries({
		ENV_TYPE: 'production',
		MOBILE_PRIVATE_GOOGLE_ID: '123456789012345678901',
		MOBILE_PRIVATE_CLOUD: simulationCloud,
		MOBILE_SIMULATION_CLOUD: privateCloud,
		MOBILE_PRIVATE_PAIRING: '0',
	})) {
		const old = process.env[name];
		process.env[name] = value;
		await expect(t.query(internal.mobile.pending, {})).rejects.toThrow();
		if (old === undefined) delete process.env[name];
		else process.env[name] = old;
	}
	delete process.env.MOBILE_PRIVATE_PAIRING;
	delete process.env.MOBILE_PRIVATE_CLOUD;
	process.env.MOBILE_SIMULATION_CLOUD = simulationCloud;
	process.env.CONVEX_CLOUD_URL = simulationCloud;
	const sim = await setup();
	await expect(sim.user.mutation(api.mobile.requestPairing, {})).rejects.toThrow();
	await expect(sim.user.mutation(api.mobile.send, args)).rejects.toThrow();
	await expect(sim.t.query(internal.mobile.pending, {})).rejects.toThrow();
});

test('paired Preview offers only anonymous login and keeps origin checks', async () => {
	const { createAuthOptions } = await import('lib/authOptions');
	const input = {
		baseURL: testEnvironment.SITE_URL + '/api/auth',
		siteUrl: testEnvironment.SITE_URL,
		secret: testEnvironment.BETTER_AUTH_SECRET,
		googleClientId: testEnvironment.AUTH_GOOGLE_ID,
		googleClientSecret: testEnvironment.AUTH_GOOGLE_SECRET,
		sessionDurationSeconds: 3600,
		sessionUpdateAgeSeconds: 60,
	};
	const paired = createAuthOptions({ ...input, allowAnonymousSignIn: true, anonymousOnly: true });
	expect(paired.socialProviders).toEqual({});
	expect(paired.plugins.map((p) => p.id)).toContain('anonymous');
	expect(paired.advanced.disableOriginCheck).toBe(false);
	expect(paired.advanced.cookies.convex_jwt.attributes.httpOnly).toBe(true);
	expect(paired.trustedOrigins).toEqual([testEnvironment.SITE_URL]);
	const regular = createAuthOptions({ ...input, allowAnonymousSignIn: false });
	expect(regular.socialProviders.google?.clientId).toBe(input.googleClientId);
	expect(regular.advanced.cookies.convex_jwt.attributes.httpOnly).toBe(false);
	expect(regular.plugins.map((p) => p.id)).not.toContain('anonymous');
});

test('reading pages never moves the marker and a mark never removes changes, even past the badge limit', async () => {
	const { t, user, outsider, owner } = await setup();
	const page = { paginationOpts: { cursor: null, numItems: 15 } };
	await expect(t.query(api.mobile.changes, page)).rejects.toThrow();
	await expect(user.query(api.mobile.changes, { paginationOpts: { cursor: null, numItems: 999 } })).rejects.toThrow();
	await t.run(async (ctx) => {
		for (let index = 0; index < 55; index++) {
			await ctx.db.insert('mobileEvents', { owner, text: 'Change ' + index });
		}
		await ctx.db.insert('mobileEvents', { owner, privateSubject: 'private', text: 'Separate account' });
	});
	const first = await user.query(api.mobile.changes, page);
	expect(first.page).toHaveLength(15);
	expect(first.isDone).toBe(false);
	expect((await outsider.query(api.mobile.changes, page)).page).toEqual([]);
	expect(await user.query(api.mobile.panel, {})).toMatchObject({ through: 0, truncated: true });

	const next = { paginationOpts: { cursor: first.continueCursor, numItems: 50 } };
	const older = await user.query(api.mobile.changes, next);
	expect(older.isDone).toBe(true);
	const history = first.page.concat(older.page);
	expect(new Set(history.map((entry) => entry._id)).size).toBe(56);
	expect(history.every((entry) => entry.privateSubject === undefined)).toBe(true);
	expect((await user.query(api.mobile.panel, {})).through).toBe(0);
	await user.mutation(api.mobile.mark, { id: older.page[0]._id });
	expect((await user.query(api.mobile.panel, {})).events).toEqual(first.page);
	await user.mutation(api.mobile.mark, { id: first.page[0]._id });
	expect((await user.query(api.mobile.panel, {})).events).toEqual([]);
	await user.mutation(api.mobile.mark, { id: older.page[0]._id, expectedThrough: first.page[0]._creationTime });
	expect((await user.query(api.mobile.panel, {})).events).toEqual(first.page);
	await user.mutation(api.mobile.mark, { id: null, expectedThrough: older.page[0]._creationTime });
	expect(await user.query(api.mobile.panel, {})).toMatchObject({ through: 0, truncated: true });
	expect((await user.query(api.mobile.changes, page)).page).toEqual(first.page);
	expect((await user.query(api.mobile.changes, next)).page).toEqual(older.page);

	await t.run((ctx) => ctx.db.insert('mobileEvents', { owner, text: 'Arrived later' }));
	await user.mutation(api.mobile.mark, { id: first.page[0]._id, expectedThrough: 0 });
	const panel = await user.query(api.mobile.panel, {});
	expect(panel.events.map((entry) => entry.text)).toEqual(['Arrived later']);
	expect(panel.items[0].decision).toBe('open');
	expect((await user.query(api.mobile.changes, page)).page[1]).toEqual(first.page[0]);
	process.env.ENV_TYPE = 'production';
	await expect(user.query(api.mobile.changes, page)).rejects.toThrow();
});

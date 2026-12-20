import { afterEach, beforeEach, expect, test } from 'bun:test';
import { convexTest } from 'convex-test';
import { userSchema } from 'schemas/userSchema';
import { testEnvironment } from '../scripts/test-environment';
import { api, internal } from './_generated/api';
import schema from './schema';

const previous = new Map(Object.keys(testEnvironment).map((k) => [k, process.env[k]]));
beforeEach(() => {
	Object.assign(process.env, testEnvironment, { ENV_TYPE: 'preview' });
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
	return { t, user, owner, outsider, ok, id };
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

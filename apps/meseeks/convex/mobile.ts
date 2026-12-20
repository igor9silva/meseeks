import { v, ConvexError } from 'convex/values';
import { change, decision, examples, kind, review, type Answer, type Kind, type Review } from 'schemas/mobile';
import type { Id } from './_generated/dataModel';
import { internalMutation, internalQuery, mutation, query, type QueryCtx, type MutationCtx } from './_generated/server';
import { getCurrentUser } from './users.private';

function preview() {
	if (process.env.ENV_TYPE !== 'preview') throw new ConvexError('Disponível apenas no Preview.');
}
async function ownerId(ctx: QueryCtx) {
	preview();
	return (await getCurrentUser(ctx, {}))._id;
}
function versions(ctx: QueryCtx, owner: Id<'users'>, type: Kind) {
	return ctx.db
		.query('mobileReviews')
		.withIndex('by_owner_kind', (q) => q.eq('owner', owner).eq('kind', type))
		.order('desc');
}
async function current(ctx: QueryCtx, owner: Id<'users'>) {
	const [thread, email] = await Promise.all([
		versions(ctx, owner, 'thread-proposal').first(),
		versions(ctx, owner, 'email-review').first(),
	]);
	return [thread, email].filter((r): r is Review => r !== null);
}
function marker(ctx: QueryCtx, owner: Id<'users'>) {
	return ctx.db
		.query('mobileMarkers')
		.withIndex('by_owner', (q) => q.eq('owner', owner))
		.unique();
}
const stale = () => new ConvexError('A proposta mudou. Confira a versão atual antes de responder.');
const open = { decision: 'open', comment: '' } as const;
const summary = { open: 'Para decidir', comment: 'Comentário salvo', ok: 'OK salvo' };
function validateAnswer(answer: Answer) {
	if (answer.title.length > 180 || answer.body.length > 4000 || answer.comment.length > 2000)
		throw new ConvexError('Texto muito longo.');
	if (answer.decision === 'ok' && (!answer.body.trim() || !answer.title.trim()))
		throw new ConvexError('Preencha a proposta.');
	if ((answer.decision === 'comment') !== Boolean(answer.comment.trim()))
		throw new ConvexError('Comentário inválido.');
}
async function append(
	ctx: MutationCtx,
	owner: Id<'users'>,
	type: Kind,
	previous: Review | null,
	answer: Answer,
	origin: 'user' | 'chief',
) {
	validateAnswer(answer);
	const version = (previous?.version ?? 0) + 1;
	const id = await ctx.db.insert('mobileReviews', {
		owner,
		kind: type,
		// Only client edits are valid retry targets for the previous command.
		parent: origin === 'user' ? (previous?._id ?? null) : null,
		version,
		...answer,
		stage: 'waiting',
	});
	await ctx.db.insert('mobileEvents', {
		owner,
		text: `${answer.title || 'Sem título'} · v${version} · ${summary[answer.decision]}`,
	});
	return id;
}

export const panel = query({
	args: {},
	returns: v.object({
		owner: v.id('users'),
		items: v.array(review),
		events: v.array(change),
		through: v.number(),
		truncated: v.boolean(),
	}),
	handler: async (ctx) => {
		const owner = await ownerId(ctx);
		const items = await current(ctx, owner);
		const through = (await marker(ctx, owner))?.through ?? 0;
		const events = await ctx.db
			.query('mobileEvents')
			.withIndex('by_owner', (q) => q.eq('owner', owner).gt('_creationTime', through))
			.order('desc')
			.take(51);
		return { owner, items, events: events.slice(0, 50), through, truncated: events.length > 50 };
	},
});
export const history = query({
	args: { kind },
	returns: v.array(review),
	handler: async (ctx, args) => versions(ctx, await ownerId(ctx), args.kind).take(30),
});
export const mark = mutation({
	args: { id: v.id('mobileEvents') },
	returns: v.null(),
	handler: async (ctx, { id }) => {
		const owner = await ownerId(ctx);
		const event = await ctx.db.get(id);
		if (event?.owner !== owner) throw stale();
		const old = await marker(ctx, owner);
		const through = event._creationTime;
		if (!old) await ctx.db.insert('mobileMarkers', { owner, through });
		else if (through > old.through) await ctx.db.patch(old._id, { through });
		return null;
	},
});
// Explicit fixture setup for a fresh anonymous Preview session. Never overwrite a Chief request.
export const loadExamples = mutation({
	args: {},
	returns: v.null(),
	handler: async (ctx) => {
		const owner = await ownerId(ctx);
		if ((await current(ctx, owner)).length) return null;
		for (const k of ['thread-proposal', 'email-review'] as const)
			await append(ctx, owner, k, null, { ...examples[k], ...open }, 'chief');
		await ctx.db.insert('mobileEvents', {
			owner,
			text: 'O prazo da capa mudou e uma tarefa foi criada.',
			card: 'task-changes',
		});
		await ctx.db.insert('mobileEvents', { owner, text: 'A escolha do papel passou para 11:30.', card: 'calendar' });
		return null;
	},
});

export const respond = mutation({
	args: {
		id: v.id('mobileReviews'),
		expected: decision,
		title: v.string(),
		body: v.string(),
		decision,
		comment: v.string(),
	},
	returns: v.id('mobileReviews'),
	handler: async (ctx, { id, expected, ...answer }) => {
		const owner = await ownerId(ctx);
		const base = await ctx.db.get(id);
		if (base?.owner !== owner) throw stale();
		const row = await versions(ctx, owner, base.kind).first();
		if (!row) throw stale();
		// Replaying the same command after closing the page must not create another delivery.
		const same =
			row.title === answer.title &&
			row.body === answer.body &&
			row.decision === answer.decision &&
			row.comment === answer.comment;
		if (same && (row._id === id || row.parent === id)) return row._id;
		if (row._id !== id || row.decision !== expected) throw stale();
		const edited = answer.title !== base.title || answer.body !== base.body;
		if (edited && row.kind === 'email-review') throw stale();
		if (!edited && row.decision === 'open') {
			if (answer.decision === 'open') return id;
			validateAnswer(answer);
			await ctx.db.patch(id, { decision: answer.decision, comment: answer.comment });
			await ctx.db.insert('mobileEvents', {
				owner,
				text: `${row.title} · v${row.version} · ${summary[answer.decision]}`,
			});
			return id;
		}
		return append(ctx, owner, row.kind, row, answer, 'user');
	},
});

// The operator works through authenticated Convex tooling on the PR Preview only.
export const publish = internalMutation({
	args: {
		owner: v.id('users'),
		kind,
		previous: v.union(v.null(), v.id('mobileReviews')),
		title: v.string(),
		body: v.string(),
	},
	returns: v.id('mobileReviews'),
	handler: async (ctx, { owner, kind, previous, title, body }) => {
		preview();
		if (!(await ctx.db.get(owner)) || !title.trim() || !body.trim()) throw stale();
		const row = await versions(ctx, owner, kind).first();
		if ((row?._id ?? null) !== previous) throw stale();
		return append(ctx, owner, kind, row, { title, body, ...open }, 'chief');
	},
});
export const inbox = internalQuery({
	args: { owner: v.id('users') },
	returns: v.array(review),
	handler: async (ctx, { owner }) => {
		preview();
		return current(ctx, owner);
	},
});
const next = {
	received: { from: ['waiting'], label: 'Recebido pelo Chief of Staff' },
	running: { from: ['received', 'failed'], label: 'Em execução' },
	failed: { from: ['running'], label: 'Falha simulada' },
	done: { from: ['running'], label: 'Simulação concluída' },
};
export const advance = internalMutation({
	args: {
		owner: v.id('users'),
		id: v.id('mobileReviews'),
		stage: v.union(v.literal('received'), v.literal('running'), v.literal('failed'), v.literal('done')),
	},
	returns: v.null(),
	handler: async (ctx, { owner, id, stage }) => {
		preview();
		const row = await ctx.db.get(id);
		if (
			row?.owner !== owner ||
			row.decision === 'open' ||
			(await versions(ctx, owner, row.kind).first())?._id !== id
		)
			throw stale();
		if (row.stage === stage) return null;
		if (!next[stage].from.includes(row.stage)) throw stale();
		await ctx.db.patch(id, { stage });
		await ctx.db.insert('mobileEvents', { owner, text: `${row.title} · v${row.version} · ${next[stage].label}` });
		return null;
	},
});

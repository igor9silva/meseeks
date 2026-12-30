import { v, ConvexError } from 'convex/values';
import { zid } from 'convex-helpers/server/zod4';
import { internalMutation as zodInternalMutation, mutation as zodMutation, query as zodQuery } from 'lib/convex';
import { z } from 'zod';
import { paginationOptionsSchema } from 'schemas/paginationOptionsSchema';
import {
	change,
	decision,
	message,
	type Message,
	exampleChanges,
	examples,
	kind,
	review,
	type Answer,
	type Kind,
	type Review,
} from 'schemas/mobile';
import { internalMutation, internalQuery, mutation, query, type QueryCtx, type MutationCtx } from './_generated/server';
import { chiefRecipient, currentDevice, dashboardRecipient, operatorRecipient, verifyDevice } from 'lib/mobileAccess';

type Recipient = Pick<Review, 'owner' | 'privateSubject'>;
function belongsTo(row: Recipient | null, recipient: Recipient) {
	return row?.owner === recipient.owner && row.privateSubject === recipient.privateSubject;
}
function versions(ctx: QueryCtx, recipient: Recipient, type: Kind, requestKey?: string) {
	return ctx.db
		.query('mobileReviews')
		.withIndex('by_request', (q) =>
			q
				.eq('owner', recipient.owner)
				.eq('privateSubject', recipient.privateSubject)
				.eq('kind', type)
				.eq('requestKey', requestKey),
		)
		.order('desc');
}
const capacity = 100;
function heads(ctx: QueryCtx, recipient: Recipient, active: boolean) {
	return ctx.db
		.query('mobileReviews')
		.withIndex('by_active', (q) =>
			q.eq('owner', recipient.owner).eq('privateSubject', recipient.privateSubject).eq('active', active),
		);
}
async function current(ctx: QueryCtx, recipient: Recipient) {
	// never let recent history crowd out an unanswered or unacknowledged request.
	const [thread, email, active, finished] = await Promise.all([
		versions(ctx, recipient, 'thread-proposal').first(),
		versions(ctx, recipient, 'email-review').first(),
		heads(ctx, recipient, true).take(capacity),
		heads(ctx, recipient, false).order('desc').take(8),
	]);
	return active.concat(
		[thread, email].filter((r): r is Review => r !== null),
		finished,
	);
}
function marker(ctx: QueryCtx, recipient: Recipient) {
	return ctx.db
		.query('mobileMarkers')
		.withIndex('by_recipient', (q) => q.eq('owner', recipient.owner).eq('privateSubject', recipient.privateSubject))
		.unique();
}
const stale = () => new ConvexError('The proposal changed. Review the current version before responding.');
const open = { decision: 'open', comment: '' } as const;
const summary = {
	open: 'Decision needed',
	comment: 'Comment saved',
	ok: 'OK saved',
	spam: 'SPAM · Descadastrar desta lista e mover para Spam',
};
function validateAnswer(answer: Answer) {
	if (answer.title.length > 180 || answer.body.length > 4000 || answer.comment.length > 2000)
		throw new ConvexError('Text is too long.');
	if (answer.decision === 'ok' && (!answer.body.trim() || !answer.title.trim()))
		throw new ConvexError('Complete the proposal.');
	if ((answer.decision === 'comment') !== Boolean(answer.comment.trim())) throw new ConvexError('Invalid comment.');
}
async function append(
	ctx: MutationCtx,
	recipient: Recipient,
	type: Kind,
	previous: Review | null,
	answer: Answer,
	origin: 'user' | 'chief',
	requestKey = previous?.requestKey,
	messageIds = previous?.messageIds,
) {
	validateAnswer(answer);
	const version = (previous?.version ?? 0) + 1;
	if (requestKey && previous) await ctx.db.patch(previous._id, { active: undefined });
	const id = await ctx.db.insert('mobileReviews', {
		...recipient,
		...(requestKey && { requestKey, active: true }),
		...(messageIds && { messageIds }),
		kind: type,
		// Only client edits are valid retry targets for the previous command.
		parent: origin === 'user' ? (previous?._id ?? null) : null,
		version,
		...answer,
		stage: 'waiting',
	});
	await ctx.db.insert('mobileEvents', {
		...recipient,
		text: `${answer.title || 'Untitled'} · v${version} · ${summary[answer.decision]}`,
	});
	return id;
}

// A device ID only names a request. It cannot authorize itself or be
// redeemed by a second browser. Approval is an internal operation.
const windowMs = 10 * 60 * 1000;
const deviceId = v.id('mobileDevices');
export const pairing = query({
	args: {},
	returns: v.object({
		status: v.union(v.literal('new'), v.literal('pending'), v.literal('connected'), v.literal('revoked')),
		id: v.union(deviceId, v.null()),
		expiresAt: v.number(),
	}),
	handler: async (ctx) => {
		const { device } = await currentDevice(ctx);
		return {
			status: device?.status ?? ('new' as const),
			id: device?._id ?? null,
			expiresAt: device?.status === 'pending' ? device._creationTime + windowMs : 0,
		};
	},
});

export const requestPairing = mutation({
	args: {},
	returns: deviceId,
	handler: async (ctx) => {
		const { binding, device } = await currentDevice(ctx);
		if (device?.status === 'revoked') throw new ConvexError('Sign in again to request access.');
		if (device && (device.status === 'connected' || device._creationTime + windowMs > Date.now()))
			return device._id;
		return ctx.db.insert('mobileDevices', { ...binding, status: 'pending' });
	},
});

export const connect = internalMutation({
	args: { id: deviceId },
	returns: v.null(),
	handler: async (ctx, { id }) => {
		const device = await ctx.db.get(id);
		if (!device || device.status !== 'pending' || device._creationTime + windowMs <= Date.now())
			throw new ConvexError('Request expired or unavailable.');
		await verifyDevice(ctx, device);
		if (!(await chiefRecipient(ctx))) {
			await ctx.db.insert('mobileRoom', { owner: device.account, privateSubject: 'room-' + device.account });
		}
		await ctx.db.patch(id, { status: 'connected' });
		return null;
	},
});

export const disconnect = internalMutation({
	args: { id: deviceId },
	returns: v.null(),
	handler: async (ctx, { id }) => {
		await chiefRecipient(ctx);
		await ctx.db.patch(id, { status: 'revoked' });
		return null;
	},
});

export const panel = query({
	args: {},
	returns: v.object({
		owner: v.id('users'),
		simulation: v.boolean(),
		items: v.array(review),
		events: v.array(change),
		through: v.number(),
		truncated: v.boolean(),
	}),
	handler: async (ctx) => {
		const recipient = await dashboardRecipient(ctx);
		const items = await current(ctx, recipient);
		const through = (await marker(ctx, recipient))?.through ?? 0;
		// only the unread badge and older preview clients use this bounded window.
		const events = await ctx.db
			.query('mobileEvents')
			.withIndex('by_recipient', (q) =>
				q
					.eq('owner', recipient.owner)
					.eq('privateSubject', recipient.privateSubject)
					.gt('_creationTime', through),
			)
			.order('desc')
			.take(51);
		return {
			owner: recipient.owner,
			simulation: !recipient.privateSubject,
			items,
			events: events.slice(0, 50),
			through,
			truncated: events.length > 50,
		};
	},
});
// never use the read marker as a cursor. moving it must leave loaded pages intact.
export const changes = zodQuery({
	args: {
		paginationOpts: paginationOptionsSchema.extend({
			numItems: paginationOptionsSchema.shape.numItems.int().min(1).max(50),
		}),
	},
	handler: async (ctx, { paginationOpts }) => {
		const recipient = await dashboardRecipient(ctx);
		return ctx.db
			.query('mobileEvents')
			.withIndex('by_recipient', (q) =>
				q.eq('owner', recipient.owner).eq('privateSubject', recipient.privateSubject),
			)
			.order('desc')
			.paginate(paginationOpts);
	},
});
export const history = query({
	args: { kind, requestKey: v.optional(v.string()) },
	returns: v.array(review),
	handler: async (ctx, args) => versions(ctx, await dashboardRecipient(ctx), args.kind, args.requestKey).take(30),
});
export const mark = zodMutation({
	args: {
		id: zid('mobileEvents').nullable(),
		// older preview clients only sent the event id.
		expectedThrough: z.number().nonnegative().optional(),
	},
	returns: z.null(),
	handler: async (ctx, { id, expectedThrough }) => {
		const recipient = await dashboardRecipient(ctx);
		const event = id === null ? null : await ctx.db.get(id);
		if (id !== null && !belongsTo(event, recipient)) throw new ConvexError('Change not found.');
		const old = await marker(ctx, recipient);
		const current = old?.through ?? 0;
		const through = event?._creationTime ?? 0;
		if (through === current) return null;
		// a delayed write from another device must not undo a more recent choice.
		if (expectedThrough !== undefined && expectedThrough !== current)
			throw new ConvexError('Reading position changed. Try again.');
		if (!old) await ctx.db.insert('mobileMarkers', { ...recipient, through });
		else await ctx.db.patch(old._id, { through });
		return null;
	},
});
// Explicit fixture setup for a fresh anonymous Preview session. Never overwrite a Chief request.
export const loadExamples = mutation({
	args: {},
	returns: v.null(),
	handler: async (ctx) => {
		const recipient = await dashboardRecipient(ctx);
		if (recipient.privateSubject) throw new ConvexError('Examples are only available in simulation.');
		if ((await current(ctx, recipient)).length) return null;
		for (const k of ['thread-proposal', 'email-review'] as const)
			await append(ctx, recipient, k, null, { ...examples[k], ...open }, 'chief');
		await ctx.db.insert('mobileEvents', {
			...recipient,
			text: exampleChanges['task-changes'],
			card: 'task-changes',
		});
		await ctx.db.insert('mobileEvents', { ...recipient, text: exampleChanges.calendar, card: 'calendar' });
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
		const recipient = await dashboardRecipient(ctx);
		const base = await ctx.db.get(id);
		if (!base || !belongsTo(base, recipient)) throw stale();
		const row = await versions(ctx, recipient, base.kind, base.requestKey).first();
		if (!row) throw stale();
		if (answer.decision === 'spam' && row.kind !== 'email-review') throw stale();
		// Replaying the same command after closing the page must not create another delivery.
		const same =
			row.title === answer.title &&
			row.body === answer.body &&
			row.decision === answer.decision &&
			row.comment === answer.comment;
		if (same && (row._id === id || row.parent === id)) return row._id;
		if (row.stage === 'done' || row.stage === 'running') throw stale();
		if (row._id !== id || row.decision !== expected) throw stale();
		const edited = answer.title !== base.title || answer.body !== base.body;
		if (edited && row.kind !== 'thread-proposal') throw stale();
		if (!edited && row.decision === 'open') {
			if (answer.decision === 'open') return id;
			validateAnswer(answer);
			await ctx.db.patch(id, { decision: answer.decision, comment: answer.comment });
			await ctx.db.insert('mobileEvents', {
				...recipient,
				text: `${row.title} · v${row.version} · ${summary[answer.decision]}`,
			});
			return id;
		}
		return append(ctx, recipient, row.kind, row, answer, 'user');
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
		const recipient = await operatorRecipient(ctx, owner);
		if (kind === 'action') throw new ConvexError('Use the decision queue.');
		if (!(await ctx.db.get(owner)) || !title.trim() || !body.trim()) throw stale();
		const row = await versions(ctx, recipient, kind).first();
		if ((row?._id ?? null) !== previous) throw stale();
		// The first answer can patch the same id after the operator read it.
		// Check the state inside this mutation, before replacing the inbox head.
		if (row && row.decision !== 'open' && row.stage === 'waiting')
			throw new ConvexError('Acknowledge the current response before publishing a revision.');
		return append(ctx, recipient, kind, row, { title, body, ...open }, 'chief');
	},
});
const line = z
	.string()
	.trim()
	.min(1)
	.regex(/^[^\r\n]+$/);
const emailId = z.string().regex(/^[a-f0-9]{1,64}$/);
const previous = zid('mobileReviews').nullable();
const request = z.discriminatedUnion('kind', [
	z.object({
		kind: z.literal('email-review'),
		previous,
		account: z.email(),
		thread: emailId,
		ids: z.array(emailId).min(1).max(100),
		sender: line,
		subject: line,
		excerpt: z.string().trim().min(1),
		note: line.optional(),
		proposal: z.string().trim().min(1),
	}),
	z.object({
		kind: z.enum(['thread-proposal', 'action']),
		previous,
		key: z.string().regex(/^[a-z0-9._-]{1,120}$/),
		title: line,
		body: z.string().trim().min(1),
	}),
]);

// derive the mailbox identity and the displayed link together. each conversation
// has a separate chain, and an approval covers only its immutable message ids.
function proposal(input: z.infer<typeof request>) {
	if (input.kind !== 'email-review') return { key: input.key, title: input.title, body: input.body, ids: undefined };
	const account = input.account.toLowerCase();
	const ids = input.ids.slice().sort();
	if (new Set(ids).size !== ids.length) throw new ConvexError('Duplicate message.');
	const body = [
		'De · ' + input.sender,
		'Conta · ' + account,
		'https://mail.google.com/mail/u/?authuser=' + encodeURIComponent(account) + '#all/' + input.thread,
		...input.excerpt.split(/\r?\n/).map((text) => '> ' + text),
		...(input.note ? ['Minha leitura · ' + input.note] : []),
		'Minha sugestão',
		input.proposal,
	].join('\n');
	return { key: account + '/' + input.thread, title: input.subject, body, ids };
}

// publish the complete set atomically. retries return the existing ids, even if a
// device has already answered. a changed request needs its exact predecessor.
export const _publishBatch = zodInternalMutation({
	args: { owner: zid('users'), entries: z.array(request).min(1).max(capacity) },
	returns: z.array(zid('mobileReviews')),
	handler: async (ctx, { owner, entries }) => {
		const recipient = requirePrivate(await operatorRecipient(ctx, owner));
		const seen = new Set<string>();
		const messages = new Set<string>();
		const published = [];
		for (const entry of entries) {
			const { key, title, body, ids } = proposal(entry);
			const identity = entry.kind + ':' + key;
			if (seen.has(identity)) throw new ConvexError('Duplicate request.');
			seen.add(identity);
			if (entry.kind === 'email-review') {
				for (const id of entry.ids) {
					const message = entry.account.toLowerCase() + '/' + id;
					if (messages.has(message)) throw new ConvexError('Duplicate message.');
					messages.add(message);
				}
			}
			const row = await versions(ctx, recipient, entry.kind, key).first();
			if (
				row &&
				row.title === title &&
				row.body === body &&
				JSON.stringify(row.messageIds) === JSON.stringify(ids)
			) {
				published.push(row._id);
				continue;
			}
			if ((row?._id ?? null) !== entry.previous) throw stale();
			if (row && row.decision !== 'open' && row.stage !== 'done')
				throw new ConvexError('Finish this response before revising it.');
			published.push(await append(ctx, recipient, entry.kind, row, { title, body, ...open }, 'chief', key, ids));
		}
		// the read is part of the same transaction. refuse overflow instead of hiding older cards.
		if ((await heads(ctx, recipient, true).take(capacity + 1)).length > capacity)
			throw new ConvexError('Decision queue full.');
		return published;
	},
});

export const inbox = internalQuery({
	args: { owner: v.id('users') },
	returns: v.array(review),
	handler: async (ctx, { owner }) => {
		const recipient = await operatorRecipient(ctx, owner);
		return current(ctx, recipient);
	},
});
// A chat response can settle an outstanding email without approving the original
// suggestion. Keep the decision untouched, reject late device writes and log the result.
export const _resolveEmailFromChat = internalMutation({
	args: { owner: v.id('users'), id: v.id('mobileReviews'), result: v.string() },
	returns: v.null(),
	handler: async (ctx, { owner, id, result }) => {
		const recipient = requirePrivate(await operatorRecipient(ctx, owner));
		const target = await ctx.db.get(id);
		if (!target || !belongsTo(target, recipient) || target.kind !== 'email-review') throw stale();
		const row = await versions(ctx, recipient, 'email-review', target.requestKey).first();
		if (!row || row._id !== id || row.decision !== 'open' || !result.trim() || result.length > 500) throw stale();
		if (row.stage === 'done') return null;
		if (row.stage !== 'waiting') throw stale();
		await ctx.db.patch(id, { stage: 'done', ...(row.requestKey && { active: false }) });
		await ctx.db.insert('mobileEvents', {
			...recipient,
			text: `${row.title} · v${row.version} · Resolvido no chat · ${result.trim()}`,
		});
		return null;
	},
});
const next = {
	received: { from: ['waiting'], label: 'Received by the Chief of Staff' },
	running: { from: ['received', 'failed'], label: 'In progress' },
	failed: { from: ['running'], label: 'Failed' },
	done: { from: ['running'], label: 'Completed' },
};
export const advance = internalMutation({
	args: {
		owner: v.id('users'),
		id: v.id('mobileReviews'),
		stage: v.union(v.literal('received'), v.literal('running'), v.literal('failed'), v.literal('done')),
	},
	returns: v.null(),
	handler: async (ctx, { owner, id, stage }) => {
		const recipient = await operatorRecipient(ctx, owner);
		const row = await ctx.db.get(id);
		if (
			!row ||
			!belongsTo(row, recipient) ||
			row.decision === 'open' ||
			(await versions(ctx, recipient, row.kind, row.requestKey).first())?._id !== id
		)
			throw stale();
		if (row.stage === stage) return null;
		if (!next[stage].from.includes(row.stage)) throw stale();
		await ctx.db.patch(id, { stage, ...(row.requestKey && stage === 'done' && { active: false }) });
		await ctx.db.insert('mobileEvents', {
			...recipient,
			text: `${row.title} · v${row.version} · ${next[stage].label}`,
		});
		return null;
	},
});

type PrivateRecipient = Pick<Message, 'owner' | 'privateSubject'>;
function requirePrivate(recipient: Recipient | null): PrivateRecipient {
	if (!recipient?.privateSubject) throw new ConvexError('Sign in to the private dashboard first.');
	return { owner: recipient.owner, privateSubject: recipient.privateSubject };
}
const textRequest = { nonce: v.string(), body: v.string() };
async function writeMessage(
	ctx: MutationCtx,
	recipient: PrivateRecipient,
	sender: Message['sender'],
	input: { nonce: string; body: string },
) {
	const body = input.body.trim();
	const nonce = input.nonce;
	if (!body || body.length > 4000 || !/^[\w.-]{8,100}$/.test(nonce)) throw new ConvexError('Invalid message.');
	const previous = await ctx.db
		.query('mobileMessages')
		.withIndex('by_nonce', (q) =>
			q
				.eq('owner', recipient.owner)
				.eq('privateSubject', recipient.privateSubject)
				.eq('sender', sender)
				.eq('nonce', nonce),
		)
		.unique();
	if (previous) {
		if (previous.body !== body) throw new ConvexError('Message already exists.');
		return previous._id;
	}
	// A retry returns above, so one private report produces one bookmarkable event.
	if (sender === 'chief' && nonce.startsWith('task-changes.')) {
		await ctx.db.insert('mobileEvents', { ...recipient, text: body, card: 'task-changes' });
	}
	return ctx.db.insert('mobileMessages', {
		...recipient,
		sender,
		nonce,
		body,
		stage: sender === 'user' ? 'waiting' : 'done',
	});
}

export const conversation = query({
	args: { before: v.optional(v.number()) },
	returns: v.array(message),
	handler: async (ctx, { before }) => {
		const r = requirePrivate(await dashboardRecipient(ctx));
		return ctx.db
			.query('mobileMessages')
			.withIndex('by_recipient', (q) => {
				const range = q.eq('owner', r.owner).eq('privateSubject', r.privateSubject);
				return before === undefined ? range : range.lt('_creationTime', before);
			})
			.order('desc')
			.take(50);
	},
});

export const send = mutation({
	args: textRequest,
	returns: v.id('mobileMessages'),
	handler: async (ctx, args) => writeMessage(ctx, requirePrivate(await dashboardRecipient(ctx)), 'user', args),
});

// A read does not acknowledge delivery. If the check-in fails after a receipt,
// the item remains visible to the next check-in until explicitly completed.
export const pending = internalQuery({
	args: {},
	returns: v.union(
		v.null(),
		v.object({
			owner: v.id('users'),
			messages: v.array(message),
			decisions: v.array(review),
		}),
	),
	handler: async (ctx) => {
		const r = await chiefRecipient(ctx);
		if (!r) return null;
		const read = (stage: 'waiting' | 'received') =>
			ctx.db
				.query('mobileMessages')
				.withIndex('by_stage', (q) =>
					q.eq('owner', r.owner).eq('privateSubject', r.privateSubject).eq('stage', stage),
				)
				.take(25);
		const [waiting, received, reviews] = await Promise.all([read('waiting'), read('received'), current(ctx, r)]);
		return {
			owner: r.owner,
			messages: [...waiting, ...received].sort((a, b) => a._creationTime - b._creationTime),
			decisions: reviews.filter((row) => row.decision !== 'open' && row.stage !== 'done'),
		};
	},
});

export const acknowledge = internalMutation({
	args: { id: v.id('mobileMessages') },
	returns: v.null(),
	handler: async (ctx, { id }) => {
		const recipient = requirePrivate(await chiefRecipient(ctx));
		const row = await ctx.db.get(id);
		if (!row || row.sender !== 'user' || !belongsTo(row, recipient)) throw stale();
		if (row.stage === 'waiting') await ctx.db.patch(id, { stage: 'received' });
		return null;
	},
});

// A reply and its receipt land atomically. Retrying targets the same source
// message and cannot mark an unrelated message as answered.
export const reply = internalMutation({
	args: { id: v.id('mobileMessages'), body: v.string() },
	returns: v.id('mobileMessages'),
	handler: async (ctx, { id, body }) => {
		const recipient = requirePrivate(await chiefRecipient(ctx));
		const row = await ctx.db.get(id);
		if (!row || row.sender !== 'user' || row.stage === 'waiting' || !belongsTo(row, recipient)) throw stale();
		const reply = await writeMessage(ctx, recipient, 'chief', { nonce: 'reply-' + id, body });
		if (row.stage !== 'done') await ctx.db.patch(id, { stage: 'done' });
		return reply;
	},
});

export const post = internalMutation({
	args: textRequest,
	returns: v.id('mobileMessages'),
	handler: async (ctx, args) => {
		if (args.nonce.startsWith('reply-')) throw new ConvexError('Reserved message key.');
		return writeMessage(ctx, requirePrivate(await chiefRecipient(ctx)), 'chief', args);
	},
});

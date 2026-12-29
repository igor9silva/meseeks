import { ConvexError } from 'convex/values';
import { components } from 'convex/_generated/api';
import type { Doc, Id } from 'convex/_generated/dataModel';
import type { QueryCtx } from 'convex/_generated/server';
import { getCurrentUser } from 'convex/users.private';

const denied = () => new ConvexError('Dashboard access denied.');

// Bind exactly one mode to Convex's managed origin. Empty or conflicting
// configuration must never fall back to the anonymous Preview.
function mobileMode() {
	const cloud = process.env.CONVEX_CLOUD_URL;
	const simulation = process.env.MOBILE_SIMULATION_CLOUD;
	const target = process.env.MOBILE_PRIVATE_CLOUD;
	const owner = process.env.MOBILE_PRIVATE_OWNER;
	const subject = process.env.MOBILE_PRIVATE_SUBJECT;
	if (process.env.ENV_TYPE !== 'preview' || !cloud || !/^https:\/\/[a-z0-9.-]+$/.test(cloud)) throw denied();
	if (process.env.MOBILE_PRIVATE_GOOGLE_ID !== undefined) throw denied();
	if (process.env.MOBILE_PRIVATE_PAIRING !== undefined) {
		if (
			process.env.MOBILE_PRIVATE_PAIRING !== '1' ||
			target !== cloud ||
			simulation !== undefined ||
			owner !== undefined ||
			subject !== undefined
		)
			throw denied();
		return 'paired';
	}
	if (simulation === cloud && target === undefined && owner === undefined && subject === undefined)
		return 'simulation';
	if (
		target === cloud &&
		simulation === undefined &&
		owner?.trim() &&
		subject?.trim() &&
		owner === owner.trim() &&
		subject === subject.trim()
	)
		return 'private';
	throw denied();
}

// The app user flag alone cannot distinguish anonymous Better Auth accounts.
// Require both directions of the bridge and an actual verified provider account.
// Operator functions use the same recipient check, without a browser session.
async function privateRecipient(ctx: QueryCtx, owner: Id<'users'>) {
	const subject = process.env.MOBILE_PRIVATE_SUBJECT;
	if (!subject?.trim() || subject.trim() !== subject || process.env.MOBILE_PRIVATE_OWNER !== owner) throw denied();
	const appUser = await ctx.db.get(owner);
	if (appUser?.authUserId !== subject || appUser.isAnonymous !== false) throw denied();
	const find = components.betterAuth.adapter.findOne;
	const authUser = await ctx.runQuery(find, {
		model: 'user',
		where: [{ field: '_id', value: subject }],
		select: ['_id', 'userId', 'isAnonymous', 'emailVerified'],
	});
	if (
		authUser?._id !== subject ||
		authUser.userId !== owner ||
		authUser.isAnonymous !== false ||
		authUser.emailVerified !== true
	)
		throw denied();
	const account = await ctx.runQuery(find, {
		model: 'account',
		where: [
			{ field: 'providerId', value: 'google' },
			{ field: 'userId', value: subject },
		],
		select: ['providerId', 'userId', 'accountId'],
	});
	if (account?.userId !== subject || account.providerId !== 'google' || !account.accountId?.trim()) throw denied();
	return { owner, privateSubject: subject };
}

// Only the internal operator can create the shared destination. Its identity
// survives sign-out, but every browser needs its own live session and approval.
export async function chiefRecipient(ctx: QueryCtx) {
	if (mobileMode() !== 'paired') throw denied();
	const room = await ctx.db.query('mobileRoom').unique();
	return room ? { owner: room.owner, privateSubject: room.privateSubject } : null;
}

type Binding = Pick<Doc<'mobileDevices'>, 'account' | 'subject' | 'sessionId'>;

async function verifySession(ctx: QueryCtx, subject: string, sessionId: string) {
	const session = await ctx.runQuery(components.betterAuth.adapter.findOne, {
		model: 'session',
		where: [{ field: '_id', value: sessionId }],
		select: ['_id', 'userId', 'expiresAt'],
	});
	if (session?._id !== sessionId || session.userId !== subject || !(session.expiresAt > Date.now())) throw denied();
}

export async function verifyDevice(ctx: QueryCtx, { account, subject, sessionId }: Binding) {
	if (mobileMode() !== 'paired') throw denied();
	await verifySession(ctx, subject, sessionId);
	const user = await ctx.db.get(account);
	if (user?.authUserId !== subject) throw denied();
	const source = await ctx.runQuery(components.betterAuth.adapter.findOne, {
		model: 'user',
		where: [{ field: '_id', value: subject }],
		select: ['_id', 'userId', 'isAnonymous'],
	});
	if (source?._id !== subject || source.userId !== account || source.isAnonymous !== true) throw denied();
}

async function currentSession(ctx: QueryCtx, account: Id<'users'>) {
	const identity = await ctx.auth.getUserIdentity();
	if (
		!identity ||
		!identity.subject ||
		(identity.userId !== undefined && identity.userId !== account) ||
		typeof identity.sessionId !== 'string' ||
		!identity.sessionId
	)
		throw denied();
	return { account, subject: identity.subject, sessionId: identity.sessionId };
}

export async function currentDevice(ctx: QueryCtx) {
	const binding = await currentSession(ctx, (await getCurrentUser(ctx, {}))._id);
	await verifyDevice(ctx, binding);
	const device = await ctx.db
		.query('mobileDevices')
		.withIndex('by_session', (q) => q.eq('sessionId', binding.sessionId))
		.order('desc')
		.first();
	if (device && (device.account !== binding.account || device.subject !== binding.subject)) throw denied();
	return { binding, device };
}

export async function operatorRecipient(ctx: QueryCtx, owner: Id<'users'>) {
	const mode = mobileMode();
	if (mode === 'simulation') return { owner, privateSubject: undefined };
	if (mode === 'paired') {
		const recipient = await chiefRecipient(ctx);
		if (!recipient || recipient.owner !== owner) throw denied();
		return recipient;
	}
	return privateRecipient(ctx, owner);
}

export async function dashboardRecipient(ctx: QueryCtx) {
	const mode = mobileMode();
	if (mode === 'paired') {
		const { device } = await currentDevice(ctx);
		if (device?.status !== 'connected') throw denied();
		const recipient = await chiefRecipient(ctx);
		if (!recipient) throw denied();
		return recipient;
	}
	const owner = (await getCurrentUser(ctx, {}))._id;
	if (mode === 'simulation') return { owner, privateSubject: undefined };
	const { subject, sessionId } = await currentSession(ctx, owner);
	if (subject !== process.env.MOBILE_PRIVATE_SUBJECT) throw denied();
	await verifySession(ctx, subject, sessionId);
	return privateRecipient(ctx, owner);
}

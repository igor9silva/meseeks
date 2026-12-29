import { ConvexError } from 'convex/values';
import { components } from 'convex/_generated/api';
import type { Id } from 'convex/_generated/dataModel';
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
	const google = process.env.MOBILE_PRIVATE_GOOGLE_ID;
	if (process.env.ENV_TYPE !== 'preview' || !cloud || !/^https:\/\/[a-z0-9.-]+$/.test(cloud)) throw denied();
	if (
		simulation === cloud &&
		target === undefined &&
		owner === undefined &&
		subject === undefined &&
		google === undefined
	)
		return 'simulation';
	if (google !== undefined) {
		if (
			target !== cloud ||
			simulation !== undefined ||
			owner !== undefined ||
			subject !== undefined ||
			!/^[0-9]{10,40}$/.test(google)
		)
			throw denied();
		return 'pinned';
	}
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
	const google = mobileMode() === 'pinned' ? process.env.MOBILE_PRIVATE_GOOGLE_ID : undefined;
	const appUser = await ctx.db.get(owner);
	const subject = appUser?.authUserId;
	if (!appUser || appUser.isAnonymous !== false || !subject) throw denied();
	if (!google && (process.env.MOBILE_PRIVATE_OWNER !== owner || process.env.MOBILE_PRIVATE_SUBJECT !== subject))
		throw denied();
	const find = components.betterAuth.adapter.findOne;
	const authUser = await ctx.runQuery(find, {
		model: 'user',
		where: [{ field: '_id', value: subject }],
		select: ['_id', 'userId', 'isAnonymous', 'emailVerified'],
	});
	if (
		authUser?._id !== subject ||
		authUser.userId !== owner ||
		// Better Auth omits this field when the anonymous plugin is disabled.
		(google ? authUser.isAnonymous === true : authUser.isAnonymous !== false) ||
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
	if (google && account.accountId !== google) throw denied();
	return { owner, privateSubject: subject };
}

export async function operatorRecipient(ctx: QueryCtx, owner: Id<'users'>) {
	if (mobileMode() === 'simulation') return { owner, privateSubject: undefined };
	return privateRecipient(ctx, owner);
}

export async function dashboardRecipient(ctx: QueryCtx) {
	const mode = mobileMode();
	const owner = (await getCurrentUser(ctx, {}))._id;
	if (mode === 'simulation') return { owner, privateSubject: undefined };
	const identity = await ctx.auth.getUserIdentity();
	if (
		!identity ||
		(mode === 'private' && identity.subject !== process.env.MOBILE_PRIVATE_SUBJECT) ||
		(identity.userId !== undefined && identity.userId !== owner) ||
		typeof identity.sessionId !== 'string' ||
		!identity.sessionId
	)
		throw denied();
	const session = await ctx.runQuery(components.betterAuth.adapter.findOne, {
		model: 'session',
		where: [{ field: '_id', value: identity.sessionId }],
		select: ['_id', 'userId', 'expiresAt'],
	});
	if (session?._id !== identity.sessionId || session.userId !== identity.subject || !(session.expiresAt > Date.now()))
		throw denied();
	const recipient = await privateRecipient(ctx, owner);
	if (identity.subject !== recipient.privateSubject) throw denied();
	return recipient;
}

// Only the operator can resolve the one configured Google subject to a PRO
// account. A fresh deployment has no recipient until the first verified login.
export async function chiefRecipient(ctx: QueryCtx) {
	if (mobileMode() !== 'pinned') throw denied();
	const account = await ctx.runQuery(components.betterAuth.adapter.findOne, {
		model: 'account',
		where: [
			{ field: 'accountId', value: process.env.MOBILE_PRIVATE_GOOGLE_ID! },
			{ field: 'providerId', value: 'google' },
		],
		select: ['userId'],
	});
	if (!account) return null;
	const user = await ctx.db
		.query('users')
		.withIndex('authUserId', (q) => q.eq('authUserId', account.userId))
		.unique();
	if (!user) throw denied();
	return privateRecipient(ctx, user._id);
}

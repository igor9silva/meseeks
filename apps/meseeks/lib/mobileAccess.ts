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
	if (process.env.ENV_TYPE !== 'preview' || !cloud || !/^https:\/\/[a-z0-9.-]+$/.test(cloud)) throw denied();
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
		identity.subject !== process.env.MOBILE_PRIVATE_SUBJECT ||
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
	return privateRecipient(ctx, owner);
}

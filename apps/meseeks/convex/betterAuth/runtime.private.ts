import { type GenericCtx } from '@convex-dev/better-auth';
import { betterAuth } from 'better-auth';
import { authBasePath } from 'lib/auth';
import { createAuthOptions } from 'lib/authOptions';
import { env } from 'schemas/envSchema';
import type { DataModel } from '../_generated/dataModel';
import { betterAuthComponent } from './component';

export function createBetterAuth(ctx: GenericCtx<DataModel>) {
	//
	const anonymousOnly = env.ENV_TYPE === 'preview' && process.env.MOBILE_PRIVATE_PAIRING === '1';
	return betterAuth(
		createAuthOptions({
			baseURL: `${env.SITE_URL}${authBasePath}`,
			siteUrl: env.SITE_URL,
			secret: env.BETTER_AUTH_SECRET,
			googleClientId: env.AUTH_GOOGLE_ID,
			googleClientSecret: env.AUTH_GOOGLE_SECRET,
			allowAnonymousSignIn: anonymousOnly || shouldAllowAnonymousSignIn(),
			anonymousOnly,
			sessionDurationSeconds: Math.floor(env.JWT_SESSION_DURATION_MS / 1000),
			sessionUpdateAgeSeconds: Math.floor(env.JWT_SESSION_UPDATE_AGE_MS / 1000),
			database: betterAuthComponent.adapter(ctx),
		}),
	);
}

function shouldAllowAnonymousSignIn() {
	//
	return (
		env.ENV_TYPE !== 'production' &&
		process.env.MOBILE_PRIVATE_CLOUD === undefined &&
		process.env.MOBILE_PRIVATE_GOOGLE_ID === undefined
	);
}

import { convex as convexPlugin, JWT_COOKIE_NAME } from '@convex-dev/better-auth/plugins';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';
import { expireCookie } from 'better-auth/cookies';
import { anonymous } from 'better-auth/plugins';
import type { DBAdapterInstance } from 'better-auth';
import { authBasePath } from 'lib/auth';
import authConfig from 'convex/auth.config';

type CreateAuthOptionsArgs = {
	baseURL: string;
	siteUrl: string;
	secret: string;
	googleClientId: string;
	googleClientSecret: string;
	allowAnonymousSignIn: boolean;
	sessionDurationSeconds: number;
	sessionUpdateAgeSeconds: number;
	database?: DBAdapterInstance;
};

const componentSiteUrl = 'https://component.invalid';

export function createAuthOptions(input: CreateAuthOptionsArgs) {
	//
	return {
		baseURL: input.baseURL,
		basePath: authBasePath,
		secret: input.secret,
		trustedOrigins: [input.siteUrl],
		...(input.database ? { database: input.database } : {}),
		session: {
			expiresIn: input.sessionDurationSeconds,
			updateAge: input.sessionUpdateAgeSeconds,
		},
		account: {
			encryptOAuthTokens: true,
		},
		hooks: {
			// The plugin clears the JWT on a missing /get-session, but leaves it
			// on a rejected /convex/token. Don't reuse it on the next reload.
			after: createAuthMiddleware(async (ctx) => {
				const result = ctx.context.returned;
				if (ctx.path !== '/convex/token' || !isAPIError(result)) return;
				if (result.statusCode === 401 || result.statusCode === 403) {
					expireCookie(ctx, ctx.context.createAuthCookie(JWT_COOKIE_NAME));
				}
			}),
		},
		advanced: {
			disableOriginCheck: input.allowAnonymousSignIn,
			cookies: {
				[JWT_COOKIE_NAME]: {
					attributes: {
						// The client reads this JWT to skip the session lookup on reload.
						httpOnly: false,
					},
				},
			},
		},
		socialProviders: {
			google: {
				clientId: input.googleClientId,
				clientSecret: input.googleClientSecret,
			},
		},
		plugins: [
			...(input.allowAnonymousSignIn ? [anonymous()] : []),
			convexPlugin({
				authConfig,
				options: {
					basePath: authBasePath,
				},
				jwt: {
					expirationSeconds: input.sessionDurationSeconds,
				},
			}),
		],
	};
}

export function createCodegenAuthOptions() {
	//
	// better auth component codegen imports this without runtime env, so it needs
	// deterministic placeholder values just to generate the local adapter types.
	// runtime session lifetime still comes from convex env in runtime.private.ts.
	return createAuthOptions({
		baseURL: `${componentSiteUrl}${authBasePath}`,
		siteUrl: componentSiteUrl,
		secret: 'component-auth-secret',
		googleClientId: 'component-google-client-id',
		googleClientSecret: 'component-google-client-secret',
		allowAnonymousSignIn: true,
		sessionDurationSeconds: 60 * 60 * 24 * 30, // 30 days
		sessionUpdateAgeSeconds: 60 * 60 * 24, // 1 day
	});
}

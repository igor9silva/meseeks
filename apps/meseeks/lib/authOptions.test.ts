import { JWT_COOKIE_NAME } from '@convex-dev/better-auth/plugins';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { applySetCookies, getSessionCookie } from 'better-auth/cookies';
import { expect, test } from 'bun:test';
import { createCodegenAuthOptions } from './authOptions';

test('sign-in establishes a session and a rejected renewal expires the cached Convex JWT', async () => {
	const options = createCodegenAuthOptions();
	const db = { user: [], session: [], account: [], verification: [], jwks: [] };
	const auth = betterAuth({
		...options,
		secret: 'local-only-better-auth-integration-test',
		advanced: { ...options.advanced, disableOriginCheck: false },
		database: memoryAdapter(db),
		telemetry: { enabled: false },
	});
	// Allow the plugin to write sessions and signing keys to the in-memory adapter.
	const ctx = await auth.$context;
	if (!ctx.adapter.options) throw new Error('Missing memory adapter options');
	ctx.adapter.options.isRunMutationCtx = true;
	const headers = new Headers({ 'origin': new URL(options.baseURL).origin, 'content-type': 'application/json' });
	const jwt = () => getSessionCookie(headers, { cookieName: JWT_COOKIE_NAME });
	async function request(path: string, method = 'GET') {
		const body = method === 'POST' ? '{}' : undefined;
		const response = await auth.handler(new Request(options.baseURL + path, { method, headers, body }));
		applySetCookies(headers, response.headers.getSetCookie());
		return response.status;
	}

	expect(await request('/sign-in/anonymous', 'POST')).toBe(200);
	expect(getSessionCookie(headers)).toBeTruthy();
	expect(jwt()).toBeNull();
	expect(await request('/get-session')).toBe(200);
	expect(jwt()).toBeTruthy();
	expect(await request('/convex/token')).toBe(200);
	expect(jwt()).toBeTruthy();

	db.session.length = 0;
	expect(await request('/convex/token')).toBe(401);
	expect(jwt()).toBeNull();
});

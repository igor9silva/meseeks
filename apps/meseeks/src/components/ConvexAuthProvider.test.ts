import { expect, mock, test } from 'bun:test';
import { loadInitialConvexToken } from './ConvexAuthProvider';

function jwt(secondsRemaining: number) {
	const exp = Math.floor(Date.now() / 1000) + secondsRemaining;
	return `header.${btoa(JSON.stringify({ exp }))}.signature`;
}

test('after sign-in, obtain a Convex JWT from the established session when the callback cleared the cookie', async () => {
	const token = jwt(3600);
	const request = mock(async () => token);
	expect(await loadInitialConvexToken('theme=dark', request)).toBe(token);
	expect(request).toHaveBeenCalledTimes(1);
});

test('reload with a usable JWT skips the auth request', async () => {
	const token = jwt(3600);
	const request = mock(async () => null);
	for (const prefix of ['__Secure-', '']) {
		expect(await loadInitialConvexToken(`theme=dark; ${prefix}better-auth.convex_jwt=${token}`, request)).toBe(
			token,
		);
	}
	expect(request).not.toHaveBeenCalled();
});

test('an expired or malformed cookie cannot authenticate a signed-out visitor', async () => {
	const request = mock(async () => null);
	for (const value of [jwt(-60), 'broken']) {
		expect(await loadInitialConvexToken(`better-auth.convex_jwt=${value}`, request)).toBeNull();
	}
	expect(request).toHaveBeenCalledTimes(2);
});

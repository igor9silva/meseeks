import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, mock, test } from 'bun:test';
import { fetchAccessToken, sessionQuery } from './useBetterAuth';

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const client = new QueryClient();

afterEach(() => {
	client.clear();
	if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
	else Reflect.deleteProperty(globalThis, 'document');
});

function setCookies(cookie: string) {
	Object.defineProperty(globalThis, 'document', { value: { cookie }, configurable: true });
}

function jwt(secondsRemaining: number) {
	const exp = Math.floor(Date.now() / 1000) + secondsRemaining;
	return `header.${btoa(JSON.stringify({ exp }))}.signature`;
}

test('after sign-in, wait for the established session and share the check across subscribers', async () => {
	setCookies('theme=dark');
	const token = jwt(3600);
	const check = mock(async () => {
		setCookies(`__Secure-better-auth.convex_jwt=${token}`);
		return true;
	});
	const options = { ...sessionQuery, queryFn: check };
	const first = new QueryObserver(client, options);
	const second = new QueryObserver(client, options);
	const unsubscribe = first.subscribe(() => {});
	expect(first.getCurrentResult().isPending).toBe(true);
	const result = await second.refetch();
	unsubscribe();

	expect(result.data).toBe(true);
	expect(check).toHaveBeenCalledTimes(1);
	expect(await fetchAccessToken({ forceRefreshToken: false })).toBe(token);
});

for (const prefix of ['__Secure-', '']) {
	test(`reload with a valid ${prefix}cookie skips auth HTTP and only refreshes on focus near expiry`, async () => {
		const token = jwt(7 * 86400);
		setCookies(`${prefix}better-auth.convex_jwt=${token}`);
		const check = mock(async () => true);
		const session = new QueryObserver(client, { ...sessionQuery, queryFn: check });
		const unsubscribe = session.subscribe(() => {});
		expect(session.getCurrentResult().data).toBe(true);
		expect(await fetchAccessToken({ forceRefreshToken: false })).toBe(token);
		expect(session.shouldFetchOnWindowFocus()).toBe(false);
		setCookies(`${prefix}better-auth.convex_jwt=${jwt(86400)}`);
		expect(session.shouldFetchOnWindowFocus()).toBe(true);
		unsubscribe();
		expect(check).not.toHaveBeenCalled();
	});
}

test('a missing, malformed or expired JWT cannot sign in a visitor without a session', async () => {
	for (const cookie of ['', 'broken', jwt(-60), jwt(30)]) {
		setCookies(`better-auth.convex_jwt=${cookie}`);
		const check = mock(async () => false);
		const session = new QueryObserver(client, { ...sessionQuery, queryFn: check });
		expect(session.getCurrentResult().isPending).toBe(true);
		expect((await session.refetch()).data).toBe(false);
		expect(session.shouldFetchOnWindowFocus()).toBe(false);
		client.clear();
	}
});

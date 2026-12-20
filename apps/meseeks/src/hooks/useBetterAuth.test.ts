import { focusManager, onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import * as auth from 'lib/auth-client';
import { fetchAccessToken, sessionQuery, watchSignOut } from './useBetterAuth';

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const client = new QueryClient();

afterEach(() => {
	client.clear();
	mock.restore();
	onlineManager.setOnline(true);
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

function failure(status: number) {
	return { data: null, error: { status, statusText: 'Request failed' } };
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

test('focus after sign-out in another tab clears the session even offline, without HTTP', () => {
	setCookies(`better-auth.convex_jwt=${jwt(86400)}`);
	const check = spyOn(auth, 'getSession').mockResolvedValue(failure(503));
	const session = new QueryObserver(client, sessionQuery);
	const unsubscribe = session.subscribe(() => {});
	const stop = watchSignOut(client);
	expect(session.getCurrentResult().data).toBe(true);

	onlineManager.setOnline(false);
	setCookies('');
	focusManager.onFocus();
	stop();
	expect(session.getCurrentResult().isPaused).toBe(false);
	expect(session.getCurrentResult().data).toBe(false);
	expect(session.shouldFetchOnWindowFocus()).toBe(false);
	expect(check).not.toHaveBeenCalled();
	unsubscribe();
});

test('sign-out cancels a pending session check and ignores its late success', async () => {
	setCookies(`better-auth.convex_jwt=${jwt(86400)}`);
	const pending = Promise.withResolvers<boolean>();
	const session = new QueryObserver(client, { ...sessionQuery, queryFn: () => pending.promise });
	const unsubscribe = session.subscribe(() => {});
	const stop = watchSignOut(client);
	const request = session.refetch();
	expect(session.getCurrentResult().isFetching).toBe(true);

	setCookies('');
	focusManager.onFocus();
	stop();
	expect(session.getCurrentResult().data).toBe(false);
	expect(client.isFetching(sessionQuery)).toBe(0);
	pending.resolve(true);
	await request;
	expect(session.getCurrentResult().data).toBe(false);
	unsubscribe();
});

test('a forced refresh asks for a fresh token even when the cookie is valid', async () => {
	setCookies(`better-auth.convex_jwt=${jwt(3600)}`);
	const token = jwt(86400);
	spyOn(auth, 'getConvexToken').mockResolvedValue({ data: { token }, error: null });
	expect(await fetchAccessToken({ forceRefreshToken: true })).toBe(token);
});

test('a temporary renewal failure keeps the same unexpired JWT', async () => {
	const token = jwt(10 * 86400);
	setCookies(`better-auth.convex_jwt=${token}`);
	const refresh = spyOn(auth, 'getConvexToken').mockResolvedValue(failure(503));
	expect(await fetchAccessToken({ forceRefreshToken: true })).toBe(token);
	refresh.mockRejectedValue(new TypeError('Failed to fetch'));
	expect(await fetchAccessToken({ forceRefreshToken: true })).toBe(token);
});

test('a rejected session cannot fall back to a cached JWT', async () => {
	setCookies(`better-auth.convex_jwt=${jwt(86400)}`);
	const refresh = spyOn(auth, 'getConvexToken');
	const check = spyOn(auth, 'getSession');
	for (const status of [401, 403]) {
		refresh.mockResolvedValue(failure(status));
		expect(await fetchAccessToken({ forceRefreshToken: true })).toBeNull();
		check.mockResolvedValue(failure(status));
		const session = new QueryObserver(client, sessionQuery);
		expect((await session.refetch()).data).toBe(false);
		client.clear();
	}
});

test('a failed refresh cannot restore a removed, replaced or expired cookie', async () => {
	spyOn(auth, 'getConvexToken').mockResolvedValue(failure(503));
	for (const next of ['', jwt(86400), jwt(-1)]) {
		setCookies(`better-auth.convex_jwt=${jwt(3600)}`);
		const refresh = fetchAccessToken({ forceRefreshToken: true });
		setCookies(`better-auth.convex_jwt=${next}`);
		expect(await refresh).toBeNull();
	}
});

import { JWT_COOKIE_NAME } from '@convex-dev/better-auth/plugins';
import { focusManager, type QueryClient, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSessionCookie } from 'better-auth/cookies';
import { jwtDecode } from 'jwt-decode';
import { getConvexToken, getSession } from 'lib/auth-client';
import { useEffect } from 'react';

const sessionRefreshLeadSeconds = 3 * 24 * 60 * 60;
const tokenLeewaySeconds = 60;

// The cookie only lets us skip a session lookup. Convex validates the JWT before
// rendering authenticated content and asks for a fresh one if it rejects it.
function cachedToken(minLifetimeSeconds = tokenLeewaySeconds) {
	if (typeof document === 'undefined') return null;

	try {
		const headers = new Headers({ cookie: document.cookie });
		const token = getSessionCookie(headers, { cookieName: JWT_COOKIE_NAME });
		if (!token) return null;

		const { exp } = jwtDecode(token);
		return typeof exp === 'number' && exp > Date.now() / 1000 + minLifetimeSeconds ? token : null;
	} catch {
		return null;
	}
}

export const sessionQuery = queryOptions({
	queryKey: ['better-auth', 'session'],
	initialData: () => (cachedToken() ? true : undefined),
	refetchOnMount: false,
	retry: false,
	// Sign-in clears the JWT. The established session can mint its replacement.
	queryFn: async ({ signal }) => {
		const { data, error } = await getSession({ fetchOptions: { signal } });
		if (error && error.status !== 401 && error.status !== 403) throw error;
		return Boolean(data?.session);
	},
	// Only HTTP responses can roll the Better Auth browser session.
	refetchOnWindowFocus: (query) => query.state.data === true && !cachedToken(sessionRefreshLeadSeconds),
	refetchOnReconnect: false,
});

// A focus refetch can be paused offline or shared with a pending request.
// Neither should delay a sign-out that another tab already completed.
export function watchSignOut(client: QueryClient) {
	return focusManager.subscribe((focused) => {
		if (!focused || !client.getQueryData(sessionQuery.queryKey) || cachedToken(0)) return;
		void client.cancelQueries(sessionQuery);
		client.setQueryData(sessionQuery.queryKey, false);
	});
}

function isTransient(status: number) {
	return status === 408 || status === 429 || status >= 500;
}

export async function fetchAccessToken({ forceRefreshToken }: { forceRefreshToken: boolean }) {
	const cached = cachedToken(forceRefreshToken ? 0 : tokenLeewaySeconds);
	if (!forceRefreshToken && cached) return cached;

	try {
		const { data, error } = await getConvexToken({
			fetchOptions: {
				retry: {
					type: 'linear',
					attempts: 1,
					delay: 500,
					shouldRetry: (res) => !!res && isTransient(res.status),
				},
			},
		});
		if (!error) return data?.token ?? null;
		if (!isTransient(error.status)) return null;
	} catch (error) {
		if (!(error instanceof TypeError)) return null;
	}

	// Convex signs out on null. A failed scheduled refresh may keep only the
	// same, still unexpired JWT. Convex rejects reuse after an auth error.
	return cached && cachedToken(0) === cached ? cached : null;
}

export function useBetterAuth() {
	const client = useQueryClient();
	const { data, isPending } = useQuery(sessionQuery);
	useEffect(() => watchSignOut(client), [client]);
	return { isLoading: isPending, isAuthenticated: data ?? false, fetchAccessToken };
}

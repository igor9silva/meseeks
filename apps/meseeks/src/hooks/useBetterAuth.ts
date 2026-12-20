import { JWT_COOKIE_NAME } from '@convex-dev/better-auth/plugins';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { getSessionCookie } from 'better-auth/cookies';
import { jwtDecode } from 'jwt-decode';
import { getConvexToken, getSession } from 'lib/auth-client';

const sessionRefreshLeadSeconds = 3 * 24 * 60 * 60;

// The cookie only lets us skip a session lookup. Convex validates the JWT before
// rendering authenticated content and asks for a fresh one if it rejects it.
function cachedToken(minLifetimeSeconds = 60) {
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
	networkMode: 'always',
	queryFn: async ({ client, queryKey }) => {
		// On focus, honor another tab's sign-out even offline. On first load,
		// sign-in itself clears the JWT, so let the session mint its replacement.
		if (client.getQueryData(queryKey) === true && !cachedToken(0)) return false;

		const { data, error } = await getSession();
		if (error && error.status !== 401 && error.status !== 403) throw error;
		return Boolean(data?.session);
	},
	// Only HTTP responses can roll the Better Auth browser session.
	refetchOnWindowFocus: (query) => query.state.data === true && !cachedToken(sessionRefreshLeadSeconds),
	refetchOnReconnect: false,
});

function isTransient(status: number) {
	return status === 408 || status === 429 || status >= 500;
}

export async function fetchAccessToken({ forceRefreshToken }: { forceRefreshToken: boolean }) {
	const cached = cachedToken(forceRefreshToken ? 0 : 60);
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
	const { data, isPending } = useQuery(sessionQuery);
	return { isLoading: isPending, isAuthenticated: data ?? false, fetchAccessToken };
}

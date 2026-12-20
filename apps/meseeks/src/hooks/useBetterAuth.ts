import { JWT_COOKIE_NAME } from '@convex-dev/better-auth/plugins';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { getSessionCookie } from 'better-auth/cookies';
import { jwtDecode } from 'jwt-decode';
import { authClient } from 'lib/auth-client';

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
	// Sign-in clears the previous JWT. Checking the established session also
	// lets the Convex plugin set its replacement on the response.
	queryFn: async () => {
		const { data, error } = await authClient.getSession();
		if (error && error.status !== 401) throw error;
		return Boolean(data?.session);
	},
	// Only HTTP responses can roll the Better Auth browser session.
	refetchOnWindowFocus: (query) => query.state.data === true && !cachedToken(sessionRefreshLeadSeconds),
	refetchOnReconnect: false,
});

export async function fetchAccessToken({ forceRefreshToken }: { forceRefreshToken: boolean }) {
	if (!forceRefreshToken) {
		const cached = cachedToken();
		if (cached) return cached;
	}

	return authClient.convex
		.token()
		.then(({ data }) => data?.token ?? null)
		.catch(() => null);
}

export function useBetterAuth() {
	const { data, isPending } = useQuery(sessionQuery);
	return { isLoading: isPending, isAuthenticated: data ?? false, fetchAccessToken };
}

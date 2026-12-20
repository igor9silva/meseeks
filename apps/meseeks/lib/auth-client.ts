import { convexClient } from '@convex-dev/better-auth/client/plugins';
import { anonymousClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import { authBasePath } from 'lib/auth';

const authClient = createAuthClient({
	basePath: authBasePath,
	plugins: [convexClient(), anonymousClient()],
});

export const signIn = authClient.signIn;
export const getSession = authClient.getSession;
export const getConvexToken = authClient.convex.token;

export async function signOutAndReload() {
	//
	// Discard the previous user's in-memory queries and subscriptions.
	await authClient.signOut();
	window.location.reload();
}

import { useLocation, useRouter } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { signIn } from 'lib/auth-client';
import { z } from 'zod';
import { LoadingButton } from '@reactor/ui/loading-button';

const authErrorSearchSchema = z.object({
	error: z.string().optional(),
});

const privatePreview = import.meta.env.VERCEL_ENV === 'preview' && import.meta.env.VITE_PRIVATE_DASHBOARD === '1';
const allowAnonymousSignIn =
	import.meta.env.VERCEL_ENV === 'preview' ||
	import.meta.env.VERCEL_ENV === 'development' ||
	import.meta.env.VERCEL_ENV === '';

export function AccessDenied() {
	//
	const router = useRouter();
	const { pathname, hash, search } = useLocation();
	const [isSigningIn, setIsSigningIn] = useState(false);
	const [isSigningInAnonymously, setIsSigningInAnonymously] = useState(false);
	const [anonymousError, setAnonymousError] = useState(false);
	const authError = authErrorSearchSchema.parse(search).error;

	const callbackUrl = useMemo(() => {
		//
		// use the router's location builder so auth callbacks follow the same search serialization rules
		// as the rest of the app while stripping the one-off oauth error param.
		const callbackPath = router.buildLocation({
			to: pathname,
			hash,
			search: (prev) => ({ ...prev, error: undefined }),
		}).href;

		// better-auth wants a full callback url in the browser, but the router now returns href strings here.
		if (typeof window === 'undefined') return callbackPath;

		return new URL(callbackPath, window.location.origin).href;
		//
	}, [hash, pathname, router]);

	const errorMessage = useMemo(() => {
		//
		if (!authError) return;
		if (privatePreview) return 'Please try signing in anonymously again.';
		if (authError === 'unable_to_create_user') return 'We could not create your account. Try again.';

		return `Sign in failed: ${authError}`;
		//
	}, [authError]);

	const handleSignIn = async () => {
		//
		setIsSigningIn(true);

		await signIn
			.social({
				provider: 'google',
				callbackURL: callbackUrl,
			})
			.catch(() => {
				setIsSigningIn(false);
			});
	};

	const handleAnonymousSignIn = async () => {
		//
		setIsSigningInAnonymously(true);

		setAnonymousError(false);
		try {
			const result = await signIn.anonymous();
			if (result.error) throw result.error;
			window.location.assign(callbackUrl);
		} catch {
			setAnonymousError(true);
			setIsSigningInAnonymously(false);
		}
	};

	return (
		<div className="h-screen w-full flex flex-col items-center justify-center gap-4">
			{privatePreview && <h1 className="text-xl font-semibold">Private dashboard</h1>}
			<div className="flex flex-wrap items-center justify-center gap-3">
				{!privatePreview && (
					<LoadingButton onClick={handleSignIn} loading={isSigningIn} loadingText="Redirecting...">
						Continue with Google
					</LoadingButton>
				)}
				{anonymousError && (
					<p role="alert" className="text-sm text-destructive">
						Could not sign in. Try again.
					</p>
				)}
				{!anonymousError && errorMessage && <p className="text-sm text-destructive">{errorMessage}</p>}
			</div>
			{allowAnonymousSignIn && (
				<div>
					<LoadingButton
						variant="secondary"
						onClick={handleAnonymousSignIn}
						loading={isSigningInAnonymously}
						loadingText="Signing in..."
					>
						Continue anonymously
					</LoadingButton>
				</div>
			)}
			<footer className="absolute bottom-4 text-sm text-muted-foreground flex gap-4">
				<a
					href="/static/privacy-policy.md"
					className="hover:underline"
					target="_blank"
					rel="noopener noreferrer"
				>
					Privacy Policy
				</a>
				<span>•</span>
				<a
					href="https://github.com/igor9silva/meseeks"
					className="hover:underline"
					target="_blank"
					rel="noopener noreferrer"
				>
					GitHub
				</a>
			</footer>
		</div>
	);
}

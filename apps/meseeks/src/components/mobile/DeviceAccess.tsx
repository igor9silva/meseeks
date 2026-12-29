import { Button } from '@reactor/ui/button';
import { Card, CardDescription, CardTitle } from '@reactor/ui/card';
import { useMutation, useQuery } from 'convex/react';
import { api } from 'convex/_generated/api';
import { type ReactNode, useEffect, useState } from 'react';
import { signOutAndReload } from 'lib/auth-client';
import { Loading } from '~/components/Loading';

export function DeviceAccess({ children }: { children: ReactNode }) {
	const device = useQuery(api.mobile.pairing);
	const request = useMutation(api.mobile.requestPairing);
	const [failed, setFailed] = useState(false);
	const [expired, setExpired] = useState(false);
	const [copy, setCopy] = useState('Copy device ID');
	const fresh = device?.status === 'new';
	const expiresAt = device?.expiresAt;
	useEffect(() => {
		if (fresh) void request({}).catch(() => setFailed(true));
	}, [fresh, request]);
	useEffect(() => {
		setCopy('Copy device ID');
		setExpired(false);
		if (!expiresAt) return;
		const timer = window.setTimeout(() => setExpired(true), Math.max(0, expiresAt - Date.now()));
		return () => window.clearTimeout(timer);
	}, [expiresAt]);
	if (!device || (fresh && !failed)) return <Loading />;
	if (device.status === 'connected')
		return (
			<>
				{children}
				<details className="mx-auto max-w-2xl p-4 text-sm text-muted-foreground">
					<summary>This device</summary>
					<p className="pt-2">To revoke this device, send this ID to the Chief in Codex.</p>
					<code className="select-all break-all">{device.id}</code>
				</details>
			</>
		);
	async function copyId(id: string) {
		try {
			await navigator.clipboard.writeText(id);
			setCopy('Copied');
		} catch {
			setCopy('Select and copy the ID above');
		}
	}
	return (
		<Card className="mx-auto my-6 w-full max-w-md space-y-4 p-5">
			<CardTitle>Connect this device</CardTitle>
			{device.status === 'revoked' ? (
				<>
					<CardDescription>This device was disconnected. Sign out to start again.</CardDescription>
					<Button onClick={() => void signOutAndReload()}>Sign out</Button>
				</>
			) : expired || failed || !device.id ? (
				<>
					<p role="status">{failed ? 'Could not request access.' : 'This request expired.'}</p>
					<Button
						onClick={() =>
							void request({})
								.then(() => setFailed(false))
								.catch(() => setFailed(true))
						}
					>
						Get a new device ID
					</Button>
				</>
			) : (
				<>
					<CardDescription>
						Send this ID in your existing Chief of Staff chat in Codex within 10 minutes. Your private
						Dashboard will open here once connected.
					</CardDescription>
					<code className="block select-all break-all rounded-lg bg-muted p-3 text-base">{device.id}</code>
					<Button className="min-h-11 w-full" onClick={() => void copyId(device.id!)}>
						{copy}
					</Button>
					<p className="text-sm text-muted-foreground">
						On iPhone, use the ID shown in the Home Screen app if you installed it.
					</p>
				</>
			)}
		</Card>
	);
}

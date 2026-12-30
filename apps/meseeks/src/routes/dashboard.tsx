import { Badge } from '@reactor/ui/badge';
import { Button } from '@reactor/ui/button';
import { Card, CardDescription, CardTitle } from '@reactor/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@reactor/ui/tabs';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { api } from 'convex/_generated/api';
import { Bookmark } from 'lucide-react';
import { useState } from 'react';
import { Catalog, InfoCard } from '~/components/mobile/Cards';
import { SavedCard } from '~/components/mobile/SavedCard';
import { TaskReport } from '~/components/mobile/TaskReport';
import { Conversation } from '~/components/mobile/Conversation';
import { DeviceAccess } from '~/components/mobile/DeviceAccess';
import { Loading } from '~/components/Loading';

export const Route = createFileRoute('/dashboard')({
	component: () => {
		if (import.meta.env.VERCEL_ENV !== 'preview') return <p>Only available in Preview.</p>;
		return import.meta.env.VITE_PRIVATE_DASHBOARD === '1' ? (
			<DeviceAccess>
				<Dashboard />
			</DeviceAccess>
		) : (
			<Dashboard />
		);
	},
});

function Dashboard() {
	const data = useQuery(api.mobile.panel);
	const mark = useMutation(api.mobile.mark);
	const seed = useMutation(api.mobile.loadExamples);
	const [error, setError] = useState(false);
	const [busy, setBusy] = useState(false);
	async function run(fn: () => Promise<unknown>) {
		setBusy(true);
		setError(false);
		try {
			await fn();
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	}
	if (!data) return <Loading />;
	const { items, events, through } = data;
	const pending = items.filter((row) => row.decision === 'open').length;
	return (
		<Tabs
			defaultValue={data.simulation ? 'decisions' : 'messages'}
			className="w-full min-w-0 space-y-4 p-3 pb-8 sm:p-6 [overflow-wrap:anywhere]"
		>
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold">Dashboard</h1>
				<Badge variant="secondary">{data.simulation ? 'Simulation' : 'Private'}</Badge>
			</div>
			<TabsList aria-label="Dashboard" className="flex h-auto w-full">
				{!data.simulation && (
					<TabsTrigger className="min-h-10 flex-1 px-1" value="messages">
						Messages
					</TabsTrigger>
				)}
				<TabsTrigger className="min-h-10 flex-1 gap-1.5 px-1" value="decisions">
					Decisions <span className="text-xs tabular-nums">{pending}</span>
				</TabsTrigger>
				<TabsTrigger className="min-h-10 flex-1 gap-1.5 px-1" value="changes">
					Changes{' '}
					<span className="text-xs tabular-nums">
						{events.length}
						{data.truncated ? '+' : ''}
					</span>
				</TabsTrigger>
				{data.simulation && (
					<TabsTrigger className="min-h-10 flex-1 px-1" value="catalog">
						Catalog
					</TabsTrigger>
				)}
			</TabsList>
			{error && (
				<p role="alert" className="text-sm text-destructive">
					Could not save. Try again.
				</p>
			)}
			{/* Keep in-flight edits mounted when switching tabs. The PRO shell owns scrolling. */}
			{!data.simulation && (
				<TabsContent value="messages" forceMount className="data-[state=inactive]:hidden">
					<Conversation key={data.owner} />
				</TabsContent>
			)}
			<TabsContent value="decisions" forceMount className="space-y-4 data-[state=inactive]:hidden">
				{!items.length && (
					<Card className="space-y-3 p-5">
						<CardTitle>No requests yet</CardTitle>
						{data.simulation && (
							<>
								<CardDescription>
									Load two sample requests or publish one with the Preview account ID below.
								</CardDescription>
								<Button disabled={busy} onClick={() => run(() => seed({}))}>
									Load examples
								</Button>
							</>
						)}
					</Card>
				)}
				{!!items.length && !pending && <CardDescription>All decisions are up to date.</CardDescription>}
				{items.map((row) => (
					<SavedCard row={row} key={[row.privateSubject, row.owner, row.kind].join('.')} />
				))}
				{data.simulation && (
					<details className="space-y-2 text-sm text-muted-foreground">
						<summary className="cursor-pointer py-3">Chief of Staff connection</summary>
						<p>Preview account ID</p>
						<code className="select-all" data-owner={data.owner}>
							{data.owner}
						</code>
						<p>
							The Chief checks responses manually. Saving does not notify the chat or run external
							actions.
						</p>
					</details>
				)}
			</TabsContent>
			<TabsContent value="changes" className="space-y-5">
				<div className="flex items-center justify-between gap-2">
					<CardDescription>{through ? 'Since your last bookmark' : 'From the beginning'}</CardDescription>
					<Button
						variant="outline"
						className="h-11"
						disabled={!events.length || busy}
						onClick={() => run(() => mark({ id: events[0]._id }))}
					>
						<Bookmark />
						Mark as seen
					</Button>
				</div>
				{!events.length && <CardDescription>No new changes.</CardDescription>}
				{events.map((e) => (
					<section className="space-y-3" key={e._id}>
						<div className="flex items-baseline gap-3 text-sm">
							<time className="shrink-0 tabular-nums text-muted-foreground">
								{new Date(e._creationTime).toLocaleTimeString('en-GB', {
									hour: '2-digit',
									minute: '2-digit',
								})}
							</time>
							{!data.simulation && e.card === 'task-changes' ? (
								<TaskReport body={e.text} />
							) : (
								<p>{e.text}</p>
							)}
						</div>
						{data.simulation && e.card && <InfoCard kind={e.card} />}
					</section>
				))}
				{data.truncated && (
					<CardDescription>
						Showing the latest 50 changes. Marking them as seen includes earlier changes.
					</CardDescription>
				)}
			</TabsContent>
			{data.simulation && (
				<TabsContent value="catalog" className="space-y-4">
					<Catalog />
				</TabsContent>
			)}
		</Tabs>
	);
}

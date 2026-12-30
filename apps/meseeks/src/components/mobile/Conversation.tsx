import { Button } from '@reactor/ui/button';
import { Textarea } from '@reactor/ui/textarea';
import { useMutation, useQuery } from 'convex/react';
import { api } from 'convex/_generated/api';
import { useRef, useState } from 'react';
import { Loading } from '~/components/Loading';
import { TaskReport } from './TaskReport';

const receipts = { waiting: 'Queued', received: 'Received by Chief', done: 'Answered' };

export function Conversation() {
	const [pages, setPages] = useState<number[]>([]);
	const rows = useQuery(api.mobile.conversation, { before: pages.at(-1) });
	const send = useMutation(api.mobile.send);
	const [text, setText] = useState('');
	const [error, setError] = useState(false);
	const [sending, setSending] = useState(false);
	const retry = useRef<{ nonce: string; body: string } | null>(null);
	async function submit() {
		const body = text.trim();
		if (!body || sending) return;
		setSending(true);
		setError(false);
		try {
			if (retry.current?.body !== body) retry.current = { body, nonce: crypto.randomUUID() };
			await send(retry.current);
			retry.current = null;
			setText('');
			setPages([]);
		} catch {
			setError(true);
		} finally {
			setSending(false);
		}
	}
	return (
		<section className="mx-auto max-w-2xl space-y-4">
			<form
				className="space-y-2"
				onSubmit={(event) => {
					event.preventDefault();
					void submit();
				}}
			>
				<label className="font-medium" htmlFor="private-message">
					Message the Chief of Staff
				</label>
				<Textarea
					id="private-message"
					className="min-h-24 text-base"
					value={text}
					maxLength={4000}
					disabled={sending}
					onChange={(event) => setText(event.target.value)}
				/>
				<div className="flex items-center justify-between gap-4">
					<p className="text-sm text-muted-foreground">
						Messages sync across devices. The Chief checks in periodically.
					</p>
					<Button type="submit" className="h-11" disabled={sending || !text.trim()}>
						{sending ? 'Sending…' : error ? 'Retry' : 'Send'}
					</Button>
				</div>
				{error && (
					<p className="text-destructive" role="alert">
						Could not confirm delivery. Your message is still here.
					</p>
				)}
			</form>
			{pages.length > 0 && (
				<Button variant="outline" onClick={() => setPages(pages.slice(0, -1))}>
					Newer messages
				</Button>
			)}
			{!rows ? (
				<Loading />
			) : rows.length === 0 ? (
				<p className="text-sm text-muted-foreground">No messages here yet.</p>
			) : (
				<ol className="space-y-3" aria-label="Messages, newest first" aria-live="polite">
					{rows.map((row) => (
						<li
							key={row._id}
							className={
								row.sender === 'user' ? 'ml-5 rounded-xl bg-muted p-4' : 'mr-5 rounded-xl border p-4'
							}
						>
							<div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
								<strong>{row.sender === 'user' ? 'You' : 'Chief of Staff'}</strong>
								<time
									className="text-muted-foreground"
									dateTime={new Date(row._creationTime).toISOString()}
								>
									{new Date(row._creationTime).toLocaleString('en-GB', {
										day: 'numeric',
										month: 'short',
										hour: '2-digit',
										minute: '2-digit',
									})}
								</time>
							</div>
							{row.sender === 'chief' && row.nonce.startsWith('task-changes.') ? (
								<TaskReport body={row.body} />
							) : (
								<p className="whitespace-pre-wrap">{row.body}</p>
							)}
							{row.sender === 'user' && (
								<p className="mt-2 text-xs text-muted-foreground">{receipts[row.stage]}</p>
							)}
						</li>
					))}
				</ol>
			)}
			{rows?.length === 50 && (
				<Button variant="outline" onClick={() => setPages([...pages, rows[rows.length - 1]._creationTime])}>
					Older messages
				</Button>
			)}
		</section>
	);
}

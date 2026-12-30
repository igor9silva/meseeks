import { Button } from '@reactor/ui/button';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from 'convex/_generated/api';
import type { Answer, Review } from 'schemas/mobile';
import { ReviewCard } from './Cards';

type Command = Answer & { id: Review['_id']; expected: Review['decision'] };
type Queue = { sending?: Command; next?: Command };
function restore(key: string): Queue {
	try {
		return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
	} catch {
		return {};
	}
}

// Persist the in-flight write as well as the latest edit. A retry addresses the same
// immutable version, never whichever proposal is current on reconnect.
export function SavedCard({ row }: { row: Review }) {
	// Keep existing simulation drafts in place. A private login never replays them.
	const prefix = row.privateSubject ? 'pro.mobile.private.' + row.privateSubject + '.' : 'pro.mobile.';
	const scope = prefix + row.owner + '.' + row.kind;
	const key = row.requestKey ? scope + '.' + row.requestKey : scope;
	const respond = useMutation(api.mobile.respond);
	const [history, show] = useState(false);
	const rows = useQuery(api.mobile.history, history ? { kind: row.kind, requestKey: row.requestKey } : 'skip');
	const [initial] = useState(() => restore(key));
	const queue = useRef(initial);
	const busy = useRef(false);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const [draft, setDraft] = useState<Answer | undefined>(initial.next ?? initial.sending);
	const [error, setError] = useState('');
	const persist = useCallback(() => {
		try {
			if (queue.current.next || queue.current.sending) localStorage.setItem(key, JSON.stringify(queue.current));
			else localStorage.removeItem(key);
		} catch {
			setError('Local storage is unavailable. Keep this page open.');
		}
	}, [key]);
	const flush = useCallback(async () => {
		if (busy.current) return;
		busy.current = true;
		const q = queue.current;
		try {
			while (q.sending || q.next) {
				if (!q.sending) {
					q.sending = q.next;
					delete q.next;
				}
				const command = q.sending;
				if (!command) break;
				persist();
				const id = await respond(command);
				if (q.next) q.next = { ...q.next, id, expected: command.decision };
				delete q.sending;
				persist();
			}
			setDraft(undefined);
			setError('');
		} catch {
			setError('Could not save your response. Check the current version before retrying.');
		} finally {
			busy.current = false;
		}
	}, [respond, persist]);
	useEffect(() => {
		void flush();
		const hide = () => {
			if (document.hidden) void flush();
		};
		const retry = () => void flush();
		window.addEventListener('online', retry);
		window.addEventListener('pageshow', retry);
		document.addEventListener('visibilitychange', hide);
		return () => {
			clearTimeout(timer.current);
			window.removeEventListener('online', retry);
			window.removeEventListener('pageshow', retry);
			document.removeEventListener('visibilitychange', hide);
		};
	}, [flush]);
	function save(answer: Answer, immediate = false) {
		const { title, body, decision, comment } = answer;
		const q = queue.current;
		q.next = {
			id: q.next?.id ?? row._id,
			expected: q.next?.expected ?? row.decision,
			title,
			body,
			decision,
			comment,
		};
		setDraft(answer);
		persist();
		clearTimeout(timer.current);
		if (immediate) void flush();
		else timer.current = setTimeout(flush, 500);
	}
	return (
		<section>
			<ReviewCard
				key={row.privateSubject ? row._id : undefined}
				draftKey={row.privateSubject ? key + '.comment.' + row._id : undefined}
				kind={row.kind}
				data={row.privateSubject ? null : undefined}
				answer={draft ?? row}
				stage={row.stage}
				save={error || row.stage === 'done' || row.stage === 'running' ? undefined : save}
				header={
					<Button variant="ghost" size="sm" aria-expanded={history} onClick={() => show(!history)}>
						v{row.version} · History
					</Button>
				}
				status={
					error ? (
						<div role="alert" className="space-y-2 text-sm text-destructive">
							{error}
							<p>
								Current · {row.title} · {row.body}
							</p>
							<div className="flex flex-wrap gap-2">
								<Button variant="outline" onClick={() => void flush()}>
									Retry
								</Button>
								<Button
									variant="ghost"
									size="sm"
									disabled={busy.current}
									onClick={() => {
										queue.current = {};
										persist();
										setDraft(undefined);
										setError('');
									}}
								>
									Discard draft
								</Button>
							</div>
						</div>
					) : draft ? (
						<small role="status">Saving…</small>
					) : undefined
				}
			/>
			{history && (
				<div className="mt-3 space-y-3 border-l-2 pl-3">
					{rows?.length === 1 && <small>No previous versions.</small>}
					{rows
						?.filter((r) => r._id !== row._id)
						.map((r) => (
							<ReviewCard
								key={r._id}
								kind={r.kind}
								data={r.privateSubject ? null : undefined}
								answer={r}
								stage={r.stage}
								header={<small>Version {r.version}</small>}
							/>
						))}
				</div>
			)}
		</section>
	);
}

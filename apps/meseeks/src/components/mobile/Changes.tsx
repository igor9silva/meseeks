import { Button } from '@reactor/ui/button';
import { CardDescription } from '@reactor/ui/card';
import { useMutation, usePaginatedQuery } from 'convex/react';
import { api } from 'convex/_generated/api';
import type { Doc } from 'convex/_generated/dataModel';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { InfoCard } from './Cards';
import { ChangeList } from './ChangeList';
import { TaskReport } from './TaskReport';

const pageSize = 8;
type Change = Doc<'mobileEvents'>;

export function Changes({ through, simulation }: { through: number; simulation: boolean }) {
	const { results, status, loadMore } = usePaginatedQuery(api.mobile.changes, {}, { initialNumItems: pageSize });
	const mark = useMutation(api.mobile.mark);
	const [isSaving, setSaving] = useState(false);
	const nextPage = useRef<HTMLButtonElement>(null);

	useEffect(() => {
		const target = nextPage.current;
		if (!target || status !== 'CanLoadMore' || typeof IntersectionObserver === 'undefined') return;

		// the PRO shell scrolls inside the window. prefetch before its bottom edge.
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry?.isIntersecting || !target.isConnected) return;
				observer.disconnect();
				loadMore(pageSize);
			},
			{ root: target.closest('.overflow-auto'), rootMargin: '0px 0px 480px' },
		);
		observer.observe(target);
		return () => observer.disconnect();
	}, [loadMore, status]);

	async function handleMark(id: Change['_id'] | null) {
		setSaving(true);
		try {
			// capture the clicked entry even if a newer report arrives during the write.
			await mark({ id, expectedThrough: through });
		} catch {
			toast.error('Could not save your reading position. Check Last read and try again.');
		} finally {
			setSaving(false);
		}
	}

	if (status === 'LoadingFirstPage') return <CardDescription role="status">Loading changes…</CardDescription>;
	if (results.length === 0 && status === 'Exhausted') return <CardDescription>No changes yet.</CardDescription>;
	return (
		<div className="space-y-4">
			<ChangeList
				entries={results}
				through={through}
				isSaving={isSaving}
				onMark={handleMark}
				renderEntry={(entry) => <ChangeContent entry={entry} simulation={simulation} />}
			/>
			{status === 'LoadingMore' && <CardDescription role="status">Loading older changes…</CardDescription>}
			{status === 'CanLoadMore' && (
				<Button ref={nextPage} className="h-11 w-full" variant="outline" onClick={() => loadMore(pageSize)}>
					Load older changes
				</Button>
			)}
		</div>
	);
}

function ChangeContent({ entry, simulation }: { entry: Change; simulation: boolean }) {
	if (!simulation && entry.card === 'task-changes') return <TaskReport body={entry.text} />;
	return (
		<>
			<p className="whitespace-pre-wrap text-sm leading-relaxed">{entry.text}</p>
			{simulation && entry.card && <InfoCard kind={entry.card} />}
		</>
	);
}

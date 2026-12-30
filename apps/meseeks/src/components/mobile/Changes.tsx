import { Button } from '@reactor/ui/button';
import { CardDescription } from '@reactor/ui/card';
import { useMutation, usePaginatedQuery } from 'convex/react';
import { api } from 'convex/_generated/api';
import type { Doc } from 'convex/_generated/dataModel';
import { useState } from 'react';
import { InfoCard } from './Cards';
import { ChangeList } from './ChangeList';
import { TaskReport } from './TaskReport';

const pageSize = 15;
type Change = Doc<'mobileEvents'>;

export function Changes({ through, simulation }: { through: number; simulation: boolean }) {
	const { results, status, loadMore } = usePaginatedQuery(api.mobile.changes, {}, { initialNumItems: pageSize });
	const mark = useMutation(api.mobile.mark);
	const [isSaving, setSaving] = useState(false);
	const [hasError, setError] = useState(false);

	async function handleMark(id: Change['_id']) {
		setSaving(true);
		setError(false);
		try {
			// capture the clicked entry even if a newer report arrives during the write.
			await mark({ id });
		} catch {
			setError(true);
		} finally {
			setSaving(false);
		}
	}

	if (status === 'LoadingFirstPage') return <CardDescription role="status">Loading changes…</CardDescription>;
	if (results.length === 0 && status === 'Exhausted') return <CardDescription>No changes yet.</CardDescription>;
	return (
		<div className="space-y-4">
			{hasError && (
				<p role="alert" className="text-sm text-destructive">
					Could not save your reading position. Try again.
				</p>
			)}
			<ChangeList
				entries={results}
				through={through}
				isSaving={isSaving}
				onMark={handleMark}
				renderEntry={(entry) => <ChangeContent entry={entry} simulation={simulation} />}
			/>
			{status !== 'Exhausted' && (
				<Button
					className="h-11 w-full"
					variant="outline"
					disabled={status !== 'CanLoadMore'}
					onClick={() => loadMore(pageSize)}
				>
					{status === 'LoadingMore' ? 'Loading…' : 'Load older changes'}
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

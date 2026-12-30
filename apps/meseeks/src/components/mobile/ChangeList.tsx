import { Button } from '@reactor/ui/button';
import { Bookmark, BookmarkMinus } from 'lucide-react';
import type { ReactNode } from 'react';

const date = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
});

type Entry = { _id: string; _creationTime: number };

export function ChangeList<T extends Entry>({
	entries,
	through,
	isSaving,
	onMark,
	renderEntry,
}: {
	entries: T[];
	through: number;
	isSaving: boolean;
	onMark: (id: T['_id'] | null) => void;
	renderEntry: (entry: T) => ReactNode;
}) {
	// newest first. the first read entry stays immediately below the line, even at the top.
	const boundary = entries.findIndex((entry) => entry._creationTime <= through);
	return (
		<ol aria-label="Changes, newest first" className="space-y-4">
			{entries.map((entry, index) => {
				const isNew = entry._creationTime > through;
				const isCurrent = index === boundary;
				const timestamp = date.format(entry._creationTime);
				const action = isCurrent ? 'Clear marker' : 'Set last read';
				const hint = isCurrent ? 'Mark all changes unread' : 'Mark this change and older ones read';
				return (
					<li key={entry._id} className="space-y-4">
						{isCurrent && (
							<div
								role="separator"
								aria-label="Last read"
								className="flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-300"
							>
								<span className="h-px flex-1 bg-current" />
								<Bookmark aria-hidden="true" className="size-3.5 fill-current" />
								Last read
								<span className="h-px flex-1 bg-current" />
							</div>
						)}
						<div className="space-y-3 rounded-2xl border bg-card p-3 text-card-foreground sm:p-4">
							<div className="flex items-center justify-between gap-2">
								<time
									dateTime={new Date(entry._creationTime).toISOString()}
									className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground"
								>
									{isNew && (
										<span className="size-2 shrink-0 rounded-full bg-teal-600 dark:bg-teal-400">
											<span className="sr-only">Unread</span>
										</span>
									)}
									{timestamp}
								</time>
								<Button
									size="sm"
									variant="ghost"
									className="min-h-11 shrink-0 text-muted-foreground"
									disabled={isSaving}
									aria-label={action + ', ' + timestamp + '. ' + hint}
									title={hint}
									onClick={() => onMark(isCurrent ? null : entry._id)}
								>
									{isCurrent ? <BookmarkMinus aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
									{action}
								</Button>
							</div>
							{renderEntry(entry)}
						</div>
					</li>
				);
			})}
		</ol>
	);
}

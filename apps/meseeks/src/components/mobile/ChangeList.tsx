import { Button } from '@reactor/ui/button';
import { Bookmark } from 'lucide-react';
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
	onMark: (id: T['_id']) => void;
	renderEntry: (entry: T) => ReactNode;
}) {
	// newest first. the first read entry stays immediately below the line, even at the top.
	const boundary = entries.findIndex((entry) => entry._creationTime <= through);
	return (
		<ol aria-label="Changes, newest first" className="space-y-4">
			{entries.map((entry, index) => {
				const isNew = entry._creationTime > through;
				const timestamp = date.format(entry._creationTime);
				return (
					<li key={entry._id} className="space-y-4">
						{index === boundary && (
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
							<div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
								<time
									dateTime={new Date(entry._creationTime).toISOString()}
									className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground"
								>
									{isNew && (
										<span className="size-2 rounded-full bg-teal-600 dark:bg-teal-400">
											<span className="sr-only">Unread</span>
										</span>
									)}
									{timestamp}
								</time>
								{isNew && (
									<Button
										size="sm"
										variant="outline"
										className="min-h-10"
										disabled={isSaving}
										aria-label={index === 0 ? 'Mark as seen' : 'Read through here, ' + timestamp}
										title="Mark this change and older ones as seen"
										onClick={() => onMark(entry._id)}
									>
										<Bookmark aria-hidden="true" />
										{index === 0 ? 'Mark as seen' : 'Read through here'}
									</Button>
								)}
							</div>
							{renderEntry(entry)}
						</div>
					</li>
				);
			})}
		</ol>
	);
}

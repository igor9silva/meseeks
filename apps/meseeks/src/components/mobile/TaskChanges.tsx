import { Card, CardContent, CardTitle, CardDescription } from '@reactor/ui/card';
import { Separator } from '@reactor/ui/separator';
import { cn } from '@reactor/ui/lib/utils';

const priorityStyles = {
	High: 'border-destructive',
	Medium: 'border-primary',
	Low: 'border-muted-foreground',
	None: 'border-border',
};

export function TaskChanges({ data, old }: { data: Record<string, string>; old: boolean }) {
	const { priority, list, title, date, added, following } = data;
	return (
		<Card data-kind="task-changes">
			<CardContent className="space-y-4 p-4">
				<div
					className={cn('space-y-1 border-l-2 pl-3', priorityStyles[priority as keyof typeof priorityStyles])}
				>
					<CardDescription>
						<span className="font-medium text-foreground">
							{priority === 'None' ? 'No priority' : priority + ' priority'}
						</span>{' '}
						· {list}
					</CardDescription>
					<CardTitle className="leading-snug">{title}</CardTitle>
					<p className="text-sm">
						Due <del className="text-muted-foreground">Apr 6</del> → <strong>{date}</strong>
					</p>
				</div>
				{added && (
					<div className="space-y-1 border-l-2 border-primary pl-3">
						<CardDescription>New task · {list}</CardDescription>
						<CardTitle className="leading-snug">{added}</CardTitle>
					</div>
				)}
				{following && (
					<>
						{!old && <Separator />}
						<div className="space-y-1">
							{!old && <h4 className="mb-2 text-sm font-medium text-muted-foreground">Following</h4>}
							<CardTitle className="leading-snug">{following}</CardTitle>
							<CardDescription>{old ? 'Following' : 'Waiting for the print shop'}</CardDescription>
						</div>
					</>
				)}
			</CardContent>
		</Card>
	);
}

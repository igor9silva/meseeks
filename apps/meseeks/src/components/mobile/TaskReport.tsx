import { cn } from '@reactor/ui/lib/utils';

const priorities = {
	'🔴': ['bg-red-500', 'Alta'],
	'🟡': ['bg-yellow-400', 'Média'],
	'🔵': ['bg-blue-500', 'Baixa'],
	'⚪': ['bg-zinc-400', 'Sem prioridade'],
};

// Keep the report readable in older clients. Accept literal TickTick links
// only. An unfamiliar format falls back to the full plain-text report.
export function readReport(body: string) {
	const [title, ...lines] = body.split('\n');
	if (!title?.startsWith('TickTick · ') || lines.length === 0) return;
	const groups: {
		name: string;
		tasks: { label: string; color: string; title: string; url: string; meta: string; detail: string }[];
	}[] = [];
	for (const line of lines) {
		if (line.startsWith('## ')) {
			groups.push({ name: line.slice(3), tasks: [] });
			continue;
		}
		const group = groups.at(-1);
		const match =
			/^(🔴|🟡|🔵|⚪) \[(.+)\]\((https:\/\/ticktick\.com\/webapp\/#p\/[a-z0-9]+\/tasks\/[a-z0-9]+)\) · (.+?) — (.+)$/u.exec(
				line,
			);
		if (!group || !match) return;
		const [, dot, task, url, meta, detail] = match;
		const [color, label] = priorities[dot as keyof typeof priorities];
		group.tasks.push({ color, label, title: task, url, meta, detail });
	}
	if (!groups.length || groups.some((g) => !g.name || !g.tasks.length)) return;
	return { title, groups };
}

export function TaskReport({ body }: { body: string }) {
	const report = readReport(body);
	if (!report) return <p className="whitespace-pre-wrap">{body}</p>;
	return (
		<article data-kind="task-changes" className="@container min-w-0 flex-1 space-y-4">
			<h3 className="font-semibold">{report.title}</h3>
			{report.groups.map((group) => (
				<section key={group.name}>
					<h4 className="rounded-md bg-muted px-3 py-2 text-sm font-semibold">{group.name}</h4>
					<dl className="divide-y">
						{group.tasks.map((task) => (
							<div key={task.url} className="grid gap-1 py-3 @md:grid-cols-2 @md:gap-4">
								<dt className="relative pl-4">
									<span
										role="img"
										aria-label={task.label}
										className={cn('absolute top-2 left-0 size-2.5 rounded-full', task.color)}
									/>
									<a
										className="font-medium underline underline-offset-4"
										href={task.url}
										target="_blank"
										rel="noreferrer"
									>
										{task.title}
									</a>
									<span className="block text-xs text-muted-foreground">{task.meta}</span>
								</dt>
								<dd className="pl-4 text-sm leading-relaxed @md:pl-0">{task.detail}</dd>
							</div>
						))}
					</dl>
				</section>
			))}
		</article>
	);
}

import { Badge } from '@reactor/ui/badge';
import { Button } from '@reactor/ui/button';
import { Card, CardTitle, CardDescription } from '@reactor/ui/card';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from '@reactor/ui/dialog';
import { Select, SelectTrigger, SelectItem, SelectContent, SelectValue } from '@reactor/ui/select';
import { Separator } from '@reactor/ui/separator';
import { Textarea } from '@reactor/ui/textarea';
import { Toggle } from '@reactor/ui/toggle';
import { cn } from '@reactor/ui/lib/utils';
import { ArrowUpRight, CalendarDays, Check, ListChecks, Mail, MessageSquare, Pencil } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { examples, type Answer, type Kind, type Review } from 'schemas/mobile';

type Display = Kind | 'task-changes' | 'calendar';
const props = {
	'thread-proposal': { ...examples['thread-proposal'], model: 'Astra High' },
	'email-review': {
		...examples['email-review'],
		sender: 'Leah Cole · Horizon Press',
		excerpt: 'The color proof is ready. Could you check the cover by Friday?',
		article: 'How to review a color proof',
	},
	'task-changes': {
		title: 'Check the cover colors',
		date: 'Apr 8',
		added: 'Choose photos for the back cover',
		following: 'Get a quote for binding',
	},
	'calendar': { title: 'Choose paper stock', start: '11:30', place: 'Print shop' },
};
const fields: Record<string, string> = {
	title: 'Title',
	body: 'Text',
	model: 'Model and effort',
	sender: 'Sender',
	excerpt: 'Original excerpt',
	article: 'Article',
	date: 'Due date',
	added: 'New task',
	following: 'Following',
	start: 'Time',
	place: 'Location',
};
const versions = {
	'thread-proposal': ['1.0', '2.0'],
	'email-review': ['1.0', '1.1'],
	'task-changes': ['1.0', '1.1'],
	'calendar': ['0.9', '1.0'],
};
const stages = {
	waiting: 'Awaiting receipt',
	received: 'Received by the Chief of Staff',
	running: 'In progress',
	failed: 'Simulated failure',
	done: 'Simulation complete',
};
function Field({
	label,
	value,
	onChange,
	field,
}: {
	label: string;
	value: string;
	onChange: (s: string) => void;
	field: string;
}) {
	const ref = useRef<HTMLTextAreaElement>(null);
	useLayoutEffect(() => {
		const input = ref.current!;
		const fit = () => {
			if (!input.clientWidth) return;
			input.style.height = 'auto';
			input.style.height = input.scrollHeight + 2 + 'px';
		};
		fit();
		let width = input.clientWidth;
		const resize = new ResizeObserver(() => {
			if (input.clientWidth !== width) {
				width = input.clientWidth;
				fit();
			}
		});
		resize.observe(input);
		return () => resize.disconnect();
	}, [value]);
	return (
		<Textarea
			ref={ref}
			data-field={field}
			rows={1}
			placeholder={label}
			aria-label={label}
			className={cn(
				'resize-none overflow-hidden',
				(field === 'title' || field === 'prompt') && 'min-h-0 rounded-none border-none p-0 shadow-none',
				field === 'title' && 'text-lg font-semibold leading-snug tracking-tight md:text-lg',
				field === 'prompt' && 'leading-relaxed',
			)}
			maxLength={field === 'title' ? 180 : field === 'comment' ? 2000 : 4000}
			value={value}
			onChange={(e) => onChange(e.target.value)}
		/>
	);
}
const heading = 'flex items-center gap-2 text-sm font-medium text-muted-foreground [&_svg]:size-4';
export function InfoCard({
	kind,
	data = props[kind],
	old = false,
}: {
	kind: 'task-changes' | 'calendar';
	data?: Record<string, string>;
	old?: boolean;
}) {
	return (
		<Card className="space-y-4 p-4" data-kind={kind}>
			{kind === 'calendar' ? (
				<>
					<div className={heading}>
						<CalendarDays />
						Calendar
					</div>
					<CardTitle>Tuesday, April 6</CardTitle>
					{[
						[data.start, data.title, data.place],
						['14:00', 'Catalog review', 'Studio'],
						['16:00', 'Photo shoot', 'Studio'],
					].map(([time, title, place], i) => (
						<div className="flex items-baseline gap-4" key={i}>
							<time className="w-12 shrink-0 text-sm tabular-nums text-muted-foreground">{time}</time>
							<div className="min-w-0 border-l-2 border-primary pl-3">
								<p className="font-medium">{title}</p>
								{!old && <CardDescription>{place}</CardDescription>}
							</div>
						</div>
					))}
				</>
			) : (
				<>
					<div className={heading}>
						<ListChecks />
						Tasks
					</div>
					<div>
						<CardTitle className="leading-snug">{data.title}</CardTitle>
						<CardDescription>
							High priority · Due <del>Apr 6</del> → {data.date}
						</CardDescription>
					</div>
					<div>
						<CardTitle className="leading-snug">{data.added}</CardTitle>
						<CardDescription>New task · Catalog</CardDescription>
					</div>
					{data.following && (
						<>
							{!old && (
								<>
									<Separator />
									<h4 className="text-sm font-medium text-muted-foreground">Following</h4>
								</>
							)}
							<div>
								<CardTitle className="leading-snug">{data.following}</CardTitle>
								<CardDescription>{old ? 'Following' : 'Waiting for the print shop'}</CardDescription>
							</div>
						</>
					)}
				</>
			)}
		</Card>
	);
}
type CardProps = {
	kind: Kind;
	answer: Answer;
	data?: Record<string, string>;
	old?: boolean;
	save?: (next: Answer, immediate?: boolean) => void;
	stage?: Review['stage'];
	header?: ReactNode;
	status?: ReactNode;
};
export function ReviewCard({
	kind,
	answer,
	data = props[kind],
	old,
	save,
	stage = 'waiting',
	header,
	status,
}: CardProps) {
	const [writing, setWriting] = useState(false);
	const { title, body, comment, decision } = answer;
	const thread = kind === 'thread-proposal';
	function edit(patch: Partial<Answer>, now = false) {
		save?.({ ...answer, decision: 'open', comment: '', ...patch }, now);
	}
	return (
		<Card role="article" data-kind={kind} className="min-w-0 space-y-3 p-4">
			<div className="flex flex-wrap items-center justify-between gap-1">
				<span className={heading}>
					{thread ? (
						<>
							<MessageSquare />
							New conversation
						</>
					) : (
						<>
							<Mail />
							Email
						</>
					)}
				</span>
				{header}
			</div>
			{thread ? (
				<>
					{save ? (
						<div className="flex items-start gap-2">
							<Field label="Title" field="title" value={title} onChange={(title) => edit({ title })} />
							<Pencil aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
						</div>
					) : (
						<CardTitle className="leading-snug">{title}</CardTitle>
					)}
					<CardDescription className="flex flex-wrap items-center gap-2">
						Studio · {old ? data.model : <Badge variant="secondary">{data.model}</Badge>} · New worktree
					</CardDescription>
					{save ? (
						<Field label="Prompt" field="prompt" value={body} onChange={(body) => edit({ body })} />
					) : (
						<p className="whitespace-pre-wrap">{body}</p>
					)}
				</>
			) : (
				<>
					<div className="space-y-1">
						<CardDescription>{data.sender}</CardDescription>
						<CardTitle className="text-lg leading-snug">{title}</CardTitle>
					</div>
					<blockquote className="text-sm text-muted-foreground">“{data.excerpt}”</blockquote>
					{!old && data.article && (
						<Dialog>
							<DialogTrigger asChild>
								<Button variant="link" className="h-auto max-w-full whitespace-normal px-0 text-left">
									{data.article}
									<ArrowUpRight />
								</Button>
							</DialogTrigger>
							<DialogContent>
								<DialogTitle>{data.article}</DialogTitle>
								<DialogDescription>
									Compare the proof and the reference under the same light. Check the cover colors,
									shadows and title contrast.
								</DialogDescription>
							</DialogContent>
						</Dialog>
					)}
					{decision !== 'comment' && <p className="whitespace-pre-wrap border-l-2 pl-3">{body}</p>}
				</>
			)}
			{(decision === 'comment' || writing) &&
				(save ? (
					<Field
						field="comment"
						label="Comment"
						value={comment}
						onChange={(comment) => edit({ comment, decision: comment.trim() ? 'comment' : 'open' })}
					/>
				) : (
					<p className="whitespace-pre-wrap">{comment}</p>
				))}
			{save && decision === 'open' && (
				<div className="flex gap-2">
					{!comment.trim() && (
						<Button
							className="h-11"
							disabled={!title.trim() || !body.trim()}
							onClick={() => {
								setWriting(false);
								edit({ decision: 'ok' }, true);
							}}
						>
							<Check />
							OK
						</Button>
					)}
					<Button variant="outline" className="h-11" onClick={() => setWriting(!writing)}>
						{writing ? 'Cancel' : 'Comment'}
					</Button>
				</div>
			)}
			{status ??
				(decision !== 'open' && (
					<div className="flex items-center justify-between gap-2">
						<CardDescription role="status" className={stage === 'failed' ? 'text-destructive' : undefined}>
							{decision === 'ok' ? '✓ OK' : 'Comment'} · {stages[stage]}
						</CardDescription>
						{save && (
							<Button
								variant="ghost"
								onClick={() => {
									setWriting(false);
									edit({}, true);
								}}
							>
								Revise
							</Button>
						)}
					</div>
				))}
		</Card>
	);
}

export function Catalog() {
	const [kind, select] = useState<Display>('thread-proposal');
	const [edits, setEdits] = useState<Partial<Record<Display, Record<string, string>>>>({});
	const data: Record<string, string> = { ...props[kind], ...edits[kind] };
	const [field, setField] = useState('title');
	const [compare, toggle] = useState(false);
	const [feedback, setFeedback] = useState<Answer>();
	function patch(changes: Record<string, string>) {
		setEdits({ ...edits, [kind]: { ...edits[kind], ...changes } });
		setFeedback(undefined);
	}
	return (
		<>
			<div className="flex flex-wrap items-center gap-2">
				<Select
					value={kind}
					onValueChange={(value) => {
						select(value as Display);
						setField('title');
						setFeedback(undefined);
					}}
				>
					<SelectTrigger aria-label="Component" className="h-11 w-auto flex-1 gap-2">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{Object.keys(props).map((k) => (
							<SelectItem key={k} value={k}>
								{k}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Toggle variant="outline" className="h-11 px-4" pressed={compare} onPressedChange={toggle}>
					Compare
				</Toggle>
			</div>
			<Card className="space-y-3 p-4">
				<div className="flex flex-wrap items-center gap-2">
					<Select value={field} onValueChange={setField}>
						<SelectTrigger aria-label="Property" className="h-11 w-auto flex-1 gap-2">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{Object.keys(data).map((key) => (
								<SelectItem key={key} value={key}>
									{fields[key]}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Button
						variant="ghost"
						onClick={() => {
							setEdits({ ...edits, [kind]: {} });
							setFeedback(undefined);
						}}
					>
						Reset
					</Button>
				</div>
				<Field
					label="Value"
					field="value"
					value={data[field]}
					onChange={(value) => patch({ [field]: value })}
				/>
			</Card>
			<div id="previews" className={cn('grid grid-cols-1 gap-4', compare && 'md:grid-cols-2')}>
				{(compare ? [false, true] : [false]).map((old) => (
					<section className="min-w-0 space-y-2" key={kind + String(old) + String(compare)}>
						<CardDescription>
							{old ? 'Previous' : 'Current'} · v{versions[kind][old ? 0 : 1]}
						</CardDescription>
						{kind === 'calendar' || kind === 'task-changes' ? (
							<InfoCard kind={kind} data={data} old={old} />
						) : (
							<ReviewCard
								kind={kind}
								data={data}
								old={old}
								answer={
									(!compare && feedback) || {
										title: data.title,
										body: data.body,
										comment: '',
										decision: 'open',
									}
								}
								save={
									compare
										? undefined
										: (answer) => {
												patch({ title: answer.title, body: answer.body });
												setFeedback(answer);
											}
								}
								status={
									feedback && feedback.decision !== 'open' && !compare ? (
										<CardDescription>
											Local example ·{' '}
											<Button variant="ghost" onClick={() => setFeedback(undefined)}>
												Undo
											</Button>
										</CardDescription>
									) : undefined
								}
							/>
						)}
					</section>
				))}
			</div>
			<CardDescription>Catalog edits stay here. The Chief only receives dashboard decisions.</CardDescription>
		</>
	);
}

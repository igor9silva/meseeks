import { SampleCalendar, sampleDay } from './Calendar';
import { TaskChanges } from './TaskChanges';
import { ActionContent, readEmail, ReviewContent, Suggestion } from './ReviewContent';
import { Button } from '@reactor/ui/button';
import { Card, CardTitle, CardDescription, CardHeader, CardContent, CardFooter } from '@reactor/ui/card';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from '@reactor/ui/dialog';
import { Select, SelectTrigger, SelectItem, SelectContent, SelectValue } from '@reactor/ui/select';
import { Label } from '@reactor/ui/label';
import { Input } from '@reactor/ui/input';
import { Textarea } from '@reactor/ui/textarea';
import { Toggle } from '@reactor/ui/toggle';
import { cn } from '@reactor/ui/lib/utils';
import { BookOpen, Check, Pencil } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { examples, type Answer, type Kind, type Review } from 'schemas/mobile';

type Display = keyof typeof props;
const props = {
	'thread-proposal': {
		...examples['thread-proposal'],
		model: 'Astra High',
		project: 'Studio',
		setup: 'New worktree · App speed · Ask for approval',
	},
	'email-review': {
		...examples['email-review'],
		sender: 'Horizon Press · proofs@horizon.example',
		excerpt: 'The color proof is ready. Could you check the cover by Friday?',
		article: 'How to review a color proof',
	},
	'task-changes': {
		title: 'Check the cover colors',
		priority: 'High',
		list: 'Catalog',
		date: 'Apr 8',
		added: 'Choose photos for the back cover',
		following: 'Get a quote for binding',
	},
	'calendar': {
		title: 'Choose paper stock',
		start: '11:30',
		place: 'Print shop',
		zone: 'Lisbon',
		schedule: 'Three events',
	},
};
const fields: Record<string, string> = {
	title: 'Title',
	body: 'Text',
	model: 'Model and effort',
	project: 'Project',
	setup: 'Workspace and approvals',
	list: 'List',
	priority: 'Priority',
	zone: 'Time zone',
	schedule: 'Today',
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
	'email-review': ['1.1', '1.7'],
	'task-changes': ['1.0', '1.1'],
	'calendar': ['1.0', '2.0'],
};
const spamAction = 'Descadastrar desta lista e mover para Spam';
const decisionLabels = { ok: '✓ OK', comment: 'Comment', spam: 'SPAM' };
const privateStages = {
	waiting: 'Saved · awaiting pickup',
	received: 'Received by the Chief of Staff',
	running: 'In progress',
	failed: 'Action failed · response saved',
	done: 'Completed',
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
export function InfoCard({
	kind,
	data = props[kind],
	old = false,
}: {
	kind: 'task-changes' | 'calendar';
	data?: Record<string, string>;
	old?: boolean;
}) {
	if (kind === 'task-changes') return <TaskChanges data={data} old={old} />;
	if (!old) return <SampleCalendar {...data} />;
	// Retain the single-day layout only for explicit comparison in the catalog.
	return (
		<Card data-kind="calendar">
			<CardHeader className="p-4">
				<CardTitle>Tuesday, April 6</CardTitle>
			</CardHeader>
			<CardContent className="space-y-4 p-4 pt-0">
				{data.schedule === 'Free day' && <CardDescription>No events today</CardDescription>}
				{sampleDay(data).map(({ time, title, detail: place }, i) => (
					<div className="flex items-baseline gap-4" key={i}>
						<time className="w-12 shrink-0 text-sm tabular-nums text-muted-foreground">{time}</time>
						<div className="min-w-0 border-l-2 border-primary pl-3">
							<p className="font-medium">{title}</p>
							<CardDescription>{place}</CardDescription>
						</div>
					</div>
				))}
			</CardContent>
		</Card>
	);
}
type CardProps = {
	kind: Kind;
	draftKey?: string;
	answer: Answer;
	data?: Record<string, string> | null;
	old?: boolean;
	save?: (next: Answer, immediate?: boolean) => void;
	stage?: Review['stage'];
	header?: ReactNode;
	status?: ReactNode;
};
function readComment(key?: string) {
	if (!key) return '';
	try {
		return localStorage.getItem(key) ?? '';
	} catch {
		return '';
	}
}
export function ReviewCard({
	kind,
	draftKey,
	answer,
	data = kind === 'action' ? null : props[kind],
	old,
	save,
	stage = 'waiting',
	header,
	status,
}: CardProps) {
	const [draftComment, setDraftComment] = useState(() => readComment(draftKey));
	const [writing, setWriting] = useState(Boolean(draftComment));
	const [localError, setLocalError] = useState(false);
	function writeComment(value: string) {
		setDraftComment(value);
		if (!draftKey) return;
		try {
			if (value) localStorage.setItem(draftKey, value);
			else localStorage.removeItem(draftKey);
			setLocalError(false);
		} catch {
			setLocalError(true);
		}
	}
	const isPrivate = data === null;
	const { title, body, comment, decision } = answer;
	const thread = kind === 'thread-proposal';
	const mail = isPrivate && kind === 'email-review' ? readEmail(body) : undefined;
	const label = kind === 'action' ? 'Decision' : (mail?.sender ?? data?.sender ?? 'Email');
	const handledInChat = decision === 'open' && stage === 'done';
	function edit(patch: Partial<Answer>, now = false) {
		save?.({ ...answer, decision: 'open', comment: '', ...patch }, now);
	}
	return (
		<Card role="article" data-kind={kind} className="w-full min-w-0">
			<CardHeader className="space-y-1 p-4 pb-2">
				<div className="flex items-center justify-between gap-2">
					{thread && data && !old ? (
						<CardTitle className="leading-snug">
							{data.model} · {data.project}
						</CardTitle>
					) : (
						<CardDescription className="min-w-0">{thread ? 'New conversation' : label}</CardDescription>
					)}
					{header}
				</div>
				{thread && data && (
					<CardDescription>
						{old ? data.project + ' · ' + data.model + ' · New worktree' : data.setup}
					</CardDescription>
				)}
				{!thread && <CardTitle className="text-lg leading-snug">{title}</CardTitle>}
				{mail && (
					<div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
						<span className="text-muted-foreground">{mail.account}</span>
						<a
							className="py-2 font-medium underline underline-offset-4"
							href={mail.url}
							rel="noreferrer"
							target="_blank"
						>
							Abrir no Gmail
						</a>
					</div>
				)}
			</CardHeader>
			<CardContent className="space-y-2 p-4 pt-0">
				{thread ? (
					<>
						{save ? (
							<Label className="flex cursor-text items-start gap-2">
								<Field
									label="Title"
									field="title"
									value={title}
									onChange={(title) => edit({ title })}
								/>
								<Pencil aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
							</Label>
						) : (
							<CardTitle className="text-lg leading-snug">{title}</CardTitle>
						)}
						{save ? (
							<Field label="Prompt" field="prompt" value={body} onChange={(body) => edit({ body })} />
						) : (
							<p className="whitespace-pre-wrap">{body}</p>
						)}
						{isPrivate && <Suggestion text="O OK aprova abrir a conversa com o título e o texto acima." />}
					</>
				) : (
					<>
						{mail && <ReviewContent {...mail} />}
						{kind === 'action' && <ActionContent body={body} />}
						{!mail && data?.excerpt && <ReviewContent excerpt={data.excerpt} proposal={body} />}
						{!mail && !data?.excerpt && kind === 'email-review' && (
							<p className="whitespace-pre-wrap leading-relaxed">{body}</p>
						)}
						{!old && data?.article && (
							<Dialog>
								<DialogTrigger asChild>
									<Button
										variant="link"
										className="h-auto max-w-full whitespace-normal px-0 text-left"
									>
										<BookOpen />
										{data.article}
									</Button>
								</DialogTrigger>
								<DialogContent>
									<DialogTitle>{data.article}</DialogTitle>
									<DialogDescription>
										Compare the proof and the reference under the same light. Check the cover
										colors, shadows and title contrast.
									</DialogDescription>
								</DialogContent>
							</Dialog>
						)}
					</>
				)}
				{decision === 'spam' && <p className="text-sm font-semibold">SPAM · {spamAction}</p>}
				{isPrivate && writing && decision === 'open' && !handledInChat && (
					<>
						<Textarea
							aria-label="Comment"
							maxLength={2000}
							value={draftComment}
							onChange={(e) => writeComment(e.target.value)}
						/>
						{localError && <p role="alert">Cannot keep this draft on this device. Keep this page open.</p>}
						{draftKey && !localError && draftComment && (
							<CardDescription>Draft on this device · not sent</CardDescription>
						)}
					</>
				)}
				{isPrivate && decision === 'comment' && (
					<p className="whitespace-pre-wrap border-l-2 pl-3">{comment}</p>
				)}
				{!isPrivate &&
					(decision === 'comment' || writing) &&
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
			</CardContent>
			{(save || status || decision !== 'open' || handledInChat) && (
				<CardFooter className="flex-wrap gap-2 border-t p-4">
					{handledInChat && <CardDescription role="status">Resolvido no chat</CardDescription>}
					{save && decision === 'open' && !handledInChat && (
						<div className="flex flex-wrap gap-2">
							{isPrivate && writing ? (
								<Button
									className="h-11"
									disabled={!draftComment.trim()}
									onClick={() => {
										edit({ decision: 'comment', comment: draftComment.trim() }, true);
										setWriting(false);
										writeComment('');
									}}
								>
									Send comment
								</Button>
							) : (
								!comment.trim() && (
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
								)
							)}
							<Button
								variant="outline"
								className="h-11"
								onClick={() => {
									setWriting(!writing);
									writeComment('');
								}}
							>
								{writing ? 'Cancel' : mail ? 'Comentar' : 'Comment'}
							</Button>
							{kind === 'email-review' && !old && !writing && !comment.trim() && (
								<Button
									variant="outline"
									className="h-11"
									title={spamAction}
									aria-label={'SPAM · ' + spamAction}
									onClick={() => edit({ decision: 'spam' }, true)}
								>
									SPAM
								</Button>
							)}
						</div>
					)}
					{status ??
						(decision !== 'open' && (
							<div className="flex w-full items-center justify-between gap-2">
								<CardDescription
									role="status"
									className={stage === 'failed' ? 'text-destructive' : undefined}
								>
									{decisionLabels[decision]} · {isPrivate ? privateStages[stage] : stages[stage]}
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
				</CardFooter>
			)}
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
			<div className="grid gap-2 lg:grid-cols-[1fr_1fr_1.5fr]">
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
				{field === 'priority' || field === 'schedule' ? (
					<Select value={data[field]} onValueChange={(value) => patch({ [field]: value })}>
						<SelectTrigger aria-label="Value" className="h-11">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{(field === 'priority'
								? ['High', 'Medium', 'Low', 'None']
								: ['Three events', 'One event', 'Free day']
							).map((p) => (
								<SelectItem key={p} value={p}>
									{p}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				) : field !== 'body' && field !== 'excerpt' ? (
					<Input
						type={field === 'start' ? 'time' : 'text'}
						className="h-11"
						aria-label="Value"
						value={data[field]}
						onChange={(e) => patch({ [field]: e.target.value })}
					/>
				) : (
					<Field
						label="Value"
						field="value"
						value={data[field]}
						onChange={(value) => patch({ [field]: value })}
					/>
				)}
			</div>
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
			<CardDescription>Local examples only. Changes here stay out of the Chief’s inbox.</CardDescription>
		</>
	);
}

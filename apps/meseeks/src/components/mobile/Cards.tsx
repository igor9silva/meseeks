import { CalendarDays, Check, ListChecks, Mail, MessageSquare, Pencil } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { examples, type Answer, type Kind, type Review } from 'schemas/mobile';

type Display = Kind | 'task-changes' | 'calendar';
const props = {
	'thread-proposal': { ...examples['thread-proposal'], model: 'Astra High' },
	'email-review': {
		...examples['email-review'],
		sender: 'Lia Costa · Gráfica Horizonte',
		excerpt: 'A prova de cor ficou pronta. Vocês conseguem conferir a capa até sexta?',
		article: 'Como conferir a prova de cor',
	},
	'task-changes': {
		title: 'Conferir as cores da capa',
		date: '8 abr.',
		added: 'Separar fotos para a contracapa',
		following: 'Aguardar orçamento da encadernação',
	},
	'calendar': { title: 'Escolha do papel', start: '11:30', place: 'Gráfica' },
};
const fields: Record<string, string> = {
	title: 'Título',
	body: 'Texto',
	model: 'Modelo e esforço',
	sender: 'Remetente',
	excerpt: 'Trecho original',
	article: 'Artigo',
	date: 'Prazo',
	added: 'Tarefa nova',
	following: 'Em acompanhamento',
	start: 'Horário',
	place: 'Local',
};
const versions = {
	'thread-proposal': ['1.0', '2.0'],
	'email-review': ['1.0', '1.1'],
	'task-changes': ['1.0', '1.1'],
	'calendar': ['0.9', '1.0'],
};
const stages = {
	waiting: 'Aguardando recebimento',
	received: 'Recebido pelo Chief of Staff',
	running: 'Em execução',
	failed: 'Falha simulada',
	done: 'Simulação concluída',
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
			input.style.height = 'auto';
			input.style.height = input.scrollHeight + 2 + 'px';
		};
		fit();
		window.addEventListener('resize', fit);
		return () => window.removeEventListener('resize', fit);
	}, [value]);
	return (
		<textarea
			ref={ref}
			data-field={field}
			rows={1}
			placeholder={label}
			aria-label={label}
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
	return kind === 'calendar' ? (
		<article>
			<div className="kind">
				<CalendarDays />
				Agenda
			</div>
			<h3>Terça-feira, 6 de abril</h3>
			{[
				[data.start, data.title, data.place],
				['14:00', 'Revisão do catálogo', 'Estúdio'],
				['16:00', 'Ensaio de fotos', 'Estúdio'],
			].map(([time, title, place], i) => (
				<div className="appointment" key={i}>
					<time>{time}</time>
					<div>
						{title}
						{!old && <small>{place}</small>}
					</div>
				</div>
			))}
		</article>
	) : (
		<article>
			<div className="kind">
				<ListChecks />
				Tarefas
			</div>
			<section className="task high">
				<strong>{data.title}</strong>
				<small>
					Alta · Prazo <del>6 abr.</del> → {data.date}
				</small>
			</section>
			<section className="task">
				<strong>{data.added}</strong>
				<small>Nova tarefa · Catálogo</small>
			</section>
			{data.following && (
				<>
					{!old && <h4>Em acompanhamento</h4>}
					<section className="task">
						<strong>{data.following}</strong>
						<small>{old ? 'Em acompanhamento' : 'Aguardando a gráfica'}</small>
					</section>
				</>
			)}
		</article>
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
	const [article, setArticle] = useState(false);
	const { title, body, comment, decision } = answer;
	const editing = decision === 'comment' || writing;
	const thread = kind === 'thread-proposal';
	function edit(patch: Partial<Answer>, now = false) {
		save?.({ ...answer, decision: 'open', comment: '', ...patch }, now);
	}
	return (
		<article data-kind={kind}>
			<div className="row head">
				<span className="kind">
					{thread ? (
						<>
							<MessageSquare />
							Nova conversa
						</>
					) : (
						<>
							<Mail />
							E-mail
						</>
					)}
				</span>
				{header}
			</div>
			{thread ? (
				<>
					{save ? (
						<div className="title-edit">
							<Field label="Título" field="title" value={title} onChange={(title) => edit({ title })} />
							<Pencil />
						</div>
					) : (
						<h3>{title}</h3>
					)}
					<small>Estúdio · {old ? data.model : <b className="model">{data.model}</b>} · Nova worktree</small>
					{save ? (
						<Field label="Prompt" field="prompt" value={body} onChange={(body) => edit({ body })} />
					) : (
						<p>{body}</p>
					)}
				</>
			) : (
				<>
					<div>
						<small>{data.sender}</small>
						<h3>{title}</h3>
					</div>
					<p className="quote">“{data.excerpt}”</p>
					{!old && data.article && (
						<>
							<a href="#article" onClick={() => setArticle(true)}>
								{data.article} ↗
							</a>
							{article && (
								<section id="article">
									<strong>{data.article}</strong>
									<p>
										Compare a prova e a referência sob a mesma luz. Confira os tons da capa, as
										sombras e o contraste do título.
									</p>
									<button className="flat" onClick={() => setArticle(false)}>
										Fechar artigo
									</button>
								</section>
							)}
						</>
					)}
					{decision !== 'comment' && <p className="proposal">{body}</p>}
				</>
			)}
			{editing &&
				(save ? (
					<Field
						field="comment"
						label="Comentário"
						value={comment}
						onChange={(comment) => edit({ comment, decision: comment.trim() ? 'comment' : 'open' })}
					/>
				) : (
					<p>{comment}</p>
				))}
			{save && decision === 'open' && (
				<div className="actions">
					{!comment.trim() && (
						<button
							className="primary"
							disabled={!title.trim() || !body.trim()}
							onClick={() => {
								setWriting(false);
								edit({ decision: 'ok' }, true);
							}}
						>
							<Check />
							OK
						</button>
					)}
					<button className="secondary" onClick={() => setWriting(!writing)}>
						{writing ? 'Cancelar' : 'Comentar'}
					</button>
				</div>
			)}
			{status ??
				(decision !== 'open' && (
					<div className="row">
						<small className={stage === 'failed' ? 'error' : 'status'}>
							{decision === 'ok' ? '✓ OK' : 'Comentário'} · {stages[stage]}
						</small>
						{save && (
							<button
								className="flat"
								onClick={() => {
									setWriting(false);
									edit({}, true);
								}}
							>
								Rever
							</button>
						)}
					</div>
				))}
		</article>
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
			<div className="row">
				<select
					aria-label="Componente"
					value={kind}
					onChange={(e) => {
						select(e.target.value as Display);
						setField('title');
						setFeedback(undefined);
					}}
				>
					{Object.keys(props).map((k) => (
						<option key={k}>{k}</option>
					))}
				</select>
				<button className="secondary" aria-pressed={compare} onClick={() => toggle(!compare)}>
					Comparar
				</button>
			</div>
			<div className="editor">
				<div className="row">
					<select aria-label="Propriedade" value={field} onChange={(e) => setField(e.target.value)}>
						{Object.keys(data).map((key) => (
							<option key={key} value={key}>
								{fields[key]}
							</option>
						))}
					</select>
					<button
						className="flat"
						onClick={() => {
							setEdits({ ...edits, [kind]: {} });
							setFeedback(undefined);
						}}
					>
						Restaurar exemplo
					</button>
				</div>
				<Field
					label="Valor"
					field="value"
					value={data[field]}
					onChange={(value) => patch({ [field]: value })}
				/>
			</div>
			<div id="previews" className={compare ? 'compare' : ''}>
				{(compare ? [false, true] : [false]).map((old) => (
					<section key={kind + String(old)}>
						<h4>
							{old ? 'Anterior' : 'Atual'} · v{versions[kind][old ? 0 : 1]}
						</h4>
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
										<small>
											Simulação local ·{' '}
											<button className="flat" onClick={() => setFeedback(undefined)}>
												Desfazer
											</button>
										</small>
									) : undefined
								}
							/>
						)}
					</section>
				))}
			</div>
			<small>Somente exemplos. As edições do catálogo não são enviadas ao Chief.</small>
		</>
	);
}

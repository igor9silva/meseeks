export const examples = {
	'thread-proposal': {
		title: 'Buscar por etiqueta',
		model: 'Astra High',
		project: 'Estúdio',
		prompt: 'Inclua as etiquetas na busca de tarefas. Ao pesquisar “capa”, mostre também as tarefas com essa etiqueta, sem repetir resultados.',
	},
	'email-review': {
		sender: 'Lia Costa · Gráfica Horizonte',
		subject: 'Prova de cor do catálogo',
		excerpt: 'A prova de cor ficou pronta. Vocês conseguem conferir a capa até sexta?',
		article: 'Como conferir a prova de cor',
		proposal: 'Responder que vamos revisar a capa até sexta e pedir uma reserva para segunda.',
	},
	'task-changes': {
		title: 'Conferir as cores da capa',
		priority: 'Alta',
		date: '8 abr.',
		previous: '6 abr.',
		added: 'Separar fotos para a contracapa',
		following: 'Aguardar orçamento da encadernação',
	},
	'calendar': {
		day: 'Terça-feira, 6 de abril',
		start: '11:30',
		event: 'Escolha do papel',
		location: 'Gráfica',
		count: '3',
	},
};

export const titleOf = ({ props }) => props.title || props.subject || props.day || 'Sem título';
export const latest = (state, id) => state.cards[id].at(-1);
export const pending = (state) => Object.keys(state.cards).filter((id) => !latest(state, id).decision);
export const changes = (state) => state.events.slice(state.marker).reverse();
export const stages = {
	queued: 'Aguardando recebimento',
	received: 'Recebido pelo Chief of Staff',
	running: 'Em execução',
	failed: 'Falha na execução',
	done: 'Concluído',
	superseded: 'Substituído',
};
export function fresh() {
	return {
		marker: 0,
		cards: Object.fromEntries(
			['thread-proposal', 'email-review'].map((id) => [
				id,
				[
					{
						number: 1,
						props: { ...examples[id] },
						decision: null,
					},
				],
			]),
		),
		events: [
			{ text: 'O prazo da capa mudou e uma tarefa foi criada.', component: 'task-changes', time: '08:15' },
			{ text: 'A escolha do papel passou das 10:30 para as 11:30.', component: 'calendar', time: '08:40' },
			{ text: 'A Gráfica Horizonte enviou a prova de cor.', time: '09:05' },
		],
	};
}

function log(state, version, text, time) {
	state.events.push({ time, text: titleOf(version) + ' · v' + version.number + ' — ' + text });
}
function revise(state, id, time) {
	const old = latest(state, id);
	if (old.decision && old.decision.stage !== 'done') old.decision.stage = 'superseded';
	const next = { number: old.number + 1, props: { ...old.props }, decision: null };
	state.cards[id].push(next);
	log(state, next, 'Nova versão para decidir', time);
	return next;
}

const transitions = {
	queued: { receive: 'received' },
	received: { start: 'running' },
	running: { fail: 'failed', finish: 'done' },
	failed: { retry: 'running' },
};

// A decision belongs to exactly one revision. Old delivery attempts cannot advance its successor.
export function apply(state, action, time) {
	const { type, id, number, field, value } = action;
	if (type === 'mark') {
		if (action.until === state.events.length) state.marker = action.until;
		return;
	}
	let version = latest(state, id);
	if (version.number !== number) return;
	const d = version.decision;
	if (type === 'edit') {
		if (id !== 'thread-proposal' || !['title', 'prompt'].includes(field) || value === version.props[field]) return;
		if (d) version = revise(state, id, time);
		version.props[field] = value;
		return;
	}
	if (type === 'comment') {
		const active = d?.kind === 'comment' && d.stage === 'queued';
		if (!value.trim() && !active) return;
		if (d && !active) version = revise(state, id, time);
		if (!value.trim()) {
			version.decision = null;
			log(state, version, 'Comentário removido', time);
		} else {
			version.decision = { kind: 'comment', text: value, stage: 'queued' };
			if (!active) log(state, version, 'Comentário salvo', time);
		}
		return;
	}
	if (type === 'approve') {
		if (d || (id === 'thread-proposal' && (!version.props.title.trim() || !version.props.prompt.trim()))) return;
		version.decision = { kind: 'ok', stage: 'queued' };
		log(state, version, 'OK salvo', time);
		return;
	}
	if (type === 'reopen' && d) {
		revise(state, id, time);
		return;
	}
	if (!d) return;
	const stage = transitions[d.stage]?.[type];
	if (!stage) return;
	const revision = d.kind === 'comment' && stage === 'done';
	const key = id === 'thread-proposal' ? 'prompt' : 'proposal';
	if (revision && (!value?.trim() || value.trim() === version.props[key].trim())) return;
	d.stage = stage;
	if (stage === 'done')
		d.result = revision ? 'Revisão devolvida' : id === 'thread-proposal' ? 'Conversa criada' : 'Resposta enviada';
	log(state, version, d.result || stages[stage], time);
	if (revision) revise(state, id, time).props[key] = value.trim();
}

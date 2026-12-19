import { stages } from './model.mjs';

export const esc = (value) =>
	String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const paths = {
	sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5 M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
	grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
	staff: 'M4 7h16l2 11H2zM3 13h5l2 2h4l2-2h5M8 3h8',
	mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
	thread: 'M20 14a4 4 0 0 1-4 4H9l-6 3V8a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4zM8 9h7M8 13h4',
	ok: 'm5 12 4 4L19 6',
	link: 'M7 17 18 6M8 6h10v10',
	book: 'M6 3h12v18l-6-4-6 4z',
	pencil: 'm4 16 12-12 4 4-12 12-5 1zM14 6l4 4',
	calendar: 'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4',
	list: 'm3 6 2 2 4-4M12 6h9M3 13l2 2 4-4m3 2h9M3 20h18',
};
export const icon = (key) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
export const button = (action, label, style = '', attrs = '') =>
	`<button type="button" class="${style}" data-action="${action}" ${attrs}>${label}</button>`;
export function area(key, label, value, attrs = '') {
	return `<textarea rows="1" data-field="${key}" aria-label="${label}" placeholder="${label}" ${attrs}>${esc(value)}</textarea>`;
}
export const componentVersions = {
	'thread-proposal': ['1.0', '2.0'],
	'email-review': ['1.0', '1.1'],
	'task-changes': ['1.0', '1.1'],
	'calendar': ['0.9', '1.0'],
};
export const labels = {
	'thread-proposal': 'Nova conversa',
	'email-review': 'E-mail',
	'task-changes': 'Tarefas',
	'calendar': 'Agenda',
};
const symbols = { 'thread-proposal': 'thread', 'email-review': 'mail', 'task-changes': 'list', 'calendar': 'calendar' };

function tasks(p, old) {
	const row = (title, detail, level = '') =>
		`<section class="task ${level}"><strong>${title}</strong><small>${detail}</small></section>`;
	return (
		row(
			p.title,
			`${p.priority} · Prazo <del>${p.previous}</del> → <b>${p.date}</b>`,
			{ Alta: 'high', Média: 'medium', Baixa: 'low' }[p.priority],
		) +
		row(p.added, 'Nova tarefa · Catálogo') +
		(p.following
			? `${old ? '' : '<h4>Em acompanhamento</h4>'}${row(p.following, old ? 'Em acompanhamento' : 'Aguardando a gráfica')}`
			: '')
	);
}
function calendar(p, old) {
	const rows = [
		[p.start, p.event, p.location],
		['14:00', 'Revisão do catálogo', 'Estúdio'],
		['16:00', 'Ensaio de fotos', 'Estúdio'],
	];
	return (
		`<h3>${p.day}</h3>` +
		(p.count === '0'
			? 'Dia livre'
			: rows
					.slice(0, Number(p.count))
					.map(
						([time, title, location]) =>
							`<div class="appointment"><time>${time}</time><div>${title}${old ? '' : `<small>${location}</small>`}</div></div>`,
					)
					.join(''))
	);
}
function thread(p, editable, old) {
	const title = editable
		? `<div class="title-edit">${area('title', 'Título', p.title)}${button('focus-title', icon('pencil'), 'flat', 'aria-label="Editar título"')}</div>`
		: `<h3>${esc(p.title)}</h3>`;
	const prompt = editable ? area('prompt', 'Prompt', p.prompt) : `<p>${esc(p.prompt)}</p>`;
	const meta = `<small>${esc(p.project)} · ${old ? esc(p.model) : `<b class="model">${esc(p.model)}</b>`} · Nova worktree</small>`;
	return `${title}${old ? prompt + meta : meta + prompt}`;
}
function email(p, old, comment) {
	return `<div><small>${p.sender}</small><h3>${p.subject}</h3></div>
    <p class="quote">“${p.excerpt}”</p>
    ${!old && p.article ? `<a href="#article">${p.article} ${icon('link')}</a>` : ''}
    ${comment ? '' : `<p class="proposal">${p.proposal}</p>`}`;
}

export function controls(v, writing) {
	const d = v.decision;
	const editing = writing || (d?.kind === 'comment' && d.stage === 'queued');
	const note = editing ? area('comment', 'Comentário', d?.text || '') : '';
	if (d) {
		const text = editing ? note : d.kind === 'comment' ? `<p class="proposal">${esc(d.text)}</p>` : '';
		return `${text}<div class="row"><small class="status ${d.stage === 'failed' ? 'error' : ''}">${d.kind === 'ok' ? '✓ OK' : 'Comentário'} · ${d.result || stages[d.stage]}</small>
      ${editing ? '' : button('reopen', 'Rever', 'flat')}</div>`;
	}
	const invalid = 'prompt' in v.props && (!v.props.title.trim() || !v.props.prompt.trim());
	return `${note}<div class="actions">
    ${button('approve', icon('ok') + 'OK', 'primary', invalid ? 'disabled' : '')}
    ${writing ? button('cancel', 'Cancelar', 'flat') : button('write', 'Comentar', 'secondary')}
    ${v.number > 1 ? '<small>Nova versão</small>' : ''}</div>`;
}

// The dashboard, history and both catalog previews render through this function.
export function card(id, v, { old = false, writing = false, interactive = false, history = false } = {}) {
	const p = Object.fromEntries(Object.entries(v.props).map(([k, val]) => [k, esc(val)]));
	const body = {
		'thread-proposal': () => thread(v.props, interactive && !old, old),
		'email-review': () => email(p, old, v.decision?.kind === 'comment'),
		'task-changes': () => tasks(p, old),
		'calendar': () => calendar(p, old),
	}[id]();
	const version = history ? button('history', `v${v.number} · Histórico`, 'flat history') : '';
	return `<article data-id="${id}" data-number="${v.number || 0}">
    <div class="row head"><span class="kind">${icon(symbols[id])}${labels[id]}</span>${version}</div>
    ${body}${interactive ? `<div class="controls" aria-live="polite">${controls(v, writing)}</div>` : ''}</article>`;
}

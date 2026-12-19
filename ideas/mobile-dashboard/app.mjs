import { apply, changes, examples, fresh, latest, pending, stages, titleOf } from './model.mjs';
import { area, button, card, componentVersions, controls, esc, icon, labels } from './cards.mjs';

const $ = (s) => document.querySelector(s);
const store = 'mobile-dashboard.local.1';
const main = $('main'),
	dialog = $('dialog');
let state = fresh(),
	saved = null,
	page = 'home',
	tab = 'decisions',
	writing = '';
const lab = structuredClone(examples);
const demos = Object.fromEntries(Object.keys(lab).map((id) => [id, { props: lab[id], number: 1, decision: null }]));
let selected = 'thread-proposal',
	prop = 'title',
	compare = false;

function warning(message) {
	$('#warning').hidden = !message;
	$('#warning').textContent = message;
	// Never send a stale decision when the visible edit could not be persisted.
	document.body.classList.toggle('unsaved', Boolean(message));
}
function read() {
	try {
		saved = localStorage.getItem(store);
		if (saved) state = JSON.parse(saved);
	} catch {
		warning('Não foi possível abrir o armazenamento local. Verifique as permissões do navegador.');
	}
}
read();

function update(action) {
	const next = structuredClone(state);
	apply(next, action, new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
	try {
		if (localStorage.getItem(store) !== saved) {
			warning('Há mudanças em outra aba. Copie seu texto e recarregue antes de continuar.');
			return false;
		}
		const data = JSON.stringify(next);
		localStorage.setItem(store, data);
		saved = data;
		state = next;
		warning('');
		return true;
	} catch {
		warning('Alteração não salva. Verifique o espaço e as permissões do navegador.');
		return false;
	}
}
window.addEventListener('storage', (e) => {
	if (e.key === store || e.key === null) warning('O painel mudou em outra aba. Recarregue para ver a versão atual.');
});

const count = (n) => `<span class="count">${n}</span>`;
const segment = (key, title, n) => button(key, title + count(n), '', `aria-pressed="${tab === key}"`);
function eventRow(event) {
	return `<section class="event"><div class="event-title"><time>${event.time}</time><p>${esc(event.text)}</p></div>
        ${event.component ? card(event.component, { props: examples[event.component] }) : ''}</section>`;
}
function dashboard() {
	const todo = pending(state),
		feed = changes(state);
	const tabs = `<div class="tabs">${segment('decisions', 'Para decidir', todo.length)}${segment('updates', 'Mudanças', feed.length)}</div>`;
	if (tab === 'updates') {
		const marker = state.events[state.marker - 1];
		return (
			tabs +
			`<div class="row"><small>${marker ? 'Desde o marcador das ' + marker.time : 'Desde o início do dia'}</small>
      ${button('mark', icon('book') + 'Vi até aqui', 'secondary', `data-until="${state.events.length}" ${feed.length ? '' : 'disabled'}`)}</div>` +
			(feed.map(eventRow).join('') || '<p class="empty">Nenhuma mudança desde “Vi até aqui”.</p>') +
			(marker
				? `<small class="marker">${icon('book')} Vi até aqui · ${marker.time}</small><details><summary>Ver mudanças anteriores</summary>${state.events.slice(0, state.marker).reverse().map(eventRow).join('')}</details>`
				: '')
		);
	}
	const ids = Object.keys(state.cards);
	const render = (id) => card(id, latest(state, id), { interactive: true, history: true, writing: writing === id });
	return (
		tabs +
		(todo.map(render).join('') || '<p class="empty">Tudo decidido por enquanto.</p>') +
		(ids.length > todo.length
			? `<h2>Respostas</h2>${ids
					.filter((id) => !todo.includes(id))
					.map(render)
					.join('')}`
			: '')
	);
}

function staffCard(id) {
	const v = latest(state, id),
		d = v.decision,
		p = v.props;
	if (!d) return '';
	const review = d.kind === 'comment';
	const original = p.prompt || p.proposal;
	const actions = {
		queued: button('receive', 'Receber', 'primary'),
		received: button('start', review ? 'Revisar' : 'Executar', 'primary'),
		running:
			button('finish', review ? 'Devolver nova versão' : 'Concluir', 'primary', review ? 'disabled' : '') +
			button('fail', 'Simular falha', 'secondary'),
		failed: button('retry', 'Tentar de novo', 'primary'),
		done: button('home', 'Ver no painel', 'secondary'),
	};
	return `<article data-id="${id}" data-number="${v.number}">
    <div class="row"><span class="kind">${labels[id]} · v${v.number}</span>${button('history', 'Histórico', 'flat')}</div>
    <h3>${esc(titleOf(v))}</h3>
    <small>${esc(p.model || p.sender)}</small>
    <p>${esc(original)}</p>
    <p class="proposal">${review ? 'Comentário · ' + esc(d.text) : '✓ OK'}</p>
    <strong class="${d.stage === 'failed' ? 'error' : 'status'}">${d.result || stages[d.stage]}</strong>
    ${d.stage === 'failed' ? '<p>Tempo limite atingido. Nenhuma ação foi concluída.</p>' : ''}
    ${review && d.stage === 'running' ? `<label>Nova proposta${area('response', 'Nova proposta', original)}</label>` : ''}
    <div class="actions">${actions[d.stage]}</div>
  </article>`;
}
function staff() {
	const inbox = Object.keys(state.cards).map(staffCard).join('');
	return (
		'<p class="hint">Avance cada etapa manualmente. Os resultados aparecem no painel. Nenhuma ação sai deste navegador.</p>' +
		(inbox || '<p class="empty">A fila está vazia. Dê OK ou comente no painel para começar.</p>')
	);
}

const names = {
	title: 'Título',
	prompt: 'Prompt',
	model: 'Modelo e esforço',
	project: 'Projeto',
	sender: 'Remetente',
	subject: 'Assunto',
	excerpt: 'Trecho original',
	article: 'Link do artigo',
	proposal: 'Proposta',
	priority: 'Prioridade',
	date: 'Prazo',
	previous: 'Prazo anterior',
	added: 'Tarefa nova',
	following: 'Em acompanhamento',
	day: 'Dia',
	start: 'Horário',
	event: 'Compromisso',
	location: 'Local',
	count: 'Compromissos',
};
const options = (items, current) =>
	items.map(([id, label]) => `<option value="${id}" ${current === id ? 'selected' : ''}>${label}</option>`).join('');
function previews() {
	const [before, current] = componentVersions[selected];
	const preview = (old) => `<section><h4>${old ? 'Anterior' : 'Atual'} · v${old ? before : current}</h4>
    ${card(selected, compare ? { props: lab[selected] } : demos[selected], { old, interactive: !old && !compare && Object.hasOwn(state.cards, selected), writing: writing === selected })}</section>`;
	return preview(false) + (compare ? preview(true) : '');
}
function catalog() {
	const data = lab[selected];
	const values = { priority: ['Alta', 'Média', 'Baixa', 'Nenhuma'], count: ['0', '1', '3'] }[prop];
	return `<div class="row"><select aria-label="Componente" id="component">${options(
		Object.keys(lab).map((id) => [id, id]),
		selected,
	)}</select>
    ${button('compare', 'Comparar', 'secondary', `aria-pressed="${compare}"`)}</div>
    <div class="editor"><div class="row">
      <select aria-label="Propriedade" id="property">${options(
			Object.keys(data).map((key) => [key, names[key]]),
			prop,
		)}</select>
      ${button('reset', 'Restaurar exemplo', 'flat')}</div>
      ${
			values
				? `<select data-field="prop" aria-label="Valor">${options(
						values.map((v) => [v, v]),
						data[prop],
					)}</select>`
				: area('prop', 'Valor', data[prop])
		}</div>
    <div id="previews" class="${compare ? 'compare' : ''}">${previews()}</div>
    <small>Exemplos independentes do painel. As edições do catálogo duram até recarregar.</small>`;
}

function size(field) {
	field.style.height = 'auto';
	field.style.height = field.scrollHeight + 2 + 'px';
}
function fit() {
	document.querySelectorAll('textarea').forEach(size);
}
window.addEventListener('resize', fit);
const pages = {
	home: ['Meu dia', 'Painel', 'sun', dashboard],
	staff: ['Chief of Staff', 'Chief of Staff', 'staff', staff],
	lab: ['Catálogo', 'Catálogo', 'grid', catalog],
};
function draw() {
	main.innerHTML = `<header><div><small>Terça, 6 de abril</small><h1>${pages[page][0]}</h1></div><span class="badge">Simulação</span></header>${pages[page][3]()}`;
	$('nav').innerHTML = Object.entries(pages)
		.map(([key, [, label, symbol]]) =>
			button(key, icon(symbol) + label, '', page === key ? 'aria-current="page"' : ''),
		)
		.join('');
	fit();
}
function show(title, body) {
	dialog.innerHTML = `<div class="row"><h2>${title}</h2>${button('close', 'Fechar', 'flat')}</div>${body}`;
	dialog.showModal();
	dialog.scrollTop = 0;
}
function historyFor(id) {
	show(
		'Histórico',
		state.cards[id]
			.slice()
			.reverse()
			.map((v) => {
				const d = v.decision;
				return `<h4>Versão ${v.number} · ${d ? (d.kind === 'ok' ? 'OK' : 'Comentário') : 'Pendente'}</h4>
      ${card(id, { ...v, decision: null })}
      ${d?.text ? `<p>${esc(d.text)}</p>` : ''}<small>${d?.result || stages[d?.stage] || ''}</small>`;
			})
			.join(''),
	);
}

function demoAction(action) {
	const v = demos[selected];
	if (action.type === 'reopen') v.decision = null;
	else apply({ cards: { [selected]: [v] }, events: [] }, action, '');
}
function showArticle() {
	const p = page === 'lab' ? lab['email-review'] : examples['email-review'];
	show(
		esc(p.article),
		'<small>Gráfica Horizonte · Artigo fictício</small><p>Compare a prova e a referência sob a mesma luz. Confira primeiro os tons da capa, depois as sombras e o contraste do título.</p><p>Anote na margem as áreas que precisam de ajuste antes de liberar a impressão.</p>',
	);
}
window.addEventListener('hashchange', () => {
	if (location.hash === '#article') showArticle();
	else if (dialog.open) dialog.close();
});
dialog.addEventListener('close', () => {
	if (location.hash === '#article') history.replaceState(null, '', location.pathname);
});
document.addEventListener('click', (e) => {
	const b = e.target.closest('button');
	if (!b) return;
	if (b.disabled) return;
	const type = b.dataset.action,
		article = b.closest('article'),
		id = article?.dataset.id;
	if (type === 'close') return dialog.close();
	if (type === 'history') return historyFor(id);
	if (type === 'focus-title') return article.querySelector('[data-field=title]').focus();
	if (document.body.classList.contains('unsaved') && page !== 'lab' && !Object.hasOwn(pages, type)) return;
	writing = '';
	if (Object.hasOwn(pages, type)) {
		page = type;
		tab = 'decisions';
		window.scrollTo(0, 0);
	} else if (['decisions', 'updates'].includes(type)) tab = type;
	else if (type === 'compare') compare = !compare;
	else if (type === 'reset') {
		Object.assign(lab[selected], examples[selected]);
		demos[selected].decision = null;
	} else if (type === 'write') writing = id;
	else if (type !== 'cancel') {
		const action = {
			type,
			id,
			number: Number(article?.dataset.number),
			until: Number(b.dataset.until),
			value: article?.querySelector('[data-field=response]')?.value,
		};
		if (page === 'lab') demoAction(action);
		else if (!update(action)) return;
	}
	draw();
	if (writing) $(`[data-id="${id}"] [data-field="comment"]`).focus();
});
main.addEventListener('change', (e) => {
	if (e.target.id === 'component') {
		selected = e.target.value;
		prop = Object.keys(lab[selected])[0];
	} else if (e.target.id === 'property') prop = e.target.value;
	else return;
	writing = '';
	draw();
});

main.addEventListener('input', (e) => {
	const field = e.target.dataset.field,
		value = e.target.value;
	if (!field) return;
	if (e.target.matches('textarea')) size(e.target);
	if (field === 'prop') {
		lab[selected][prop] = value;
		demos[selected].decision = null;
		writing = '';
		$('#previews').innerHTML = previews();
		fit();
		return;
	}
	const article = e.target.closest('article'),
		id = article.dataset.id;
	if (field === 'response') {
		const p = latest(state, id).props;
		article.querySelector('[data-action=finish]').disabled =
			!value.trim() || value.trim() === (p.prompt || p.proposal).trim();
		return;
	}
	const comment = field === 'comment';
	const action = { type: comment ? 'comment' : 'edit', field, value, id, number: Number(article.dataset.number) };
	if (page === 'lab') {
		if (!comment || demos[id].decision?.kind === 'ok') demos[id].decision = null;
		demoAction(action);
		if (prop === field) $('[data-field=prop]').value = value;
	} else if (!update(action)) return;

	// Keep the live field in the DOM to preserve caret, composition and iOS keyboard.
	const v = page === 'lab' ? demos[id] : latest(state, id);
	if (!comment && v.decision === null && article.dataset.number !== String(v.number)) writing = '';
	const container = article.querySelector('.controls');
	const template = document.createElement('template');
	template.innerHTML = controls(v, comment || writing === id);
	if (comment) {
		template.content.querySelector('textarea').remove();
		for (const child of [...container.children]) if (child !== e.target) child.remove();
		container.append(template.content);
		const proposal = article.querySelector('.proposal');
		if (proposal) proposal.hidden = !!value.trim();
		else if (!value.trim() && id === 'email-review') {
			const p = document.createElement('p');
			p.className = 'proposal';
			p.textContent = v.props.proposal;
			article.insertBefore(p, container);
		}
		writing = id;
	} else {
		container.replaceChildren(template.content);
		fit();
	}
	article.dataset.number = v.number;
	if (page === 'home') {
		// Keep the card under the caret while editing, but remove outdated section labels.
		const empty = $('main .empty');
		if (empty) empty.hidden = pending(state).length > 0;
		const heading = $('main h2');
		if (heading) heading.hidden = pending(state).length === Object.keys(state.cards).length;
		article.querySelector('.history').textContent = 'v' + v.number + ' · Histórico';
		$('[data-action=decisions] .count').textContent = pending(state).length;
		$('[data-action=updates] .count').textContent = changes(state).length;
	}
});
draw();

if (location.hash === '#article') showArticle();

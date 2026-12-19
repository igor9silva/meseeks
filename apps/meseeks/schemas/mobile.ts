import { v, type Infer } from 'convex/values';

export const kind = v.union(v.literal('thread-proposal'), v.literal('email-review'));
export const decision = v.union(v.literal('open'), v.literal('ok'), v.literal('comment'));
export const stage = v.union(
	v.literal('waiting'),
	v.literal('received'),
	v.literal('running'),
	v.literal('failed'),
	v.literal('done'),
);
export const reviewFields = {
	owner: v.id('users'),
	kind,
	version: v.number(),
	title: v.string(),
	body: v.string(),
	decision,
	comment: v.string(),
	stage,
	parent: v.union(v.null(), v.id('mobileReviews')),
};
export const review = v.object({ ...reviewFields, _id: v.id('mobileReviews'), _creationTime: v.number() });
export const eventFields = {
	owner: v.id('users'),
	text: v.string(),
	card: v.optional(v.union(v.literal('calendar'), v.literal('task-changes'))),
};
export const change = v.object({ ...eventFields, _id: v.id('mobileEvents'), _creationTime: v.number() });
export type Review = Infer<typeof review>;
export type Kind = Infer<typeof kind>;
export type Answer = Pick<Review, 'title' | 'body' | 'decision' | 'comment'>;
export const examples = {
	'thread-proposal': {
		title: 'Buscar por etiqueta',
		body: 'Inclua as etiquetas na busca de tarefas. Ao pesquisar “capa”, mostre também as tarefas com essa etiqueta, sem repetir resultados.',
	},
	'email-review': {
		title: 'Prova de cor do catálogo',
		body: 'Responder que vamos revisar a capa até sexta e pedir uma reserva para segunda.',
	},
};

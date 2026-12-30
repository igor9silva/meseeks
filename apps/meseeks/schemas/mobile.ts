import { v, type Infer } from 'convex/values';

export const kind = v.union(v.literal('thread-proposal'), v.literal('email-review'), v.literal('action'));
export const decision = v.union(v.literal('open'), v.literal('ok'), v.literal('comment'), v.literal('spam'));
export const stage = v.union(
	v.literal('waiting'),
	v.literal('received'),
	v.literal('running'),
	v.literal('failed'),
	v.literal('done'),
);
// Missing privateSubject is reserved for the original Preview fixtures.
export const recipientFields = { owner: v.id('users'), privateSubject: v.optional(v.string()) };
export const reviewFields = {
	...recipientFields,
	// unkeyed rows retain the original one-history-per-kind behavior.
	requestKey: v.optional(v.string()),
	messageIds: v.optional(v.array(v.string())),
	// true for active heads, false for completed heads, absent for legacy rows and older versions.
	active: v.optional(v.boolean()),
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
	...recipientFields,
	text: v.string(),
	card: v.optional(v.union(v.literal('calendar'), v.literal('task-changes'))),
};
export const change = v.object({ ...eventFields, _id: v.id('mobileEvents'), _creationTime: v.number() });
export type Review = Infer<typeof review>;
export type Kind = Infer<typeof kind>;
export type Answer = Pick<Review, 'title' | 'body' | 'decision' | 'comment'>;
export const examples = {
	'thread-proposal': {
		title: 'Search by tag',
		body: 'Include tags in task search. When someone searches for “cover”, include tasks tagged “cover” without duplicating results.',
	},
	'email-review': {
		title: 'Catalog color proof',
		body: 'Reply that we’ll review the cover by Friday and ask to reserve a printing slot for Monday.',
	},
};

export const exampleChanges = {
	'task-changes': 'The cover deadline changed and a new task was added.',
	'calendar': 'Paper selection moved to 11:30.',
};

export const messageFields = {
	owner: v.id('users'),
	privateSubject: v.string(),
	sender: v.union(v.literal('user'), v.literal('chief')),
	nonce: v.string(),
	body: v.string(),
	stage: v.union(v.literal('waiting'), v.literal('received'), v.literal('done')),
};
export const message = v.object({ ...messageFields, _id: v.id('mobileMessages'), _creationTime: v.number() });
export type Message = Infer<typeof message>;

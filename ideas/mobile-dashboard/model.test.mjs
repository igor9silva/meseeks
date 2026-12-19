import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, fresh, latest, pending, changes } from './model.mjs';

const thread = 'thread-proposal',
	mail = 'email-review';
function setup(id) {
	const state = fresh();
	const current = () => latest(state, id);
	const run = (type, props = {}) => apply(state, { type, id, number: current().number, ...props }, '09:15');
	return { state, run, current };
}
test('only an explicit marker for the visible feed advances it', () => {
	const { state, run } = setup(mail);
	const initial = changes(state).length;
	run('approve');
	run('mark', { until: initial });
	assert.equal(state.marker, 0);
	run('mark', { until: initial + 1 });
	assert.deepEqual(changes(state), []);
	assert.deepEqual(pending(state), [thread]);
	run('receive');
	assert.equal(changes(state).length, 1);
	assert.deepEqual(pending(state), [thread]);
});
test('editing title or prompt revokes approval and blocks stale operations', () => {
	for (const field of ['title', 'prompt']) {
		const { state, run, current } = setup(thread);
		run('approve');
		run('receive');
		run('start');
		run('edit', { field, value: '' });
		run('finish', { number: 1 });
		run('approve');
		assert.equal(current().decision, null);
		assert.equal(state.cards[thread][0].decision.stage, 'superseded');
		run('edit', { field, value: 'Novo texto' });
		run('approve');
		run('receive', { number: 1 });
		assert.equal(current().decision.stage, 'queued');
		assert.equal(current().number, 2);
	}
});
test('comments replace approval and require a revised proposal to complete', () => {
	const { run, current, state } = setup(mail);
	run('comment', { value: 'A' });
	run('comment', { value: 'B' });
	run('approve');
	assert.equal(current().decision.text, 'B');
	run('receive');
	run('start');
	run('finish', { value: current().props.proposal });
	assert.equal(current().decision.stage, 'running');
	run('finish', { value: 'Nova proposta' });
	assert.equal(current().props.proposal, 'Nova proposta');
	assert.equal(current().decision, null);
	assert.equal(state.cards[mail][0].decision.text, 'B');
});
test('failure, retry, and duplicate delivery are guarded', () => {
	const { run, current, state } = setup(thread);
	run('approve');
	run('finish');
	assert.equal(current().decision.stage, 'queued');
	for (const action of ['receive', 'start', 'fail', 'finish']) run(action);
	assert.equal(current().decision.stage, 'failed');
	run('retry');
	run('finish');
	const done = structuredClone(state);
	for (const action of ['receive', 'start', 'retry', 'finish']) run(action);
	assert.deepEqual(state, done);
	run('reopen');
	assert.equal(current().decision, null);
	assert.equal(state.cards[thread][0].decision.stage, 'done');
});

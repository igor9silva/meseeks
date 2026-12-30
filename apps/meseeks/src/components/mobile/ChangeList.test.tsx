import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChangeList } from './ChangeList';

const entries = [
	{ _id: 'latest', _creationTime: 300, text: 'Third report' },
	{ _id: 'middle', _creationTime: 200, text: 'Second report' },
	{ _id: 'oldest', _creationTime: 100, text: 'First report' },
];

function render(through: number) {
	return renderToStaticMarkup(
		<ChangeList
			entries={entries}
			through={through}
			isSaving={false}
			renderEntry={(entry) => entry.text}
			onMark={() => {
				throw new Error('Viewing must never mark a report as read.');
			}}
		/>,
	);
}

test('the line separates new changes from previously read history without filtering either side', () => {
	const initial = render(0);
	expect(initial).not.toContain('role="separator"');
	expect(initial.match(/>Set last read</g)).toHaveLength(3);
	expect(initial).not.toContain('Clear marker');
	const partial = render(200);
	expect(partial.match(/role="separator"/g)).toHaveLength(1);
	expect(partial.match(/>Set last read</g)).toHaveLength(2);
	expect(partial.match(/>Clear marker</g)).toHaveLength(1);
	expect(partial.match(/>Unread</g)).toHaveLength(1);
	expect(partial.indexOf('Third report')).toBeLessThan(partial.indexOf('Last read'));
	expect(partial.indexOf('Last read')).toBeLessThan(partial.indexOf('Second report'));
	const caughtUp = render(300);
	expect(caughtUp.match(/>Set last read</g)).toHaveLength(2);
	expect(caughtUp.match(/>Clear marker</g)).toHaveLength(1);
	expect(caughtUp).not.toContain('>Unread<');
	expect(caughtUp.indexOf('Last read')).toBeLessThan(caughtUp.indexOf('Third report'));
	for (const html of [initial, partial, caughtUp]) {
		for (const { text } of entries) expect(html.split(text)).toHaveLength(2);
	}
});

test('a marker on an unloaded page never attaches to the last visible change', () => {
	const earlier = render(50);
	expect(earlier).not.toContain('role="separator"');
	expect(earlier.match(/>Set last read</g)).toHaveLength(3);
	expect(earlier.match(/>Unread</g)).toHaveLength(3);
});

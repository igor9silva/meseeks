// The original message stays quoted line by line, including blank lines and
// text that looks like our own headings. Older, unstructured cards stay intact.
export function readEmail(body: string) {
	const [from, account, url, ...lines] = body.split('\n');
	if (
		!from?.startsWith('De · ') ||
		!account?.startsWith('Conta · ') ||
		!/^https:\/\/mail\.google\.com\/mail\/u\/\?authuser=[\w.%+-]+#(?:all|inbox)\/[a-f0-9]+$/i.test(url ?? '')
	)
		return;
	const end = lines.findIndex((line) => !line.startsWith('> '));
	if (end < 1) return;
	const excerpt = lines
		.slice(0, end)
		.map((line) => line.slice(2))
		.join('\n');
	const rest = lines.slice(end);
	const note = rest[0]?.startsWith('Minha leitura · ') ? rest.shift()?.slice('Minha leitura · '.length) : undefined;
	const sender = from.slice('De · '.length).trim();
	const mailbox = account.slice('Conta · '.length).trim();
	if (rest.shift() !== 'Minha sugestão' || !rest.join('').trim() || !excerpt.trim() || !sender || !mailbox) return;
	return { sender, account: mailbox, url, excerpt, note, proposal: rest.join('\n') };
}

export function ReviewContent({ excerpt, note, proposal }: { excerpt: string; note?: string; proposal: string }) {
	return (
		<div className="space-y-3">
			<figure className="rounded-lg border bg-muted/40 p-3">
				<blockquote className="whitespace-pre-wrap border-l-2 border-muted-foreground/50 pl-3 text-sm leading-relaxed">
					{excerpt}
				</blockquote>
			</figure>
			{note && (
				<p className="text-sm leading-relaxed">
					<span className="font-semibold">Minha leitura · </span>
					{note}
				</p>
			)}
			<Suggestion text={proposal} />
		</div>
	);
}

export function Suggestion({ text }: { text: string }) {
	return (
		<section className="rounded-lg border border-teal-700/25 bg-teal-50 p-3 text-teal-950 dark:border-teal-500/30 dark:bg-teal-950/50 dark:text-teal-50">
			<h4 className="mb-1 text-xs font-bold tracking-wide uppercase">Minha sugestão</h4>
			<p className="whitespace-pre-wrap break-words font-medium leading-relaxed">{text}</p>
		</section>
	);
}

export function ActionContent({ body }: { body: string }) {
	// split only for display. approvals and retries must keep the original body byte-for-byte.
	const source = /\n(https:\/\/ticktick\.com\/webapp\/#p\/[a-z0-9]+\/tasks\/[a-z0-9]+)$/.exec(body);
	const text = source ? body.slice(0, source.index) : body;
	const marker = '\nMinha sugestão\n';
	const index = text.lastIndexOf(marker);
	// older actions stated the effect of OK inline, without a dedicated heading.
	const legacy = text.indexOf('. O OK ');
	let start = 0;
	if (index >= 0) start = index;
	else if (legacy >= 0) start = legacy + 2;
	const context = start > 0 ? text.slice(0, start).trimEnd() : '';
	const proposal = text.slice(start + (index >= 0 ? marker.length : 0));
	if (!proposal.trim()) return <Suggestion text={body} />;
	return (
		<div className="space-y-3">
			{context && <p className="whitespace-pre-wrap leading-relaxed">{context}</p>}
			{source && (
				<a
					href={source[1]}
					target="_blank"
					rel="noreferrer"
					className="inline-block py-2 font-medium underline underline-offset-4"
				>
					Abrir no TickTick
				</a>
			)}
			<Suggestion text={proposal} />
		</div>
	);
}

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
				<figcaption className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
					Trecho original
				</figcaption>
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
			<section className="rounded-lg border border-teal-700/25 bg-teal-50 p-3 text-teal-950 dark:border-teal-500/30 dark:bg-teal-950/50 dark:text-teal-50">
				<h4 className="mb-1 text-xs font-bold tracking-wide uppercase">Minha sugestão</h4>
				<p className="whitespace-pre-wrap font-medium leading-relaxed">{proposal}</p>
			</section>
		</div>
	);
}

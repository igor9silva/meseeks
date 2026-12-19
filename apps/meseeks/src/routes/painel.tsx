import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from 'convex/_generated/api';
import { Bookmark, Grid2x2, Sun } from 'lucide-react';
import { SavedCard } from '~/components/mobile/SavedCard';
import { Catalog, InfoCard } from '~/components/mobile/Cards';
import '~/components/mobile/mobile.css';

export const Route = createFileRoute('/painel')({ component: Mobile });
function Mobile() {
	if (import.meta.env.VERCEL_ENV !== 'preview') return <p>Disponível apenas no Preview.</p>;
	return <Panel />;
}
function Panel() {
	const data = useQuery(api.mobile.panel);
	const mark = useMutation(api.mobile.mark);
	const seed = useMutation(api.mobile.loadExamples);
	const [tab, setTab] = useState<'decisions' | 'changes' | 'catalog'>('decisions');
	const [error, setError] = useState('');
	const [busy, setBusy] = useState(false);
	async function run(fn: () => Promise<unknown>) {
		setBusy(true);
		setError('');
		try {
			await fn();
		} catch {
			setError('Não foi possível salvar. Tente de novo.');
		} finally {
			setBusy(false);
		}
	}
	if (!data) return <p>Carregando painel…</p>;
	const { items, events, through } = data;
	const pending = items.filter((r) => r.decision === 'open').length;
	const lab = tab === 'catalog';
	function change(t: typeof tab) {
		setTab(t);
		window.scrollTo(0, 0);
	}
	return (
		<div className="mobile-panel" lang="pt-BR">
			<main>
				<header>
					<div>
						<small>PRO · Preview</small>
						<h1>{lab ? 'Catálogo' : 'Meu dia'}</h1>
					</div>
					<span className="badge">Simulação</span>
				</header>
				{!lab && (
					<div className="tabs">
						<button aria-pressed={tab === 'decisions'} onClick={() => change('decisions')}>
							Para decidir <span className="count">{pending}</span>
						</button>
						<button aria-pressed={tab === 'changes'} onClick={() => change('changes')}>
							Mudanças{' '}
							<span className="count">
								{events.length}
								{data.truncated ? '+' : ''}
							</span>
						</button>
					</div>
				)}
				{error && (
					<p role="alert" className="error">
						{error}
					</p>
				)}
				<div hidden={tab !== 'decisions'}>
					{!items.length ? (
						<article>
							<h3>Nenhum pedido ainda</h3>
							<p>Carregue dois exemplos fictícios ou aguarde um pedido do Chief of Staff.</p>
							<button className="primary" disabled={busy} onClick={() => run(() => seed({}))}>
								Carregar exemplos
							</button>
						</article>
					) : null}
					{!!items.length && !pending && <p className="empty">Tudo decidido por enquanto.</p>}
					<div className="reviews">
						{items.map((row) => (
							<SavedCard row={row} key={row.owner + row.kind} />
						))}
					</div>
					<details>
						<summary>Conexão com o Chief</summary>
						<small>Conta do Preview</small>
						<code data-owner={data.owner}>{data.owner}</code>
						<p className="hint">Apenas dados fictícios. Nenhuma ação externa é executada.</p>
					</details>
				</div>
				{tab === 'changes' && (
					<>
						<div className="row">
							<small>{through ? 'Desde “Vi até aqui”' : 'Desde o início'}</small>
							<button
								className="secondary"
								disabled={!events.length || busy}
								onClick={() => run(() => mark({ id: events[0]._id }))}
							>
								<Bookmark />
								Vi até aqui
							</button>
						</div>
						{!events.length && <p className="empty">Nenhuma mudança nova.</p>}
						{events.map((e) => (
							<section className="event" key={e._id}>
								<div className="event-title">
									<time>
										{new Date(e._creationTime).toLocaleTimeString('pt-BR', {
											hour: '2-digit',
											minute: '2-digit',
										})}
									</time>
									<p>{e.text}</p>
								</div>
								{e.card && <InfoCard kind={e.card} />}
							</section>
						))}
						{data.truncated && (
							<small>Exibindo as 50 mudanças mais recentes. O marcador cobre todas as anteriores.</small>
						)}
					</>
				)}
				{lab && <Catalog />}
			</main>
			<nav>
				<button aria-current={!lab ? 'page' : undefined} onClick={() => change('decisions')}>
					<Sun />
					Painel
				</button>
				<button aria-current={lab ? 'page' : undefined} onClick={() => change('catalog')}>
					<Grid2x2 />
					Catálogo
				</button>
			</nav>
		</div>
	);
}

import { createFileRoute, redirect } from '@tanstack/react-router';
import { track } from '@vercel/analytics/react';
import { z } from 'zod';
import { BasicError } from '~/components/BasicError';
import MDX from '~/components/ui/mdx';
import { useComposition } from '~/hooks/query/useComposition';
import { useSplatParams } from '~/hooks/useSplatParams';

const searchSchema = z.object({
	q: z.string().optional(),
	isEnergyDrawerOpen: z.boolean().optional(),
	debug: z.boolean().optional(),
});

export const Route = createFileRoute('/$')({
	beforeLoad: ({ location }) => {
		if (import.meta.env.VERCEL_ENV === 'preview' && location.pathname === '/painel') {
			throw redirect({ to: '/dashboard', replace: true });
		}
	},
	component: MDXPage,
	errorComponent: () => <BasicError text="Not found (or something else went wrong)." />,
	validateSearch: searchSchema,
});

function MDXPage() {
	//
	const params = useSplatParams();

	const slug = params.slug || 'list';
	const { composition } = useComposition(slug);

	const taskId = params.taskId || composition.defaultTaskId || 'inbox';

	track('$', {
		slug,
		taskId,
	});

	return <MDX text={composition.body} shouldRenderComponents={true} />;
}

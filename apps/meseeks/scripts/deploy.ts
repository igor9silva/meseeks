import { assertAppRoot, getPreviewName, getPreviewRun, runConvex, runConvexDeploy } from './preview-env';

function main() {
	//
	assertAppRoot();

	if (process.env.VERCEL_ENV === 'preview') {
		const branch = getPreviewName(process.argv.slice(2));
		const privateName = 'painel-iphone-local-privado';
		const privateBuild = process.env.VERCEL === '1' && process.env.VERCEL_GIT_COMMIT_REF === 'painel-iphone-local';
		if (branch === privateName || (privateBuild && branch !== process.env.VERCEL_GIT_COMMIT_REF))
			throw new Error('Reserved private Preview.');
		const previewName = privateBuild ? privateName : branch;
		const args = ['deploy', '--preview-name', previewName, '--codegen', 'disable', '--cmd', 'bun run build'];
		const previewRun = privateBuild ? undefined : getPreviewRun();
		if (previewRun) args.push('--preview-run', previewRun);

		runConvexDeploy(args, privateBuild ? { env: { ...process.env, VITE_PRIVATE_DASHBOARD: '1' } } : {});
		return;
	}

	if (
		process.env.VERCEL !== '1' ||
		process.env.VERCEL_ENV !== 'production' ||
		process.env.VERCEL_GIT_COMMIT_REF !== 'main'
	) {
		throw new Error('Production deploys run only from main in the Vercel pipeline.');
	}

	runConvex(['deploy', '--cmd', 'bun run build']);
}

try {
	main();
} catch (error) {
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
}

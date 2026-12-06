import { describe, expect, test } from 'bun:test';
import { convexTest } from 'convex-test';
import { z } from 'zod';
import { executeTool, safeValidateTypes } from '@ai-sdk/provider-utils';
import { tool } from 'ai';
import { normalizeSkillSchema, zodToString } from 'lib/persistedSkillSchema';
import { DEFAULT_INTELLIGENCE, INTELLIGENCES } from 'schemas/intelligenceSchema';
import { decisionConfigSchema, newSkillSchema, skillSchema } from 'schemas/skill';
import { taskSchema } from 'schemas/taskSchema';
import { userSchema } from 'schemas/userSchema';
import { skillInputSchema } from 'skills/inputSchema';
import schema from './schema';

// these mutations do no network i/o, but their transitive imports initialize the app's env schema.
const testEnvironment = {
	SITE_URL: 'https://example.test',
	ENV_TYPE: 'development',
	NODE_ENV: 'development',
	BETTER_AUTH_SECRET: 'test-only-secret-with-at-least-32-characters',
	POLAR_ACCESS_TOKEN: 'test',
	POLAR_WEBHOOK_SECRET: 'test',
	POLAR_SUBSCRIPTION_ID: 'test',
	POLAR_FOUNDER_PACK_ID: 'test',
	POLAR_TOP_UP_ID: 'test',
	PAYMENT_ETH_ADDRESS_BASE_CHAIN: 'test',
	ACTION_COST_USD: '0',
	CHAR_PER_TOKEN: '4',
	COST_PREDICTION_MARGIN: '50',
	AUTH_GOOGLE_ID: 'test',
	AUTH_GOOGLE_SECRET: 'test',
	ALLOWED_DOMAINS: 'example.test',
	ALLOWED_EMAILS: 'test@example.test',
	JWT_SESSION_DURATION_MS: '3600000',
	JWT_SESSION_UPDATE_AGE_MS: '60000',
	GROQ_API_KEY: 'test',
	MISTRAL_API_KEY: 'test',
	MOONSHOT_API_KEY: 'test',
};
const previousEnvironment = new Map(Object.keys(testEnvironment).map((key) => [key, process.env[key]]));
Object.assign(process.env, testEnvironment);
const { createSkill, findSkillByOwner, replaceProSkills, updateSkill } = await import('./skills.private');
const { languageModelFrom } = await import('./magicRock.private');
const { modelFrom } = await import('skills/createAITool');
for (const [key, value] of previousEnvironment) {
	if (value === undefined) delete process.env[key];
	else process.env[key] = value;
}

const modules = { './_generated/server.js': () => import('./_generated/server') };
const inputSchema = JSON.stringify({
	$schema: 'https://json-schema.org/draft/2020-12/schema',
	type: 'object',
	properties: { value: { type: 'string', minLength: 1 } },
	required: ['value'],
});
const skill = newSkillSchema.parse({
	key: 'test-skill',
	description: 'test',
	kind: 'hard',
	cost: 0n,
	inputSchema,
	preApprovedCost: 'none',
	config: { url: 'https://example.invalid', method: 'POST', headers: {}, paramMappings: [] },
});
const original = '{"type":"object","properties":{"value":{"type":"string"}}}';

test('stored Mercury selections resolve to a supported model while Mercury is absent from the catalog', () => {
	const mercury = 'inception/mercury-2';
	const storedSkillModel = decisionConfigSchema.shape.model.parse(mercury);
	const storedTaskModel = taskSchema.shape.preferredIntelligence.parse(mercury);

	expect(storedSkillModel).toBe(mercury);
	expect(storedTaskModel).toBe(mercury);
	expect(INTELLIGENCES).not.toHaveProperty(mercury);

	const fixedModel = modelFrom(storedSkillModel, 'openai/gpt-4.1-mini');
	const automaticModel = modelFrom('auto', storedTaskModel);
	expect(fixedModel).toBe(DEFAULT_INTELLIGENCE);
	expect(automaticModel).toBe(DEFAULT_INTELLIGENCE);
	expect(languageModelFrom(automaticModel)).toMatchObject({ modelId: 'deepseek-v4-flash' });
	expect(modelFrom('openai/gpt-4.1-mini', storedTaskModel)).toBe('openai/gpt-4.1-mini');
});

describe('stored skill schema writes', () => {
	test('creation and editing normalize schemas', async () => {
		const t = convexTest(schema, modules);
		const userId = await t.run((ctx) => ctx.db.insert('users', userSchema.parse({})));
		const id = await t.run((ctx) => createSkill(ctx, { userId, skill }));
		const created = await t.run((ctx) => ctx.db.get(id));
		expect(created?.inputSchema).toBe(normalizeSkillSchema(inputSchema));
		await t.run((ctx) => updateSkill(ctx, { userId, skill: { ...skill, description: 'edited' } }));
		const edited = await t.run((ctx) => ctx.db.get(id));
		expect(edited?.description).toBe('edited');
		expect(edited?.inputSchema).toBe(normalizeSkillSchema(inputSchema));
	});

	test('rejects legacy or invalid writes without changing existing documents', async () => {
		const t = convexTest(schema, modules);
		const userId = await t.run((ctx) => ctx.db.insert('users', userSchema.parse({})));
		const id = await t.run((ctx) =>
			ctx.db.insert('skills', {
				...skill,
				owner: userId,
				author: userId,
				inputSchema: normalizeSkillSchema(inputSchema),
			}),
		);
		const before = await t.run((ctx) => ctx.db.get(id));
		if (!before) throw new Error('Missing test skill');
		for (const invalid of [original, '{}', 'broken', '{"x-meseeks-schema-version":2,"type":"string"}']) {
			await expect(
				t.run((ctx) =>
					createSkill(ctx, {
						userId,
						skill: { ...skill, key: 'rejected', inputSchema: invalid },
					}),
				),
			).rejects.toThrow();
			await expect(
				t.run((ctx) =>
					updateSkill(ctx, {
						userId,
						skill: { ...skill, description: 'rejected', inputSchema: invalid },
					}),
				),
			).rejects.toThrow();
		}
		expect(await t.run((ctx) => ctx.db.get(id))).toEqual(before);
		expect(await t.run((ctx) => ctx.db.query('skills').withIndex('by_owner_kind').take(10))).toEqual([before]);
	});

	test('catalog imports normalize schemas atomically', async () => {
		const t = convexTest(schema, modules);
		const catalog = skillSchema.parse({ ...skill, owner: 'isPro', author: 'built-in' });
		const id = await t.run((ctx) => ctx.db.insert('skills', catalog));
		await t.run((ctx) =>
			replaceProSkills(ctx, {
				skills: [catalog, { ...catalog, key: 'new-catalog-skill' }],
			}),
		);
		const existing = await t.run((ctx) => ctx.db.get(id));
		const created = await t.run((ctx) => findSkillByOwner(ctx, { owner: 'isPro', key: 'new-catalog-skill' }));
		expect(existing?.inputSchema).toBe(normalizeSkillSchema(inputSchema));
		expect(created?.inputSchema).toBe(normalizeSkillSchema(inputSchema));
		const before = await t.run((ctx) => ctx.db.query('skills').withIndex('by_owner_kind').take(10));
		await expect(
			t.run((ctx) =>
				replaceProSkills(ctx, {
					skills: [
						{ ...catalog, description: 'must not be applied' },
						{ ...catalog, key: 'invalid', inputSchema: original },
					],
				}),
			),
		).rejects.toThrow();
		expect(await t.run((ctx) => ctx.db.query('skills').withIndex('by_owner_kind').take(10))).toEqual(before);
	});

	test('persisted bigint arguments execute through the same ai sdk validator as JSON input', async () => {
		const t = convexTest(schema, modules);
		const userId = await t.run((ctx) => ctx.db.insert('users', userSchema.parse({})));
		const parameters = z.object({ amount: z.bigint().gt(9007199254740992n) });
		const bigintSkill = newSkillSchema.parse({
			...skill,
			inputSchema: zodToString(parameters),
			config: {
				url: 'https://example.invalid',
				method: 'POST',
				headers: {},
				paramMappings: [],
				body: { template: { amount: 9007199254740993n } },
			},
		});
		const id = await t.run((ctx) => createSkill(ctx, { userId, skill: bigintSkill }));
		await t.run((ctx) => updateSkill(ctx, { userId, skill: { ...bigintSkill, description: 'edited' } }));
		const stored = await t.run((ctx) => ctx.db.get(id));
		if (!stored || stored.kind !== 'hard') throw new Error('Missing test skill');
		expect(stored.config.body?.template?.amount).toBe(9007199254740993n);
		const echo = tool({
			inputSchema: skillInputSchema(stored.inputSchema),
			execute: async (args) => String(parameters.parse(args).amount),
		});
		for (const value of [{ amount: '9007199254740993' }, stored.config.body?.template]) {
			const parsed = await safeValidateTypes({ schema: echo.inputSchema, value });
			if (!parsed.success || !echo.execute) throw new Error('Bigint validation failed');
			const output: unknown[] = [];
			for await (const part of executeTool({
				execute: echo.execute,
				input: parsed.value,
				options: { toolCallId: 'test', messages: [] },
			})) {
				if (part.type === 'final') output.push(part.output);
			}
			expect(output).toEqual(['9007199254740993']);
		}
		for (const amount of ['9007199254740992', 9007199254740992, '1.5']) {
			expect((await safeValidateTypes({ schema: echo.inputSchema, value: { amount } })).success).toBe(false);
		}
	});
});

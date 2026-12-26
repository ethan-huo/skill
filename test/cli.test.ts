import { createClient, verify } from '@celados/argc'
import { beforeAll, describe, expect, test } from 'bun:test'
import {
	mkdir,
	mkdtemp,
	readFile,
	realpath,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { colorizeYaml } from '../src/lib/human-output'
import { estimateSkillListTokens } from '../src/lib/skill-token-estimate'
import { router } from './support/router'
const repositoryRoot = import.meta.dir.replace(/\/test$/, '')

async function runSkill(
	args: string[],
	cwd = repositoryRoot,
	env: Record<string, string> = {},
	stdin?: string,
) {
	const process = Bun.spawn(
		['bun', 'run', join(repositoryRoot, 'src', 'main.ts'), ...args],
		{
			cwd,
			stdin: stdin === undefined ? 'ignore' : new TextEncoder().encode(stdin),
			env: {
				...Bun.env,
				...env,
				NO_COLOR: '1',
			},
			stdout: 'pipe',
			stderr: 'pipe',
		},
	)

	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(process.stdout).text(),
		new Response(process.stderr).text(),
		process.exited,
	])
	return { stdout, stderr, exitCode }
}

const distEntry = join(repositoryRoot, 'dist', 'skill')

// --help and @doc.* are compiled by the Vite build: run the built bundle.
async function runDist(args: string[]) {
	const process = Bun.spawn([distEntry, ...args], {
		cwd: repositoryRoot,
		stdin: 'ignore',
		env: { ...Bun.env, NO_COLOR: '1' },
		stdout: 'pipe',
		stderr: 'pipe',
	})
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(process.stdout).text(),
		new Response(process.stderr).text(),
		process.exited,
	])
	return { stdout, stderr, exitCode }
}

beforeAll(async () => {
	const build = Bun.spawn(['bun', 'run', 'build'], {
		cwd: repositoryRoot,
		stdout: 'ignore',
		stderr: 'pipe',
	})
	const [stderr, exitCode] = await Promise.all([
		new Response(build.stderr).text(),
		build.exited,
	])
	if (exitCode !== 0) throw new Error(`build failed:\n${stderr}`)
}, 120_000)

describe('argc 15 CLI contract', () => {
	test('router schema, positionals, and examples pass verify()', async () => {
		const result = await verify(router, { name: 'skill' })

		expect(result.commands).toBe(11)
		expect(result.examples).toBeGreaterThan(0)
	})

	test('createClient(router) runs typed in-process list calls', async () => {
		const client = createClient(router)
		const result = await client.list({ scope: 'local' })

		expect(Array.isArray(result.skills)).toBe(true)
		expect(result.summary.count).toBe(result.skills.length)
	})

	test('--help leads with the summary and lists commands', async () => {
		const result = await runDist(['--help'])

		expect(result.exitCode).toBe(0)
		expect(result.stderr).toBe('')
		expect(result.stdout).toContain('skill @doc.peek guide.md')
		expect(result.stdout).toContain('- `add` — ')
		expect(result.stdout).toContain('- `favorite.*` (5) — ')
		expect(result.stdout).toContain('- `remove`, `update` (folded)')
	})

	test('@doc.list names guide.md and commands.md', async () => {
		const result = await runDist(['@doc.list'])

		expect(result.exitCode).toBe(0)
		expect(result.stdout).toContain('`guide.md`')
		expect(result.stdout).toContain('`commands.md` (11 commands)')
	})

	test('@doc.toc commands.md folds low-frequency commands; @doc.peek expands them', async () => {
		const toc = await runDist(['@doc.toc', 'commands.md'])
		expect(toc.exitCode).toBe(0)
		expect(toc.stdout).toContain('- `install` — ')
		expect(toc.stdout).toContain('- `remove`, `update` (folded)')

		const peek = await runDist(['@doc.peek', 'commands.md::{favorite,remove}'])
		expect(peek.exitCode).toBe(0)
		expect(peek.stdout).toContain('`favorite.list`')
		expect(peek.stdout).toContain('## `skill remove`')
	})

	test('every @doc.peek ref in guide.md resolves', async () => {
		const guide = await readFile(
			join(repositoryRoot, 'src/docs/guide.md'),
			'utf8',
		)
		const refs = [...guide.matchAll(/skill @doc\.peek '([^']+)'/g)].map(
			(m) => m[1]!,
		)
		expect(refs.length).toBeGreaterThan(0)
		for (const ref of refs) {
			const result = await runDist(['@doc.peek', ref])
			expect(result.exitCode).toBe(0)
			expect(result.stderr).toBe('')
		}
	})

	test('the whole input object may arrive as YAML on stdin', async () => {
		const cwd = await mkdtemp(join(tmpdir(), 'skill-yaml-input-'))
		try {
			const result = await runSkill(['list', '-'], cwd, {}, 'scope: local\n')
			expect(result.stderr).toBe('')
			expect(result.exitCode).toBe(0)

			const bad = await runSkill(['list', '-'], cwd, {}, 'scope: [\n')
			expect(bad.exitCode).toBe(64)
			expect(bad.stderr).toBe('')
			expect(Bun.YAML.parse(bad.stdout)).toMatchObject({
				$skill: { error: { code: 'BAD_INPUT' } },
			})
		} finally {
			await rm(cwd, { recursive: true, force: true })
		}
	})

	test('legacy favorite path reaches the dotted command', async () => {
		const result = await runSkill(['favorite', 'list', '--json'])

		expect(result.exitCode).toBe(0)
		expect(result.stderr).toBe('')
		expect(JSON.parse(result.stdout)).toEqual(expect.any(Array))
	})

	test('handler results are emitted on stdout as YAML', async () => {
		const result = await runSkill(['list'])

		expect(result.exitCode).toBe(0)
		expect(result.stderr).toBe('')
		expect(result.stdout).toContain('skills:')
		expect(result.stdout).toContain('summary:')
		expect(result.stdout).toContain('estimatedTokens:')
	})

	test('list exposes readable absolute SKILL.md paths for local and global skills', async () => {
		const root = join(tmpdir(), `skill-cli-list-${crypto.randomUUID()}`)
		const project = join(root, 'project')
		const home = join(root, 'home')
		const source = join(root, 'source')
		const content = '---\nname: example\ndescription: Example skill\n---\n'
		try {
			await mkdir(source, { recursive: true })
			await writeFile(join(source, 'SKILL.md'), content)
			for (const base of [project, home]) {
				const skills = join(base, '.agents', 'skills')
				await mkdir(skills, { recursive: true })
				await symlink(source, join(skills, 'example.repo.owner'))
			}
			const localFile = join(
				await realpath(project),
				'.agents',
				'skills',
				'example.repo.owner',
				'SKILL.md',
			)
			const globalFile = join(
				home,
				'.agents',
				'skills',
				'example.repo.owner',
				'SKILL.md',
			)
			for (const [args, expected] of [
				[
					['list'],
					[
						{ id: 'gh:owner/repo/example', scope: 'global', file: globalFile },
						{ id: 'gh:owner/repo/example', scope: 'local', file: localFile },
					],
				],
				[
					['list', '--scope', 'local'],
					[{ id: 'gh:owner/repo/example', scope: 'local', file: localFile }],
				],
				[
					['list', '--scope', 'global'],
					[{ id: 'gh:owner/repo/example', scope: 'global', file: globalFile }],
				],
				[
					['list', "{ scope: 'global' }"],
					[{ id: 'gh:owner/repo/example', scope: 'global', file: globalFile }],
				],
			] as const) {
				const result = await runSkill([...args], project, { HOME: home })
				expect(result.exitCode).toBe(0)
				expect(result.stderr).toBe('')
				expect(Bun.YAML.parse(result.stdout)).toEqual({
					skills: expected.map((entry) => ({
						...entry,
						description: 'Example skill',
					})),
					summary: {
						count: expected.length,
						estimatedTokens: 6 * expected.length,
					},
				})
				for (const { file } of expected) {
					expect(await readFile(file, 'utf8')).toBe(content)
				}
			}
			await rm(join(project, '.agents', 'skills', 'example.repo.owner'))
			const empty = await runSkill(['list', '--scope', 'local'], project, {
				HOME: home,
			})
			expect(empty.exitCode).toBe(0)
			expect(Bun.YAML.parse(empty.stdout)).toEqual({
				skills: [],
				summary: { count: 0, estimatedTokens: 0 },
			})
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})

	test('list counts managed maps once, reads map frontmatter, tolerates damaged metadata, and flags maps without a valid description', async () => {
		const valid =
			'Routes the owner/repo toolkit for release automation. Use when the user mentions releases or deploys.'
		const mapTokens = estimateSkillListTokens([
			{ name: 'router', description: valid },
		])
		const root = join(tmpdir(), `skill-cli-maps-${crypto.randomUUID()}`)
		const project = join(root, 'project')
		const home = join(root, 'home')
		const base = join(project, '.agents', 'skills')
		const map = join(base, 'map-repo-owner')
		try {
			await mkdir(map, { recursive: true })
			await mkdir(home, { recursive: true })
			await writeFile(
				join(base, 'manifest.json'),
				JSON.stringify({
					version: 3,
					items: [{ type: 'map', repo: 'owner/repo', description: valid }],
				}),
			)
			const file = join(await realpath(map), 'SKILL.md')
			const list = async (scope = 'local') => {
				const result = await runSkill(['list', '--scope', scope], project, {
					HOME: home,
				})
				expect(result.exitCode).toBe(0)
				expect(result.stderr).toBe('')
				return Bun.YAML.parse(result.stdout) as {
					skills: {
						id: string
						scope: string
						file: string
						description: string
					}[]
					problems?: { file: string; problem: string; fix: string }[]
					summary: { count: number; estimatedTokens: number }
				}
			}
			await writeFile(file, `---\nname: router\ndescription: ${valid}\n---\n`)
			expect(await list()).toEqual({
				skills: [
					{ id: 'owner/repo', scope: 'local', file, description: valid },
				],
				summary: { count: 1, estimatedTokens: mapTokens },
			})
			expect(await list('global')).toEqual({
				skills: [],
				summary: { count: 0, estimatedTokens: 0 },
			})
			const inline = join(base, 'map-inline-owner')
			await mkdir(inline)
			await writeFile(join(inline, 'SKILL.md'), '---\nname: inline\n---\n')
			const source = join(root, '.skills', 'other', 'repo', 'example')
			await mkdir(source, { recursive: true })
			await writeFile(
				join(source, 'SKILL.md'),
				'---\nname: example\ndescription: Example skill\n---\n',
			)
			await symlink(source, join(base, 'example.repo.other'))
			expect((await list()).summary).toEqual({
				count: 2,
				estimatedTokens: mapTokens + 6,
			})
			await writeFile(file, '---\nname: [broken\n---\n')
			expect((await list()).skills).toContainEqual({
				id: 'owner/repo',
				scope: 'local',
				file,
				description: '',
			})
			await rm(file)
			expect((await list()).summary).toEqual({
				count: 1,
				estimatedTokens: 6,
			})
			await mkdir(file)
			expect((await list()).summary.count).toBe(1)
			await rm(file, { recursive: true })
			await writeFile(file, `---\nname: router\ndescription: ${valid}\n---\n`)
			expect((await list()).summary.count).toBe(2)
			const removed = await runSkill(['remove', 'owner/repo'], project, {
				HOME: home,
			})
			expect(removed.exitCode).toBe(0)
			expect((await list()).summary.count).toBe(1)
			const globalBase = join(home, '.agents', 'skills')
			const globalMap = join(globalBase, 'map-repo-owner')
			await mkdir(globalMap, { recursive: true })
			await writeFile(
				join(globalBase, 'manifest.json'),
				JSON.stringify({
					version: 3,
					items: [{ type: 'map', repo: 'owner/repo' }],
				}),
			)
			await writeFile(
				join(globalMap, 'SKILL.md'),
				'---\nname: router\ndescription: Legacy intent\n---\n',
			)
			const legacy = await list('global')
			expect(legacy.skills).toEqual([
				{
					id: 'owner/repo',
					scope: 'global',
					file: join(globalMap, 'SKILL.md'),
					description: 'Legacy intent',
				},
			])
			expect(legacy.problems).toHaveLength(1)
			expect(legacy.problems![0]!.problem).toContain('missing')
			expect(legacy.problems![0]!.fix).toContain(
				"skill install \"{ repo: ['owner/repo'], map: true, description:",
			)
			expect((await list()).summary.count).toBe(1)
			const combined = await runSkill(['list'], project, { HOME: home })
			expect(combined.exitCode).toBe(0)
			expect(Bun.YAML.parse(combined.stdout)).toMatchObject({
				summary: { count: 2 },
			})
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})

	test('list rejects unsupported scopes', async () => {
		for (const args of [
			['list', '--scope', 'all'],
			['list', "{ scope: 'all' }"],
		]) {
			const result = await runSkill(args)
			expect(result.exitCode).toBe(64)
			expect(result.stderr).toBe('')
			expect(Bun.YAML.parse(result.stdout)).toMatchObject({
				$skill: {
					error: { code: 'INVALID_INPUT', issues: [{ at: 'scope' }] },
				},
			})
		}
	})

	test('accepts --no-color on human command syntax', async () => {
		const result = await runSkill(['list', '--no-color'])

		expect(result.exitCode).toBe(0)
		expect(result.stderr).toBe('')
		expect(result.stdout).toContain('summary:')
		expect(result.stdout).not.toContain('\x1b[')
	})

	test('renders YAML scalars with terminal colors', () => {
		const rendered = colorizeYaml(
			'skills:\n  - id: gh:owner/repo/skill\nsummary:\n  count: 3\n',
		)

		expect(rendered).toContain('\x1b[36m 3\x1b[0m')
	})

	test('enables colored output when the CLI runs inside a PTY', async () => {
		let output = ''
		const decoder = new TextDecoder()
		await using terminal = new Bun.Terminal({
			cols: 120,
			rows: 40,
			data(_terminal, data) {
				output += decoder.decode(data, { stream: true })
			},
		})
		const process = Bun.spawn(
			['bun', 'run', join(repositoryRoot, 'src', 'main.ts'), 'list'],
			{
				cwd: repositoryRoot,
				env: {
					...Bun.env,
					NO_COLOR: '',
					TERM: 'xterm-256color',
				},
				terminal,
			},
		)

		expect(await process.exited).toBe(0)
		expect(output).toContain('\x1b[2mskills:\x1b[0m')
	})

	test('favorite --help shows group help instead of rewriting to a dotted path', async () => {
		const result = await runSkill(['favorite', '--help'])

		expect(result.exitCode).toBe(0)
		expect(result.stderr).toBe('')
		expect(result.stdout).toContain('favorite')
	})

	test('update exits 1 on CLI partial failures without mutating process.exitCode in createClient', async () => {
		const root = join(tmpdir(), `skill-cli-update-fail-${crypto.randomUUID()}`)
		const project = join(root, 'project')
		const skillsDir = join(project, '.agents', 'skills')
		await mkdir(skillsDir, { recursive: true })
		await writeFile(
			join(skillsDir, 'manifest.json'),
			JSON.stringify({
				version: 3,
				items: [
					{
						type: 'skills',
						repo: 'acme/missing-repo',
						skills: [{ id: 'demo', source: 'demo' }],
					},
				],
			}),
		)

		const gitEnv = {
			HOME: root,
			GIT_ALLOW_PROTOCOL: 'file',
			GIT_CONFIG_COUNT: '1',
			GIT_CONFIG_KEY_0: `url.file://${join(root, 'does-not-exist')}.insteadOf`,
			GIT_CONFIG_VALUE_0: 'https://github.com/acme/missing-repo.git',
		}

		try {
			const cliResult = await runSkill(
				['update', '--concurrency', '1', '--no-progress'],
				project,
				gitEnv,
			)
			expect(cliResult.exitCode).toBe(1)
			const parsed = Bun.YAML.parse(cliResult.stdout) as {
				failures: Array<{ id: string }>
			}
			expect(parsed.failures).toHaveLength(1)
			expect(parsed.failures[0]!.id).toBe('repo:acme/missing-repo')

			const script = [
				`import { createClient } from '@celados/argc';`,
				`import { router } from ${JSON.stringify(join(repositoryRoot, 'test', 'support', 'router.ts'))};`,
				`process.chdir(${JSON.stringify(project)});`,
				`const client = createClient(router);`,
				`const res = await client.update({ concurrency: 1, progress: false });`,
				`console.log(JSON.stringify({ failures: res.failures.length, exitCode: process.exitCode ?? 0 }));`,
			].join('\n')
			const proc = Bun.spawn(['bun', '-e', script], {
				cwd: repositoryRoot,
				env: { ...Bun.env, ...gitEnv },
				stdout: 'pipe',
				stderr: 'pipe',
			})
			const [stdout, exitCode] = await Promise.all([
				new Response(proc.stdout).text(),
				proc.exited,
			])
			expect(exitCode).toBe(0)
			expect(JSON.parse(stdout)).toEqual({ failures: 1, exitCode: 0 })
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})

	test('add rejects local paths through the real CLI', async () => {
		const root = join(tmpdir(), `skill-cli-fs-${crypto.randomUUID()}`)
		const source = join(root, 'agents', 'skills', 'cx')
		const project = join(root, 'project')
		await mkdir(source, { recursive: true })
		await mkdir(project, { recursive: true })
		await writeFile(join(source, 'SKILL.md'), '---\nname: cx\n---\n')

		try {
			const result = await runSkill(
				['add', join(root, 'agents', 'skills')],
				project,
				{
					HOME: root,
				},
			)
			expect(result.exitCode).toBe(1)
			expect(Bun.YAML.parse(result.stderr)).toMatchObject({
				$skill: {
					error: {
						code: 'INVALID_REPO',
						message: expect.stringContaining('Unsupported repository format'),
					},
				},
			})
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})
})

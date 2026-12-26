import { describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { normalizeArgv } from '../src/lib/normalize-argv'

const repositoryRoot = import.meta.dir.replace(/\/test$/, '')

async function runSkill(
	args: string[],
	cwd = repositoryRoot,
	env: Record<string, string> = {},
) {
	const proc = Bun.spawn(
		['bun', 'run', join(repositoryRoot, 'src', 'main.ts'), ...args],
		{
			cwd,
			stdin: 'ignore',
			env: { ...Bun.env, ...env, NO_COLOR: '1' },
			stdout: 'pipe',
			stderr: 'pipe',
		},
	)
	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	])
	return { stdout, stderr, exitCode }
}

describe('skill CLI audit fixes (#11, #12)', () => {
	test('#11: list returns canonical id and scope for skills and maps', async () => {
		const root = await mkdtemp(join(tmpdir(), 'skill-audit-list-'))
		const project = join(root, 'project')
		const home = join(root, 'home')
		const source = join(root, 'source')
		try {
			await mkdir(source, { recursive: true })
			await writeFile(
				join(source, 'SKILL.md'),
				'---\nname: audit\ndescription: Audit skill\n---\n',
			)
			const localSkills = join(project, '.agents', 'skills')
			await mkdir(join(localSkills, 'map-toolkit-acme'), { recursive: true })
			await mkdir(home, { recursive: true })
			await symlink(source, join(localSkills, 'audit-acme'))
			await writeFile(
				join(localSkills, 'map-toolkit-acme', 'SKILL.md'),
				'---\nname: map-toolkit-acme\ndescription: Routes acme/toolkit skills for audits. Use when running audits.\n---\n',
			)
			await writeFile(
				join(localSkills, 'manifest.json'),
				JSON.stringify({
					version: 3,
					items: [
						{
							type: 'skills',
							repo: 'acme/repo',
							skills: [{ id: 'audit', source: 'skills/audit' }],
						},
						{
							type: 'map',
							repo: 'acme/toolkit',
							description:
								'Routes acme/toolkit skills for audits. Use when running audits.',
						},
					],
				}),
			)

			const res = await runSkill(['list', '--scope', 'local'], project, {
				HOME: home,
			})
			expect(res.exitCode, res.stderr).toBe(0)
			const parsed = Bun.YAML.parse(res.stdout) as {
				skills: Array<{
					id?: string
					scope?: string
					file: string
					description: string
				}>
			}
			expect(parsed.skills).toEqual([
				expect.objectContaining({
					id: 'gh:acme/repo/skills/audit',
					scope: 'local',
				}),
				expect.objectContaining({
					id: 'acme/toolkit',
					scope: 'local',
				}),
			])
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})

	test('#12: favorite.remove allows omitted ids (defaults to []) instead of exit 64', async () => {
		const home = await mkdtemp(join(tmpdir(), 'skill-audit-favrm-'))
		try {
			const res = await runSkill(['favorite.remove'], home, { HOME: home })
			expect(res.exitCode, res.stdout + res.stderr).toBe(0)
			expect(Bun.YAML.parse(res.stdout)).toEqual({ removed: [], missing: [] })
		} finally {
			await rm(home, { recursive: true, force: true })
		}
	})

	test('#12: normalizeArgv does not turn -h into --repo -h on variadic commands', () => {
		expect(normalizeArgv(['install', '-h'])).toEqual(['install', '--help'])
		expect(normalizeArgv(['remove', '-h'])).toEqual(['remove', '--help'])
		expect(normalizeArgv(['favorite.install', '-h'])).toEqual([
			'favorite.install',
			'--help',
		])
	})

	test('#12: domain errors carry structured codes and current argc 15 hints', async () => {
		const home = await mkdtemp(join(tmpdir(), 'skill-audit-errs-'))
		const project = join(home, 'proj')
		await mkdir(project, { recursive: true })
		try {
			const mapNoRepo = await runSkill(['install', '{ map: true }'], project, {
				HOME: home,
			})
			expect(mapNoRepo.exitCode).toBe(1)
			const mapErr = Bun.YAML.parse(mapNoRepo.stderr) as {
				$skill: { error: { code: string; message: string } }
			}
			expect(mapErr.$skill.error.code).toBe('INVALID_OPTIONS')
			expect(mapErr.$skill.error.message).not.toContain('--map')

			const notInstalled = await runSkill(
				['remove', "{ repo: ['acme/missing'] }"],
				project,
				{ HOME: home },
			)
			expect(notInstalled.exitCode).toBe(1)
			expect(Bun.YAML.parse(notInstalled.stderr)).toMatchObject({
				$skill: { error: { code: 'NOT_INSTALLED' } },
			})

			const favMiss = await runSkill(
				['favorite.install', "{ ids: ['acme/missing'] }"],
				project,
				{ HOME: home },
			)
			expect(favMiss.exitCode).toBe(1)
			const favMissErr = Bun.YAML.parse(favMiss.stderr) as {
				$skill: { error: { code: string; message: string } }
			}
			expect(favMissErr.$skill.error.code).toBe('FAVORITE_NOT_FOUND')
			expect(favMissErr.$skill.error.message).toContain('skill favorite.list')

			const favNoTty = await runSkill(['favorite.install', '{}'], project, {
				HOME: home,
			})
			expect(favNoTty.exitCode).toBe(1)
			const favTtyErr = Bun.YAML.parse(favNoTty.stderr) as {
				$skill: { error: { code: string; message: string } }
			}
			expect(favTtyErr.$skill.error.code).toBe('TTY_REQUIRED')
			expect(favTtyErr.$skill.error.message).toContain('skill favorite.install')
		} finally {
			await rm(home, { recursive: true, force: true })
		}
	})
})

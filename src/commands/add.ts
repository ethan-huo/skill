import * as v from 'valibot'

import type { AddInput } from '../types'

import { installRepoSkills } from '../lib/add-skills'
import { SkillError } from '../lib/errors'
import { formatGitHubSkillId } from '../lib/skill-ref'
import { parseSkillSelectors } from '../lib/skill-selector'
import { resolveSourceTarget } from '../lib/source-ref'
import { scoped } from './shared'

export async function runAdd(args: { input: AddInput }) {
	const input = args.input
	const target = resolveSourceTarget(input.repo)
	const repo = target.repo
	const selectors = normalizeSelectors(input.skills, target.skill)
	const result = await installRepoSkills({
		cwd: process.cwd(),
		global: input.global,
		repo,
		selectors,
		sourcePath: target.sourcePath,
		description: input.description,
	})

	if (result.kind === 'map') {
		return {
			kind: 'map' as const,
			repo: repo.display,
			installRoot: result.installRoot,
			skills: result.mappedSkills.map((skill) => skill.relativeDir),
		}
	}

	return {
		kind: 'skills' as const,
		repo: repo.display,
		installRoot: result.installRoot,
		skills: result.installedSkills.map((skill) =>
			formatGitHubSkillId(repo, skill.sourceDir),
		),
		skipped: result.skipped,
	}
}

function normalizeSelectors(value: string, shorthandSkill?: string) {
	const explicitSelectors = parseSkillSelectors(value)
	if (!shorthandSkill) {
		return explicitSelectors
	}

	if (explicitSelectors.length === 0) {
		return [{ skill: shorthandSkill }]
	}

	if (
		explicitSelectors.length === 1 &&
		explicitSelectors[0]!.skill === shorthandSkill &&
		!explicitSelectors[0]!.variant
	) {
		return explicitSelectors
	}

	throw new SkillError(
		'INVALID_OPTIONS',
		`Conflicting skill selectors: repo shorthand requested "${shorthandSkill}" but skills provided "${value}".`,
	)
}

export default scoped.command(
	{
		description: 'Install skills from a GitHub repository',
		examples: [
			`skill add "{ repo: 'pbakaus/impeccable/audit' }"`,
			`skill add "{ repo: 'ethan-huo/agents', skills: 'core/{cx,fp-thinking},codex/pacer' }"`,
		],
		positional: ['repo'],
		input: v.object({
			repo: v.pipe(
				v.string(),
				v.description(
					'GitHub repository ref (owner/repo, owner/repo/skill) or canonical gh:<owner>/<repo>/<source-path> skill ID',
				),
			),
			skills: v.optional(
				v.pipe(
					v.string(),
					v.description(
						'Select skills with skill, variant/skill, or variant/{skill,...} expressions',
					),
				),
				'',
			),
			description: v.optional(
				v.pipe(
					v.string(),
					v.description(
						'Repo map description you write: what the skills do + "Use when ..." triggers (60-1024 chars). Required for a map; reused from the manifest on update.',
					),
				),
				'',
			),
		}),
	},
	runAdd,
)

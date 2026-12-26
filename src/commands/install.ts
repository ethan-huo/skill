import * as v from 'valibot'

import type { InstallInput } from '../types'

import { installRepoSkills } from '../lib/add-skills'
import { SkillError } from '../lib/errors'
import {
	installProjectRepoMap,
	restoreGlobalSkills,
	restoreProjectSkills,
} from '../lib/project-skills'
import { formatGitHubSkillId } from '../lib/skill-ref'
import { parseSkillSelectors } from '../lib/skill-selector'
import { resolveSourceTarget } from '../lib/source-ref'
import { scoped } from './shared'

export async function runInstall(args: { input: InstallInput }) {
	const input = args.input
	if (input.map && input.repo.length === 0) {
		throw new SkillError(
			'INVALID_OPTIONS',
			'Install with map: true requires a repository ref.',
		)
	}

	if (input.global && input.map) {
		throw new SkillError(
			'INVALID_OPTIONS',
			'Install with global: true does not support map: true.',
		)
	}

	if (input.description && !input.map) {
		throw new SkillError(
			'INVALID_OPTIONS',
			'Install description only applies when map: true.',
		)
	}

	if (input.repo.length === 0) {
		return restoreLinks(input.global)
	}

	if (input.repo.length > 1) {
		throw new SkillError(
			'INVALID_OPTIONS',
			'Install accepts at most one repository ref. Use skills to select multiple skills.',
		)
	}

	const target = resolveSourceTarget(input.repo[0]!)
	if (input.map) {
		if (
			target.skill ||
			target.sourcePath ||
			normalizeSelectors(input.skills).length > 0
		) {
			throw new SkillError(
				'INVALID_OPTIONS',
				'Install with map: true accepts a repository ref only; do not pass a skill selector.',
			)
		}

		const { installRoot, mappedSkills } = await installProjectRepoMap({
			cwd: process.cwd(),
			repo: target.repo,
			description: input.description,
		})
		return {
			kind: 'map' as const,
			repo: target.repo.display,
			installRoot,
			skills: mappedSkills.map((skill) => skill.relativeDir),
		}
	}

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

async function restoreLinks(global: boolean) {
	const result = global
		? await restoreGlobalSkills(process.cwd())
		: await restoreProjectSkills(process.cwd())
	return {
		kind: 'restore' as const,
		scope: global ? ('global' as const) : ('local' as const),
		...result,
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
		description:
			'Install GitHub skills, or restore links from the scope manifest',
		examples: [
			`skill install "{ repo: ['ethan-huo/agents'], skills: 'cx,fp-thinking' }"`,
			`skill install "{ repo: ['Owl-Listener/designer-skills'], map: true, description: 'Design critique, color, type and layout skills. Use when reviewing or building UI visuals.' }"`,
		],
		input: v.object({
			repo: v.optional(
				v.pipe(
					v.array(v.string()),
					v.description(
						'GitHub repository ref or canonical gh: skill ID; at most one source is accepted',
					),
				),
				[],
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
			map: v.optional(
				v.pipe(
					v.boolean(),
					v.description(
						'Install a repo map: one routing skill for the whole repo',
					),
				),
				false,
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
	runInstall,
)

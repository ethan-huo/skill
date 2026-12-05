import { defineBase, defineRouter, group } from '@celados/argc'
import { toStandardJsonSchema } from '@valibot/to-json-schema'
import * as v from 'valibot'

import { runAdd } from './commands/add'
import { runFavoriteAdd } from './commands/favorite/add'
import { runFavoriteInstall } from './commands/favorite/install'
import { runFavoriteList } from './commands/favorite/list'
import { runFavoriteRefresh } from './commands/favorite/refresh'
import { runFavoriteRemove } from './commands/favorite/remove'
import { runFind } from './commands/find'
import { runInstall } from './commands/install'
import { runList } from './commands/list'
import { runRemove } from './commands/remove'
import { runUpdate } from './commands/update'

const globalFlag = v.optional(
	v.pipe(
		v.boolean(),
		v.description("Use the user's global skill root instead of the project"),
	),
	false,
)

const base = defineBase({
	jsonSchema: toStandardJsonSchema,
})

const scoped = base.input({
	global: globalFlag,
})

type CreateRouterOptions = {
	onPartialFailure?: () => void
}

export function createRouter(options: CreateRouterOptions = {}) {
	return defineRouter({
		add: scoped.command(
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
		),

		find: base.command(
			{
				description: 'Search published skills',
				positional: ['query'],
				input: v.object({
					query: v.string(),
					limit: v.optional(v.pipe(v.number(), v.minValue(1))),
				}),
			},
			runFind,
		),

		favorite: group(
			{
				description: 'Manage favorite repository and skill refs',
				visibility: 'fold',
			},
			{
				add: base.command(
					{
						description: 'Save favorite repository or skill refs',
						input: v.object({
							ids: v.array(v.string()),
						}),
					},
					runFavoriteAdd,
				),

				remove: base.command(
					{
						description: 'Remove favorite repository or skill refs',
						input: v.object({
							ids: v.array(v.string()),
						}),
					},
					({ input }) => runFavoriteRemove({ input }),
				),

				list: base.command(
					{
						description: 'List saved favorite repository and skill refs',
						input: v.object({
							json: v.optional(
								v.pipe(
									v.boolean(),
									v.description('Print JSON instead of YAML'),
								),
								false,
							),
						}),
					},
					runFavoriteList,
				),

				refresh: base.command(
					{
						description:
							'Refresh favorite metadata and remove refs that no longer exist upstream',
					},
					() => runFavoriteRefresh({ input: {} }),
				),

				install: scoped.command(
					{
						description:
							'Install favorites, or open an interactive selector when ids are omitted',
						input: v.object({
							ids: v.optional(v.array(v.string()), []),
						}),
					},
					runFavoriteInstall,
				),
			},
		),

		install: scoped.command(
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
		),

		remove: scoped.command(
			{
				description:
					'Remove installed GitHub repositories and skills; global repo removal also purges cache and favorites',
				visibility: 'fold',
				input: v.object({
					repo: v.optional(v.array(v.string()), []),
				}),
			},
			({ input }) => runRemove({ input }),
		),

		list: base.command(
			{
				description:
					'List local and global installed skills with absolute SKILL.md file paths',
				input: v.object({
					scope: v.optional(v.picklist(['global', 'local'])),
				}),
			},
			runList,
		),

		update: base.command(
			{
				description:
					'Update shared source skill caches and reconcile visible links',
				visibility: 'fold',
				input: v.object({
					concurrency: v.optional(v.pipe(v.number(), v.minValue(1)), 8),
					progress: v.optional(
						v.pipe(v.boolean(), v.description('Show progress on stderr')),
						true,
					),
				}),
			},
			async (args) => {
				const result = await runUpdate(args)
				if (result.failures.length > 0) {
					options.onPartialFailure?.()
				}
				return result
			},
		),
	})
}

export const router = createRouter()

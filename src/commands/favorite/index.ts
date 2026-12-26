import { group } from '@celados/argc'
import * as v from 'valibot'

import { base, scoped } from '../shared'
import { runFavoriteAdd } from './add'
import { runFavoriteInstall } from './install'
import { runFavoriteList } from './list'
import { runFavoriteRefresh } from './refresh'
import { runFavoriteRemove } from './remove'

export default group(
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
					ids: v.optional(v.array(v.string()), []),
				}),
			},
			({ input }) => runFavoriteRemove({ input }),
		),

		list: base.command(
			{
				description: 'List saved favorite repository and skill refs',
				input: v.object({
					json: v.optional(
						v.pipe(v.boolean(), v.description('Print JSON instead of YAML')),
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
)

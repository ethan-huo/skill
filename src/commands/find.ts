import * as v from 'valibot'

import type { FindInput } from '../types'

import { searchSkills } from '../lib/find-skills'
import { base } from './shared'

export async function runFind(args: { input: FindInput }) {
	const input = args.input
	return searchSkills(input.query, { limit: input.limit })
}

export default base.command(
	{
		description: 'Search published skills',
		positional: ['query'],
		input: v.object({
			query: v.string(),
			limit: v.optional(v.pipe(v.number(), v.minValue(1))),
		}),
	},
	runFind,
)

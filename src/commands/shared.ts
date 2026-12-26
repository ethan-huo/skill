import { defineBase, domainError } from '@celados/argc'
import { toStandardJsonSchema } from '@valibot/to-json-schema'
import * as v from 'valibot'

import { SkillError } from '../lib/errors'

// Shared by every command module; keep it light: each lazy group loads it.

export const base = defineBase({
	jsonSchema: toStandardJsonSchema,
	mapError: (err) =>
		err instanceof SkillError ? domainError(err.code, err.message) : undefined,
})

/** Commands that act on the project root or, with `global`, the user's root. */
export const scoped = base.input({
	global: v.optional(
		v.pipe(
			v.boolean(),
			v.description("Use the user's global skill root instead of the project"),
		),
		false,
	),
})

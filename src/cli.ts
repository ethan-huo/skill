#!/usr/bin/env -S bun --no-env-file
import { createCli } from '@celados/argc'

import packageJson from '../package.json' with { type: 'json' }
import { installHumanOutput } from './lib/human-output'
import { normalizeArgv } from './lib/normalize-argv'
import { createRouter } from './router'
import { embedSkill } from './skill.embed.ts' with { type: 'macro' }

let partialFailure = false
const app = createCli(
	createRouter({
		onPartialFailure: () => {
			partialFailure = true
		},
	}),
	{
		name: 'skill',
		version: packageJson.version,
		description: 'Install and remove agent skills from GitHub repositories.',
		skill: embedSkill(),
	},
)

const argv = normalizeArgv(process.argv.slice(2))
installHumanOutput()

const code = await app.run(argv)
process.exit(code || (partialFailure ? 1 : 0))

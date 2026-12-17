#!/usr/bin/env -S bun --no-env-file
import app from './index.ts'
import { hasPartialFailure } from './lib/exit-status.ts'
import { installHumanOutput } from './lib/human-output.ts'
import { normalizeArgv } from './lib/normalize-argv.ts'

installHumanOutput()

const code = await app.run(normalizeArgv(process.argv.slice(2)))
process.exit(code || (hasPartialFailure() ? 1 : 0))

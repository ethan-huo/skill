import { defineArgc } from '@celados/argc'

import packageJson from '../package.json' with { type: 'json' }

// The whole CLI in one declaration. Every command loads lazily, so `--help`
// and `@doc.*` initialize no command module.
export default defineArgc({
	name: 'skill',
	version: packageJson.version,
	description: packageJson.description,
	summary: `Installs agent skills from GitHub into this project's \`.agents/skills\` (or the global root). Goal: the right few skills with the least machinery.

- Which skills to pick, install, or remove → read \`guide.md\`
- Start from \`favorite.list\`; \`find\` only when favorites don't cover the task
- Pass \`skills\` to stay non-interactive; local by default, \`global\` only on request
- Success is YAML on stdout; progress and prompts go to stderr

Before your first install: \`skill @doc.peek guide.md\` and \`skill @doc.peek 'commands.md::{add,install,list}'\`.`,
	docs: ['./docs/**/*.md'],
	commands: {
		add: () => import('./commands/add.ts'),
		find: () => import('./commands/find.ts'),
		favorite: () => import('./commands/favorite/index.ts'),
		install: () => import('./commands/install.ts'),
		remove: () => import('./commands/remove.ts'),
		list: () => import('./commands/list.ts'),
		update: () => import('./commands/update.ts'),
	},
})

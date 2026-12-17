import { defineRouter } from '@celados/argc'

import add from '../../src/commands/add'
import favorite from '../../src/commands/favorite/index'
import find from '../../src/commands/find'
import install from '../../src/commands/install'
import list from '../../src/commands/list'
import remove from '../../src/commands/remove'
import update from '../../src/commands/update'

/** The eager router `src/index.ts` loads lazily, for in-process `createClient` / `verify`. */
export const router = defineRouter({
	add,
	find,
	favorite,
	install,
	remove,
	list,
	update,
})

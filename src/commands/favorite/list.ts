import { out } from '@celados/argc'

import type { FavoriteListInput } from '../../types'

import { listFavorites } from '../../lib/favorites'

export async function runFavoriteList(args: { input: FavoriteListInput }) {
	const favorites = await listFavorites()
	if (args.input.json) {
		return out.json(favorites)
	}

	return favorites
}

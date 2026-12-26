type SkillErrorCode =
	| 'INVALID_REPO'
	| 'INVALID_OPTIONS'
	| 'NOT_INSTALLED'
	| 'FAVORITE_NOT_FOUND'
	| 'TTY_REQUIRED'
	| 'INVALID_MAP_DESCRIPTION'

export class SkillError extends Error {
	readonly code: SkillErrorCode

	constructor(code: SkillErrorCode, message: string) {
		super(message)
		this.name = 'SkillError'
		this.code = code
	}
}

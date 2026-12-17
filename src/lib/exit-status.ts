let partialFailure = false

/** A command finished but some items failed: the process must still exit 1. */
export function markPartialFailure(): void {
	partialFailure = true
}

export function hasPartialFailure(): boolean {
	return partialFailure
}

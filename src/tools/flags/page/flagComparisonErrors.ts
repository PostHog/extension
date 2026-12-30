// No imports, so other modules can recognize these errors without loading the comparison code.

export class FlagOverridesChangedError extends Error {
    constructor() {
        super('The flag overrides changed during the comparison')
        this.name = 'FlagOverridesChangedError'
    }
}

export class CaptureStillRunningError extends Error {
    constructor() {
        super('An earlier page capture is still running')
        this.name = 'CaptureStillRunningError'
    }
}

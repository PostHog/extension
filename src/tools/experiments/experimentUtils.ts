import { Experiment, ExperimentStatus } from '~/types'

// Splits the traffic the way the PostHog app does, so both show the same percentages.
export function percentageDistribution(variantCount: number): number[] {
    const basePercentage = Math.floor(100 / variantCount)
    const percentages = Array(variantCount).fill(basePercentage)

    // try to equally distribute `remaining` across variants
    let remaining = 100 - basePercentage * variantCount
    for (let i = 0; remaining > 0; i++, remaining--) {
        percentages[i] += 1
    }

    return percentages
}

type ExperimentStatusInput = Pick<Experiment, 'status' | 'start_date' | 'end_date'> | null | undefined

function getExperimentStatus(experiment: ExperimentStatusInput): ExperimentStatus {
    if (!experiment) {
        return ExperimentStatus.Draft
    }

    if (experiment.status) {
        return experiment.status
    }

    if (experiment.end_date) {
        return ExperimentStatus.Stopped
    }

    if (experiment.start_date) {
        return ExperimentStatus.Running
    }

    return ExperimentStatus.Draft
}

export function isLaunched(experiment: ExperimentStatusInput): boolean {
    return getExperimentStatus(experiment) !== ExperimentStatus.Draft
}

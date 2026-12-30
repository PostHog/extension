export function getHeatMapHue(count: number, maxCount: number): number {
    if (maxCount === 0) {
        return 60
    }

    return 60 - (count / maxCount) * 40
}

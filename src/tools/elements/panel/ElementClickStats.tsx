import { Text } from '@posthog/quill'

function ElementStatistic({ title, value }: { title: string; value: string | number }): JSX.Element {
    return (
        <div>
            <Text size="xs" variant="muted">
                {title}
            </Text>
            <Text size="lg" weight="medium" className="wrap-anywhere tabular-nums" translate="no">
                {value}
            </Text>
        </div>
    )
}

interface ElementClickStatsProps {
    count: number
    totalCount: number
    rank?: number
    clickCount?: number
    rageclickCount?: number
    deadclickCount?: number
}

export function ElementClickStats({
    count,
    totalCount,
    rank,
    clickCount,
    rageclickCount,
    deadclickCount,
}: ElementClickStatsProps): JSX.Element {
    const percentage = totalCount === 0 ? '?' : Math.round((count / totalCount) * 10000) / 100
    return (
        <div className="grid grid-cols-2 gap-2">
            <ElementStatistic title="Clicks" value={`${count}/${totalCount} (${percentage}%)`} />
            {rank !== undefined && <ElementStatistic title="Ranking" value={`#${rank}`} />}
            {clickCount !== undefined && <ElementStatistic title="Autocapture clicks" value={clickCount} />}
            {rageclickCount !== undefined && <ElementStatistic title="Rageclicks" value={rageclickCount} />}
            {deadclickCount !== undefined && <ElementStatistic title="Dead clicks" value={deadclickCount} />}
        </div>
    )
}

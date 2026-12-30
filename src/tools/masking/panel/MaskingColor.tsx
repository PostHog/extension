export function MaskingColor({ color }: { color: string }): JSX.Element {
    return (
        <svg aria-hidden className="size-3.5 rounded border">
            <rect width="100%" height="100%" fill={color} />
        </svg>
    )
}

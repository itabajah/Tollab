/** The looks to choose from in Settings. The first is the one everyone starts with. */
export const STYLES = ['classic', 'petrol', 'pomegranate', 'tiles', 'ink', 'lilac'] as const

export type Style = (typeof STYLES)[number]

export const isStyle = (value: unknown): value is Style => STYLES.some((style) => style === value)

import type { CSSProperties } from 'react'

/**
 * Course colors on screen. A course stores one CSS color, but painting with it
 * directly makes yellow glare and blue sink. So only its hue is kept, and
 * theme.css draws every course at the same lightness (see `.course-colors`).
 */

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0), f(8), f(4)]
}

/** sRGB channels in 0..1; null for a color in another notation. */
function parseColor(color: string): [number, number, number] | null {
  const c = color.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c)?.[1]
  if (hex) {
    const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex
    const channel = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255
    return [channel(0), channel(2), channel(4)]
  }
  const parts = /^(hsl|rgb)a?\(([^)]+)\)$/.exec(c)
  const [a, b, d] = (parts?.[2]?.match(/-?[\d.]+/g) ?? []).map(Number)
  if (a === undefined || b === undefined || d === undefined) return null
  if (parts?.[1] === 'rgb') return [a / 255, b / 255, d / 255]
  return hslToRgb(((a % 360) + 360) % 360, b / 100, d / 100)
}

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

/** The OKLCH hue in whole degrees, or null for a grey or unknown color. */
export function oklchHue(color: string): number | null {
  const rgb = parseColor(color)
  if (!rgb) return null
  const [r, g, b] = rgb.map(linear) as [number, number, number]
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  if (Math.hypot(A, B) < 0.02) return null
  return Math.round(((Math.atan2(B, A) * 180) / Math.PI + 360) % 360)
}

/** Props for an element whose `course-*` colors should be this course's. */
export function courseColors(color: string): { style: CSSProperties } {
  const hue = oklchHue(color)
  return {
    style: { '--course-h': hue ?? 0, '--course-c': hue === null ? 0 : 1 } as CSSProperties,
  }
}

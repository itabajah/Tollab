import { createElement, Fragment, type ReactNode } from 'react'

/**
 * Puts parts into a sentence: `fill('Next: {name}', { name: <bdi>…</bdi> })`.
 * The sentence stays whole, so each language can order it its own way.
 */
export function fill(sentence: string, parts: Readonly<Record<string, ReactNode>>): ReactNode {
  return sentence.split(/\{(\w+)\}/).map((piece, i) =>
    // Every second piece is the name of a part.
    createElement(Fragment, { key: i }, i % 2 === 1 ? parts[piece] : piece),
  )
}

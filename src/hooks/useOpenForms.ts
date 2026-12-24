import { useState } from 'react'

/**
 * Which forms of a section are open, by the id of what they edit. Several can be,
 * so opening one never throws away what was typed in another.
 */
export function useOpenForms() {
  const [forms, setForms] = useState<Readonly<Record<string, 'open' | 'folded'>>>({})
  const set = (id: string, state: 'open' | 'folded') => setForms((now) => ({ ...now, [id]: state }))
  return {
    isOpen: (id: string) => forms[id] === 'open',
    /** Folded ones too: `Foldable` keeps what was typed in them. */
    has: (id: string) => id in forms,
    open: (id: string) => set(id, 'open'),
    toggle: (id: string) => set(id, forms[id] === 'open' ? 'folded' : 'open'),
    close: (id: string) =>
      setForms((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id))),
  }
}

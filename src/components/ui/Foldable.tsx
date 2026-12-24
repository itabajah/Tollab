import { useState, type ReactNode } from 'react'

/** A form under the row that opens it. Folded away, it is kept only if something was typed. */
export function Foldable({ open, children }: { open: boolean; children: ReactNode }) {
  const [typed, setTyped] = useState(false)
  if (!open && !typed) return null
  return (
    <div
      hidden={!open}
      onChange={() => setTyped(true)}
      onClick={(e) => {
        // Chips are choices too, but no fields.
        if ((e.target as Element).closest('[aria-pressed]')) setTyped(true)
      }}
    >
      {children}
    </div>
  )
}

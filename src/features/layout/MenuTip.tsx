import { useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'

interface Tip {
  text: string
  /** Distance from the edge of the window that the menu is at. */
  start: number
  y: number
}

/**
 * Names the icon under the mouse or the keyboard focus, for everything inside
 * that has `data-tip`. Drawn over the page, since the menu itself scrolls.
 */
export function useMenuTip(enabled: boolean) {
  const [tip, setTip] = useState<Tip | null>(null)
  const hide = () => setTip(null)
  const show = (target: EventTarget) => {
    const item = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null
    if (!item) return hide()
    const box = item.getBoundingClientRect()
    const rtl = document.documentElement.dir === 'rtl'
    const inner = rtl ? document.documentElement.clientWidth - box.left : box.right
    setTip({ text: item.dataset.tip!, start: inner + 16, y: box.top + box.height / 2 })
  }
  const handlers = enabled
    ? {
        onPointerOver: (e: PointerEvent) => e.pointerType !== 'touch' && show(e.target),
        onPointerLeave: hide,
        onFocus: (e: FocusEvent) => e.target.matches(':focus-visible') && show(e.target),
        onBlur: hide,
        onClick: hide,
        onScroll: hide,
        onKeyDown: (e: KeyboardEvent) => e.key === 'Escape' && hide(),
      }
    : {}
  // The names are already in the links, so a screen reader doesn't need it twice.
  const label =
    enabled && tip ? (
      <span
        aria-hidden="true"
        className="pointer-events-none fixed z-50 max-w-72 -translate-y-1/2 rounded-control bg-accent px-3 py-1.5 text-sm font-medium text-on-accent shadow-md"
        style={{ insetInlineStart: tip.start, top: tip.y }}
      >
        <bdi>{tip.text}</bdi>
      </span>
    ) : null
  return { handlers, label }
}

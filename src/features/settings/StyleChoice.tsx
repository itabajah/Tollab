import { useStore } from 'zustand'
import { useSession } from '@/hooks/session'
import { t } from '@/lib/i18n'
import { STYLES, type Style } from '@/lib/styles'
import { ChoiceCards } from './ChoiceCards'

/** A small drawing of the app in a style, in the light or dark theme that is on. */
function Preview({ style }: { style: Style }) {
  return (
    <span
      aria-hidden="true"
      data-style={style}
      className="flex h-11 w-16 overflow-hidden rounded-[8px] border border-line-strong bg-page"
    >
      <span className="side-menu flex w-4 flex-col gap-1 bg-inset p-1">
        <span className="h-1.5 rounded-full bg-accent" />
        <span className="h-1 rounded-full bg-line-strong" />
        <span className="h-1 rounded-full bg-line-strong" />
      </span>
      <span className="flex flex-1 flex-col gap-1 p-1">
        <span className="h-3 rounded-[3px] bg-[var(--hero-plain)]" />
        <span className="flex-1 rounded-[3px] border border-line bg-panel" />
      </span>
    </span>
  )
}

/** The look of the whole app: its colors, letters and shapes. */
export function StyleChoice() {
  const { style, choose } = useStore(useSession().style)
  return (
    <div>
      <ChoiceCards
        legend={t.settings.style}
        columns="grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))] sm:grid-cols-6"
        value={style}
        onChange={choose}
        choices={STYLES.map((value) => ({
          value,
          label: t.settings.styles[value],
          preview: <Preview style={value} />,
        }))}
      />
      <p className="mt-2 text-sm text-ink-muted">{t.settings.styleHint}</p>
    </div>
  )
}

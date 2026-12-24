import { useLanguage } from '@/hooks/session'
import { useChooseLanguage } from '@/hooks/useChooseLanguage'
import { navigate } from '@/hooks/useRoute'
import { useSyncController } from '@/hooks/syncContext'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { Button } from '@/components/ui/Button'
import { TextButton } from '@/components/ui/Section'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { fill } from '@/lib/i18n/fill'
import { LANGUAGES } from '@/lib/i18n/languages'

/** For whoever the language of the browser doesn't suit. */
function LanguageLinks() {
  const current = useLanguage()
  const choose = useChooseLanguage()
  return (
    <div role="group" aria-label={t.settings.language} className="flex flex-wrap gap-x-4">
      {LANGUAGES.map(({ code, name }) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === current}
          onClick={() => void choose(code)}
          className={cn(
            'min-h-11 min-w-11 rounded-xs text-body',
            code === current
              ? 'font-semibold text-ink'
              : 'text-ink-muted underline underline-offset-[3px] hover:text-ink',
          )}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

/** What a new user sees: one way in that fills everything, one that starts empty. */
export function FirstVisit() {
  const canSignIn = useSyncController() !== null
  const { openSettings, openAddSemester } = useAppDialogs()
  return (
    <div className="settle-in mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="font-logo text-4xl text-ink">Tollab</p>
        <LanguageLinks />
      </div>
      <h1 className="text-3xl leading-tight font-bold text-balance text-ink">
        {t.firstVisit.title}
      </h1>
      <p className="mt-4 text-ink-muted">{t.firstVisit.text}</p>
      <div className="mt-8 flex flex-col gap-3">
        <Button variant="primary" size="lg" onClick={() => navigate({ screen: 'import' })}>
          {t.courses.importCheesefork}
        </Button>
        <Button size="lg" onClick={openAddSemester}>
          {t.firstVisit.startEmpty}
        </Button>
      </div>
      <p className="mt-6 text-body text-ink-muted">
        {fill(t.firstVisit.saved, {
          open: (
            <TextButton className="!text-body" onClick={() => openSettings('profile')}>
              {canSignIn ? t.firstVisit.signInOrOpen : t.firstVisit.openSaved}
            </TextButton>
          ),
        })}
      </p>
    </div>
  )
}

import { useLanguage } from '@/hooks/session'
import { useChooseLanguage } from '@/hooks/useChooseLanguage'
import { t } from '@/lib/i18n'
import { LANGUAGES } from '@/lib/i18n/languages'
import { ChoiceCards } from './ChoiceCards'

/** Each language under its own name, so it can be found from any of them. */
export function LanguageChoice() {
  const language = useLanguage()
  const choose = useChooseLanguage()
  return (
    <div>
      <ChoiceCards
        legend={t.settings.language}
        value={language}
        onChange={(code) => void choose(code)}
        choices={LANGUAGES.map(({ code, name }) => ({ value: code, label: name }))}
      />
      <p className="mt-2 text-sm text-ink-muted">{t.settings.languageHint}</p>
    </div>
  )
}

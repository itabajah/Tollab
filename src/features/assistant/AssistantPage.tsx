import { Button } from '@/components/ui/Button'
import { OptionItem, OptionsMenu } from '@/components/ui/OptionsMenu'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { useAssistant, useAssistantState } from '@/hooks/assistantContext'
import { t } from '@/lib/i18n'
import { Chat } from './Chat'

/** The chat with the assistant, or what it does and sends while it is off. */
export function AssistantPage() {
  const assistant = useAssistant()
  const on = useAssistantState((state) => state.on)
  if (!assistant) return null
  return (
    <Page>
      <div className="mx-auto max-w-3xl">
        <PageHeader title={t.menu.assistant}>
          {on ? (
            <OptionsMenu label={t.assistant.options}>
              <OptionItem onSelect={assistant.clear}>{t.assistant.clear}</OptionItem>
              <OptionItem onSelect={assistant.turnOff}>{t.assistant.turnOff}</OptionItem>
            </OptionsMenu>
          ) : null}
        </PageHeader>
        {on ? <Chat /> : <Intro onStart={assistant.turnOn} />}
      </div>
    </Page>
  )
}

function Intro({ onStart }: { onStart: () => void }) {
  return (
    <div className="mt-5 flex max-w-2xl flex-col gap-4 text-body leading-relaxed text-ink">
      <h2 className="text-xl font-semibold">{t.assistant.introTitle}</h2>
      <p>{t.assistant.intro}</p>
      <p>{t.assistant.daily}</p>
      <div className="rounded-control bg-inset px-4 py-3.5">
        <h3 className="font-semibold">{t.assistant.sentTitle}</h3>
        <p className="mt-1">{t.assistant.sent}</p>
        <p className="mt-2">{t.assistant.notSent}</p>
      </div>
      <Button variant="primary" className="self-start" onClick={onStart}>
        {t.assistant.turnOn}
      </Button>
    </div>
  )
}

import { useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import { OptionItem, OptionsMenu } from '@/components/ui/OptionsMenu'
import { Page, PageHeader } from '@/features/layout/PageHeader'
import { useAssistant, useAssistantState } from '@/hooks/assistantContext'
import { t } from '@/lib/i18n'
import { Chat } from './Chat'
import { Agreement, WhatIsSent } from './Privacy'

/** The chat with the assistant, or what it does and sends while it is off. */
export function AssistantPage() {
  const assistant = useAssistant()
  const on = useAssistantState((state) => state.on)
  const [asked, setAsked] = useState(false)
  if (!assistant) return null
  return (
    <Page>
      <div className="mx-auto max-w-3xl">
        <PageHeader title={t.menu.assistant}>
          {on ? (
            <OptionsMenu label={t.assistant.options}>
              <OptionItem onSelect={() => setAsked(true)}>{t.assistant.privacy.title}</OptionItem>
              <OptionItem onSelect={assistant.clear}>{t.assistant.clear}</OptionItem>
              <OptionItem onSelect={assistant.turnOff}>{t.assistant.turnOff}</OptionItem>
            </OptionsMenu>
          ) : null}
        </PageHeader>
        {on ? <Chat /> : <Agreement />}
        <Dialog open={asked} onOpenChange={setAsked} title={t.assistant.privacy.title}>
          <WhatIsSent />
        </Dialog>
      </div>
    </Page>
  )
}

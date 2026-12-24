import { Button } from '@/components/ui/Button'
import { useAssistant } from '@/hooks/assistantContext'
import { useSyncState } from '@/hooks/syncContext'
import { useConnect } from '@/features/sync/useConnect'
import { AGENT_HOST, GATE_HOST, MODEL_COMPANY } from '@/lib/assistantCompanies'
import { t } from '@/lib/i18n'

const LINK =
  'inline-flex min-h-11 items-center lg:min-h-0 text-ink underline underline-offset-[3px] hover:no-underline'

/** What is sent to the assistant, what isn't, and who gets it. */
export function WhatIsSent() {
  const texts = t.assistant.privacy
  // A copy on the student's own computer asks the agent without the gate.
  const gate = useAssistant()!.needsSignIn
  return (
    <div className="flex flex-col gap-4 text-body leading-relaxed text-ink">
      <section>
        <h3 className="font-semibold">{texts.sent}</h3>
        <ul className="mt-1 list-disc ps-5">
          <li>{texts.semester}</li>
          <li>{texts.chat}</li>
          <li>{texts.files}</li>
          {gate ? <li>{texts.account}</li> : null}
        </ul>
      </section>
      <section>
        <h3 className="font-semibold">{texts.notSent}</h3>
        <p className="mt-1">{texts.kept}</p>
      </section>
      <section>
        <h3 className="font-semibold">{texts.who}</h3>
        <ul className="mt-1 list-disc ps-5">
          {gate ? <li>{texts.gate(GATE_HOST.name, AGENT_HOST.name)}</li> : null}
          <li>{texts.host(AGENT_HOST.name)}</li>
          <li>{texts.model(MODEL_COMPANY.name)}</li>
        </ul>
        <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm lg:gap-y-1">
          {[...(gate ? [GATE_HOST] : []), AGENT_HOST, MODEL_COMPANY].map(({ name, privacy }) => (
            <a key={name} href={privacy} target="_blank" rel="noreferrer" className={LINK}>
              {texts.policy(name)}
            </a>
          ))}
        </p>
      </section>
      <p>{texts.deleting}</p>
    </div>
  )
}

/** The page before the first use: the student says yes or no. Nothing is sent before a yes. */
export function Agreement() {
  const assistant = useAssistant()!
  const email = useSyncState((state) => state.userEmail)
  const { connect, connecting } = useConnect()
  const mustConnect = assistant.needsSignIn && email === null

  const agree = async () => {
    if (!mustConnect || (await connect())) assistant.turnOn()
  }

  return (
    <div className="mt-5 flex max-w-2xl flex-col gap-4 text-body leading-relaxed text-ink">
      <h2 className="text-xl font-semibold">{t.assistant.introTitle}</h2>
      <p>{t.assistant.intro}</p>
      <p>{t.assistant.daily}</p>
      <div className="panel rounded-control bg-inset px-4 py-3.5">
        <WhatIsSent />
      </div>
      <p>
        {t.assistant.privacy.before}
        {mustConnect ? ` ${t.assistant.privacy.connect}` : null}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" loading={connecting} onClick={() => void agree()}>
          {t.assistant.turnOn}
        </Button>
        <Button
          onClick={() => {
            window.location.hash = '#/today'
          }}
        >
          {t.assistant.decline}
        </Button>
      </div>
    </div>
  )
}

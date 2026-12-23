import { navigate } from '@/hooks/useRoute'
import { useAppDialogs } from '@/features/app/useAppDialogs'
import { Button } from '@/components/ui/Button'
import { TextButton } from '@/components/ui/Section'

/** What a new user sees: one way in that fills everything, one that starts empty. */
export function FirstVisit() {
  const { openSettings, openAddSemester } = useAppDialogs()
  return (
    <div className="settle-in mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10">
      <p className="mb-10 font-logo text-4xl text-ink">Tollab</p>
      <h1 className="text-3xl leading-tight font-bold text-balance text-ink">
        Your whole semester from one file
      </h1>
      <p className="mt-4 text-ink-muted">
        Export your calendar in Cheesefork and open it here. Tollab fills in your courses, class
        times, rooms and exams, and shows them to you before anything is saved.
      </p>
      <div className="mt-8 flex flex-col gap-3">
        <Button variant="primary" size="lg" onClick={() => navigate({ screen: 'import' })}>
          Import from Cheesefork
        </Button>
        <Button size="lg" onClick={openAddSemester}>
          Start empty
        </Button>
      </div>
      <p className="mt-6 text-body text-ink-muted">
        Everything is saved in this browser.{' '}
        <TextButton className="!text-body" onClick={() => openSettings('profile')}>
          Open saved data
        </TextButton>
      </p>
    </div>
  )
}

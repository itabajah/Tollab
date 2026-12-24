import { screen } from '@testing-library/react'
import { renderApp, winter } from '../../../tests/renderApp'

/** Catches what the page offers for download. */
function catchDownload() {
  const files: Array<{ name: string; blob: Blob }> = []
  let blob: Blob
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (b: Blob) => {
        blob = b
        return 'blob:x'
      },
      revokeObjectURL: () => {},
    }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob })
  })
  onTestFinished(() => void vi.restoreAllMocks())
  return files
}

describe('CalendarExportDialog', () => {
  it('saves what was chosen', async () => {
    const files = catchDownload()
    const { user } = renderApp({ address: '#/semester' })
    await user.click(screen.getByRole('button', { name: 'Export to calendar' }))
    await user.click(await screen.findByRole('checkbox', { name: 'Open homework' }))
    await user.click(screen.getByRole('button', { name: 'Save calendar file' }))
    expect(files[0]!.name).toBe('tollab-Winter-2026-2027.ics')
    const text = await files[0]!.blob.text()
    expect(text).toContain('RRULE:FREQ=WEEKLY')
    expect(text).toContain('Moed A')
    expect(text).not.toContain('Sheet 9')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks for the class dates it needs', async () => {
    const { user } = renderApp({
      address: '#/semester',
      semester: winter({ startDate: '', endDate: '' }),
    })
    await user.click(screen.getByRole('button', { name: 'Export to calendar' }))
    expect(await screen.findByText(/Classes are left out/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add the dates' }))
    expect(await screen.findByLabelText('First day of classes')).toBeInTheDocument()
  })
})

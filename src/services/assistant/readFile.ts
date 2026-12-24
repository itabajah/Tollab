import type { AssistantImage } from './client'

/** Kotama takes up to five files with one question. */
const PAGES_MAX = 5
/** Enough to read small print, and small enough to send from a phone. */
const SIDE_MAX = 1600
const QUALITY = 0.85

export interface ReadFile {
  images: AssistantImage[]
  /** There were more pages than were read. */
  cut: boolean
}

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width)
  canvas.height = Math.round(height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser can’t draw images')
  // JPEG has no transparency: what is see-through would turn black.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  return { canvas, context }
}

function jpegOf(canvas: HTMLCanvasElement): AssistantImage {
  return {
    mimeType: 'image/jpeg',
    data: canvas.toDataURL('image/jpeg', QUALITY).split(',')[1] ?? '',
  }
}

async function readImage(file: File): Promise<ReadFile> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, SIDE_MAX / Math.max(bitmap.width, bitmap.height))
  const { canvas, context } = canvasOf(bitmap.width * scale, bitmap.height * scale)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return { images: [jpegOf(canvas)], cut: false }
}

/** The file opens only with a password. */
export class LockedFileError extends Error {}

/** Decoders for scans, which pdf.js loads by name. See `build/pdfDecoders.ts`. */
const decodersUrl = () => new URL(`${import.meta.env.BASE_URL}pdf/`, window.location.href).href

/**
 * The agent's model reads pictures but no PDFs, so the pages are drawn here. The
 * legacy build of pdf.js also runs in browsers that are a few years old.
 */
async function readPdf(file: File): Promise<ReadFile> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    wasmUrl: decodersUrl(),
    // The security policy allows no WebAssembly, so the plain versions are used.
    useWasm: false,
  })
  try {
    const pdf = await task.promise
    const images: AssistantImage[] = []
    for (let number = 1; number <= Math.min(pdf.numPages, PAGES_MAX); number++) {
      const page = await pdf.getPage(number)
      const { width, height } = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: SIDE_MAX / Math.max(width, height) })
      const { canvas, context } = canvasOf(viewport.width, viewport.height)
      await page.render({ canvas, canvasContext: context, viewport }).promise
      images.push(jpegOf(canvas))
    }
    return { images, cut: pdf.numPages > PAGES_MAX }
  } catch (error) {
    if (error instanceof pdfjs.PasswordException) throw new LockedFileError()
    throw error
  } finally {
    await task.destroy()
  }
}

/** Turns a PDF or a picture into pages the assistant can look at. Throws when it can't be read. */
export function readFile(file: File): Promise<ReadFile> {
  return isPdf(file) ? readPdf(file) : readImage(file)
}

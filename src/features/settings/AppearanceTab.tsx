import { useState } from 'react'
import type { Settings } from '@/domain/model'
import { courseColorFromHue, generateCourseColor } from '@/domain/colors'
import { useAppActions, useAppState, useSession } from '@/hooks/session'
import { TextButton } from '@/components/ui/Section'
import { courseColors } from '@/lib/courseColor'
import { cn } from '@/lib/cn'
import { ChoiceCards } from './ChoiceCards'

type ColorTheme = Settings['colorTheme']

const THEMES: ReadonlyArray<{ value: Settings['theme'] | 'device'; label: string }> = [
  { value: 'device', label: 'Same as device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
]

const COLOR_THEMES: ReadonlyArray<{ value: ColorTheme; label: string }> = [
  { value: 'colorful', label: 'Different colors' },
  { value: 'single', label: 'Similar colors' },
  { value: 'mono', label: 'Gray' },
]

const MAIN_COLORS: ReadonlyArray<{ hue: number; name: string }> = [
  { hue: 350, name: 'Red' },
  { hue: 20, name: 'Orange' },
  { hue: 50, name: 'Yellow' },
  { hue: 80, name: 'Lime' },
  { hue: 110, name: 'Green' },
  { hue: 140, name: 'Mint' },
  { hue: 170, name: 'Teal' },
  { hue: 200, name: 'Blue' },
  { hue: 230, name: 'Indigo' },
  { hue: 260, name: 'Violet' },
  { hue: 290, name: 'Purple' },
  { hue: 320, name: 'Pink' },
]

/** How many courses the previews stand for. */
const PREVIEW_COURSES = 5

/** The colors courses would get, drawn as on the other screens. */
function Preview({ colorTheme, hue }: { colorTheme: ColorTheme; hue: number }) {
  return (
    <span aria-hidden="true" className="flex gap-0.5 sm:gap-1">
      {Array.from({ length: PREVIEW_COURSES }, (_, i) => (
        <span
          key={i}
          {...courseColors(
            generateCourseColor(i, PREVIEW_COURSES, { colorTheme, baseColorHue: hue }),
          )}
          className="course-colors size-3 sm:size-4 rounded-full bg-course"
        />
      ))}
    </span>
  )
}

/** Theme and course colors. Every change is saved at once. */
export function AppearanceTab() {
  const settings = useAppState((s) => s.data.settings)
  const { applyColorTheme, updateSettings } = useAppActions()
  const session = useSession()
  // Undo sits here and not in a toast, which can't be reached behind this window.
  const [undos, setUndos] = useState<Array<() => boolean>>([])
  const { colorTheme, baseColorHue: hue } = settings

  // Replaces colors picked for single courses too, so it can be taken back.
  const recolor = (theme: ColorTheme, baseHue: number) => {
    const undo = session.undoable(() => applyColorTheme(theme, baseHue))
    setUndos((earlier) => [...earlier, undo])
  }
  const undoLast = () => {
    undos.at(-1)?.()
    setUndos(undos.slice(0, -1))
  }

  // The slider of older versions could save any hue.
  const mainColors = MAIN_COLORS.some((color) => color.hue === hue)
    ? MAIN_COLORS
    : [{ hue, name: 'Your color' }, ...MAIN_COLORS]

  return (
    <div className="flex flex-col gap-6">
      <ChoiceCards
        legend="Light or dark"
        value={settings.themeFromDevice ? 'device' : settings.theme}
        onChange={(theme) =>
          updateSettings(
            theme === 'device' ? { themeFromDevice: true } : { theme, themeFromDevice: false },
          )
        }
        choices={THEMES}
      />

      <ChoiceCards
        legend="Course colors"
        value={colorTheme}
        onChange={(theme) => recolor(theme, hue)}
        choices={COLOR_THEMES.map((theme) => ({
          ...theme,
          preview: <Preview colorTheme={theme.value} hue={hue} />,
        }))}
      />

      {colorTheme === 'single' ? (
        <fieldset>
          <legend className="label-caps mb-1.5 text-ink-muted">Main color</legend>
          <div className="flex flex-wrap gap-1">
            {mainColors.map((color) => (
              <label
                key={color.hue}
                title={color.name}
                className="flex size-11 cursor-pointer items-center justify-center rounded-full has-focus-visible:ring-2 has-focus-visible:ring-focus"
              >
                <input
                  type="radio"
                  name="main-color"
                  className="sr-only"
                  aria-label={color.name}
                  checked={color.hue === hue}
                  onChange={() => recolor('single', color.hue)}
                />
                <span
                  {...courseColors(courseColorFromHue(color.hue))}
                  className={cn(
                    'course-colors size-8 rounded-full bg-course',
                    color.hue === hue && 'ring-2 ring-accent ring-offset-2 ring-offset-panel',
                  )}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <p className="flex min-h-11 flex-wrap items-center gap-x-3 text-sm text-ink-muted">
        {undos.length > 0
          ? 'Every course in all semesters has a new color.'
          : 'Changing these gives every course in all semesters a new color.'}
        {undos.length > 0 ? <TextButton onClick={undoLast}>Undo</TextButton> : null}
      </p>
    </div>
  )
}

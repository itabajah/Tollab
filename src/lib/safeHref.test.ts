import { safeHref } from './safeHref'

describe('safeHref', () => {
  it('allows absolute http and https URLs', () => {
    expect(safeHref('https://example.com/watch?v=1')).toBe('https://example.com/watch?v=1')
    expect(safeHref('http://example.com')).toBe('http://example.com')
  })

  it('adds https:// to a link typed without a scheme', () => {
    expect(safeHref('moodle.technion.ac.il/course?id=1')).toBe(
      'https://moodle.technion.ac.il/course?id=1',
    )
    expect(safeHref(' youtu.be/dQw4w9WgXcQ ')).toBe('https://youtu.be/dQw4w9WgXcQ')
    expect(safeHref('example.com:8080/x')).toBe('https://example.com:8080/x')
  })

  it('rejects javascript: and other non-http(s) schemes', () => {
    expect(safeHref('javascript:alert(1)')).toBeUndefined()
    expect(safeHref('data:text/html,<script>x</script>')).toBeUndefined()
    expect(safeHref('mailto:a@b.com')).toBeUndefined()
    expect(safeHref('vbscript:msgbox(1)')).toBeUndefined()
    expect(safeHref('javascript.x:alert(1)')).toBeUndefined()
  })

  it('rejects unparseable, relative, or empty values', () => {
    expect(safeHref('not a url')).toBeUndefined()
    expect(safeHref('/relative/path')).toBeUndefined()
    expect(safeHref('')).toBeUndefined()
  })
})

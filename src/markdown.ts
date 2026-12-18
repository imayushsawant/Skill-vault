export const maxMarkdownBytes = 512 * 1024

export async function readMarkdownFile(file: File) {
  if (!/\.md$/i.test(file.name)) throw new Error('Choose a Markdown file ending in .md.')
  if (file.size > maxMarkdownBytes) throw new Error('Choose a Markdown file that is 512 KiB or smaller.')
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
  } catch {
    throw new Error('Could not read this file as UTF-8 Markdown.')
  }
}

export function editorText(markdown: string) {
  return markdown.replace(/\r\n?/g, '\n')
}

function rawOffset(markdown: string, editorOffset: number) {
  let index = 0
  for (let position = 0; position < editorOffset; position++, index++) {
    if (markdown[index] === '\r' && markdown[index + 1] === '\n') index++
  }
  return index
}

export function replaceMarkdownRange(markdown: string, start: number, end: number, text: string) {
  return markdown.slice(0, rawOffset(markdown, start)) + text + markdown.slice(rawOffset(markdown, end))
}

export function applyEditorChange(markdown: string, next: string) {
  const previous = editorText(markdown)
  let start = 0
  while (start < previous.length && start < next.length && previous[start] === next[start]) start++

  let beforeEnd = previous.length
  let nextEnd = next.length
  while (beforeEnd > start && nextEnd > start && previous[beforeEnd - 1] === next[nextEnd - 1]) {
    beforeEnd--
    nextEnd--
  }
  return replaceMarkdownRange(markdown, start, beforeEnd, next.slice(start, nextEnd))
}

export function downloadMarkdown(name: string, markdown: string) {
  // eslint-disable-next-line no-control-regex -- Filenames cannot contain these ASCII control characters.
  const basename = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '') || 'SKILL'
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${basename}.md`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

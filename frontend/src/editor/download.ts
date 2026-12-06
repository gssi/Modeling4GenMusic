/** Saves a text as a file of the browser. */
export function downloadText(text: string, fileName: string, type: string) {
  const href = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = href
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

/**
 * A web address someone typed, if it is one: http or https only, so a
 * stored `javascript:` or `data:` address is shown as text, never as a
 * link.
 */
export function webUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null
  } catch {
    return null
  }
}

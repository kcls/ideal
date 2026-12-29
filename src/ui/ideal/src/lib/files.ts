/**
 * The files odo-asset takes, by extension, and the category each goes
 * under (odo-asset's `is_allowed_extension`). It decides by the name, so
 * this does too.
 */
export type FileCategory = "photo" | "document" | "video"

const EXTENSIONS: Record<FileCategory, readonly string[]> = {
  photo: [".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic"],
  document: [".pdf", ".doc", ".docx", ".txt", ".rtf", ".odt"],
  video: [".mp4", ".avi", ".mov", ".wmv", ".flv", ".webm"],
}

function extension(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot < 0 ? "" : name.slice(dot).toLowerCase()
}

/** The category odo-asset files `name` under, or null if it refuses it. */
export function fileCategory(name: string): FileCategory | null {
  const ext = extension(name)
  for (const [category, list] of Object.entries(EXTENSIONS)) {
    if (list.includes(ext)) return category as FileCategory
  }
  return null
}

/** For a file input's `accept`. */
export const ACCEPT = Object.values(EXTENSIONS).flat().join(",")

/** The extensions, for telling people what they may attach. */
export const ACCEPTED_LIST = Object.values(EXTENSIONS)
  .flat()
  .map((ext) => ext.slice(1))
  .join(", ")

export function isImage(contentType: string): boolean {
  return contentType.startsWith("image/")
}

export function formatSize(bytes: number, locale: string): string {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: units[unit],
    // "70 bytes", but "2 kB": the short form of byte reads "70 byte".
    unitDisplay: unit === 0 ? "long" : "short",
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value)
}

import { ACCEPTED_EXTENSIONS } from "@/odo/odo-asset"

/** For a file input's `accept`. */
export const ACCEPT = ACCEPTED_EXTENSIONS.join(",")

/** The extensions, for telling people what they may attach. */
export const ACCEPTED_LIST = ACCEPTED_EXTENSIONS.map((ext) => ext.slice(1)).join(", ")

export function isImage(contentType: string): boolean {
  return contentType.startsWith("image/")
}

/** "70 bytes", "2 kB", "5.3 MB". */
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
    // The short form of byte reads "70 byte".
    unitDisplay: unit === 0 ? "long" : "short",
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value)
}

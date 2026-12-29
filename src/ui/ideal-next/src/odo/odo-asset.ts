import type { components } from "@/odo/api/odo-asset"
import { odoAuth } from "@/odo/odo-auth"
import { odoFetch, odoPost, odoPostForm } from "@/odo/odo-api"

/**
 * A small client for odo-asset, typed from odo's published spec (src/odo/api,
 * scripts/generate-odo-types.sh): uploads, and the files an app shows or offers to
 * download.
 *
 * odo-asset serves a file only to holders of its directory's read permission, so a plain
 * <img src> can't load one: files are fetched with the session's token and shown through
 * object URLs, kept until the session ends.
 */

type Schemas = components["schemas"]
export type UploadedFile = Schemas["UploadResponse"]
export type FileMetadata = Schemas["FileMetadata"]

const BASE = "/api/v1/odo/asset"

/** The kinds of file odo-asset takes; each has its own extensions. */
export type FileCategory = "photo" | "document" | "video"

/** odo-asset's is_allowed_extension in handler.rs, at the release the spec comes from. */
const EXTENSIONS: Record<FileCategory, readonly string[]> = {
  photo: [".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic"],
  document: [".pdf", ".doc", ".docx", ".txt", ".rtf", ".odt"],
  video: [".mp4", ".avi", ".mov", ".wmv", ".flv", ".webm"],
}

/** Every extension odo-asset takes, such as ".pdf": for a file input's `accept`, joined with commas. */
export const ACCEPTED_EXTENSIONS: readonly string[] = Object.values(EXTENSIONS).flat()

/** The category odo-asset files `name` under, by its extension as odo-asset decides; null if it refuses it. */
export function fileCategory(name: string): FileCategory | null {
  const dot = name.lastIndexOf(".")
  const ext = dot < 0 ? "" : name.slice(dot).toLowerCase()
  for (const [category, list] of Object.entries(EXTENSIONS) as [FileCategory, readonly string[]][]) {
    if (list.includes(ext)) return category
  }
  return null
}

/** A file odo-asset would refuse by its name, refused before it's sent. */
export class UnsupportedFileError extends Error {
  readonly fileName: string
  constructor(fileName: string) {
    super(`odo-asset does not take ${fileName}`)
    this.name = "UnsupportedFileError"
    this.fileName = fileName
  }
}

/** odo-asset's path for a file's `relative_path`, each segment encoded. */
export function retrievalPath(relativePath: string): string {
  const segments = relativePath.replace(/^\/+/, "").split("/")
  return `${BASE}/files/${segments.map(encodeURIComponent).join("/")}`
}

// Object URLs by file uuid, for this session only.
let urls = new Map<string, Promise<string>>()
let urlsFrom = odoAuth.sessionGeneration()

function sessionUrls(): Map<string, Promise<string>> {
  if (urlsFrom !== odoAuth.sessionGeneration()) {
    for (const url of urls.values()) url.then(URL.revokeObjectURL, () => {})
    urls = new Map()
    urlsFrom = odoAuth.sessionGeneration()
  }
  return urls
}

async function fetchObjectUrl(uuid: string): Promise<string> {
  const [file] = await odoAsset.files([uuid])
  // odo-asset leaves out a deleted file, and one the user may not read.
  if (!file) throw new Error(`File ${uuid} is unavailable`)
  const blob = await (await odoFetch(retrievalPath(file.relative_path))).blob()
  return URL.createObjectURL(blob)
}

export const odoAsset = {
  /**
   * Upload a file. odo-asset files it in the directory the app's registration routes
   * `entityType` (and the file's category) to; the result's uuid is what the app keeps.
   * Rejects with UnsupportedFileError, sending nothing, for a file odo-asset would refuse.
   */
  upload(file: File, { entityType, entityId }: { entityType: string; entityId?: string }): Promise<UploadedFile> {
    const category = fileCategory(file.name)
    if (!category) return Promise.reject(new UnsupportedFileError(file.name))
    const form = new FormData()
    form.append("file", file)
    form.append("category", category)
    form.append("entity_type", entityType)
    if (entityId !== undefined) form.append("entity_id", entityId)
    return odoPostForm<UploadedFile>(`${BASE}/upload`, form)
  },

  /** The files with these uuids that exist and the user may read; the rest are left out. */
  async files(uuids: readonly string[]): Promise<FileMetadata[]> {
    if (uuids.length === 0) return []
    const body: Schemas["GetFilesRequest"] = { uuids: [...uuids] }
    return (await odoPost<Schemas["GetFilesResponse"]>(`${BASE}/files/get`, body)).files
  },

  /** An object URL for the file, for an <img> or a download; fetched once a session. */
  objectUrl(uuid: string): Promise<string> {
    const cache = sessionUrls()
    let url = cache.get(uuid)
    if (!url) {
      url = fetchObjectUrl(uuid)
      // A failure isn't kept, so a later render tries again.
      url.catch(() => cache.delete(uuid))
      cache.set(uuid, url)
    }
    return url
  },

  /** Save the file under `filename`. */
  async download(uuid: string, filename: string): Promise<void> {
    const a = document.createElement("a")
    a.href = await odoAsset.objectUrl(uuid)
    a.download = filename
    a.click()
  },
}

/**
 * odo-asset files the UI shows, such as category covers. odo-asset serves
 * IdeaL's directory only to holders of its read permission, so a plain
 * <img src> cannot load them: they are fetched with the session's token
 * and shown through object URLs, kept for the session (covers are few).
 */
import { apiGetBlob, apiPost, apiPostForm } from "@/api/client"
import { session } from "@/auth/session"
import { fileCategory } from "@/lib/files"

type FileMetadata = { uuid: string; relative_path: string }

const urls = new Map<string, Promise<string>>()

session.onUserChanged(() => {
  for (const url of urls.values()) url.then(URL.revokeObjectURL, () => {})
  urls.clear()
})

/** odo-asset's retrieval path for a file's `relative_path`. */
export function retrievalPath(relativePath: string): string {
  const segments = relativePath.replace(/^\/+/, "").split("/")
  return `/api/v1/odo/asset/files/${segments.map(encodeURIComponent).join("/")}`
}

async function fetchFile(uuid: string): Promise<string> {
  const { files } = await apiPost<{ files: FileMetadata[] }>(
    "/api/v1/odo/asset/files/get",
    { uuids: [uuid] }
  )
  const file = files.find((f) => f.uuid === uuid)
  // odo-asset leaves out a deleted file, or one the caller can't read.
  if (!file) throw new Error(`File ${uuid} is unavailable`)
  return URL.createObjectURL(
    await apiGetBlob(retrievalPath(file.relative_path))
  )
}

/** An object URL for the file, fetched once a session. */
export function fileUrl(uuid: string): Promise<string> {
  let url = urls.get(uuid)
  if (!url) {
    url = fetchFile(uuid)
    // A failure is not kept, so a later render tries again.
    url.catch(() => urls.delete(uuid))
    urls.set(uuid, url)
  }
  return url
}

/** What odo-asset says of an upload; the uuid is what IdeaL stores. */
export type UploadedFile = { uuid: string; relative_path: string }

/** A file odo-asset would refuse by its name (lib/files.ts). */
export class UnsupportedFileError extends Error {
  readonly fileName: string
  constructor(fileName: string) {
    super(`odo-asset does not take ${fileName}`)
    this.name = "UnsupportedFileError"
    this.fileName = fileName
  }
}

/**
 * Upload a file for an idea. odo-asset files it in IdeaL's idea directory
 * (IdeaL's odo registration routes entity type "idea" there);
 * attachment/add then attaches it.
 */
export function uploadIdeaFile(file: File): Promise<UploadedFile> {
  const category = fileCategory(file.name)
  if (!category) return Promise.reject(new UnsupportedFileError(file.name))
  const form = new FormData()
  form.append("file", file)
  form.append("category", category)
  form.append("entity_type", "idea")
  return apiPostForm<UploadedFile>("/api/v1/odo/asset/upload", form)
}

/**
 * Upload an image as a category's cover: odo-asset files it in IdeaL's
 * category directory, which category/create and update require of it.
 */
export function uploadCategoryCover(file: File): Promise<UploadedFile> {
  if (fileCategory(file.name) !== "photo")
    return Promise.reject(new UnsupportedFileError(file.name))
  const form = new FormData()
  form.append("file", file)
  form.append("category", "photo")
  form.append("entity_type", "category")
  return apiPostForm<UploadedFile>("/api/v1/odo/asset/upload", form)
}

/** Save a file under its own name. */
export async function downloadFile(uuid: string, filename: string) {
  const a = document.createElement("a")
  a.href = await fileUrl(uuid)
  a.download = filename
  a.click()
}

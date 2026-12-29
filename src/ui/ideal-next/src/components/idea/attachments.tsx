import { useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { DownloadIcon, FileIcon, PaperclipIcon, XIcon } from "lucide-react"
import { describeError } from "@/api/errors"
import { api, type Attachment } from "@/api/ideal"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { CoverImage } from "@/components/idea/cover-image"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { ACCEPT, ACCEPTED_LIST, formatSize, isImage } from "@/lib/files"
import { fileCategory, odoAsset } from "@/odo/odo-asset"

/** The API's cap on an idea's attachments (attachments.rs MAX_PER_IDEA). */
export const MAX_ATTACHMENTS = 10

/**
 * Upload each file to odo-asset (IdeaL's registration routes entity type "idea" to its
 * directory) and attach it, one at a time so they keep their order. The idea exists
 * already, so a failure doesn't undo the others: the failures come back to report.
 */
export async function attachFiles(ideaId: number, files: File[]): Promise<{ name: string; error: unknown }[]> {
  const failed: { name: string; error: unknown }[] = []
  for (const file of files) {
    try {
      const uploaded = await odoAsset.upload(file, { entityType: "idea" })
      await api.attach(ideaId, uploaded.uuid)
    } catch (error) {
      failed.push({ name: file.name, error })
    }
  }
  return failed
}

/** A "choose files" button over a hidden file input. */
function FilePicker({ label, disabled, onFiles, describedBy }: { label: string; disabled?: boolean; onFiles: (files: File[]) => void; describedBy?: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []))
          e.target.value = ""
        }}
      />
      <Button type="button" variant="outline" disabled={disabled} aria-describedby={describedBy} onClick={() => input.current?.click()}>
        <PaperclipIcon aria-hidden="true" />
        {label}
      </Button>
    </>
  )
}

/** The submit form's files, held until the idea exists. Files odo-asset would refuse are turned away here, by name. */
export function StagedFiles({ files, onChange, describedBy }: { files: File[]; onChange: (files: File[]) => void; describedBy?: string }) {
  const { t, i18n } = useTranslation("idea")
  const hintId = useId()
  const [refused, setRefused] = useState<string[]>([])
  const add = (picked: File[]) => {
    setRefused(picked.filter((f) => !fileCategory(f.name)).map((f) => f.name))
    onChange([...files, ...picked.filter((f) => fileCategory(f.name))].slice(0, MAX_ATTACHMENTS))
  }
  return (
    <div className="flex flex-col gap-2">
      <div>
        <FilePicker label={t("attachments.choose")} disabled={files.length >= MAX_ATTACHMENTS} onFiles={add} describedBy={[describedBy, hintId].filter(Boolean).join(" ")} />
      </div>
      <p id={hintId} className="text-sm text-muted-foreground">
        {t("attachments.hint", { max: MAX_ATTACHMENTS, types: ACCEPTED_LIST })}
      </p>
      {refused.length > 0 && (
        <p role="alert" className="text-sm text-destructive-text">
          {t("attachments.refused", { names: refused.join(", "), types: ACCEPTED_LIST })}
        </p>
      )}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.map((file, i) => (
            <li key={`${file.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-full border bg-background py-1 ps-3 pe-1 text-sm">
              <FileIcon aria-hidden="true" className="size-3.5" />
              {file.name}
              <span className="text-xs text-muted-foreground">{formatSize(file.size, i18n.resolvedLanguage ?? "en")}</span>
              <Button type="button" variant="ghost" size="icon-xs" className="rounded-full" aria-label={t("attachments.unstage", { name: file.name })} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** An idea's attachments, with adding and removing where its author may. */
export function AttachmentList({ ideaId, attachments, canEdit, onChanged }: { ideaId: number; attachments: Attachment[]; canEdit: boolean; onChanged: () => void }) {
  const { t, i18n } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const hintId = useId()
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Attachment | null>(null)
  const locale = i18n.resolvedLanguage ?? "en"

  const add = async (files: File[]) => {
    if (files.length === 0) return
    setAdding(true)
    const failed = await attachFiles(ideaId, files)
    setAdding(false)
    for (const { name, error } of failed) toast.error(t("attachments.failed", { name, reason: describeError(error) }))
    if (failed.length < files.length) onChanged()
  }

  if (attachments.length === 0 && !canEdit) return null
  return (
    <section aria-labelledby="attachments-heading" className="flex flex-col gap-3">
      <h2 id="attachments-heading" className="text-sm font-semibold">
        {t("attachments.title", { count: attachments.length })}
      </h2>
      {attachments.length > 0 && (
        <ul className="flex flex-col gap-2">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-lg border bg-background p-2">
              {isImage(a.content_type) ? (
                <CoverImage uuid={a.file_uuid} className="size-12 shrink-0 rounded-md" />
              ) : (
                <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted">
                  <FileIcon aria-hidden="true" className="size-5 text-muted-foreground" />
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{a.filename}</span>
                <span className="text-xs text-muted-foreground">{formatSize(a.size_bytes, locale)}</span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={t("attachments.download", { name: a.filename })} onClick={() => odoAsset.download(a.file_uuid, a.filename).catch((e) => toast.error(describeError(e)))}>
                <DownloadIcon aria-hidden="true" />
              </Button>
              {canEdit && (
                <Button variant="ghost" size="icon-sm" aria-label={t("attachments.remove", { name: a.filename })} onClick={() => setRemoving(a)}>
                  <XIcon aria-hidden="true" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <FilePicker label={adding ? t("attachments.adding") : t("attachments.add")} disabled={adding || attachments.length >= MAX_ATTACHMENTS} onFiles={(files) => void add(files)} describedBy={hintId} />
          {adding && <Spinner aria-hidden="true" />}
          <p id={hintId} className="text-xs text-muted-foreground">
            {t("attachments.hint", { max: MAX_ATTACHMENTS, types: ACCEPTED_LIST })}
          </p>
        </div>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("attachments.removeTitle", { name: removing?.filename ?? "" })}
        description={t("attachments.removeBody")}
        confirmLabel={tc("actions.remove")}
        destructive
        onConfirm={async () => {
          if (!removing) return
          try {
            await api.removeAttachment(removing.id)
            onChanged()
          } catch (e) {
            toast.error(describeError(e))
          }
        }}
      />
    </section>
  )
}

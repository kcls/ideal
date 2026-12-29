import { ImageIcon, Loader2Icon, PlusIcon, XIcon } from "lucide-react"
import { useId, useRef, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useLoaderData, useRevalidator } from "react-router"
import { toast } from "sonner"

import { uploadCategoryCover } from "@/api/assets"
import { ApiRequestError } from "@/api/client"
import { describeError } from "@/api/errors"
import { api, type Category } from "@/api/ideal"
import { CoverImage } from "@/components/cover-image"
import { FormError } from "@/components/review/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"

/** reference.rs NAME_MAX, DESCRIPTION_MAX, DISPLAY_ORDER_MAX. */
const NAME_MAX = 60
const DESCRIPTION_MAX = 500
const ORDER_MAX = 9999

export async function loader() {
  const categories = await api.categories(true)
  return { categories: categories.rows }
}

/** Create a category, or edit `category`; its cover is uploaded here. */
function CategoryDialog({
  category,
  onOpenChange,
  onSaved,
}: {
  category: Category | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const { t } = useTranslation("admin")
  const { t: tc } = useTranslation()
  const id = useId()
  const file = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(category?.name ?? "")
  const [description, setDescription] = useState(category?.description ?? "")
  const [order, setOrder] = useState(String(category?.display_order ?? 0))
  const [active, setActive] = useState(category?.is_active ?? true)
  const [cover, setCover] = useState<string | null>(
    category?.cover_file_uuid ?? null
  )
  const [uploading, setUploading] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [orderError, setOrderError] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const upload = async (picked: File | undefined) => {
    if (!picked) return
    setUploading(true)
    setError(null)
    try {
      setCover((await uploadCategoryCover(picked)).uuid)
    } catch (err) {
      setError(describeError(err))
    } finally {
      setUploading(false)
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const n = Number(order)
    const badOrder = !/^\d+$/.test(order) || n > ORDER_MAX
    setOrderError(badOrder)
    setNameError(name.trim() ? null : t("required"))
    if (!name.trim()) return document.getElementById(`${id}-name`)?.focus()
    if (badOrder) return document.getElementById(`${id}-order`)?.focus()
    const fields = {
      name: name.trim(),
      description: description.trim() || null,
      cover_file_uuid: cover,
      display_order: n,
      is_active: active,
    }
    setPending(true)
    setError(null)
    try {
      if (category)
        await api.updateCategory(category.id, category.updated_at, fields)
      else await api.createCategory(fields)
      toast.success(t("categories.saved"))
      onOpenChange(false)
      onSaved()
    } catch (err) {
      if (err instanceof ApiRequestError && err.field === "name")
        setNameError(describeError(err))
      else setError(describeError(err))
      setPending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !pending && onOpenChange(open)}>
      <DialogContent>
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>
              {category
                ? t("categories.edit", { name: category.name })
                : t("categories.add")}
            </DialogTitle>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={nameError ? true : undefined}>
              <FieldLabel htmlFor={`${id}-name`}>{t("fields.name")}</FieldLabel>
              <Input
                id={`${id}-name`}
                value={name}
                maxLength={NAME_MAX}
                aria-required
                aria-invalid={nameError ? true : undefined}
                onChange={(e) => {
                  setName(e.target.value)
                  setNameError(null)
                }}
              />
              {nameError && <FieldError>{nameError}</FieldError>}
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-description`}>
                {t("fields.description")}
              </FieldLabel>
              <Textarea
                id={`${id}-description`}
                rows={3}
                value={description}
                maxLength={DESCRIPTION_MAX}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
            <Field data-invalid={orderError || undefined}>
              <FieldLabel htmlFor={`${id}-order`}>
                {t("categories.order")}
              </FieldLabel>
              <Input
                id={`${id}-order`}
                inputMode="numeric"
                value={order}
                className="w-32"
                aria-invalid={orderError || undefined}
                aria-describedby={`${id}-order-hint`}
                onChange={(e) => {
                  setOrder(e.target.value)
                  setOrderError(false)
                }}
              />
              <FieldDescription id={`${id}-order-hint`}>
                {t("categories.orderHint", { max: ORDER_MAX })}
              </FieldDescription>
              {orderError && (
                <FieldError>
                  {t("categories.orderError", { max: ORDER_MAX })}
                </FieldError>
              )}
            </Field>
            <Field>
              <FieldLabel>{t("categories.cover")}</FieldLabel>
              <div className="flex items-center gap-3">
                {cover ? (
                  <CoverImage uuid={cover} className="h-16 w-24 rounded-lg" />
                ) : (
                  <span className="flex h-16 w-24 items-center justify-center rounded-lg bg-muted">
                    <ImageIcon
                      aria-hidden="true"
                      className="size-5 text-muted-foreground"
                    />
                  </span>
                )}
                <input
                  ref={file}
                  type="file"
                  accept=".jpg,.jpeg,.png,.gif,.webp"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    void upload(e.target.files?.[0])
                    e.target.value = ""
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploading}
                  onClick={() => file.current?.click()}
                >
                  {uploading && (
                    <Loader2Icon
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  )}
                  {cover
                    ? t("categories.replaceCover")
                    : t("categories.uploadCover")}
                </Button>
                {cover && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("categories.removeCover")}
                    onClick={() => setCover(null)}
                  >
                    <XIcon />
                  </Button>
                )}
              </div>
            </Field>
            <Field orientation="horizontal">
              <Checkbox
                id={`${id}-active`}
                checked={active}
                onCheckedChange={(v) => setActive(v === true)}
              />
              <FieldLabel htmlFor={`${id}-active`} className="font-normal">
                {t("categories.active")}
              </FieldLabel>
            </Field>
          </FieldGroup>
          <FormError error={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              {tc("actions.cancel")}
            </Button>
            <Button type="submit" disabled={pending || uploading}>
              {pending && (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              )}
              {tc("actions.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Categories: never deleted, retired instead (TODO Q33). */
export function Component() {
  const { categories } = useLoaderData<typeof loader>()
  const { t } = useTranslation("admin")
  const { t: tc } = useTranslation()
  const revalidator = useRevalidator()
  const [editing, setEditing] = useState<Category | "new" | null>(null)
  return (
    <section
      aria-labelledby="categories-heading"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="categories-heading" className="text-lg font-extrabold">
            {t("categories.title")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("categories.intro")}
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon data-icon="inline-start" />
          {t("categories.add")}
        </Button>
      </div>
      <div className="overflow-x-auto rounded-[20px] border bg-card shadow-card">
        <Table>
          <TableCaption className="sr-only">
            {t("categories.title")}
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("categories.cover")}</TableHead>
              <TableHead>{t("fields.name")}</TableHead>
              <TableHead>{t("categories.order")}</TableHead>
              <TableHead>{t("status")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  {c.cover_file_uuid ? (
                    <CoverImage
                      uuid={c.cover_file_uuid}
                      className="h-10 w-14 rounded-md"
                    />
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="max-w-[360px] whitespace-normal">
                  <span className="font-semibold">{c.name}</span>
                  {c.description && (
                    <span className="block text-xs text-muted-foreground">
                      {c.description}
                    </span>
                  )}
                </TableCell>
                <TableCell>{c.display_order}</TableCell>
                <TableCell>
                  {c.is_active ? (
                    <Badge variant="outline">{t("active")}</Badge>
                  ) : (
                    <Badge variant="secondary">{t("retired")}</Badge>
                  )}
                </TableCell>
                <TableCell className="text-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("categories.edit", { name: c.name })}
                    onClick={() => setEditing(c)}
                  >
                    {tc("actions.edit")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {editing && (
        <CategoryDialog
          category={editing === "new" ? null : editing}
          onOpenChange={(open) => !open && setEditing(null)}
          onSaved={() => void revalidator.revalidate()}
        />
      )}
    </section>
  )
}

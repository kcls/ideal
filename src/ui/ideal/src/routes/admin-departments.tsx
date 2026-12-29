import { Loader2Icon, PlusIcon, XIcon } from "lucide-react"
import { useId, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useLoaderData, useRevalidator } from "react-router"
import { toast } from "sonner"

import { ApiRequestError } from "@/api/client"
import { describeError } from "@/api/errors"
import { api, type Department, type UserRef } from "@/api/ideal"
import { PeopleSearch } from "@/components/admin/people-search"
import { ConfirmDialog } from "@/components/confirm-dialog"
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

/** departments.rs NAME_MAX, DESCRIPTION_MAX. */
const NAME_MAX = 60
const DESCRIPTION_MAX = 500

export async function loader() {
  const departments = await api.departments(true)
  return { departments: departments.rows }
}

/** Create a department, or edit (and archive) `department`. */
function DepartmentDialog({
  department,
  onOpenChange,
  onSaved,
}: {
  department: Department | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const { t } = useTranslation("admin")
  const { t: tc } = useTranslation()
  const id = useId()
  const [name, setName] = useState(department?.name ?? "")
  const [description, setDescription] = useState(department?.description ?? "")
  const [active, setActive] = useState(department?.is_active ?? true)
  const [nameError, setNameError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setNameError(t("required"))
      document.getElementById(`${id}-name`)?.focus()
      return
    }
    const fields = {
      name: name.trim(),
      description: description.trim() || null,
      is_active: active,
    }
    setPending(true)
    setError(null)
    try {
      if (department)
        await api.updateDepartment(department.id, department.updated_at, fields)
      else await api.createDepartment(fields)
      toast.success(t("departments.saved"))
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
              {department
                ? t("departments.edit", { name: department.name })
                : t("departments.add")}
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
            <Field orientation="horizontal">
              <Checkbox
                id={`${id}-active`}
                checked={active}
                onCheckedChange={(v) => setActive(v === true)}
              />
              <FieldLabel htmlFor={`${id}-active`} className="font-normal">
                {t("departments.active")}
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
            <Button type="submit" disabled={pending}>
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

/** One department: its members, adding and removing them, editing it. */
function DepartmentCard({
  department,
  onEdit,
  onChanged,
}: {
  department: Department
  onEdit: () => void
  onChanged: () => void
}) {
  const { t } = useTranslation("admin")
  const { t: tc } = useTranslation()
  const [removing, setRemoving] = useState<UserRef | null>(null)
  const members = new Set(department.members.map((m) => m.uuid))
  return (
    <section
      aria-labelledby={`department-${department.id}`}
      className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            id={`department-${department.id}`}
            className="text-base font-extrabold"
          >
            {department.name}{" "}
            {!department.is_active && (
              <Badge variant="secondary">{t("archived")}</Badge>
            )}
          </h3>
          {department.description && (
            <p className="text-sm text-muted-foreground">
              {department.description}
            </p>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-label={t("departments.edit", { name: department.name })}
          onClick={onEdit}
        >
          {tc("actions.edit")}
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-bold">
          {t("departments.members", { count: department.members.length })}
        </h4>
        {department.members.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("departments.noMembers")}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {department.members.map((m) => {
              const name = m.display_name ?? t("unknownPerson")
              return (
                <li
                  key={m.uuid}
                  className="inline-flex items-center gap-1 rounded-full border bg-background py-0.5 ps-3 pe-1 text-sm"
                >
                  {name}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="rounded-full"
                    aria-label={t("departments.remove", {
                      name,
                      department: department.name,
                    })}
                    onClick={() => setRemoving(m)}
                  >
                    <XIcon />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {department.is_active && (
        <PeopleSearch
          label={t("departments.find", { department: department.name })}
          hint={t("departments.roleHint")}
          exclude={members}
          onPick={async (person) => {
            try {
              await api.addMember(department.id, person.uuid)
              toast.success(
                t("departments.added", { name: person.display_name })
              )
              onChanged()
            } catch (err) {
              toast.error(describeError(err))
            }
          }}
        />
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("departments.removeTitle", {
          name: removing?.display_name ?? t("unknownPerson"),
          department: department.name,
        })}
        description={t("departments.removeBody")}
        confirmLabel={tc("actions.remove")}
        destructive
        onConfirm={async () => {
          if (!removing) return
          try {
            const result = await api.removeMember(department.id, removing.uuid)
            toast.success(
              result.cleared_manager.length > 0
                ? t("departments.removedManager", {
                    count: result.cleared_manager.length,
                  })
                : t("departments.removed")
            )
            onChanged()
          } catch (err) {
            toast.error(describeError(err))
          }
        }}
      />
    </section>
  )
}

/**
 * Review departments: archived, never deleted (TODO Q33). Members need
 * Odo's ideal-reviewer role to review, which IdeaL doesn't check (Q34).
 */
export function Component() {
  const { departments } = useLoaderData<typeof loader>()
  const { t } = useTranslation("admin")
  const revalidator = useRevalidator()
  const reload = () => void revalidator.revalidate()
  const [editing, setEditing] = useState<Department | "new" | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const active = departments.filter((d) => d.is_active)
  const archived = departments.filter((d) => !d.is_active)
  const card = (d: Department) => (
    <DepartmentCard
      key={d.id}
      department={d}
      onEdit={() => setEditing(d)}
      onChanged={reload}
    />
  )
  return (
    <section
      aria-labelledby="departments-heading"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="departments-heading" className="text-lg font-extrabold">
            {t("departments.title")}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {t("departments.intro")}
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon data-icon="inline-start" />
          {t("departments.add")}
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">{active.map(card)}</div>
      {archived.length > 0 && (
        <>
          <Button
            variant="outline"
            className="self-start"
            aria-expanded={showArchived}
            aria-controls="archived-departments"
            onClick={() => setShowArchived((s) => !s)}
          >
            {showArchived
              ? t("departments.hideArchived")
              : t("departments.showArchived", { count: archived.length })}
          </Button>
          {showArchived && (
            <div
              id="archived-departments"
              className="grid gap-4 lg:grid-cols-2"
            >
              {archived.map(card)}
            </div>
          )}
        </>
      )}
      {editing && (
        <DepartmentDialog
          department={editing === "new" ? null : editing}
          onOpenChange={(open) => !open && setEditing(null)}
          onSaved={reload}
        />
      )}
    </section>
  )
}

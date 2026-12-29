import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"
import { describeError } from "@/api/errors"
import type { Category, Goal, IdeaFields } from "@/api/ideal"
import { StagedFiles } from "@/components/idea/attachments"
import { SimilarIdeas } from "@/components/idea/similar-ideas"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { formField, LIMITS, problemFields, requiredLeft, toFields, validate, type FieldName, type FieldProblem, type FieldProblems, type IdeaFormValues } from "@/lib/idea-form"
import { impactOptions } from "@/lib/impact"
import { ErrorSummary, FormError, RequiredLegend, RequiredMark } from "@/odo/form-bits"
import { LocationPicker } from "@/odo/location-picker"
import { OdoApiError } from "@/odo/odo-api"
import type { OrgUnitNode } from "@/odo/odo-org"

/** Each field's control id; its hint and error ids derive from it. */
const fieldId = (field: FieldName) => `idea-${field}`

export type IdeaFormProps = {
  initial: IdeaFormValues
  categories: Category[]
  goals: Goal[]
  root: OrgUnitNode
  submitLabel: string
  cancelTo: string
  /** The submit form takes files to attach once the idea exists. */
  withFiles: boolean
  /** The submit form suggests similar ideas as the title is typed. */
  withSimilar: boolean
  onSubmit: (fields: IdeaFields, files: File[]) => Promise<void>
}

/**
 * The submit and edit form (TODO Q39), as the shell's form pattern has it: Submit stays
 * unavailable, with a live count, until every required field has a value; the API's
 * other checks run on submit, then live, with an error summary and each field's error
 * under it. The API's own field errors land on the same fields.
 */
export function IdeaForm({ initial, categories, goals, root, submitLabel, cancelTo, withFiles, withSimilar, onSubmit }: IdeaFormProps) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const [values, setValues] = useState(initial)
  const [files, setFiles] = useState<File[]>([])
  const [problems, setProblems] = useState<FieldProblems>({})
  const [tried, setTried] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const summaryRef = useRef<HTMLDivElement>(null)
  const places = useMemo(() => impactOptions(root, t("details.systemWide")), [root, t])

  const left = requiredLeft(values)
  const ready = left === 0

  const set = <K extends keyof IdeaFormValues>(key: K, value: IdeaFormValues[K]) => {
    const next = { ...values, [key]: value }
    setValues(next)
    // Once a submit has failed, problems update as they're fixed.
    if (tried) setProblems(validate(next))
  }

  const describe = (p: FieldProblem): string => {
    switch (p.key) {
      case "required":
        return t("form.errors.required")
      case "tooShort":
        return t("form.errors.tooShort", { count: p.min })
      case "tooLong":
        return t("form.errors.tooLong", { count: p.max })
      case "tooManyGoals":
        return t("form.errors.tooManyGoals", { count: p.max })
      case "server":
        return p.message
    }
  }

  const labelOf: Record<FieldName, string> = {
    title: t("form.title"),
    category_id: t("form.category"),
    summary: t("form.summary"),
    impact_org_unit: t("form.impact.label"),
    details: t("form.details"),
    problem_opportunity: t("form.problem"),
    beneficiary: t("form.beneficiary"),
    goal_ids: t("form.goals"),
  }

  const showProblems = (found: FieldProblems) => {
    setProblems(found)
    // After React has rendered the summary.
    requestAnimationFrame(() => summaryRef.current?.focus())
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // Enter, too, does nothing until the required fields are filled in.
    if (!ready || pending) return
    setTried(true)
    setFormError(null)
    const found = validate(values)
    if (problemFields(found).length > 0) return showProblems(found)
    setProblems({})
    setPending(true)
    try {
      await onSubmit(toFields(values), files)
    } catch (err) {
      const field = err instanceof OdoApiError ? formField(err.field) : null
      if (field && err instanceof OdoApiError && err.serverMessage) showProblems({ [field]: { key: "server", message: err.serverMessage } })
      else setFormError(describeError(err))
      setPending(false)
    }
  }

  /** A field's wiring: its id, whether it's invalid, what describes it, and its error. */
  const wire = (field: FieldName, hint: boolean) => {
    const id = fieldId(field)
    const problem = problems[field]
    const describedBy = [hint && `${id}-hint`, problem && `${id}-error`].filter(Boolean).join(" ") || undefined
    return { id, invalid: problem !== undefined, describedBy, error: <FormError id={`${id}-error`} message={problem && describe(problem)} /> }
  }

  const title = wire("title", true)
  const category = wire("category_id", false)
  const summary = wire("summary", true)
  const area = wire("impact_org_unit", true)
  const details = wire("details", true)
  const problem = wire("problem_opportunity", true)
  const beneficiary = wire("beneficiary", true)
  const goalField = wire("goal_ids", true)
  const titleLength = [...values.title.trim()].length

  const label = (field: { id: string }, text: string, required = false): ReactNode => (
    <FieldLabel htmlFor={field.id}>
      {text}
      {required && <RequiredMark />}
    </FieldLabel>
  )

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6 rounded-xl border bg-card p-5 sm:p-6">
      <RequiredLegend />
      <ErrorSummary ref={summaryRef} errors={problemFields(problems).map((f) => ({ fieldId: fieldId(f), message: `${labelOf[f]}: ${describe(problems[f]!)}` }))} />

      <Field data-invalid={title.invalid || undefined}>
        <div className="flex items-baseline justify-between gap-3">
          {label(title, t("form.title"), true)}
          <span aria-hidden="true" className={titleLength > LIMITS.titleMax ? "text-xs font-semibold text-destructive-text" : "text-xs text-muted-foreground tabular-nums"}>
            {titleLength}/{LIMITS.titleMax}
          </span>
        </div>
        <Input
          id={title.id}
          value={values.title}
          required
          placeholder={t("form.titlePlaceholder")}
          aria-invalid={title.invalid || undefined}
          aria-describedby={title.describedBy}
          onChange={(e) => set("title", e.target.value)}
        />
        <FieldDescription id={`${title.id}-hint`}>{t("form.titleHint", { max: LIMITS.titleMax })}</FieldDescription>
        {title.error}
      </Field>
      {withSimilar && <SimilarIdeas title={values.title} />}

      <Field data-invalid={category.invalid || undefined}>
        {label(category, t("form.category"), true)}
        <NativeSelect
          id={category.id}
          value={values.categoryId ?? ""}
          required
          wrapperClassName="w-full sm:w-80"
          aria-invalid={category.invalid || undefined}
          aria-describedby={category.describedBy}
          onChange={(e) => set("categoryId", e.target.value ? Number(e.target.value) : null)}
        >
          <NativeSelectOption value="">{t("form.chooseCategory")}</NativeSelectOption>
          {categories.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {category.error}
      </Field>

      <Field data-invalid={summary.invalid || undefined}>
        {label(summary, t("form.summary"), true)}
        <Input
          id={summary.id}
          value={values.summary}
          required
          placeholder={t("form.summaryPlaceholder")}
          aria-invalid={summary.invalid || undefined}
          aria-describedby={summary.describedBy}
          onChange={(e) => set("summary", e.target.value)}
        />
        <FieldDescription id={`${summary.id}-hint`}>{t("form.summaryHint", { max: LIMITS.summaryMax })}</FieldDescription>
        {summary.error}
      </Field>

      <Field data-invalid={area.invalid || undefined}>
        {label(area, t("form.impact.label"), true)}
        <LocationPicker
          id={area.id}
          options={places}
          value={values.impact}
          invalid={area.invalid}
          aria-describedby={area.describedBy}
          className="w-full sm:w-80"
          onValueChange={(uuid) => set("impact", uuid)}
        />
        <FieldDescription id={`${area.id}-hint`}>{t("form.impact.hint")}</FieldDescription>
        {area.error}
      </Field>

      <Field data-invalid={details.invalid || undefined}>
        {label(details, t("form.details"))}
        <Textarea
          id={details.id}
          value={values.details}
          rows={6}
          placeholder={t("form.detailsPlaceholder")}
          aria-invalid={details.invalid || undefined}
          aria-describedby={details.describedBy}
          onChange={(e) => set("details", e.target.value)}
        />
        <FieldDescription id={`${details.id}-hint`}>{t("form.limit", { max: LIMITS.details })}</FieldDescription>
        {details.error}
      </Field>

      <Field data-invalid={problem.invalid || undefined}>
        {label(problem, t("form.problem"))}
        <Textarea
          id={problem.id}
          value={values.problem}
          rows={3}
          placeholder={t("form.problemPlaceholder")}
          aria-invalid={problem.invalid || undefined}
          aria-describedby={problem.describedBy}
          onChange={(e) => set("problem", e.target.value)}
        />
        <FieldDescription id={`${problem.id}-hint`}>{t("form.limit", { max: LIMITS.problem })}</FieldDescription>
        {problem.error}
      </Field>

      <Field data-invalid={beneficiary.invalid || undefined}>
        {label(beneficiary, t("form.beneficiary"))}
        <Input
          id={beneficiary.id}
          value={values.beneficiary}
          placeholder={t("form.beneficiaryPlaceholder")}
          aria-invalid={beneficiary.invalid || undefined}
          aria-describedby={beneficiary.describedBy}
          onChange={(e) => set("beneficiary", e.target.value)}
        />
        <FieldDescription id={`${beneficiary.id}-hint`}>{t("form.limit", { max: LIMITS.beneficiary })}</FieldDescription>
        {beneficiary.error}
      </Field>

      {goals.length > 0 && (
        <FieldSet data-invalid={goalField.invalid || undefined} aria-describedby={goalField.describedBy}>
          <FieldLegend variant="label">{t("form.goals")}</FieldLegend>
          <FieldDescription id={`${goalField.id}-hint`}>{t("form.goalsHint", { max: LIMITS.goals })}</FieldDescription>
          <div className="grid gap-3 sm:grid-cols-2">
            {goals.map((g, i) => {
              const id = i === 0 ? goalField.id : `${goalField.id}-${g.id}`
              const checked = values.goalIds.includes(g.id)
              return (
                <Field key={g.id} orientation="horizontal">
                  <Checkbox
                    id={id}
                    checked={checked}
                    onCheckedChange={(on) => set("goalIds", on === true ? [...values.goalIds, g.id] : values.goalIds.filter((x) => x !== g.id))}
                  />
                  <FieldLabel htmlFor={id} className="font-normal">
                    {g.label}
                  </FieldLabel>
                </Field>
              )
            })}
          </div>
          {goalField.error}
        </FieldSet>
      )}

      {withFiles && (
        <Field>
          <FieldLabel id="idea-files-label">{t("attachments.label")}</FieldLabel>
          <StagedFiles files={files} onChange={setFiles} describedBy="idea-files-label" />
        </Field>
      )}

      {formError && (
        <p role="alert" className="text-sm font-semibold text-destructive-text">
          {formError}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
        <p id="idea-submit-hint" aria-live="polite" className="text-sm text-muted-foreground">
          {ready ? "" : t("form.left", { count: left })}
        </p>
        <div className="flex gap-2">
          <Button asChild variant="ghost">
            <Link to={cancelTo}>{tc("actions.cancel")}</Link>
          </Button>
          <Button type="submit" aria-disabled={!ready || pending || undefined} aria-describedby={ready ? undefined : "idea-submit-hint"} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
            {pending && <Spinner />}
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  )
}

import { CheckIcon, Loader2Icon, TriangleAlertIcon } from "lucide-react"
import { useState, type FormEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"

import { ApiRequestError } from "@/api/client"
import { describeError } from "@/api/errors"
import type { Category, Goal, IdeaFields } from "@/api/ideal"
import type { OrgNode } from "@/api/org"
import { StagedFiles } from "@/components/attachments"
import { ImpactPicker } from "@/components/impact-picker"
import { SimilarIdeas } from "@/components/similar-ideas"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  formField,
  LIMITS,
  problemFields,
  toFields,
  validate,
  type FieldName,
  type FieldProblem,
  type FieldProblems,
  type IdeaFormValues,
} from "@/lib/idea-form"
import {
  choiceFor,
  impactUuid,
  NO_CHOICE,
  type ImpactChoice,
} from "@/lib/impact"

/** `problems` without `field`'s. */
function without(problems: FieldProblems, field: FieldName): FieldProblems {
  const rest = { ...problems }
  delete rest[field]
  return rest
}

/** Each field's control id; its hint and error ids derive from it. */
const fieldId = (field: FieldName) => `idea-${field}`

const pill =
  "h-9 rounded-full border bg-card px-4 text-[13px] font-semibold data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"

export type IdeaFormProps = {
  initial: IdeaFormValues
  categories: Category[]
  goals: Goal[]
  root: OrgNode
  submitLabel: string
  cancelTo: string
  /** The submit form takes files to attach once the idea exists. */
  withFiles: boolean
  /** The submit form suggests similar ideas as the title is typed. */
  withSimilar: boolean
  onSubmit: (fields: IdeaFields, files: File[]) => Promise<void>
}

/**
 * The submit and edit form (prototype IdeaForm, TODO Q39): the fields the
 * API takes, checked as it checks them before sending, with the API's own
 * field errors shown on the same fields.
 */
export function IdeaForm({
  initial,
  categories,
  goals,
  root,
  submitLabel,
  cancelTo,
  withFiles,
  withSimilar,
  onSubmit,
}: IdeaFormProps) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const [values, setValues] = useState(initial)
  const [impact, setImpact] = useState<ImpactChoice>(() =>
    initial.impact ? choiceFor(root, initial.impact) : NO_CHOICE
  )
  const [files, setFiles] = useState<File[]>([])
  const [problems, setProblems] = useState<FieldProblems>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [tried, setTried] = useState(false)

  const set =
    <K extends keyof IdeaFormValues>(key: K, field: FieldName) =>
    (value: IdeaFormValues[K]) => {
      setValues((v) => ({ ...v, [key]: value }))
      // Once tried, a field's problem clears as it is fixed.
      if (problems[field]) setProblems((p) => without(p, field))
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

  const focusFirst = (found: FieldProblems) => {
    const first = problemFields(found)[0]
    if (!first) return
    const el = document.getElementById(fieldId(first))
    el?.scrollIntoView({ block: "center" })
    el?.focus()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    setFormError(null)
    const current = { ...values, impact: impactUuid(root, impact) }
    const found = validate(current)
    setProblems(found)
    if (problemFields(found).length > 0) {
      focusFirst(found)
      return
    }
    setPending(true)
    try {
      await onSubmit(toFields(current), files)
    } catch (err) {
      const field = err instanceof ApiRequestError ? formField(err.field) : null
      if (field && err instanceof ApiRequestError && err.serverMessage) {
        const server = {
          [field]: { key: "server", message: err.serverMessage },
        }
        setProblems(server)
        focusFirst(server)
      } else {
        setFormError(describeError(err))
      }
      setPending(false)
    }
  }

  /** A field's description and error wiring. */
  const wiring = (field: FieldName, hint: boolean) => {
    const id = fieldId(field)
    const problem = problems[field]
    const describedBy = [hint && `${id}-hint`, problem && `${id}-error`]
      .filter(Boolean)
      .join(" ")
    return {
      id,
      invalid: problem !== undefined,
      describedBy: describedBy || undefined,
      error: problem && (
        <FieldError id={`${id}-error`}>{describe(problem)}</FieldError>
      ),
    }
  }

  const missing = problemFields(problems).filter(
    (f) => problems[f]?.key === "required"
  )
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

  const title = wiring("title", true)
  const category = wiring("category_id", false)
  const summary = wiring("summary", true)
  const area = wiring("impact_org_unit", true)
  const details = wiring("details", true)
  const problem = wiring("problem_opportunity", true)
  const beneficiary = wiring("beneficiary", true)
  const goalsWiring = wiring("goal_ids", true)
  const optional = (label: string): ReactNode => (
    <>
      {label}{" "}
      <span className="font-normal text-muted-foreground">
        {t("form.optional")}
      </span>
    </>
  )

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-6 rounded-[20px] border bg-card p-5 shadow-card sm:p-6"
    >
      {tried && problemFields(problems).length > 0 && (
        <Alert variant="destructive" role="alert">
          <TriangleAlertIcon />
          <AlertTitle>{t("form.fixTitle")}</AlertTitle>
          <AlertDescription>
            {missing.length > 0
              ? t("form.missing", {
                  fields: missing.map((f) => labelOf[f]).join(", "),
                })
              : t("form.fixBody")}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <Field data-invalid={title.invalid || undefined}>
          <div className="flex items-baseline justify-between gap-3">
            <FieldLabel htmlFor={title.id}>{t("form.title")}</FieldLabel>
            <span
              aria-hidden="true"
              className={
                [...values.title.trim()].length > LIMITS.titleMax
                  ? "text-xs font-bold text-destructive"
                  : "text-xs text-muted-foreground"
              }
            >
              {[...values.title.trim()].length}/{LIMITS.titleMax}
            </span>
          </div>
          <Input
            id={title.id}
            value={values.title}
            placeholder={t("form.titlePlaceholder")}
            aria-invalid={title.invalid || undefined}
            aria-describedby={title.describedBy}
            aria-required
            onChange={(e) => set("title", "title")(e.target.value)}
          />
          <FieldDescription id={`${title.id}-hint`}>
            {t("form.titleHint", { max: LIMITS.titleMax })}
          </FieldDescription>
          {title.error}
        </Field>
        {withSimilar && <SimilarIdeas title={values.title} />}

        <Field data-invalid={category.invalid || undefined}>
          <FieldLabel id={`${category.id}-label`}>
            {t("form.category")}
          </FieldLabel>
          <ToggleGroup
            type="single"
            aria-labelledby={`${category.id}-label`}
            aria-describedby={category.describedBy}
            aria-invalid={category.invalid || undefined}
            value={values.categoryId === null ? "" : String(values.categoryId)}
            onValueChange={(v) =>
              v && set("categoryId", "category_id")(Number(v))
            }
            className="flex-wrap justify-start gap-2"
          >
            {categories.map((c, i) => (
              <ToggleGroupItem
                key={c.id}
                id={i === 0 ? category.id : undefined}
                value={String(c.id)}
                className={pill}
              >
                {c.name}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {category.error}
        </Field>

        <Field data-invalid={summary.invalid || undefined}>
          <FieldLabel htmlFor={summary.id}>{t("form.summary")}</FieldLabel>
          <Input
            id={summary.id}
            value={values.summary}
            placeholder={t("form.summaryPlaceholder")}
            aria-invalid={summary.invalid || undefined}
            aria-describedby={summary.describedBy}
            aria-required
            onChange={(e) => set("summary", "summary")(e.target.value)}
          />
          <FieldDescription id={`${summary.id}-hint`}>
            {t("form.summaryHint", { max: LIMITS.summaryMax })}
          </FieldDescription>
          {summary.error}
        </Field>

        <Field data-invalid={area.invalid || undefined}>
          <FieldLabel htmlFor={area.id}>{t("form.impact.label")}</FieldLabel>
          <ImpactPicker
            id={area.id}
            root={root}
            value={impact}
            invalid={area.invalid}
            describedBy={area.describedBy}
            onChange={(choice) => {
              setImpact(choice)
              if (problems.impact_org_unit)
                setProblems((p) => without(p, "impact_org_unit"))
            }}
          />
          <FieldDescription id={`${area.id}-hint`}>
            {t("form.impact.hint")}
          </FieldDescription>
          {area.error}
        </Field>

        <Field data-invalid={details.invalid || undefined}>
          <FieldLabel htmlFor={details.id}>
            {optional(t("form.details"))}
          </FieldLabel>
          <Textarea
            id={details.id}
            value={values.details}
            rows={6}
            placeholder={t("form.detailsPlaceholder")}
            aria-invalid={details.invalid || undefined}
            aria-describedby={details.describedBy}
            onChange={(e) => set("details", "details")(e.target.value)}
          />
          <FieldDescription id={`${details.id}-hint`}>
            {t("form.limit", { max: LIMITS.details })}
          </FieldDescription>
          {details.error}
        </Field>

        <Field data-invalid={problem.invalid || undefined}>
          <FieldLabel htmlFor={problem.id}>
            {optional(t("form.problem"))}
          </FieldLabel>
          <Textarea
            id={problem.id}
            value={values.problem}
            rows={3}
            placeholder={t("form.problemPlaceholder")}
            aria-invalid={problem.invalid || undefined}
            aria-describedby={problem.describedBy}
            onChange={(e) =>
              set("problem", "problem_opportunity")(e.target.value)
            }
          />
          <FieldDescription id={`${problem.id}-hint`}>
            {t("form.limit", { max: LIMITS.problem })}
          </FieldDescription>
          {problem.error}
        </Field>

        <Field data-invalid={beneficiary.invalid || undefined}>
          <FieldLabel htmlFor={beneficiary.id}>
            {optional(t("form.beneficiary"))}
          </FieldLabel>
          <Input
            id={beneficiary.id}
            value={values.beneficiary}
            placeholder={t("form.beneficiaryPlaceholder")}
            aria-invalid={beneficiary.invalid || undefined}
            aria-describedby={beneficiary.describedBy}
            onChange={(e) => set("beneficiary", "beneficiary")(e.target.value)}
          />
          <FieldDescription id={`${beneficiary.id}-hint`}>
            {t("form.limit", { max: LIMITS.beneficiary })}
          </FieldDescription>
          {beneficiary.error}
        </Field>

        {goals.length > 0 && (
          <Field data-invalid={goalsWiring.invalid || undefined}>
            <FieldLabel id={`${goalsWiring.id}-label`}>
              {optional(t("form.goals"))}
            </FieldLabel>
            <ToggleGroup
              type="multiple"
              aria-labelledby={`${goalsWiring.id}-label`}
              aria-describedby={goalsWiring.describedBy}
              value={values.goalIds.map(String)}
              onValueChange={(v) => set("goalIds", "goal_ids")(v.map(Number))}
              className="flex-wrap justify-start gap-2"
            >
              {goals.map((g, i) => (
                <ToggleGroupItem
                  key={g.id}
                  id={i === 0 ? goalsWiring.id : undefined}
                  value={String(g.id)}
                  className={`${pill} group`}
                >
                  <CheckIcon
                    aria-hidden="true"
                    className="hidden group-data-[state=on]:block"
                  />
                  {g.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldDescription id={`${goalsWiring.id}-hint`}>
              {t("form.goalsHint", { max: LIMITS.goals })}
            </FieldDescription>
            {goalsWiring.error}
          </Field>
        )}

        {withFiles && (
          <Field>
            <FieldLabel>{optional(t("attachments.label"))}</FieldLabel>
            <StagedFiles files={files} onChange={setFiles} />
          </Field>
        )}
      </FieldGroup>

      {formError && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {formError}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button asChild variant="ghost">
          <Link to={cancelTo}>{tc("actions.cancel")}</Link>
        </Button>
        <Button type="submit" disabled={pending} className="shadow-primary">
          {pending && (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          )}
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

import type { ReactNode } from "react"
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { RadioGroupItem } from "@/components/ui/radio-group"

/** shadcn "choice card": a whole-card label around a radio. Neutral checked state (shadcn default). */
export function ChoiceCard({ id, value, title, description, icon }: { id: string; value: string; title: string; description?: string; icon?: ReactNode }) {
  return (
    <FieldLabel htmlFor={id}>
      <Field orientation="horizontal">
        {icon}
        <FieldContent>
          <FieldTitle>{title}</FieldTitle>
          {description && <FieldDescription>{description}</FieldDescription>}
        </FieldContent>
        <RadioGroupItem value={value} id={id} />
      </Field>
    </FieldLabel>
  )
}

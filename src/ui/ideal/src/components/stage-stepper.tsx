import { cn } from "cn"
import { Fragment } from "react"
import { useTranslation } from "react-i18next"

import {
  MAIN_PATH,
  stepOf,
  TONE_CLASSES,
  toneOf,
  type Stage,
} from "@/lib/stages"

/**
 * The prototype's progress stepper: the main path's six stages as dots,
 * filled up to the idea's, then its name. A closed idea shows a dot and
 * the name. The dots are decoration; the name, and the step for screen
 * readers, carry it.
 */
export function StageStepper({ stage }: { stage: Stage }) {
  const { t } = useTranslation()
  const tone = TONE_CLASSES[toneOf(stage)]
  const step = stepOf(stage)
  const label = t(`stages.${stage}`)
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="flex items-center">
        {step === null ? (
          <span className={cn("size-2 rounded-full", tone.fill)} />
        ) : (
          MAIN_PATH.map((s, i) => {
            const reached = i < step
            return (
              <Fragment key={s}>
                {i > 0 && (
                  <span
                    className={cn(
                      "h-0.5 w-[7px]",
                      reached ? tone.fill : "bg-border"
                    )}
                  />
                )}
                <span
                  className={cn(
                    "rounded-full",
                    i + 1 === step ? "size-[9px]" : "size-1.5",
                    reached ? tone.fill : "bg-border"
                  )}
                />
              </Fragment>
            )
          })
        )}
      </span>
      <span className={cn("text-xs font-bold", tone.text)}>
        {label}
        {step !== null && (
          <span className="sr-only">
            , {t("stepper.step", { step, total: MAIN_PATH.length })}
          </span>
        )}
      </span>
    </span>
  )
}

import { useTranslation } from "react-i18next"
import { FileQuestionIcon } from "lucide-react"
import { ErrorState } from "@/odo/route-error"

export default function NotFound() {
  const { t } = useTranslation("odo")
  return <ErrorState icon={FileQuestionIcon} title={t("errors.notFoundTitle")} body={t("errors.notFoundBody")} />
}

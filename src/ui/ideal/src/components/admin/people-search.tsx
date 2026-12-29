import { Loader2Icon, SearchIcon } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { useTranslation } from "react-i18next"

import { MIN_SEARCH, searchPeople, type Person } from "@/api/people"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const DEBOUNCE_MS = 400

type Found = { query: string; people: Person[] }

/**
 * Find an Odo user by name, email or username, and pick one. `exclude`
 * (the department's members) are left out of the results.
 */
export function PeopleSearch({
  label,
  hint,
  exclude,
  onPick,
}: {
  label: string
  hint: string
  exclude: Set<string>
  onPick: (person: Person) => Promise<void>
}) {
  const { t } = useTranslation("admin")
  const id = useId()
  const [text, setText] = useState("")
  const [found, setFound] = useState<Found | null>(null)
  const [failed, setFailed] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const query = text.trim()
  const long = query.length >= MIN_SEARCH

  useEffect(() => {
    if (!long) return
    let live = true
    const timer = setTimeout(() => {
      searchPeople(query).then(
        (people) => {
          if (!live) return
          setFound({ query, people })
          setFailed(false)
        },
        (e) => {
          console.error("People search:", e)
          if (live) setFailed(true)
        }
      )
    }, DEBOUNCE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, long])

  const current = long && found?.query === query ? found.people : null
  const people = current?.filter((p) => !exclude.has(p.uuid)) ?? []

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={id}
          type="search"
          value={text}
          className="ps-9"
          aria-describedby={`${id}-hint`}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
      <div aria-live="polite">
        {failed && long && (
          <p className="text-sm text-destructive">{t("people.failed")}</p>
        )}
        {long && !current && !failed && (
          <p className="text-sm text-muted-foreground">
            {t("people.searching")}
          </p>
        )}
        {current && people.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("people.none")}</p>
        )}
        {people.length > 0 && (
          <ul className="flex flex-col gap-1">
            {people.map((p) => (
              <li
                key={p.uuid}
                className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-muted"
              >
                <span className="min-w-0 text-sm">
                  <span className="font-semibold">{p.display_name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {p.email}
                  </span>
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={adding !== null}
                  aria-label={t("people.add", { name: p.display_name })}
                  onClick={async () => {
                    setAdding(p.uuid)
                    try {
                      await onPick(p)
                      setText("")
                    } finally {
                      setAdding(null)
                    }
                  }}
                >
                  {adding === p.uuid && (
                    <Loader2Icon
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  )}
                  {t("people.addShort")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

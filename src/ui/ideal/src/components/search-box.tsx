import { SearchIcon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router"

import { Input } from "@/components/ui/input"
import { readFeedState, updateFeed, writeFeedState } from "@/lib/feed-state"

/**
 * The top bar's search, which searches the feed. On the feed it keeps the
 * other filters, and it shows the feed's current search, so going back
 * shows the search that page had (the prototype's input never caught up).
 */
export function SearchBox() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const onFeed = location.pathname === "/"
  const current = onFeed
    ? readFeedState(new URLSearchParams(location.search))
    : null
  const urlQ = current?.q ?? ""

  const [seen, setSeen] = useState(urlQ)
  const [text, setText] = useState(urlQ)
  if (urlQ !== seen) {
    setSeen(urlQ)
    setText(urlQ)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const base = current ?? readFeedState(new URLSearchParams())
    const query = writeFeedState(
      updateFeed(base, { q: text.trim() })
    ).toString()
    navigate(query ? `/?${query}` : "/")
  }

  return (
    <form
      role="search"
      onSubmit={submit}
      className="relative w-full max-w-[340px]"
    >
      <label htmlFor="top-search" className="sr-only">
        {t("search.label")}
      </label>
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        id="top-search"
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("search.placeholder")}
        className="h-10 rounded-full border-input bg-background ps-10"
      />
    </form>
  )
}

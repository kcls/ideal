import { useRef, useState, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { CheckIcon, ChevronDownIcon } from "lucide-react"
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { filterLocationOptions, type LocationOption } from "@/odo/odo-org"
import { cn } from "@/lib/utils"

/**
 * A typeahead picker for org units, for any location field. The list shows the tree,
 * indented; the field shows only the chosen unit's name. Units that can't be chosen,
 * such as regions and lockers, are listed disabled to keep the tree's shape.
 */
export function LocationPicker({
  id,
  options,
  value,
  onValueChange,
  disabled = false,
  invalid = false,
  className,
  "aria-describedby": describedBy,
}: {
  id?: string
  options: readonly LocationOption[]
  /** The chosen unit's uuid; null for none. */
  value: string | null
  onValueChange: (uuid: string) => void
  disabled?: boolean
  invalid?: boolean
  className?: string
  "aria-describedby"?: string
}) {
  const { t } = useTranslation("odo")
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)
  const selected = options.find((o) => o.uuid === value)
  const matches = filterLocationOptions(options, query)

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (!next) setQuery("")
  }

  // Like a native select, typing on the closed field starts a search, and the arrow keys open it.
  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key.length === 1 && e.key !== " " && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      // A fast typist's next keys can land here before focus reaches the search box, so
      // append; closing always empties the query.
      setQuery((q) => q + e.key)
      setOpen(true)
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setOpen(true)
    }
  }

  // What screen readers hear for an option: its parent, which the indent shows on screen,
  // and whether it's the current choice, which the check mark shows.
  function optionName(o: LocationOption, current: boolean) {
    const name = o.parentLabel ? t("locationPicker.optionIn", { label: o.label, parent: o.parentLabel }) : o.label
    return current ? t("locationPicker.current", { name }) : name
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          onKeyDown={onTriggerKeyDown}
          className={cn(
            "flex h-9 min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-card ps-3 pe-3 py-2 text-start text-sm shadow-xs transition-[color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/10 dark:hover:bg-input/20",
            "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring",
            "aria-invalid:border-destructive",
            className
          )}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected?.label ?? t("locationPicker.placeholder")}</span>
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground opacity-50" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t("locationPicker.dialog")}
        // No closing animation: reopened while one ran, Radix would reuse the closing
        // list without moving focus into it, and Enter would close it again.
        className="w-(--radix-popover-trigger-width) min-w-64 p-0 data-[state=closed]:animate-none!"
        // Radix would select the search text, and the next key typed would replace what
        // opened the list. Put the caret after it instead.
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          const input = searchRef.current
          input?.focus()
          input?.setSelectionRange(input.value.length, input.value.length)
        }}
      >
        {/* Filtered here rather than by cmdk, which would rank matches and lose the tree's order. */}
        {/* Opened by typing, start on the first match; otherwise on the current choice. */}
        <Command shouldFilter={false} defaultValue={query ? undefined : (value ?? undefined)} label={t("locationPicker.search")}>
          <CommandInput ref={searchRef} value={query} onValueChange={setQuery} placeholder={t("locationPicker.search")} />
          {/* Hidden rather than left as a list with no options when nothing matches. */}
          <CommandList label={t("locationPicker.list")} hidden={matches.length === 0}>
            <CommandGroup>
              {matches.map((o) => (
                <CommandItem
                  key={o.uuid}
                  value={o.uuid}
                  disabled={!o.selectable}
                  data-checked={o.uuid === value}
                  onSelect={() => {
                    onValueChange(o.uuid)
                    onOpenChange(false)
                  }}
                  aria-label={optionName(o, o.uuid === value)}
                  // 0.5rem is the item's own padding; each level adds 1rem.
                  style={{ paddingInlineStart: `${0.5 + o.depth}rem` }}
                >
                  <span className="truncate">{o.label}</span>
                  {o.uuid === value && <CheckIcon className="ms-auto" aria-hidden="true" />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <p role="status" className={cn("text-center text-sm", matches.length === 0 && "py-6")}>
            {matches.length === 0 && t("locationPicker.noMatches")}
          </p>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

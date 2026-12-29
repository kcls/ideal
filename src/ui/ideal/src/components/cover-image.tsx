import { cn } from "cn"
import { useEffect, useState } from "react"

import { fileUrl } from "@/api/assets"
import { Skeleton } from "@/components/ui/skeleton"

type State = { uuid: string; url: string | null; failed: boolean }

function useFileUrl(uuid: string): State {
  const [state, setState] = useState<State>({ uuid, url: null, failed: false })
  useEffect(() => {
    let live = true
    fileUrl(uuid).then(
      (url) => {
        if (live) setState({ uuid, url, failed: false })
      },
      (e) => {
        console.error("Cover:", e)
        if (live) setState({ uuid, url: null, failed: true })
      }
    )
    return () => {
      live = false
    }
  }, [uuid])
  // A stale state (another file's) reads as still loading.
  return state.uuid === uuid ? state : { uuid, url: null, failed: false }
}

/**
 * A category's cover, from odo-asset. Decorative (the category's name is
 * beside it), so it has no alt text, and nothing shows if it won't load.
 */
export function CoverImage({
  uuid,
  className,
}: {
  uuid: string
  className?: string
}) {
  const { url, failed } = useFileUrl(uuid)
  if (failed) return null
  if (!url) return <Skeleton className={className} />
  return <img src={url} alt="" className={cn("object-cover", className)} />
}

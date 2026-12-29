import { useEffect, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { odoAsset } from "@/odo/odo-asset"
import { cn } from "@/lib/utils"

type State = { uuid: string; url: string | null; failed: boolean }

function useFileUrl(uuid: string): State {
  const [state, setState] = useState<State>({ uuid, url: null, failed: false })
  useEffect(() => {
    let live = true
    odoAsset.objectUrl(uuid).then(
      (url) => live && setState({ uuid, url, failed: false }),
      () => live && setState({ uuid, url: null, failed: true }),
    )
    return () => {
      live = false
    }
  }, [uuid])
  // Another file's state reads as still loading.
  return state.uuid === uuid ? state : { uuid, url: null, failed: false }
}

/**
 * An image from odo-asset, such as a category's cover. Decorative (its name is beside
 * it), so it has no alt text, and nothing shows if it won't load.
 */
export function CoverImage({ uuid, className }: { uuid: string; className?: string }) {
  const { url, failed } = useFileUrl(uuid)
  if (failed) return null
  if (!url) return <Skeleton className={className} />
  return <img src={url} alt="" className={cn("object-cover", className)} />
}

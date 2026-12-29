import { apiGet } from "@/api/client"
import { session } from "@/auth/session"

/** An org unit, as the area-of-impact picker needs it. */
export type OrgNode = {
  uuid: string
  label: string
  children: OrgNode[]
}

type RawUnit = { uuid: string; label: string; children?: RawUnit[] | null }

function toNode(raw: RawUnit): OrgNode {
  const children = (raw.children ?? [])
    .map(toNode)
    .sort((a, b) => a.label.localeCompare(b.label))
  return { uuid: raw.uuid, label: raw.label, children }
}

let tree: Promise<OrgNode> | null = null

session.onUserChanged(() => {
  tree = null
})

/**
 * odo-org's tree from its root, fetched once a session. Called directly
 * rather than through the vendored core, whose tree drops the uuids IdeaL
 * stores.
 */
export function orgTree(): Promise<OrgNode> {
  tree ??= apiGet<RawUnit>("/api/v1/odo/org/tree").then(toNode, (e) => {
    tree = null
    throw e
  })
  return tree
}

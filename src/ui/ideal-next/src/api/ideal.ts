import type { components } from "@/api/types/ideal"
import { odoPost } from "@/odo/odo-api"

/**
 * The IdeaL API (`/api/v1/ideal/<noun>/<verb>`, all POST), typed from its spec
 * (src/api/types/ideal.ts, made by the repository's scripts/generate-openapi.sh). The
 * staff side only, for now: review and admin come later.
 */

export type Schemas = components["schemas"]

export type Me = Schemas["MeResponse"]
export type Preferences = Schemas["Preferences"]
export type Category = Schemas["CategoryRow"]
export type Goal = Schemas["GoalRow"]
export type IdeaSummary = Schemas["IdeaSummary"]
export type IdeaDetail = Schemas["IdeaDetail"] & IdeaSummary
export type IdeaFields = Schemas["IdeaFields"]
export type IdeaPage = Schemas["IdeaPage"]
export type IdeaSort = Schemas["IdeaSort"]
export type ListIdeasRequest = Schemas["ListIdeasRequest"]
export type SimilarIdea = Schemas["SimilarIdea"]
export type Attachment = Schemas["AttachmentRow"]
export type Comment = Schemas["CommentRow"]
export type TimelineEntry = Schemas["TimelineEntry"]

/** POST to one of the IdeaL API's endpoints. */
function ideal<T>(path: string, body: unknown = {}): Promise<T> {
  return odoPost<T>(`/api/v1/ideal/${path}`, body)
}

type Done = Schemas["Done"]

export const api = {
  me: () => ideal<Me>("me/get"),
  updatePreferences: (preferences: Preferences) => ideal<Preferences>("me/preferences/update", preferences),
  categories: (includeInactive = false) => ideal<Schemas["CategoryList"]>("category/list", { include_inactive: includeInactive }),
  goals: () => ideal<Schemas["GoalList"]>("goal/list"),

  ideas: (request: ListIdeasRequest) => ideal<IdeaPage>("idea/list", request),
  idea: (id: number) => ideal<IdeaDetail>("idea/get", { id }),
  createIdea: (fields: IdeaFields) => ideal<IdeaDetail>("idea/create", fields),
  updateIdea: (id: number, updatedAt: string, fields: IdeaFields) => ideal<IdeaDetail>("idea/update", { id, updated_at: updatedAt, ...fields }),
  withdrawIdea: (id: number) => ideal<Done>("idea/withdraw", { id }),
  support: (id: number, supported: boolean) => ideal<Schemas["SupportState"]>("idea/support", { id, supported }),
  follow: (id: number, following: boolean) => ideal<Schemas["FollowState"]>("idea/follow", { id, following }),
  similar: (title: string, excludeId?: number) => ideal<Schemas["SimilarIdeas"]>("idea/similar", { title, exclude_id: excludeId ?? null }),
  timeline: (id: number) => ideal<Schemas["Timeline"]>("idea/timeline", { id }),

  comments: (ideaId: number) => ideal<Schemas["CommentList"]>("comment/list", { idea_id: ideaId }),
  createComment: (ideaId: number, body: string, parentId: number | null) => ideal<Comment>("comment/create", { idea_id: ideaId, body, parent_id: parentId }),
  updateComment: (id: number, body: string) => ideal<Comment>("comment/update", { id, body }),
  deleteComment: (id: number) => ideal<Done>("comment/delete", { id }),

  attach: (ideaId: number, fileUuid: string) => ideal<Attachment>("attachment/add", { idea_id: ideaId, file_uuid: fileUuid }),
  removeAttachment: (id: number) => ideal<Done>("attachment/remove", { id }),
}

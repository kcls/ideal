/**
 * The IdeaL API (`/api/v1/ideal/<noun>/<verb>`, all POST), typed from the
 * spec (src/api/types/ideal.ts, made by scripts/generate-openapi.sh).
 */
import { apiPost } from "@/api/client"
import type { components } from "@/api/types/ideal"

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
export type Moderation = Schemas["Moderation"]
export type HideRequest = Schemas["HideRequest"]
export type UserRef = Schemas["UserRef"]
export type Department = Schemas["DepartmentRow"]
export type QueueRow = Schemas["QueueRow"] & IdeaSummary
export type ReviewQueueRequest = Schemas["ReviewQueueRequest"]
export type QueueScope = Schemas["QueueScope"]
export type QueueSort = Schemas["QueueSort"]
export type DueFilter = Schemas["DueFilter"]
export type ReviewDetail = Omit<Schemas["ReviewDetail"], "idea"> & {
  idea: IdeaDetail
}
export type Move = Schemas["Move"]
export type Need = Schemas["Need"]
export type FeasibilitySummary = Schemas["FeasibilitySummary"]
export type ScopingPlan = Schemas["ScopingPlan"]
export type Scores = Schemas["Scores"]
export type StatusNote = Schemas["StatusNote"]
export type PanelDecision = Schemas["PanelDecisionRow"]
export type HistoryRow = Schemas["HistoryRow"]
export type Message = Schemas["MessageRow"]
export type TransitionRequest = Schemas["TransitionRequest"]
export type PanelDecisionRequest = Schemas["PanelDecisionRequest"]
export type TrackingRequest = Schemas["TrackingRequest"]
export type SaveFeasibilityRequest = Schemas["SaveFeasibilityRequest"]
export type SaveScopingRequest = Schemas["SaveScopingRequest"]
export type CategoryFields = Schemas["CategoryFields"]
export type DepartmentFields = Schemas["DepartmentFields"]
export type Settings = Schemas["Settings"]
export type SettingsResponse = Schemas["SettingsResponse"] & Settings

/** POST to one of the IdeaL API's endpoints. */
function ideal<T>(path: string, body: unknown = {}): Promise<T> {
  return apiPost<T>(`/api/v1/ideal/${path}`, body)
}

type Done = Schemas["Done"]

export const api = {
  me: () => ideal<Me>("me/get"),
  updatePreferences: (preferences: Preferences) =>
    ideal<Preferences>("me/preferences/update", preferences),
  categories: (includeInactive = false) =>
    ideal<Schemas["CategoryList"]>("category/list", {
      include_inactive: includeInactive,
    }),
  goals: () => ideal<Schemas["GoalList"]>("goal/list"),

  ideas: (request: ListIdeasRequest) => ideal<IdeaPage>("idea/list", request),
  idea: (id: number) => ideal<IdeaDetail>("idea/get", { id }),
  createIdea: (fields: IdeaFields) => ideal<IdeaDetail>("idea/create", fields),
  updateIdea: (id: number, updatedAt: string, fields: IdeaFields) =>
    ideal<IdeaDetail>("idea/update", {
      id,
      updated_at: updatedAt,
      ...fields,
    }),
  withdrawIdea: (id: number) => ideal<Done>("idea/withdraw", { id }),
  support: (id: number, supported: boolean) =>
    ideal<Schemas["SupportState"]>("idea/support", { id, supported }),
  follow: (id: number, following: boolean) =>
    ideal<Schemas["FollowState"]>("idea/follow", { id, following }),
  similar: (title: string, excludeId?: number) =>
    ideal<Schemas["SimilarIdeas"]>("idea/similar", {
      title,
      exclude_id: excludeId ?? null,
    }),
  timeline: (id: number) => ideal<Schemas["Timeline"]>("idea/timeline", { id }),
  hideIdea: (request: HideRequest) => ideal<Done>("idea/hide", request),
  restoreIdea: (id: number, note: string | null) =>
    ideal<Done>("idea/restore", { id, note }),

  comments: (ideaId: number) =>
    ideal<Schemas["CommentList"]>("comment/list", { idea_id: ideaId }),
  createComment: (ideaId: number, body: string, parentId: number | null) =>
    ideal<Comment>("comment/create", {
      idea_id: ideaId,
      body,
      parent_id: parentId,
    }),
  updateComment: (id: number, body: string) =>
    ideal<Comment>("comment/update", { id, body }),
  deleteComment: (id: number) => ideal<Done>("comment/delete", { id }),
  hideComment: (request: HideRequest) => ideal<Done>("comment/hide", request),
  restoreComment: (id: number, note: string | null) =>
    ideal<Done>("comment/restore", { id, note }),

  attach: (ideaId: number, fileUuid: string) =>
    ideal<Attachment>("attachment/add", {
      idea_id: ideaId,
      file_uuid: fileUuid,
    }),
  removeAttachment: (id: number) => ideal<Done>("attachment/remove", { id }),

  departments: (includeInactive = false) =>
    ideal<Schemas["DepartmentList"]>("department/list", {
      include_inactive: includeInactive,
    }),

  queue: (request: ReviewQueueRequest) =>
    ideal<Schemas["ReviewQueuePage"]>("review/queue", request),
  review: (id: number) => ideal<ReviewDetail>("review/get", { id }),
  history: (id: number) => ideal<Schemas["History"]>("review/history", { id }),
  messages: (id: number) =>
    ideal<Schemas["MessageList"]>("review/message/list", { id }),
  postMessage: (id: number, body: string) =>
    ideal<Message>("review/message/create", { id, body }),
  addNote: (id: number, body: string) =>
    ideal<StatusNote>("review/note/add", { id, body }),
  removeNote: (noteId: number) =>
    ideal<Done>("review/note/remove", { note_id: noteId }),
  saveFeasibility: (request: SaveFeasibilityRequest) =>
    ideal<FeasibilitySummary>("review/feasibility/save", request),
  saveScoping: (request: SaveScopingRequest) =>
    ideal<ScopingPlan>("review/scoping/save", request),
  transition: (request: TransitionRequest) =>
    ideal<Schemas["StageChanged"]>("review/transition", request),
  panelDecision: (request: PanelDecisionRequest) =>
    ideal<Schemas["StageChanged"]>("review/panel-decision", request),
  route: (id: number, updatedAt: string, departmentIds: number[]) =>
    ideal<Schemas["Updated"]>("review/route", {
      id,
      updated_at: updatedAt,
      department_ids: departmentIds,
    }),
  setManager: (id: number, updatedAt: string, manager: string | null) =>
    ideal<Schemas["Updated"]>("review/manager", {
      id,
      updated_at: updatedAt,
      responsible_manager: manager,
    }),
  tracking: (request: TrackingRequest) =>
    ideal<Schemas["Updated"]>("review/tracking", request),

  createCategory: (fields: CategoryFields) =>
    ideal<Category>("category/create", fields),
  updateCategory: (id: number, updatedAt: string, fields: CategoryFields) =>
    ideal<Category>("category/update", {
      id,
      updated_at: updatedAt,
      ...fields,
    }),
  createDepartment: (fields: DepartmentFields) =>
    ideal<Department>("department/create", fields),
  updateDepartment: (id: number, updatedAt: string, fields: DepartmentFields) =>
    ideal<Department>("department/update", {
      id,
      updated_at: updatedAt,
      ...fields,
    }),
  addMember: (departmentId: number, userUuid: string) =>
    ideal<Department>("department/member/add", {
      department_id: departmentId,
      user_uuid: userUuid,
    }),
  removeMember: (departmentId: number, userUuid: string) =>
    ideal<Schemas["MemberRemoved"]>("department/member/remove", {
      department_id: departmentId,
      user_uuid: userUuid,
    }),

  settings: () => ideal<SettingsResponse>("settings/get"),
  updateSettings: (settings: Settings, updatedAt: string | null) =>
    ideal<SettingsResponse>("settings/update", {
      ...settings,
      updated_at: updatedAt,
    }),
}

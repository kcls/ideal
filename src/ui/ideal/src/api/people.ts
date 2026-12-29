/**
 * Finding Odo users by name, email or username (odo-auth `user/search`),
 * for picking a department's members. It needs `odo.auth.user.read`,
 * which IdeaL's admin role holds.
 */
import { apiPost } from "@/api/client"

export type Person = {
  uuid: string
  display_name: string
  email: string
  username: string | null
}

/** Shorter searches aren't sent: they match most of the directory. */
export const MIN_SEARCH = 3

export function searchPeople(keywords: string, limit = 8): Promise<Person[]> {
  return apiPost<Person[]>("/api/v1/odo/auth/user/search", {
    keywords,
    limit,
    status: "active",
  })
}

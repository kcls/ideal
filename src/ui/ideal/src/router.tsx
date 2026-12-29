import { createBrowserRouter, data } from "react-router"

import { PERMS } from "@/auth/perms"
import { requireAccess, requireAnyPerm, requirePerm } from "@/lib/loader"
import { RouteError } from "@/routes/error"
import { RootLayout } from "@/routes/root"
import { Shell } from "@/routes/shell"

/** For routes that only redirect or throw from their loader. */
const Nothing = () => null

export const router = createBrowserRouter(
  [
    {
      path: "/",
      Component: RootLayout,
      HydrateFallback: Nothing,
      ErrorBoundary: RouteError,
      children: [
        { path: "login", lazy: () => import("@/routes/login") },
        {
          // Pathless and eagerly loaded: its middleware must be in place
          // before any page's loaders can run.
          id: "shell",
          middleware: [requireAccess],
          Component: Shell,
          children: [
            {
              // Pathless, so errors render inside the app shell.
              ErrorBoundary: RouteError,
              children: [
                { index: true, lazy: () => import("@/routes/feed") },
                {
                  path: "ideas/new",
                  middleware: [requirePerm(PERMS.IDEA_WRITE)],
                  lazy: () => import("@/routes/idea-new"),
                },
                { path: "ideas/:id", lazy: () => import("@/routes/idea") },
                { path: "my-ideas", lazy: () => import("@/routes/my-ideas") },
                {
                  path: "ideas/:id/edit",
                  middleware: [requirePerm(PERMS.IDEA_WRITE)],
                  lazy: () => import("@/routes/idea-edit"),
                },
                {
                  path: "review",
                  middleware: [requirePerm(PERMS.REVIEW_ACCESS)],
                  lazy: () => import("@/routes/review-queue"),
                },
                {
                  // Its tabs read its loader's review (useReview).
                  id: "review",
                  path: "review/:id",
                  middleware: [requirePerm(PERMS.REVIEW_ACCESS)],
                  lazy: () => import("@/routes/review"),
                  children: [
                    {
                      index: true,
                      lazy: () => import("@/routes/review-overview"),
                    },
                    {
                      path: "feasibility",
                      lazy: () => import("@/routes/review-feasibility"),
                    },
                    {
                      path: "scoping",
                      lazy: () => import("@/routes/review-scoping"),
                    },
                    {
                      path: "discussion",
                      lazy: () => import("@/routes/review-discussion"),
                    },
                    {
                      path: "history",
                      lazy: () => import("@/routes/review-history"),
                    },
                  ],
                },
                {
                  path: "admin",
                  middleware: [
                    requireAnyPerm([
                      PERMS.REFERENCE_ADMIN,
                      PERMS.SETTINGS_ADMIN,
                    ]),
                  ],
                  lazy: () => import("@/routes/admin"),
                  children: [
                    {
                      index: true,
                      lazy: async () => ({
                        loader: (await import("@/routes/admin")).indexLoader,
                        Component: Nothing,
                      }),
                    },
                    {
                      path: "categories",
                      middleware: [requirePerm(PERMS.REFERENCE_ADMIN)],
                      lazy: () => import("@/routes/admin-categories"),
                    },
                    {
                      path: "departments",
                      middleware: [requirePerm(PERMS.REFERENCE_ADMIN)],
                      lazy: () => import("@/routes/admin-departments"),
                    },
                    {
                      path: "settings",
                      middleware: [requirePerm(PERMS.SETTINGS_ADMIN)],
                      lazy: () => import("@/routes/admin-settings"),
                    },
                  ],
                },
                {
                  path: "*",
                  Component: Nothing,
                  loader: () => {
                    throw data("Not found", { status: 404 })
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL }
)

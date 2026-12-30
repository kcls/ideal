import { createBrowserRouter, redirect, type RouteObject } from "react-router"
import { AppLoading } from "@/components/app-loading"
import { AppShell } from "@/components/app-shell"
import { RootLayout } from "@/components/root-layout"
import { requireIdeal } from "@/lib/me"
import { PERMS } from "@/lib/perms"
import { requireAuth, requirePerm } from "@/odo/permissions"
import { RootRouteError, RouteError } from "@/odo/route-error"
import type nav from "@/locales/en/nav.json"

export interface RouteHandle {
  /** Key in nav.json used for the document title. */
  titleKey?: { [K in keyof typeof nav]: (typeof nav)[K] extends string ? K : never }[keyof typeof nav]
}

export const routes: RouteObject[] = [
  {
    path: "/",
    Component: RootLayout,
    HydrateFallback: AppLoading,
    ErrorBoundary: RootRouteError,
    children: [
      {
        path: "sign-in",
        handle: { titleKey: "signIn" },
        lazy: () => import("@/pages/sign-in").then((m) => ({ Component: m.default, loader: m.loader })),
      },
      {
        // Pathless and eagerly loaded, so its guard is in place before any page loads.
        id: "shell",
        middleware: [requireAuth],
        Component: AppShell,
        children: [
          {
            // Pathless, so errors render inside the shell.
            ErrorBoundary: RouteError,
            children: [
              {
                // Pathless: every page needs IdeaL's own access, and me/get loaded.
                middleware: [requireIdeal],
                children: [
                  { index: true, handle: { titleKey: "ideas" }, lazy: () => import("@/pages/feed").then((m) => ({ Component: m.default, loader: m.loader })) },
                  {
                    path: "ideas/new",
                    handle: { titleKey: "newIdea" },
                    middleware: [requirePerm(PERMS.IDEA_WRITE, "root")],
                    lazy: () => import("@/pages/idea-new").then((m) => ({ Component: m.default, loader: m.loader })),
                  },
                  { path: "ideas/:id", handle: { titleKey: "idea" }, lazy: () => import("@/pages/idea").then((m) => ({ Component: m.default, loader: m.loader })) },
                  {
                    path: "ideas/:id/edit",
                    handle: { titleKey: "editIdea" },
                    middleware: [requirePerm(PERMS.IDEA_WRITE, "root")],
                    lazy: () => import("@/pages/idea-edit").then((m) => ({ Component: m.default, loader: m.loader })),
                  },
                  {
                    path: "my-ideas",
                    handle: { titleKey: "myIdeas" },
                    lazy: () => import("@/pages/my-ideas").then((m) => ({ Component: m.default })),
                    children: [
                      { index: true, loader: () => redirect("/my-ideas/submitted") },
                      { path: "submitted", handle: { titleKey: "myIdeasSubmitted" }, lazy: () => import("@/pages/my-ideas-list").then((m) => ({ Component: m.default, loader: m.loader })) },
                      { path: "following", handle: { titleKey: "myIdeasFollowing" }, lazy: () => import("@/pages/my-ideas-list").then((m) => ({ Component: m.default, loader: m.loader })) },
                    ],
                  },
                  {
                    path: "settings",
                    handle: { titleKey: "settings" },
                    lazy: () => import("@/pages/settings/settings-layout").then((m) => ({ Component: m.default })),
                    children: [
                      { index: true, loader: () => redirect("/settings/display") },
                      { path: "display", handle: { titleKey: "settingsDisplay" }, lazy: () => import("@/pages/settings/display").then((m) => ({ Component: m.default })) },
                      { path: "accessibility", handle: { titleKey: "settingsAccessibility" }, lazy: () => import("@/pages/settings/accessibility").then((m) => ({ Component: m.default })) },
                      { path: "location", handle: { titleKey: "settingsLocation" }, lazy: () => import("@/pages/settings/location").then((m) => ({ Component: m.default, loader: m.loader })) },
                      { path: "notifications", handle: { titleKey: "settingsNotifications" }, lazy: () => import("@/pages/settings/notifications").then((m) => ({ Component: m.default })) },
                    ],
                  },
                  { path: "*", handle: { titleKey: "notFound" }, lazy: () => import("@/pages/not-found").then((m) => ({ Component: m.default })) },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
]

// BASE_URL is the base path the app is served under (see vite.config.ts); route
// paths, links and redirects are all relative to it.
export const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })

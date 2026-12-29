import { StrictMode, Suspense } from "react"
import { createRoot } from "react-dom/client"
import { RouterProvider } from "react-router"
import "./index.css"
import "./i18n"
import { AppLoading } from "@/components/app-loading"
import { PrefsProvider } from "@/lib/prefs"
import { startSession } from "@/odo/start"

// The router is imported only once the session is restored; see startSession.
const router = await startSession(() => import("./router").then((m) => m.router))

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={<AppLoading />}>
      <PrefsProvider>
        <RouterProvider router={router} />
      </PrefsProvider>
    </Suspense>
  </StrictMode>,
)

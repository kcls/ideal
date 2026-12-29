/**
 * The app's frame: which optional parts of the shell it shows. Set them here for the
 * app. Nothing else switches them, so the dev server and images agree.
 */
export const frame = {
  /** Side bar navigation, for UIs with several sections. Without it, the top bar shows a Global Action button. */
  sidebar: true,
  /**
   * Whose notifications the top bar's bell shows: the source_service the app's API
   * sends them with, so other apps' stay in their own bells; null for every app's.
   */
  notificationSource: "ideal" as string | null,
  /** The global search box in the top bar. */
  globalSearch: true,
  /** A footer below every page; the shell keeps its sample footer for apps that want one. */
  footer: false,
}

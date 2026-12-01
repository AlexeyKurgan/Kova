/**
 * Video library for the Docs screen.
 *
 * Add a recording here when it is ready, for example:
 *   readiness: { title: "Готовность проекта", url: "/videos/readiness.mp4" }
 *
 * Files can live in `apps/desktop/public/videos` (served from `/videos/...`)
 * or be absolute http(s) URLs. The Docs screen and chat links use the same id
 * as the documentation topic.
 */
export type DocsVideo = {
  title: string;
  url: string;
  poster?: string;
  duration?: string;
};

export const DOCS_VIDEOS: Record<string, DocsVideo> = {};

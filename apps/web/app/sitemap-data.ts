import { directoryRequest } from "./directory";

export const mainSitemapPages = [
  { path: "/", label: "Home" },
  { path: "/discover", label: "Discover Jaipur" },
  { path: "/architecture", label: "System architecture" },
];

export async function publishedProfilePaths(): Promise<string[] | null> {
  const response = await directoryRequest("/api/v1/sitemap/entities");
  if (!response?.ok) return null;
  const ids: string[] = await response.json();
  return ids.map((id) => `/entities/${encodeURIComponent(id)}`);
}

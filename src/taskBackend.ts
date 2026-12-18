export function getConvexTaskUrl(): string {
  const url = import.meta.env.VITE_CONVEX_URL;
  if (!url) throw new Error("VITE_CONVEX_URL is required for the Convex Task backend.");
  return url;
}

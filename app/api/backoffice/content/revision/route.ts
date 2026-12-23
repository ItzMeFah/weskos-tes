import { getActor, getBackofficeDb, jsonError } from "@/lib/backoffice-server";

export async function GET(request: Request) {
  if (!await getActor(request)) return jsonError("Sign in to the backoffice first.", 401);
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) return jsonError("Invalid revision.");
  const { data, error } = await getBackofficeDb().from("cms_revisions").select("id,content,published_at,published_by").eq("content_id", "home").eq("id", id).maybeSingle();
  if (error) return jsonError("Could not load revision: " + error.message, 500);
  if (!data) return jsonError("Revision not found.", 404);
  const { data: live, error: liveError } = await getBackofficeDb().from("site_content").select("content").eq("id", "home").maybeSingle();
  if (liveError) return jsonError("Could not load published content.", 500);
  return Response.json({ revision: data, live: live?.content ?? {} }, { headers: { "Cache-Control": "no-store" } });
}

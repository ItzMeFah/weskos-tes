import { getActor, getBackofficeDb, jsonError } from "@/lib/backoffice-server";

export async function GET(request: Request) {
  if (!await getActor(request)) return jsonError("Sign in to the backoffice first.", 401);
  try {
    const params = new URL(request.url).searchParams;
    const offset = Number(params.get("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return jsonError("Invalid offset.");
    const bucket = getBackofficeDb().storage.from("weskos-media");
    const { data, error } = await bucket.list("home", { limit: 50, offset, sortBy: { column: "created_at", order: "desc" } });
    if (error) return jsonError("Could not load media library: " + error.message, 500);
    const files = (data ?? []).filter(item => item.id && /\.webp$/i.test(item.name)).map(item => ({
      name: item.name, path: "home/" + item.name, createdAt: item.created_at,
      url: bucket.getPublicUrl("home/" + item.name).data.publicUrl
    }));
    return Response.json({ files, nextOffset: (data?.length ?? 0) === 50 ? offset + 50 : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return jsonError(error instanceof Error ? error.message : "Media library unavailable.", 500); }
}

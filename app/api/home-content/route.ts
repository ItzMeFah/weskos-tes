import { getBackofficeDb } from "@/lib/backoffice-server";

// Only the published homepage is exposed. Read it on the server so public
// visitors and the editor use the same database even when RLS changes.
export async function GET() {
  try {
    const { data, error } = await getBackofficeDb().from("site_content").select("content, updated_at").eq("id", "home").maybeSingle();
    if (error) return Response.json({ error: "Could not load the homepage." }, { status: 500 });
    return Response.json({ content: data?.content ?? null, updatedAt: data?.updated_at ?? null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Homepage storage is unavailable." }, { status: 503 });
  }
}

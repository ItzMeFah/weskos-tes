import { addAudit, getActor, getBackofficeDb, jsonError } from "@/lib/backoffice-server";
import { changedPaths } from "@/lib/cms-diff";

async function action(request: Request, operation: "get" | "save" | "publish" | "restore", body: { content?: unknown; version?: unknown; revision?: unknown } = {}) {
  const actor = await getActor(request);
  if (!actor) return jsonError("Sign in to the backoffice first.", 401);
  if (operation !== "get" && (!Number.isSafeInteger(body.version) || Number(body.version) < 1)) return jsonError("A draft version is required.");
  if (operation === "save" && (!body.content || typeof body.content !== "object" || Array.isArray(body.content))) return jsonError("Invalid draft.");
  if (operation === "restore" && (!Number.isSafeInteger(body.revision) || Number(body.revision) < 1)) return jsonError("Invalid revision.");
  try {
    let previous: unknown;
    if (operation === "save") {
      const { data: draft } = await getBackofficeDb().from("cms_drafts").select("content").eq("id", "home").maybeSingle();
      previous = draft?.content;
    }
    const { data, error } = await getBackofficeDb().rpc("cms_home_action", {
      p_action: operation, p_content: operation === "save" ? body.content : null,
      p_version: operation === "get" ? null : body.version,
      p_revision: operation === "restore" ? body.revision : null, p_actor: actor.username
    });
    if (error) return jsonError("Could not access CMS drafts. Check the cms-drafts.sql migration. " + error.message, 500);
    if (data?.conflict) return jsonError("Draft changed in another session. Reload to review before saving.", 409);
    if (operation === "save") await addAudit(actor, "homepage_draft_saved", { version: data?.version, fields: changedPaths(previous, body.content) });
    if (operation === "publish" || operation === "restore") await addAudit(actor, "homepage_" + operation, { revision: body.revision ?? null, version: data?.version });
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "CMS request failed.", 500);
  }
}
export async function GET(request: Request) { return action(request, "get"); }
export async function POST(request: Request) {
  try {
    const body = await request.json() as { action?: string; content?: unknown; version?: unknown; revision?: unknown };
    if (!["save", "publish", "restore"].includes(body.action ?? "")) return jsonError("Invalid action.");
    return action(request, body.action as "save" | "publish" | "restore", body);
  } catch { return jsonError("Invalid request."); }
}
export async function PUT() { return jsonError("Reload the backoffice to use draft and publish.", 409); }

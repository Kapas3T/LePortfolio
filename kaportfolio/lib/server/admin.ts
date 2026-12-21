import { getSession } from "@/lib/auth/session";
import { ADMIN_UPLOAD_MAX_BYTES, ADMIN_UPLOAD_TOO_LARGE } from "@/lib/cx/upload-limits";
import { errorResponse, TrackError } from "./http";

const tooLarge = () => Response.json({ error: "too_large", message: ADMIN_UPLOAD_TOO_LARGE }, { status: 413 });

/** Guard for /api/admin/*: null means allowed. A file announced over the cap is refused before it is read. */
export async function rejectAdminUpload(request: Request): Promise<Response | null> {
  if (!(await getSession())) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (Number(request.headers.get("content-length")) > ADMIN_UPLOAD_MAX_BYTES) return tooLarge();
  return null;
}

/** Like errorResponse, with the admin's own words for a file that turned out over the cap while it was written. */
export function adminUploadError(e: unknown): Response {
  if (e instanceof TrackError && e.code === "too_large") return tooLarge();
  return errorResponse(e);
}

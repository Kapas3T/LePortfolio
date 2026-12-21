import { addVersion, toInternalTrack } from "@/lib/cx/tracks";
import { ADMIN_UPLOAD_MAX_BYTES } from "@/lib/cx/upload-limits";
import { adminUploadError, rejectAdminUpload } from "@/lib/server/admin";
import { readUpload } from "@/lib/server/internal";

/** A new file for a track: the live version keeps playing until this one is processed. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const rejected = await rejectAdminUpload(request);
  if (rejected) return rejected;
  try {
    const { body, filename, mime } = readUpload(request);
    const track = await addVersion((await params).id, { body, filename, mime, maxBytes: ADMIN_UPLOAD_MAX_BYTES });
    return Response.json(toInternalTrack(track));
  } catch (e) {
    return adminUploadError(e);
  }
}

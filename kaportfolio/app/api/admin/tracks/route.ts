import { createTrack, toInternalTrack } from "@/lib/cx/tracks";
import { ADMIN_UPLOAD_MAX_BYTES } from "@/lib/cx/upload-limits";
import { adminUploadError, rejectAdminUpload } from "@/lib/server/admin";
import { readUpload } from "@/lib/server/internal";

/** A new sound from the admin: the raw file as the body, its name in the encoded x-filename header. */
export async function POST(request: Request) {
  const rejected = await rejectAdminUpload(request);
  if (rejected) return rejected;
  try {
    const { body, filename, mime } = readUpload(request);
    const track = await createTrack({ body, filename, mime, maxBytes: ADMIN_UPLOAD_MAX_BYTES });
    return Response.json(toInternalTrack(track), { status: 201 });
  } catch (e) {
    return adminUploadError(e);
  }
}

// Shared by the admin's upload routes and its upload form, so the browser refuses before sending what the server would.

/** The admin uploads through Cloudflare, which refuses bodies over 100 MB; bigger files go through the bot. */
export const ADMIN_UPLOAD_MAX_BYTES = 100_000_000;
export const ADMIN_UPLOAD_TOO_LARGE = "Files over 100 MB must go through Discord.";

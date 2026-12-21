interface Attachment {
  name: string;
  contentType: string | null;
}

const AUDIO_EXT = /\.(wav|mp3|flac|aiff?|m4a|aac|ogg|opus)$/i;
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

const matches = (a: Attachment, prefix: string, ext: RegExp) =>
  (a.contentType?.toLowerCase().startsWith(prefix) ?? false) || ext.test(a.name);

export const isAudio = (a: Attachment): boolean => matches(a, "audio/", AUDIO_EXT);
export const isImage = (a: Attachment): boolean => matches(a, "image/", IMAGE_EXT);

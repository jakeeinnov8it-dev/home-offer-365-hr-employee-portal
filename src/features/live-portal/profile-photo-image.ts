import sharp from "sharp";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export async function prepareProfilePhoto(
  bytes: Uint8Array,
  contentType: string,
) {
  if (
    !bytes.length ||
    bytes.length > MAX_PHOTO_BYTES ||
    !["image/jpeg", "image/png", "image/webp"].includes(contentType)
  )
    throw new Error("Choose a JPG, PNG or WebP image up to 2 MB.");
  try {
    const image = sharp(bytes, { limitInputPixels: 16000000, animated: false });
    const metadata = await image.metadata();
    if (
      !["jpeg", "png", "webp"].includes(metadata.format || "") ||
      (metadata.pages ?? 1) > 1
    )
      throw new Error("Unsupported image");
    // Decode, orient and re-encode. This strips metadata and never stores SVG or original bytes.
    return await image
      .rotate()
      .resize(512, 512, { fit: "cover", position: "attention" })
      .jpeg({ quality: 85 })
      .toBuffer();
  } catch {
    throw new Error(
      "This image could not be read. Choose a valid still JPG, PNG or WebP image up to 16 megapixels.",
    );
  }
}

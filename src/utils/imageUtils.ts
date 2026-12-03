import { MAX_AVATAR_URL_LENGTH, normalizeProfileAvatar } from "../domain/models";

const TARGET_MAX_DATA_URL_LENGTH = 55000;
const MAX_INPUT_FILE_BYTES = 20 * 1024 * 1024; // 20 MB sanity limit

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read the selected image file."));
    };
    img.src = objectUrl;
  });
}

export async function resizeProfileImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (JPEG, PNG, or WebP).");
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error("That image file is too large. Pick an image under 20 MB.");
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (srcWidth <= 0 || srcHeight <= 0) {
    throw new Error("Selected image has invalid dimensions.");
  }

  // Center-crop to a square
  const cropSide = Math.min(srcWidth, srcHeight);
  const cropX = Math.floor((srcWidth - cropSide) / 2);
  const cropY = Math.floor((srcHeight - cropSide) / 2);

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Image processing is unavailable in this browser.");
  }

  const sizes = [224, 192, 160, 128];
  const qualities = [0.84, 0.72, 0.6, 0.48];

  for (const dim of sizes) {
    canvas.width = dim;
    canvas.height = dim;
    ctx.fillStyle = "#FFFDF8";
    ctx.fillRect(0, 0, dim, dim);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, cropX, cropY, cropSide, cropSide, 0, 0, dim, dim);

    for (const q of qualities) {
      const dataUrl = canvas.toDataURL("image/jpeg", q);
      if (dataUrl.length <= TARGET_MAX_DATA_URL_LENGTH) {
        const normalized = normalizeProfileAvatar(dataUrl);
        if (normalized) return normalized;
      }
    }
  }

  const fallback = canvas.toDataURL("image/jpeg", 0.35);
  const normalized =
    fallback.length <= MAX_AVATAR_URL_LENGTH
      ? normalizeProfileAvatar(fallback)
      : null;
  if (!normalized) {
    throw new Error(
      "Could not compress this image small enough for your profile. Please pick another image."
    );
  }
  return normalized;
}

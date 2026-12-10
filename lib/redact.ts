"use client";

import { convertBoxesToPixelRects } from "@/lib/redact-math";

/**
 * Loads a File or Blob as an HTMLImageElement via an Object URL.
 */
function loadHtmlImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to decode image for redaction."));
    };
    img.src = url;
  });
}

/**
 * Draws an image onto an HTML canvas, burns solid black boxes over normalized
 * [ymin, xmin, ymax, xmax] (0-1000) regions padded by ~10%, and exports a new
 * JPEG Blob (stripping all EXIF metadata and GPS tags).
 */
export async function redactImage(
  file: File | Blob,
  boxes: number[][]
): Promise<Blob> {
  if (typeof document === "undefined") {
    throw new Error("redactImage can only run in the browser.");
  }

  let width = 0;
  let height = 0;
  let bitmap: ImageBitmap | null = null;
  let imgElement: HTMLImageElement | null = null;

  if (typeof createImageBitmap === "function") {
    try {
      bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
    } catch {
      bitmap = null;
    }
  }

  if (!bitmap) {
    imgElement = await loadHtmlImage(file);
    width = imgElement.naturalWidth || imgElement.width;
    height = imgElement.naturalHeight || imgElement.height;
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap?.close();
    throw new Error("Could not acquire 2D canvas context.");
  }

  if (bitmap) {
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
  } else if (imgElement) {
    ctx.drawImage(imgElement, 0, 0, width, height);
  }

  ctx.fillStyle = "#000000";
  const rects = convertBoxesToPixelRects(boxes, width, height);
  for (const rect of rects) {
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), "image/jpeg", 0.88);
  });

  if (!blob) {
    throw new Error("Failed to encode redacted JPEG image.");
  }

  return blob;
}

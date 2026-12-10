export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Converts normalized [ymin, xmin, ymax, xmax] (0-1000) bounding boxes into
 * clamped pixel rectangles padded by ~10% on each dimension.
 */
export function convertBoxesToPixelRects(
  boxes: number[][],
  imageWidth: number,
  imageHeight: number,
  paddingRatio: number = 0.1
): PixelRect[] {
  if (imageWidth <= 0 || imageHeight <= 0) return [];

  const rects: PixelRect[] = [];

  for (const box of boxes) {
    if (!Array.isArray(box) || box.length !== 4) continue;
    const [rawYmin, rawXmin, rawYmax, rawXmax] = box;
    if (
      !Number.isFinite(rawYmin) ||
      !Number.isFinite(rawXmin) ||
      !Number.isFinite(rawYmax) ||
      !Number.isFinite(rawXmax)
    ) {
      continue;
    }

    const ymin = Math.max(0, Math.min(1000, Math.min(rawYmin, rawYmax)));
    const ymax = Math.max(0, Math.min(1000, Math.max(rawYmin, rawYmax)));
    const xmin = Math.max(0, Math.min(1000, Math.min(rawXmin, rawXmax)));
    const xmax = Math.max(0, Math.min(1000, Math.max(rawXmin, rawXmax)));

    const x = (xmin / 1000) * imageWidth;
    const y = (ymin / 1000) * imageHeight;
    const boxWidth = ((xmax - xmin) / 1000) * imageWidth;
    const boxHeight = ((ymax - ymin) / 1000) * imageHeight;

    const padX = boxWidth * paddingRatio;
    const padY = boxHeight * paddingRatio;

    const paddedX = Math.max(0, x - padX);
    const paddedY = Math.max(0, y - padY);
    const paddedMaxX = Math.min(imageWidth, x + boxWidth + padX);
    const paddedMaxY = Math.min(imageHeight, y + boxHeight + padY);

    rects.push({
      x: paddedX,
      y: paddedY,
      width: Math.max(0, paddedMaxX - paddedX),
      height: Math.max(0, paddedMaxY - paddedY),
    });
  }

  return rects;
}

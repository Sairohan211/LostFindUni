import { describe, expect, it } from "vitest";
import { convertBoxesToPixelRects } from "@/lib/redact-math";

describe("convertBoxesToPixelRects", () => {
  it("converts normalized 0-1000 boxes to pixels with ~10% padding", () => {
    // 1000x500 image, box [200, 100, 400, 300]
    // raw: x=100, y=100, w=200, h=100 -> padX=20, padY=10 -> x=80, y=90, w=240, h=120
    const rects = convertBoxesToPixelRects([[200, 100, 400, 300]], 1000, 500);
    expect(rects).toEqual([{ x: 80, y: 90, width: 240, height: 120 }]);
  });

  it("clamps padded boxes to image boundaries and ignores malformed entries", () => {
    const rects = convertBoxesToPixelRects(
      [
        [0, 0, 1000, 1000],
        [100, 200],
        [Number.NaN, 0, 50, 50],
      ],
      800,
      600
    );
    expect(rects).toEqual([{ x: 0, y: 0, width: 800, height: 600 }]);
  });
});

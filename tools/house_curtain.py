"""Bake the farmhouse's right curtain poses from the painted room (NumPy and Pillow)."""
from pathlib import Path

import numpy as np
from PIL import Image


ART = Path(__file__).resolve().parents[1] / "assets/art"
LEFT, TOP, WIDTH, HEIGHT = 322, 121, 87, 188
SCALE = 3


def smoothstep(value):
    value = np.clip(value, 0, 1)
    return value ** 2 * (3 - 2 * value)


def bake():
    painting = Image.open(ART / "scenes/house.png").convert("RGB")
    sx, sy = painting.width / 1280, painting.height / 720
    box = (LEFT * sx, TOP * sy, (LEFT + WIDTH) * sx, (TOP + HEIGHT) * sy)
    size = (WIDTH * SCALE, HEIGHT * SCALE)
    source = np.asarray(painting.resize(size, Image.Resampling.LANCZOS, box))
    x = LEFT + (np.arange(size[0]) + .5) / SCALE
    y = TOP + (np.arange(size[1]) + .5) / SCALE

    # Trace the sides of the cloth, stopping the upper fold at the tieback.
    rows = [141, 158, 178, 196, 216, 229, 235, 245, 259, 278, 290, 298, 304]
    left = np.interp(y, rows, [332, 334, 338, 344, 352, 360, 365, 364, 359, 355, 354, 366, 368])
    right = np.interp(y, rows, [387, 388, 389, 389, 388, 386, 381, 385, 387, 392, 394, 395, 389])
    upper = np.sin(np.pi * np.clip((y - 143) / 89, 0, 1)) ** 2
    hem = smoothstep((y - 246) / 50) * (1 - smoothstep((y - 301) / 6))
    sway = 3.0 * upper + 6.2 * hem

    atlas = Image.new("RGBA", (8 * WIDTH, 5 * HEIGHT))
    # Every displaced edge includes the neighbouring painted wood or plaster.
    # This covers the entire resting silhouette even at the widest swing.
    for pose in range(1, 40):
        pixels = np.zeros((size[1], size[0], 4), dtype=np.uint8)
        for row, displacement in enumerate(sway * (pose / 39)):
            if displacement < .01:
                continue
            cloth_left, cloth_right = left[row] - 1.5, right[row] + 1.5
            src_edges = (cloth_left - 4, cloth_left, cloth_right, cloth_right + 10)
            dst_edges = (cloth_left - 4, cloth_left + displacement, cloth_right + displacement, cloth_right + 10)
            u = np.interp(x, dst_edges, src_edges)
            u = np.clip((u - LEFT) * SCALE - .5, 0, size[0] - 1)
            i = np.floor(u).astype(int)
            mix = (u - i)[:, None]
            color = source[row, i] * (1 - mix) + source[row, np.minimum(i + 1, size[0] - 1)] * mix
            alpha = smoothstep(x - dst_edges[0]) * smoothstep(dst_edges[-1] - x)
            pixels[row, :, :3] = np.rint(color)
            pixels[row, :, 3] = np.rint(255 * alpha * smoothstep(displacement / .2))
        tile = Image.fromarray(pixels).resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
        # Leave a transparent gutter between frames for scaled canvas sampling.
        atlas.paste(tile.crop((1, 1, WIDTH - 1, HEIGHT - 1)),
                    ((pose % 8) * WIDTH + 1, (pose // 8) * HEIGHT + 1))
    atlas.save(ART / "scene-motion/curtain-right.png", optimize=True)


if __name__ == "__main__":
    bake()

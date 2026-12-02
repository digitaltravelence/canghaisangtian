"""Separate the farmhouse window painting into a sky, two repeating clouds and an aperture.

Run with Python, NumPy, Pillow and SciPy. Coordinates refer to the 1280 × 720 game.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter, map_coordinates


ART = Path(__file__).resolve().parents[1] / "assets/art"
LEFT, TOP, WIDTH, HEIGHT = 72, 128, 272, 96
SCALE = 3


def smooth(value):
    u = np.clip(value, 0, 1)
    return u * u * (3 - 2 * u)


def profile(position, points):
    return np.interp(position, *zip(*points))


def rgba(rgb, alpha):
    return Image.fromarray(np.uint8(np.rint(np.clip(np.dstack((rgb, alpha * 255)), 0, 255))))


def aperture(pixels, x, y):
    # Trace the ridgeline in the source, including the sunlit shoulder to the right.
    ridge = [(84,205), (88,205.5), (94,207.7), (99,210), (109,207.2),
             (117,205), (127,201.8), (137,198.7), (142,197.5), (152,199.1),
             (158,196.1), (166,192.6), (169,192.4), (176,189.7), (180,187.6),
             (183.5,186), (186,184), (189.5,184.8), (196.4,180.5), (199,180.2),
             (205.6,177.5), (210.4,180.5), (213.3,181.7), (219,184.8),
             (225.2,188.7), (229.4,190), (237.6,194), (244.5,196.5),
             (250,197.7), (256,200), (261,201.7), (269,204.4), (274,205.1),
             (277.5,204.5), (282,205.2), (287,207.8), (294,208.8), (300,210.8),
             (305,212.4), (310,210.6), (316,208.2), (320,209), (330.4,211)]
    horizon = profile(x, ridge)
    # The subpixel contour follows the strongest colour transition near the trace.
    rgb = gaussian_filter(pixels, (.48 * SCALE, .42 * SCALE, 0))
    dy = np.linalg.norm(np.gradient(rgb, axis=0), axis=2)
    weights = np.maximum(dy - 1.4, 0) ** 2 * np.exp(-.5 * ((y - horizon) / .74) ** 2)
    horizon = (np.sum(weights * y, axis=0) + horizon[0]) / (1 + weights.sum(axis=0))
    cloth = profile(y, [(134,107.6),(146,105.8),(157,103.6),(170,100.3),
                        (181,96.6),(190,94),(201,89.7),(213,84.1)])
    top_edge = 132.8 + (x - 108) * .100
    mask = smooth((horizon - y + .16) / .78)
    mask *= smooth((x - cloth + .1) / .8) * smooth((331.1 - x) / .8)
    mask *= smooth((y - top_edge) / .8)
    # The leaves and window timber are warm pigments with very little blue.
    b = pixels[:, :, 2]
    return mask * smooth((b - 118) / 50)


def sky_color(x, y):
    # Sampled from the blue openings between the lobes at these altitudes.
    stops = [130,142,151,162,174,183,190,196,204,213,224]
    channels = [[93,99,105,116,129,143,155,169,187,204,214],
                [178,178,179,183,188,197,202,209,216,220,223],
                [251,251,251,250,249,247,245,243,240,235,230]]
    shift = np.clip((x - 153) / 160, -.5, 1.2)
    return np.stack([np.interp(y, stops, levels) + shift * delta
                     for levels, delta in zip(channels, [14,9,0])], axis=2)


def complete_clouds(source, sky, mask, x, y):
    # Preserve partially transparent brush edges as the clouds cross different blues.
    alpha = smooth((source[:, :, 0] - sky[:, :, 0] - 3) / 55)
    rgb = np.clip(sky + (source - sky) / np.maximum(alpha[:, :, None], .02), 0, 255)
    premult = np.dstack((rgb * alpha[:, :, None], 255 * alpha))
    valid = binary_erosion(mask > .97, iterations=3)
    # The hills conceal the undersides of the clouds. Continue the paint from
    # either side at the same altitude, so the mountain silhouette stays behind.
    columns = np.arange(valid.shape[1])
    filled = np.zeros_like(premult)
    for row in range(valid.shape[0]):
        samples = np.where(valid[row])[0]
        if not samples.size:
            continue
        # Reflect the painted margins into the strip hidden behind each curtain.
        l, r = samples[[0,-1]]
        indices = np.clip(np.where(columns < l, 2*l-columns,
                                  np.where(columns > r, 2*r-columns, columns)), l, r)
        for ch in range(4):
            filled[row,:,ch] = np.interp(indices, samples, premult[row,samples,ch])
    blurred = gaussian_filter(filled, (2.0*SCALE, 2.5*SCALE, 0))
    recovered = np.where(valid[:,:,None], premult, blurred)
    # The central bank ends well below the window lintel. Behind its two
    # jambs use intact lobes from the same bank, rather than stretching pixels.
    def sample(arr, xx, yy):
        uv = [(yy-TOP)*SCALE-.5, (xx-LEFT)*SCALE-.5]
        return np.stack([map_coordinates(arr[:,:,c], uv, order=1, mode="nearest")
                         for c in range(4)], axis=2)
    reflected_x = np.clip(np.maximum(x, 2*105-x), None, 328)
    reflected_x = np.where(x>328, 656-x, reflected_x)
    reflected = sample(recovered, reflected_x, y)
    blend = np.maximum(smooth((105-x)/2),smooth((x-328)/2))[:,:,None]
    near = (recovered*(1-blend) + reflected*blend) * smooth((y-144)/2)[:,:,None]

    # The two high wisps are partly hidden by the curtains and hanging leaves.
    # Complete their hidden wings with their own opposing painted silhouette.
    # A tiny extrapolated cap closes the uppermost scallop behind the wood.
    nearest = distance_transform_edt(~valid, return_distances=False, return_indices=True)
    intact = premult[tuple(nearest)]
    left_x = 113.2+abs(x-113.2)
    right_x = 294.2-abs(x-294.2)
    left = sample(intact, left_x, y)
    right_y = y+np.clip((x-294.2)*.21, 0, 7.8)
    right = sample(intact, right_x, right_y)
    # The light falls on the right of each lobe. Give the reconstructed west
    # wing the mauve of the original shadow before joining the two pieces.
    shade = smooth((115-x)/8) * .68
    warm = np.array([252,226,177])
    cool = np.array([214,185,221])
    left[:,:,:3] += (cool-warm)*shade[:,:,None]*left[:,:,3:4]/255
    left_top = profile(left_x, [(113.2,134),(115,134.4),(117.5,136.2),(120,137.7),
                               (125,142),(131,145),(158,158)])
    right_top = profile(right_x, [(255,172),(276,165),(286,158),(290,155.4),(294.2,152.5)])
    left *= (smooth((y-left_top+.65)/1.2) * smooth((160-left_x)/2))[:,:,None]
    right *= (smooth((right_y-right_top+.65)/1.2) * smooth((right_x-256)/2))[:,:,None]
    far = left + right
    # Carry the existing shadow a few pixels under each occluder. Using the
    # photographed edge colour avoids imprinting the curtain's straight edge
    # on the reflected lobe when it emerges from behind the curtain.
    distance = distance_transform_edt(~valid)/SCALE
    feather = (1-smooth((distance-.4)/7.5)) * smooth(intact[:,:,3]/140)
    edge_color = intact[:,:,:3] / np.maximum(intact[:,:,3:4],1)
    far[:,:,:3] += (edge_color*far[:,:,3:4] - far[:,:,:3]) * feather[:,:,None]
    # Visible paint always wins, including the small gaps between the leaves.
    known = smooth(distance_transform_edt(valid)/SCALE)[:,:,None]
    far = far*(1-known) + premult*known
    near = near*(1-known) + premult*known
    return far, near


def bake():
    size = (WIDTH*SCALE, HEIGHT*SCALE)
    src = Image.open(ART / "scenes/house.png").convert("RGB")
    sx, sy = src.width/1280, src.height/720
    box = (LEFT*sx, TOP*sy, (LEFT+WIDTH)*sx, (TOP+HEIGHT)*sy)
    src = np.asarray(src.resize(size, Image.Resampling.LANCZOS, box), dtype=float)
    yy, xx = np.indices(src.shape[:2])
    x, y = LEFT+(xx+.5)/SCALE, TOP+(yy+.5)/SCALE
    mask = aperture(src, x, y)
    sky = sky_color(x, y)
    high_wisps, low_bank = complete_clouds(src, sky, mask, x, y)
    # A gap in the original blue separates the high wisps from the large bank.
    divide = profile(x, [(72,171),(138,170),(159,169),(178,153),(198,133),
                         (228,134),(252,158),(266,176),(293,178),(344,176)])
    far = smooth((divide - y) / 2 + .5)
    atlas = Image.new("RGBA", (2*WIDTH, 4*HEIGHT))
    def tile(im):
        return im.resize((WIDTH,HEIGHT), Image.Resampling.LANCZOS)
    atlas.paste(tile(rgba(sky, np.ones_like(mask))), (0,0))
    for row, clouds, weight in [(1,high_wisps,far), (2,low_bank,1-far)]:
        color = clouds[:,:,:3] / np.maximum(clouds[:,:,3:4]/255, 1/255)
        part = tile(rgba(color, clouds[:,:,3]/255 * weight))
        atlas.paste(part, (0,row*HEIGHT))
        atlas.paste(part.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (WIDTH,row*HEIGHT))
    atlas.paste(tile(rgba(np.full(src.shape,255), mask)), (0,3*HEIGHT))
    atlas.save(ART / "scene-motion/room-sky.png", optimize=True)


if __name__ == "__main__":
    bake()

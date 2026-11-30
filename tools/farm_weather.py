"""Extract the farm's painted sky, cloud lobes and leaf-shadow opacity (Pillow, OpenCV)."""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/art/scene-motion"
farm = Image.open(ROOT / "assets/art/scenes/farm.png").convert("RGBA").resize((1280, 720), Image.Resampling.LANCZOS)
farm.alpha_composite(Image.open(OUT / "farm-plant-underlay.png"))
farm.alpha_composite(Image.open(OUT / "clear-sky.png"))
rgb = np.array(farm.convert("RGB"))


def smooth(x):
    u = np.clip(x, 0, 1)
    return u*u*(3-2*u)


def rgba(color, alpha):
    return Image.fromarray(np.uint8(np.clip(np.dstack((color, alpha)), 0, 255)))


# Trace the mountain horizon. Colour segmentation refines its edge and the
# smaller skylights through the tower, tiles and overhanging canopy.
sky = rgb[:128].copy()
y, x = np.indices(sky.shape[:2])
ridge = [(0,65),(165,78),(295,98),(335,89),(373,88),(419,76),(438,80),
         (451,75),(470,71),(480,67),(492,65),(502,61),(510,60),(522,55),
         (535,62),(552,66),(568,76),(585,82),(608,88),(629,93),(650,98),
         (668,103),(690,108),(708,114),(725,115),(747,110),(767,107),(781,106),
         (806,111),(831,111),(850,106),(875,102),(903,96),(930,102),
         (954,110),(987,106),(1011,100),(1040,112),(1073,110),(1280,114)]
horizon = np.interp(x, *zip(*ridge))
r, g, b = sky.astype(float).transpose(2, 0, 1)
pale = ((b > 148) & (g > 124)) | ((r > 204) & (g > 147) & (b > 101))
seeds = np.full(y.shape, cv2.GC_BGD, np.uint8)
seeds[(y < horizon+6) & (b > 92) & (g > 95)] = cv2.GC_PR_BGD
seeds[(y < horizon+1) & pale] = cv2.GC_PR_FGD
seeds[(y < horizon-5) & pale & ((b > 165) | (r > 218))] = cv2.GC_FGD
# The cool stonework on the left and the painted tiles of both roofs occlude the sky.
for outline in [[(0,0),(133,0),(147,6),(163,14),(188,16),(226,5),(235,11),
                 (244,24),(262,51),(283,80),(307,99),(321,123),(322,127),(0,127)],
                [(310,126),(309,101),(330,83),(347,71),(351,61),(357,65),
                 (358,72),(383,94),(397,104),(393,127)]]:
    cv2.fillPoly(seeds, [np.int32(outline)], cv2.GC_BGD)
cv2.grabCut(sky, seeds, None, np.zeros((1,65)), np.zeros((1,65)), 5, cv2.GC_INIT_WITH_MASK)
aperture = cv2.GaussianBlur(np.float32(seeds % 2), (3,3), .5)

# The west opening carries the travelling clouds. Keep the sun and its painted
# eastern afterglow; diffuse colour at the horizon gives the ridge atmospheric depth.
rows = [0,20,39,57,76,98,127]
tones = [(111,172,248),(124,179,250),(147,185,244),(174,189,231),
         (198,190,215),(223,192,199),(243,206,184)]
clear = np.stack([np.interp(y, rows, [tone[c] for tone in tones]) for c in range(3)], axis=-1)
# Retain blue-sky brushwork and the warm light above the eastern ridge.
grain = sky[3:25,514:578].astype(np.float32)
grain -= cv2.GaussianBlur(grain,(0,0),5)
grain = np.concatenate((grain,grain[:,::-1]),axis=1)
grain = np.concatenate((grain,grain[::-1]),axis=0)
clear += grain[y%grain.shape[0],x%grain.shape[1]]*.8
warm = smooth((x-390)/470)*smooth((y+6)/96)
clear += warm[:,:,None]*np.array([14,5,-5])
west = (1-smooth((x-645)/170))*aperture
rgba(clear,255*west).save(OUT / "farm-open-sky.png", optimize=True)
window = Image.new("LA",(1280,128),(255,0))
# At lower altitudes, let more of the painted atmospheric light through each cloud.
transmission=np.interp(y,[0,28,53,76,100,127],[1,.98,.91,.78,.57,.43])
window.putalpha(Image.fromarray(np.uint8(aperture*transmission*255)))
window.save(OUT / "farm-sky-window.png", optimize=True)


def cloud_piece(rect, base, ripple, left_profile, right_profile):
    """Retain brushwork and highlights, remove blue sky from translucent edges."""
    x0,y0,x1,y1 = rect
    patch = sky[y0:y1,x0:x1].astype(float)
    py,px = np.indices(patch.shape[:2])
    # Use the clear blue at the same altitude to unmix the painted antialiasing.
    ref = np.stack([np.interp(py+y0,[0,28,54,83],vals) for vals in
                    [[112,124,151,184],[172,179,186,190],[248,249,242,226]]],axis=-1)
    a = smooth((patch[:,:,0]-ref[:,:,0]-3)/55)
    left = np.interp(py, *zip(*left_profile))
    right = np.interp(py, *zip(*right_profile))
    bottom = base + ripple*np.sin(px*.093+.3) + 1.3*np.sin(px*.18)
    fade = smooth((bottom-py)/8)*smooth((px-left)/6)*smooth((right-px)/7)
    fade *= aperture[y0:y1,x0:x1]
    color = np.clip(ref+(patch-ref)/np.maximum(a[:,:,None],.25),0,255)
    return rgba(color,255*a*fade)


tall = cloud_piece((379,1,462,64),62,1.6,[(0,1),(38,2),(49,4),(63,14)],
                   [(0,83),(34,83),(52,80),(63,66)])
rounded = cloud_piece((451,29,506,67),36,1.5,[(0,16),(8,11),(19,3),(28,1),(38,11)],
                      [(0,55),(25,55),(38,48)])
low = cloud_piece((536,37,620,63),24,1.1,[(0,22),(10,16),(15,10),(25,-2)],
                  [(0,54),(10,56),(18,68),(25,73)])
wisp = cloud_piece((495,26,542,41),14,.5,[(0,0),(15,0)],[(0,47),(15,47)])
skirt = cloud_piece((366,46,497,81),32,2.6,[(0,17),(11,5),(22,-2),(35,17)],
                    [(0,97),(18,120),(26,130),(35,107)])
skirt.putalpha(skirt.getchannel("A").point(lambda a:round(a*.58)))
clouds = Image.new("RGBA",(216,3*76))


def cloud(row, elements):
    card = Image.new("RGBA",(216,76))
    for piece, (cx,cy,w,h) in elements:
        card.alpha_composite(piece.resize((w,h),Image.Resampling.LANCZOS), (cx,cy))
    clouds.paste(card,(0,row*76))


# A tall sunlit cumulus, a long bank with a detached wisp, and three small puffs.
cloud(0,[(skirt,(9,38,182,36)),(low,(13,35,92,23)),(rounded,(84,28,80,39)),(tall,(48,3,91,62)),(wisp,(151,51,32,11))])
cloud(1,[(skirt,(25,31,159,24)),(wisp,(4,28,56,13)),(low,(42,22,101,25)),(rounded,(92,13,69,34)),
         (low,(134,29,57,21)),(wisp,(186,39,28,9))])
cloud(2,[(skirt,(27,42,145,24)),(rounded,(13,30,48,34)),(low,(51,41,44,16)),(tall,(84,9,65,48)),
         (rounded,(132,26,52,32)),(wisp,(177,45,30,10))])
clouds.save(OUT / "farm-clouds.png", optimize=True)


# Find the cast-shadow edges in the original painting. The main
# cast shadow, tree roots, and texture of the lawn stay on the base painting.
red,green,_ = rgb.astype(np.float32).transpose(2,0,1)
index = cv2.GaussianBlur(cv2.medianBlur(red-.40*green,3),(0,0),1.1)
# Keep connected, genuinely shaded silhouettes; individual brush strokes in
# the grass must never become moving light. Across a boundary use its painted softness.
count,labels,stats,_=cv2.connectedComponentsWithStats(np.uint8(index<60))
deep=np.bincount(labels.ravel(),weights=(index<40).ravel(),minlength=count)
keep=(stats[:,cv2.CC_STAT_AREA]>=35)&(deep>=5)
keep[0]=False
dark=keep[labels].astype(np.uint8)
signed=cv2.distanceTransform(dark,cv2.DIST_L2,5)-cv2.distanceTransform(1-dark,cv2.DIST_L2,5)
soft=smooth((94-index)/62)
coverage=np.clip(soft,smooth((signed-.5)/3.5),smooth((signed+4)/3.5))
receiver = np.zeros(red.shape,np.uint8)
boundary=[(431,719),(538,641),(612,597),(730,556),(830,497),(858,432),
          (851,378),(933,331),(990,308),(1001,310),(972,336),(933,349),
          (948,359),(997,353),(964,377),(946,387),(967,395),(1003,389),
          (985,407),(1017,418),(1052,420),(1091,425),(1156,426),(1191,425),
          (1183,452),(1213,464),(1279,474),(1279,562),(1230,554),(1177,561),
          (1175,593),(1144,605),(1115,615),(1100,646),(1060,644),(1010,655),
          (978,665),(949,680),(929,702),(869,719)]
cv2.fillPoly(receiver,[np.int32(boundary)],255)
# Do not confuse foreground blades silhouetted against sunlit grass with shade.
cv2.fillPoly(receiver, [np.int32([(542,649),(598,646),(625,674),(600,685),(540,685)])], 0)
crop = np.s_[300:720, 420:1280]
shade = coverage[crop]
silhouette = dark[crop]
protected_distance = cv2.distanceTransform(receiver, cv2.DIST_L2, 5)[crop]

# Retain the original red sampling field, including the halo used for coverage
# reads. The two motion channels can then be tightened without repainting it.
edge = signed[crop]
guard = smooth((protected_distance-4)/8)
original_band = guard * (1-smooth((np.abs(edge)-3)/3.5))
support = cv2.dilate(np.uint8(original_band>0),np.ones((15,15),np.uint8))

# Only sunlight connected to the open meadow counts as the exterior. An
# eight-pixel clearance closes narrow slits and rejects holes inside the crown.
sun = cv2.distanceTransform(1-silhouette,cv2.DIST_L2,5)
_, patches, areas, _ = cv2.connectedComponentsWithStats(np.uint8(sun>8))
meadow = 1+np.argmax(areas[1:,cv2.CC_STAT_AREA])
distance_to_meadow=cv2.distanceTransform(np.uint8(patches!=meadow),cv2.DIST_L2,5)
exposed=1-smooth((distance_to_meadow-10)/10)
outer_band=(1-smooth((edge-1.1)/2.3))*(1-smooth((-edge-2.2)/3.4))
receiver_weight=guard*exposed*outer_band

# Compare opacity at three scales on the painted outline. A straight edge has
# the same local half-plane at all scales; a leaf tip or notch does not. Correct
# for the raster contour falling just inside the shadow before comparing.
rim = silhouette-cv2.erode(silhouette, np.ones((3,3),np.uint8))
ink = silhouette.astype(np.float32)
fine = cv2.GaussianBlur(ink,(0,0),2)-.5
medium_bend = cv2.GaussianBlur(ink,(0,0),6)-.5-fine*(2/6)
broad_bend = cv2.GaussianBlur(ink,(0,0),14)-.5-fine*(2/14)
bend = np.maximum(-1.38*medium_bend, -.9*broad_bend)
tip_weight = smooth((bend-.032)/.115)*exposed

# Pick outward-facing tips along each *actual* contour. Give each one a short
# flexible end; keep several pixels of still attachment before the next one.
tips = np.zeros_like(ink)
contours,_ = cv2.findContours(silhouette,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE)
for contour in contours:
    points=contour[:,0,:]
    if len(points)<7:
        continue
    x,y=points.T
    score=tip_weight[y,x]*(guard[y,x]>.55)
    active=score>.25
    if not np.any(active):
        continue
    step=points-np.roll(points,1,axis=0)
    arc=np.cumsum(np.hypot(step[:,0],step[:,1]))
    # Prefer the sharpest point when several adjacent tips have full coverage.
    order=np.argsort(-(score+.05*bend[y,x]))
    for j in order:
        if not active[j]:
            continue
        delta=np.abs(arc-arc[j])
        offset=np.minimum(delta,arc[-1]-delta)
        neighborhood=offset<11
        falloff=1-smooth((offset[neighborhood]-1.5)/9.25)
        np.maximum.at(tips,(y[neighborhood],x[neighborhood]),falloff*score[j]*score[neighborhood])
        active[offset<24]=False

# Extend the weight of each point on the contour along its normal. Both sides
# of a penumbra then receive the same local motion, while adjoining straight
# stretches act as fixed attachment points.
_, nearest = cv2.distanceTransformWithLabels(1-rim,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
weights = np.zeros(nearest.max()+1,np.float32)
weights[nearest[rim!=0]] = tips[rim!=0]
mobility = cv2.GaussianBlur(weights[nearest],(0,0),1.1)
mobility = smooth((mobility-.045)/.85)

# R is the original continuous optical coverage, including a sampling halo.
# G and B are receiver and contour weights. There is no shadow sprite or
# pre-lit background in the asset; zero displacement reproduces the painting.
field = np.dstack((shade*support, receiver_weight, mobility*support))
Image.fromarray(np.uint8(np.rint(255*field))).save(OUT/"farm-shadow-field.png",optimize=True)

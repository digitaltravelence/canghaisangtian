"""Cut wind-driven details out of the 1280 x 720 farm painting. Requires Pillow and OpenCV."""
from pathlib import Path
import json

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets/art/scene-motion"
art = np.array(Image.open(ROOT / "assets/art/scenes/farm.png").convert("RGB")
               .resize((1280, 720), Image.Resampling.LANCZOS))
hsv = cv2.cvtColor(art, cv2.COLOR_RGB2HSV)
kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
parts = []
masks = []


def polygon(points):
    mask = np.zeros(art.shape[:2], np.uint8)
    cv2.fillPoly(mask, [np.int32(points)], 255)
    return mask


def part(name, motion, pivot, outline, *, parent=None, kind="plant", phase=0):
    guide = polygon(outline)
    x, y, w, h = cv2.boundingRect(guide)
    x0, y0 = max(0,x-4), max(0,y-4)
    box = np.s_[y0:y+h+4,x0:x+w+4]
    shape = guide[box]
    region = art[box].copy()
    if kind == "canopy":
        # Treetop cutouts border blue mountains and very bright peach-coloured sky.
        hue,sat,val = cv2.split(hsv[box])
        opaque = (hue < 90) & ((val < 167) | (sat > 112))
        alpha = np.where(opaque & (shape>0),255,0).astype(np.uint8)
    elif kind == "traced":
        alpha = shape.copy()
    else:
        trimap = np.zeros(shape.shape,np.uint8)
        trimap[cv2.dilate(shape,kernel)>0] = cv2.GC_PR_BGD
        trimap[shape>0] = cv2.GC_PR_FGD
        trimap[cv2.erode(shape,np.ones((5,5),np.uint8))>0] = cv2.GC_FGD
        cv2.grabCut(region,trimap,None,np.zeros((1,65)),np.zeros((1,65)),5,cv2.GC_INIT_WITH_MASK)
        alpha=(trimap%2)*255
    mask=np.zeros_like(guide)
    mask[box]=alpha
    parts.append(dict(name=name,motion=motion,pivot=pivot,parent=parent,phase=phase))
    masks.append(mask)


# Each daisy includes its own stem, down to the stationary growth point.
part("daisy-left","flower",(47,622),[(45,622),(42,609),(35,611),(29,609),(27,605),(30,599),
     (22,598),(20,595),(21,591),(26,588),(32,588),(28,584),(30,580),(35,579),(40,583),
     (42,580),(48,578),(52,581),(53,584),(57,581),(62,582),(64,586),(60,592),(66,593),
     (70,597),(69,601),(63,603),(59,601),(60,606),(55,610),(48,609),(46,606),(45,610),
     (49,621)],phase=.5,kind="traced")
part("daisy-high","flower",(71,622),[(69,622),(81,580),(75,581),(69,579),(67,575),(69,571),
     (74,569),(64,568),(60,565),(61,561),(65,557),(70,556),(77,560),(76,553),
     (79,550),(84,550),(89,557),(90,553),(94,552),(97,555),(98,561),(97,564),
     (102,561),(108,561),(112,564),(112,567),(107,569),(114,570),(117,573),(117,577),
     (113,579),(107,577),(111,582),(110,586),(106,588),(100,583),(99,581),(98,585),
     (94,587),(88,586),(84,582),(75,611),(72,622)],phase=.1,kind="traced")
part("daisy-right","flower",(97,643),[(95,643),(106,623),(102,625),(98,624),(94,621),
     (94,617),(99,613),(92,613),(87,611),(86,608),(87,604),(90,600),(95,598),
     (99,601),(97,596),(99,593),(104,592),(109,594),(112,598),(112,594),(115,590),
     (121,590),(125,594),(124,598),(127,593),(131,594),(135,597),(135,599),(139,602),
     (139,605),(135,607),(141,607),(146,610),(146,614),(147,618),(144,623),(139,623),
     (135,621),(137,625),(136,630),(132,633),(127,631),(123,633),(117,633),
     (112,630),(111,626),(112,623),(110,623),(99,644)],phase=.9,kind="traced")
part("left-blade","blade",(36,637),[(36,637),(36,625),(42,618),(49,614),(58,614),
     (66,615),(70,619),(78,620),(81,625),(72,624),(64,622),(57,624),(48,630),(39,638)])
part("grass-left","blade",(33,532),[(25,532),(23,523),(20,517),(26,520),(31,527),
     (30,518),(26,510),(31,513),(36,523),(40,516),(41,510),(44,513),(41,525),(35,532)])
part("grass-right","blade",(130,536),[(127,536),(124,528),(118,521),(122,521),(129,527),
     (130,520),(135,517),(136,521),(133,530),(142,525),(146,526),(138,532),(135,536)],phase=1.4)

part("pink-left","flower",(1225,450),[(1224,450),(1218,436),(1216,435),(1212,439),
     (1208,439),(1206,436),(1207,433),(1210,430),(1206,430),(1204,428),(1206,425),
     (1211,424),(1210,421),(1212,419),(1215,420),(1217,423),(1218,418),(1221,417),
     (1223,420),(1223,424),(1226,422),(1229,423),(1230,426),(1227,429),(1223,429),
     (1225,432),(1223,435),(1220,434),(1227,450)],phase=.3,kind="traced")
part("pink-high","flower",(1255,435),[(1254,435),(1250,416),(1246,418),(1243,418),
     (1241,415),(1243,411),(1239,412),(1236,410),(1237,407),(1241,405),(1244,405),
     (1239,404),(1238,401),(1240,399),(1245,400),(1243,397),(1244,394),(1247,394),
     (1249,398),(1249,393),(1251,390),(1253,390),(1255,393),(1254,398),(1257,397),
     (1260,398),(1262,401),(1260,404),(1256,405),(1260,407),(1261,410),(1259,412),
     (1254,410),(1254,414),(1252,416),(1257,435)],phase=.7,kind="traced")
part("pink-edge","flower",(1263,440),[(1261,439),(1267,420),(1265,420),(1262,419),
     (1263,416),(1267,414),(1264,413),(1264,410),(1268,409),(1270,410),(1268,407),
     (1270,405),(1273,407),(1274,405),(1276,404),(1279,407),(1279,419),(1274,420),
     (1271,417),(1264,440)],phase=1.35,kind="traced")
part("pink-leaf","blade",(1221,452),[(1207,448),(1212,440),(1219,438),(1225,439),
     (1231,443),(1230,446),(1224,443),(1220,451),(1215,447)])
part("broad-left","broad",(1197,649),[(1197,649),(1188,642),(1180,633),(1169,624),
     (1155,618),(1144,615),(1132,617),(1124,623),(1117,635),(1114,650),(1114,659),
     (1118,657),(1128,651),(1143,647),(1159,645),(1173,638),(1180,636),(1187,640)],phase=.4,kind="traced")
part("broad-front","broad",(1241,672),[(1241,672),(1238,668),(1226,660),(1210,651),
     (1194,648),(1181,650),(1169,656),(1160,665),(1153,677),(1150,692),(1150,708),
     (1154,708),(1165,703),(1180,701),(1200,700),(1217,695),(1229,688)],phase=1.2,kind="traced")
part("broad-high","broad",(1263,635),[(1263,635),(1253,629),(1243,626),(1231,618),
     (1217,603),(1206,585),(1198,578),(1185,577),(1182,575),(1189,570),(1203,566),
     (1218,564),(1234,566),(1248,570),(1263,578),(1272,587),(1276,598),(1277,614),
     (1271,623)],phase=2.1,kind="traced")


def crown(name,pivot,outline,phase=0,parent=None):
    part(name,"leaf" if parent or name.startswith("leaf") else "twig",pivot,outline,
         phase=phase,parent=parent,kind="canopy")


# The narrow brown offshoots pivot at their forks. Each attached rosette then
# turns about its own petiole at a different, faster rhythm.
crown("east-shoot",(963,69),[(961,68),(968,69),(962,81),(953,86),(944,89),(941,98),
      (939,106),(932,109),(925,110),(918,115),(897,112),(893,99),(906,94),
      (913,86),(925,81),(944,84),(954,80)],.4)
crown("east-tip",(922,99),[(913,93),(923,96),(929,100),(927,108),(918,113),
      (911,119),(900,118),(892,112),(891,105),(897,96)],1.5,"east-shoot")
crown("east-pair",(940,96),[(939,92),(950,92),(957,101),(964,108),(963,117),
      (955,120),(948,116),(943,119),(936,124),(925,124),(922,116),(926,105)],.2,"east-shoot")
crown("centre-shoot",(832,50),[(832,49),(835,50),(832,58),(828,63),(819,65),
      (819,69),(829,70),(835,77),(831,90),(817,94),(808,90),(795,90),(794,80),(804,69),
      (812,63),(823,62),(828,58)],1.2)
crown("centre-tip",(815,70),[(812,66),(820,65),(829,65),(836,70),(837,78),
      (834,87),(826,91),(820,87),(814,96),(808,91),(807,81),(799,83),(797,75)],.8,"centre-shoot")
crown("centre-fork",(800,62),[(799,59),(804,61),(800,67),(796,74),(795,85),
      (790,93),(780,94),(775,86),(775,76),(784,69),(792,66)],.7)
crown("centre-bud",(791,72),[(785,68),(797,69),(801,74),(799,83),(791,92),
      (780,93),(776,86),(777,76)],2,"centre-fork")
crown("leaf-west",(637,28),[(621,24),(635,24),(641,32),(644,40),(636,49),
      (624,51),(613,47),(607,39),(610,32)],1.1)
crown("leaf-gold",(662,47),[(654,42),(668,43),(674,52),(671,62),(666,70),
      (657,67),(647,69),(641,62),(643,52)],.4)
crown("leaf-lower",(720,75),[(708,69),(721,71),(733,79),(735,88),(729,99),
      (722,103),(715,99),(708,104),(696,100),(688,89),(693,79)],1.3)
crown("leaf-small",(752,72),[(742,68),(754,66),(766,73),(770,81),(766,92),
      (752,96),(741,93),(736,82)],2.7)
crown("leaf-amber",(872,49),[(859,46),(875,46),(882,52),(892,55),(899,63),
      (888,70),(879,67),(872,73),(860,70),(850,63)],.9)
crown("leaf-sun",(997,88),[(992,80),(1005,79),(1011,90),(1004,99),(997,103),
      (989,103),(983,97),(982,88)],2.1)
crown("leaf-trunkside",(1049,122),[(1038,113),(1053,116),(1061,127),(1066,139),
      (1058,150),(1044,157),(1027,156),(1011,162),(1004,154),(1008,141),(1021,134)],1.5)

# Work only on the selected plants. Neighbouring objects remain on the original map.
protected=polygon([(0,627),(21,622),(44,627),(73,636),(168,661),(170,631),
    (173,625),(186,619),(210,617),(229,621),(240,632),(240,661),(255,666),(255,720),
    (170,720),(167,703),(0,657)])
wood=(hsv[:,:,0]<20)&(hsv[:,:,1]>67)
guard=np.where((protected!=0)&wood,255,0).astype(np.uint8)
# Keep the trunk and the solid upper bough continuous at their junctions.
guard |= polygon([(1100,0),(1279,0),(1279,360),(1080,360),(1080,151),
                  (1074,111),(1064,91),(1046,75),(1018,65),(997,63),(972,71),
                  (956,70),(967,60),(1001,51),(1035,46)])
for m in masks:
    m[guard!=0]=0

# Non-overlapping cutouts give each pixel one owner. Child leaves are painted over the twig.
owned=np.zeros_like(guard)
for i in reversed(range(len(masks))):
    original=masks[i].copy()
    masks[i][owned!=0]=0
    owned |= original
# The edge of the foreground rail occludes stems growing just behind it.
rail_rim=cv2.bitwise_and(guard,cv2.dilate(owned,np.ones((13,13),np.uint8)))
for x,y,w,h in [(0,600,256,120),(950,0,200,165)]:
    rim=np.zeros_like(guard)
    rim[y:y+h,x:x+w]=rail_rim[y:y+h,x:x+w]
    if rim.any():
        parts.append(dict(name=f"fixed-{x}",motion="fixed",pivot=(0,0),parent=None,phase=0))
        masks.append(rim)
clean_mask=cv2.dilate(owned,kernel)
clean_mask[guard!=0]=0
clean=cv2.inpaint(art,clean_mask,4,cv2.INPAINT_TELEA)
rgba=np.dstack((clean,clean_mask))
rgba[clean_mask==0]=0
Image.fromarray(rgba).save(OUT/"farm-plant-underlay.png",optimize=True)

atlas=Image.new("RGBA",(512,512))
layout=[]
ax=ay=row_height=0
for info,m in zip(parts,masks):
    alpha=cv2.GaussianBlur(m,(3,3),.48)
    x,y,w,h=cv2.boundingRect(alpha)
    if ax+w+2>512:
        ax=0;ay+=row_height+2;row_height=0
    if ay+h>512: raise ValueError("Atlas overflow")
    pixels=np.dstack((art[y:y+h,x:x+w],alpha[y:y+h,x:x+w]))
    atlas.paste(Image.fromarray(pixels),(ax,ay))
    layout.append(dict(**info,rect=[ax,ay,w,h],at=[x,y]))
    row_height=max(row_height,h);ax+=w+2
atlas.crop((0,0,512,ay+row_height)).save(OUT/"farm-plant-parts.png",optimize=True)
(ROOT/"web/src/render/foliage-layout.ts").write_text(
    "// Generated from the painted cutouts by tools/farm_foliage.py.\n"
    "export const layout = [\n"+",\n".join("  "+json.dumps(p,separators=(",",":")) for p in layout)
    +"\n] as const;\n",encoding="utf-8")

# Remove the old ground/canopy mesh motion behind the cutouts, including the
# interpolation margin. The rest of the meadow retains its existing light.
mesh_path=OUT/"farm-motion.png"
mesh=np.array(Image.open(mesh_path).convert("RGB"))
yy,xx=np.mgrid[:mesh.shape[0],:mesh.shape[1]]*5
freeze=((xx<271)&(yy>478))|((xx>981)&(yy>340))|((xx>574)&(yy<174))
freeze &= mesh[:,:,0] != 1  # Keep the distant clouds moving behind the canopy.
mesh[freeze]=0
distance=cv2.distanceTransform((~freeze).astype(np.uint8),cv2.DIST_L2,5)
meadow=mesh[:,:,0]==3
fade=np.uint8(255*np.clip(distance/6,0,1))
mesh[:,:,1][meadow]=np.minimum(mesh[:,:,1][meadow],fade[meadow])
Image.fromarray(mesh).save(OUT/"farm-background-motion.png",optimize=True)

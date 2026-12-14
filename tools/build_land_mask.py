"""Rebuild assets/land-mask.png (the globe's continents).

Rasterises Natural Earth land polygons (public domain, https://www.naturalearthdata.com)
into a 720x360 equirectangular greyscale PNG: white = land, north at the top.

Needs Python 3 + Pillow (pip install pillow). Usage, from the project root:
    curl -o tools/ne_110m_land.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson
    python tools/build_land_mask.py tools/ne_110m_land.geojson assets/land-mask.png
"""
import json, sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
W, H, S = 720, 360, 4
img = Image.new('L', (W*S, H*S), 0); dr = ImageDraw.Draw(img)
gj = json.load(open(src, encoding='utf8'))
def pt(lon, lat): return ((lon+180)/360*W*S, (90-lat)/180*H*S)
for f in gj['features']:
    g = f['geometry']; polys = [g['coordinates']] if g['type']=='Polygon' else g['coordinates']
    for poly in polys:
        dr.polygon([pt(*c[:2]) for c in poly[0]], fill=255)
        for hole in poly[1:]: dr.polygon([pt(*c[:2]) for c in hole], fill=0)
img.resize((W, H), Image.LANCZOS).save(out, optimize=True)

// Land mask for the dot-matrix globe.

/* ---------- world land mask ---------- */
// assets/land-mask.png: equirectangular 720×360, white = land. Rasterised from
// Natural Earth 1:110m land polygons (public domain, naturalearthdata.com).
export function readLandMask(img){
  const cv = document.createElement("canvas");
  cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const rgba = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const data = new Uint8Array(cv.width * cv.height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4];
  return { data, w: cv.width, h: cv.height };
}

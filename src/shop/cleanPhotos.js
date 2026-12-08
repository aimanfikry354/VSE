// Clean product photos for pages that blend photos onto a light panel (mix-blend-mode: multiply):
// the homepage and the sign-in page.
import { useEffect, useState } from "react";

// Product photos are blended onto a light panel, so those pages want one on a plain white background.
// The first photo is usually a poster, so photos 2, 3… are tried first; a photo counts as "clean" when its four
// corners are near-white (checked once per URL on a small canvas; the photos are served from this site).
const cleanCache = new Map();
export function isCleanPhoto(url) {
  if (!cleanCache.has(url)) {
    cleanCache.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const n = 48;
            const c = document.createElement("canvas");
            c.width = n;
            c.height = n;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, n, n);
            const white = [[1, 1], [n - 4, 1], [1, n - 4], [n - 4, n - 4]].every(([x, y]) => {
              const d = ctx.getImageData(x, y, 3, 3).data;
              for (let i = 0; i < d.length; i += 4) if (d[i] < 249 || d[i + 1] < 249 || d[i + 2] < 249) return false;
              return true;
            });
            resolve(white);
          } catch {
            resolve(false);
          }
        };
        img.onerror = () => resolve(false);
        img.src = url;
      })
    );
  }
  return cleanCache.get(url);
}

// Photo 2, 3, then 1 (a poster is the last resort): the first clean one, or null when none is
export async function firstCleanPhoto(p) {
  const list = p.images?.length ? p.images : [p.image].filter(Boolean);
  for (const u of [...new Set([list[1], list[2], list[0]].filter(Boolean))]) if (await isCleanPhoto(u)) return u;
  return null;
}

// { sku: url | null } for the given products, or null while the photos are being checked
export function useCleanPhotos(list) {
  const key = list.map((p) => p.sku).join(",");
  const [state, setState] = useState({ key: null, map: null });
  useEffect(() => {
    let alive = true;
    Promise.all(list.map(async (p) => [p.sku, await firstCleanPhoto(p)])).then((pairs) => {
      if (alive) setState({ key, map: Object.fromEntries(pairs) });
    });
    return () => {
      alive = false;
    };
    // the list is rebuilt every render; its SKUs are what matter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state.map : null;
}

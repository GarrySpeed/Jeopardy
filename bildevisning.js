// x og y er prosent av hvor langt bildet kan flyttes uten tomme kanter.
function normaliserBildeutsnitt(utsnitt) {
  const begrens = (verdi, min, maks, standard) => Number.isFinite(verdi) ? Math.min(maks, Math.max(min, verdi)) : standard;
  const zoom = begrens(utsnitt?.zoom, 100, 300, 100);
  return { zoom, x: zoom === 100 ? 0 : begrens(utsnitt?.x, -100, 100, 0), y: zoom === 100 ? 0 : begrens(utsnitt?.y, -100, 100, 0) };
}

function visBildeutsnitt(bilde, utsnitt) {
  const { zoom, x, y } = normaliserBildeutsnitt(utsnitt);
  const margin = (zoom - 100) / 200;
  bilde.style.transform = zoom === 100 ? "" : `translate(${x * margin}%, ${y * margin}%) scale(${zoom / 100})`;
}

function bildekilde(fil) {
  if (typeof fil !== "string" || !fil) return "";
  if (fil.startsWith("media/")) return "/" + fil;
  try {
    const url = new URL(fil);
    if (["https://upload.wikimedia.org", "https://thumb.wikimedia.org"].includes(url.origin) && !url.username && !url.password) return url.href;
  } catch {}
  return "";
}

function bildeOpphav(kreditt, utsnitt) {
  if (!kreditt) return "";
  return normaliserBildeutsnitt(utsnitt).zoom > 100 ? kreditt + " · Beskåret visning" : kreditt;
}

if (typeof module !== "undefined") module.exports = { normaliserBildeutsnitt, visBildeutsnitt, bildekilde, bildeOpphav };

const AGENT = 'Jeopardy/1.0 (https://github.com/GarrySpeed/Jeopardy)';
const MAKS_BYTES = 5 * 1024 * 1024;
const generert = /ai[- ]generated|ai[- ]art\b|artificial intelligence|midjourney|stable diffusion|dall[ -]?e\b|generative ai|comfyui|chatgpt|ki[- ]generert/i;

function renTekst(verdi) {
  return String(verdi ?? '').replace(/<[^>]*>/g, '').replace(/&(?:amp|quot|apos|lt|gt|nbsp|#39);/g,
    (m) => ({ '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&#39;': "'" }[m])).replace(/\s+/g, ' ').trim();
}

function urlHos(verdi, vert) {
  try {
    const url = new URL(verdi);
    return url.origin === `https://${vert}` && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function kandidat(side, motiv) {
  const info = side.imageinfo?.[0];
  const meta = (felt) => info?.extmetadata?.[felt]?.value;
  const tittel = (side.title || '').replace(/^File:/i, '').replace(/\.jpe?g$/i, '');
  const normaliser = (s) => ' ' + s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  if (info?.mime !== 'image/jpeg' || !normaliser(tittel).includes(normaliser(motiv)) ||
      !info.metadata?.some(({ name, value }) => name === 'Model' && typeof value === 'string' && value.trim()) ||
      generert.test([tittel, meta('Categories'), meta('ImageDescription'), JSON.stringify(info.metadata)].join(' '))) return null;
  const lisens = meta('LicenseShortName');
  if (typeof lisens !== 'string' || !/^(CC BY(?:-SA)? (?:[1-4]\.0|2\.5)|CC0(?: 1\.0)?|Public domain)$/i.test(lisens) ||
      meta('Restrictions') || meta('AttributionRequired') === 'True' && !/^CC BY/i.test(lisens)) return null;
  const opphav = renTekst(meta('Attribution') || meta('Artist'));
  const lisensUrl = urlHos(meta('LicenseUrl'), 'creativecommons.org');
  if (/^CC BY/i.test(lisens) && (!opphav || !lisensUrl || /unknown|not provided/i.test(opphav))) return null;
  const sideUrl = urlHos(info.descriptionurl, 'commons.wikimedia.org');
  const bildeUrl = urlHos(info.thumburl, 'thumb.wikimedia.org') || urlHos(info.thumburl, 'upload.wikimedia.org')
    || urlHos(info.url, 'upload.wikimedia.org');
  if (!sideUrl || !bildeUrl || opphav.length > 300) return null;
  return { bildeUrl, kreditt: [tittel, opphav, lisens, lisensUrl, sideUrl].filter(Boolean).join(' · ') };
}

async function lastFoto(url, signal) {
  const svar = await fetch(url, { signal, redirect: 'error', headers: { 'User-Agent': AGENT } });
  if (!svar.ok || !/^image\/jpeg(?:;|$)/i.test(svar.headers.get('content-type') || '') ||
      Number(svar.headers.get('content-length')) > MAKS_BYTES || !svar.body) {
    await svar.body?.cancel();
    return null;
  }
  const deler = [];
  let bytes = 0;
  for await (const del of svar.body) {
    bytes += del.length;
    if (bytes > MAKS_BYTES) return null;
    deler.push(del);
  }
  const bilde = Buffer.concat(deler);
  return bilde.length > 3 && bilde[0] === 0xff && bilde[1] === 0xd8 && bilde[2] === 0xff ? bilde : null;
}

async function finnFoto(soekeord) {
  // Bruk et kort motiv, ikke en URL eller søkeoperatorer fra KI-svaret.
  const motiv = String(soekeord ?? '').replace(/[^\p{L}\p{N}\s.'-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!/[\p{L}\p{N}]/u.test(motiv)) return null;
  const signal = AbortSignal.timeout(12000);
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: `intitle:"${motiv}"`,
    gsrnamespace: '6', gsrlimit: '12', prop: 'imageinfo', iiprop: 'url|mime|metadata|extmetadata',
    iiurlwidth: '960', format: 'json', formatversion: '2' });
  const svar = await fetch(url, { signal, redirect: 'error', headers: { 'User-Agent': AGENT } });
  if (!svar.ok) return null;
  const data = await svar.json();
  const sider = data.query?.pages || [];
  for (const side of sider.sort((a, b) => a.index - b.index)) {
    const treff = kandidat(side, motiv);
    if (!treff) continue;
    const bilde = await lastFoto(treff.bildeUrl, signal);
    if (bilde) return { bilde, kreditt: treff.kreditt };
  }
  return null;
}

module.exports = { finnFoto };

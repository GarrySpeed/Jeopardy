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

function kandidat(side) {
  const info = side.imageinfo?.[0];
  const meta = (felt) => info?.extmetadata?.[felt]?.value;
  const tittel = (side.title || '').replace(/^File:/i, '').replace(/\.jpe?g$/i, '');
  if (info?.mime !== 'image/jpeg' ||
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
  return { id: side.pageid, tittel, bildeUrl, kreditt: [tittel, opphav, lisens, lisensUrl, sideUrl].filter(Boolean).join(' · ') };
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

async function commons(parametere, signal) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({ action: 'query', prop: 'imageinfo', iiprop: 'url|mime|metadata|extmetadata',
    iiurlwidth: '960', format: 'json', formatversion: '2', ...parametere });
  const svar = await fetch(url, { signal, redirect: 'error', headers: { 'User-Agent': AGENT } });
  if (!svar.ok) throw new Error('Bildesøket er utilgjengelig. Prøv igjen.');
  const data = await svar.json();
  if (data.error) {
    const feil = new Error('Bildesøket er utilgjengelig. Prøv igjen.');
    feil.code = data.error.code;
    throw feil;
  }
  return (data.query?.pages || []).sort((a, b) => a.index - b.index);
}

async function sokBilder(tekst) {
  const sok = tekst.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(sok)) return [];
  const signal = AbortSignal.timeout(12000);
  const parametere = { generator: 'search', gsrsearch: sok, gsrnamespace: '6', gsrlimit: '12' };
  let sider;
  try {
    sider = await commons(parametere, signal);
  } catch (feil) {
    if (feil.code !== 'cirrussearch-too-busy-error') throw feil;
    sider = await commons({ ...parametere, gsrsearch: `intitle:"${sok}"` }, signal);
  }
  return sider.map(kandidat).filter((bilde) => Number.isSafeInteger(bilde?.id) && bilde.id > 0);
}

async function hentBilde(id) {
  const signal = AbortSignal.timeout(15000);
  const [side] = await commons({ pageids: String(id) }, signal);
  const treff = side?.pageid === id && side.ns === 6 ? kandidat(side) : null;
  if (!treff) return null;
  const bilde = await lastFoto(treff.bildeUrl, signal);
  return bilde ? { bilde, kreditt: treff.kreditt } : null;
}

module.exports = { sokBilder, hentBilde };

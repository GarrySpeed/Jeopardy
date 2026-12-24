const { test } = require('node:test');
const assert = require('node:assert/strict');
const { finnFoto } = require('../wikimedia-bilder');
const { lagSporsmal } = require('../ki');

const fotografi = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
function treff(navn, endringer = {}) {
  return { title: `File:Eiffel Tower ${navn}.jpg`, index: 1, imageinfo: [{
    mime: 'image/jpeg', metadata: [{ name: 'Model', value: 'Canon EOS 5D' }],
    extmetadata: { LicenseShortName: { value: 'CC BY 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0/' }, Artist: { value: '<b>Foto &amp; Co</b>' } },
    thumburl: `https://thumb.wikimedia.org/${navn}.jpg`,
    descriptionurl: `https://commons.wikimedia.org/wiki/File:${navn}.jpg`, ...endringer
  }] };
}

function simuler(t, svar) {
  const opprinnelig = global.fetch;
  global.fetch = svar;
  t.after(() => { global.fetch = opprinnelig; });
}

test('velger et lisensiert foto og avviser KI-treff, ukjente verter og feil filtype', async (t) => {
  const nett = [];
  simuler(t, async (adresse, valg) => {
    const url = new URL(adresse);
    assert.equal(valg.redirect, 'error');
    if (url.hostname === 'commons.wikimedia.org') {
      assert.equal(url.searchParams.get('gsrsearch'), 'intitle:"Eiffel Tower"');
      const lisens = treff('lisens');
      lisens.imageinfo[0].extmetadata.LicenseShortName.value = 'All rights reserved';
      return Response.json({ query: { pages: [treff('AI-generated'), lisens, treff('uten-kamera', { metadata: [] }),
        treff('ekstern', { thumburl: 'https://example.org/ekstern.jpg' }), treff('feil'), treff('foto')] } });
    }
    nett.push(url.pathname);
    return new Response(url.pathname === '/foto.jpg' ? fotografi : 'Ikke et foto', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  const foto = await finnFoto('Eiffel Tower');
  assert.deepEqual(nett, ['/feil.jpg', '/foto.jpg']);
  assert.deepEqual(foto.bilde, Buffer.from(fotografi));
  assert.match(foto.kreditt, /Foto & Co · CC BY 4\.0/);
});

test('genererer et bildespørsmål med Gemini og bruker ikke KI-bilder som reserve', async (t) => {
  const gammel = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test';
  t.after(() => { if (gammel == null) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = gammel; });
  let harTreff = true;
  simuler(t, async (adresse) => {
    const url = new URL(adresse);
    if (url.hostname === 'generativelanguage.googleapis.com') {
      const text = JSON.stringify({ kategorier: [{ navn: 'Landemerker', sporsmal: [{ poeng: 100, tekst: 'Hvilket tårn er dette?', svar: 'Eiffeltårnet', motiv: 'Eiffel Tower' }] }] });
      return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
    }
    if (url.hostname === 'commons.wikimedia.org') return Response.json({ query: { pages: harTreff ? [treff('foto')] : [] } });
    assert.equal(url.hostname, 'thumb.wikimedia.org');
    return new Response(fotografi, { headers: { 'Content-Type': 'image/jpeg' } });
  });
  const bunke = [{ navn: 'Landemerker', type: 'bit' }];
  const enkelt = { poeng: 100, unngaa: [] };
  const { kategorier, merknader } = await lagSporsmal(bunke, (bytes, ext) => {
    assert.deepEqual(bytes, Buffer.from(fotografi));
    assert.equal(ext, '.jpg');
    return 'media/opplastet/foto.jpg';
  }, 'middels', enkelt);
  assert.deepEqual(merknader, []);
  const [rute] = kategorier[0].sporsmal;
  assert.equal(rute.fil, 'media/opplastet/foto.jpg');
  assert.match(rute.bildekreditt, /creativecommons/);
  assert.equal(rute._motiv, undefined);
  harTreff = false;
  const uten = await lagSporsmal(bunke, () => assert.fail('Ingen fil skal lagres'), 'middels', enkelt);
  assert.equal(uten.kategorier[0].sporsmal[0].fil, undefined);
  assert.match(uten.merknader[0], /Fant ikke et egnet fotografi/);
});

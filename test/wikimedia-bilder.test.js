const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sokBilder, hentBilde } = require('../wikimedia-bilder');
const { lagSporsmal } = require('../ki');

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
function treff(pageid, navn, endringer = {}) {
  return { pageid, ns: 6, title: `File:${navn}.jpg`, index: pageid, imageinfo: [{
    mime: 'image/jpeg', metadata: [],
    extmetadata: { LicenseShortName: { value: 'CC BY 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0/' }, Artist: { value: '<b>Foto &amp; Co</b>' } },
    thumburl: `https://thumb.wikimedia.org/${pageid}.jpg`,
    descriptionurl: `https://commons.wikimedia.org/wiki/File:${pageid}.jpg`, ...endringer
  }] };
}

function simuler(t, svar) {
  const original = global.fetch;
  global.fetch = svar;
  t.after(() => { global.fetch = original; });
}

test('manuelt søk viser lisensierte treff uten å laste ned filer', async (t) => {
  simuler(t, async (adresse, valg) => {
    const url = new URL(adresse);
    assert.equal(url.hostname, 'commons.wikimedia.org');
    assert.equal(valg.redirect, 'error');
    assert.equal(url.searchParams.get('gsrsearch'), 'Eiffeltårnet Paris');
    return Response.json({ query: { pages: [treff(1, 'Eiffel Tower'), treff(2, 'AI-generated tower'),
      treff(3, 'Uklar lisens', { extmetadata: {} }),
      treff(4, 'Ukjent vert', { thumburl: 'https://example.org/4.jpg' })] } });
  });
  const bilder = await sokBilder(' Eiffeltårnet  Paris ');
  assert.deepEqual(bilder.map(({ id }) => id), [1]);
  assert.match(bilder[0].kreditt, /Foto & Co · CC BY 4\.0/);
});

test('prøver tittelsøk når Commons er for opptatt til vanlig søk', async (t) => {
  const sok = [];
  simuler(t, async (adresse) => {
    sok.push(new URL(adresse).searchParams.get('gsrsearch'));
    return Response.json(sok.length === 1 ? { error: { code: 'cirrussearch-too-busy-error' } } :
      { query: { pages: [treff(7, 'Eiffel Tower')] } });
  });
  assert.equal((await sokBilder('Eiffel Tower'))[0].id, 7);
  assert.deepEqual(sok, ['Eiffel Tower', 'intitle:"Eiffel Tower"']);
});

test('henter kun valgt Commons-bilde og validerer bildedata', async (t) => {
  let gyldig = true;
  simuler(t, async (adresse, valg) => {
    assert.equal(valg.redirect, 'error');
    const url = new URL(adresse);
    if (url.hostname === 'commons.wikimedia.org') {
      assert.equal(url.searchParams.get('pageids'), '7');
      return Response.json({ query: { pages: [treff(7, 'Eiffel Tower')] } });
    }
    assert.equal(url.href, 'https://thumb.wikimedia.org/7.jpg');
    return new Response(gyldig ? jpeg : 'ikke JPEG', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  assert.deepEqual((await hentBilde(7)).bilde, jpeg);
  gyldig = false;
  assert.equal(await hentBilde(7), null);
});

test('lager bildespørsmål uten automatisk bildesøk', async (t) => {
  const gammel = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test';
  t.after(() => { if (gammel == null) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = gammel; });
  simuler(t, async (adresse) => {
    assert.equal(new URL(adresse).hostname, 'generativelanguage.googleapis.com');
    const text = JSON.stringify({ kategorier: [{ navn: 'Landemerker', sporsmal: [{ poeng: 100, tekst: 'Hvilket tårn er dette?', svar: 'Eiffeltårnet' }] }] });
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  });
  const { kategorier, merknader } = await lagSporsmal([{ navn: 'Landemerker', type: 'bit' }],
    () => assert.fail('Skal ikke lagre bilde'), 'middels', { poeng: 100, unngaa: [] });
  assert.deepEqual(merknader, []);
  assert.equal(kategorier[0].sporsmal[0].fil, undefined);
  assert.equal(kategorier[0].sporsmal[0].svar, 'Eiffeltårnet');
});

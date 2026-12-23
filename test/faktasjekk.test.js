const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { sjekkFasiter } = require('../ki');

const kilde = 'https://example.org/fakta';
const sporsmal = Array.from({ length: 6 }, (_, id) => ({ id, kategori: 'Geografi', tekst: `Spørsmål ${id}`, svar: 'Gammel' }));

test('viser bare entydige rettelser med sitert HTTPS-kilde og bevarer delresultater', async () => {
  const original = global.fetch;
  try {
    global.fetch = async (url, opts) => {
      assert.match(url, /\/responses$/);
      const request = JSON.parse(opts.body);
      assert.equal(request.tools[0].type, 'web_search');
      assert.equal(request.store, false);
      const data = JSON.parse(request.input.split('\nData: ')[1]);
      if (data[0].id === 5) return new Response('', { status: 503 });
      const resultater = [
        { id: 0, status: 'rettelse', svar: 'Ny', grunn: 'Test', kilde },
        { id: 1, status: 'rettelse', svar: 'Usitert', kilde: 'https://example.org/oppdiktet' },
        { id: 2, status: 'riktig', kilde },
        { id: 3, status: 'rettelse', svar: 'Tvetydig', kilde }, { id: 3, status: 'riktig', kilde },
        { id: 4, status: 'rettelse', svar: 'Ugyldig', kilde: 'javascript:alert(1)' }
      ];
      return Response.json({ status: 'completed', output: [
        { type: 'web_search_call', status: 'completed' },
        { type: 'message', role: 'assistant', content: [{ type: 'output_text',
          text: JSON.stringify({ resultater }), annotations: [{ type: 'url_citation', url: kilde }] }] }
      ] });
    };
    const resultat = await sjekkFasiter(sporsmal);
    assert.deepEqual(resultat.map(({ status }) => status), ['rettelse', 'usikker', 'riktig', 'usikker', 'usikker', 'usikker']);
    assert.deepEqual(resultat[0], { id: 0, status: 'rettelse', svar: 'Ny', grunn: 'Test', kilde });
    assert.equal(sporsmal[0].svar, 'Gammel');
    global.fetch = async () => new Response('', { status: 503 });
    await assert.rejects(sjekkFasiter(sporsmal), /klarte ikke å fullføre faktasjekken/);
  } finally {
    global.fetch = original;
  }
});

test('bruker bare valgte rettelser for ruter som ikke er endret', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'rediger.js'), 'utf8');
  const start = js.indexOf('// ---------- Faktasjekk ----------');
  const slutt = js.indexOf('// ---------- Tekstoversikt ----------');
  const kat = { navn: 'Geografi', type: 'tekst', sporsmal: sporsmal.slice(0, 3).map((sp) => ({ ...sp, poeng: 100 })) };
  const data = { kategorier: [kat, { type: 'lyd', sporsmal: [sporsmal[0]] }] };
  const felt = { 'fakta-status': {}, 'oversikt-tekst': {} };
  let ulagret = 0;
  const ctx = vm.createContext({ data, $: (id) => felt[id], markerUlagret: () => ulagret++, tegn() {}, brettSomTekst: () => 'oppdatert' });
  vm.runInContext(js.slice(start, slutt) + `
    faktaForslag = faktaruter().map((rute, i) => ({ rute, rad: { svar: 'Ny ' + i, kilde: 'https://example.org/fakta' },
      valg: { checked: i !== 1 } }));
    data.kategorier[0].sporsmal[2].tekst = 'Redigert etter sjekk';
    brukFaktarettelser();`, ctx);
  assert.deepEqual(kat.sporsmal.map(({ svar }) => svar), ['Ny 0', 'Gammel', 'Gammel']);
  assert.equal(kat.sporsmal[0].kilde, kilde);
  assert.equal(ulagret, 1);
  assert.match(felt['fakta-status'].textContent, /hoppet over/);
  assert.equal(felt['oversikt-tekst'].value, 'oppdatert');
});

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { lagSporsmal } = require('../ki');

const nokler = ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'];
const env = nokler.map((key) => process.env[key]);
const fetchOriginal = global.fetch;
const kategorier = [{ navn: 'Fotball VM 26', type: 'tekst' }, { navn: 'Geografi', type: 'tekst' }];
const sporsmal = [100, 200, 300, 400, 500].map((poeng) => ({ poeng, tekst: `Spørsmål ${poeng}`, svar: `Fasit ${poeng}` }));
const ingenMedier = () => assert.fail('Ingen mediefiler forventet');

beforeEach(() => {
  for (const key of nokler) delete process.env[key];
  process.env.GEMINI_API_KEY = 'test';
});
afterEach(() => {
  nokler.forEach((key, i) => {
    if (env[i] === undefined) delete process.env[key];
    else process.env[key] = env[i];
  });
  global.fetch = fetchOriginal;
});

function simuler(hentSvar) {
  let kall = 0;
  global.fetch = async (adresse, options) => {
    assert.equal(new URL(adresse).hostname, 'generativelanguage.googleapis.com', 'Bare KI-tjenesten skal kalles');
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    const svar = hentSvar(prompt, ++kall);
    const text = typeof svar === 'string' ? svar : JSON.stringify(svar);
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  };
  return () => kall;
}

test('fornyer hele brettet direkte hos KI-tjenesten uten kilder', async () => {
  const inngang = [{ ...kategorier[0], tidligere: [{ tekst: 'Gammelt VM-spørsmål', svar: 'Gammel fasit' }] }, kategorier[1]];
  const kall = simuler((prompt) => {
    assert.match(prompt, /Fotball VM 26/);
    assert.match(prompt, /Geografi/);
    assert.match(prompt, /Gammelt VM-spørsmål/);
    return { kategorier: kategorier.map(({ navn }) => ({ navn, sporsmal })) };
  });
  const resultat = await lagSporsmal(inngang, ingenMedier);
  assert.equal(kall(), 1);
  assert.deepEqual(resultat.kategorier.map((kat) => kat.navn), kategorier.map((kat) => kat.navn));
  for (const kat of resultat.kategorier) assert.deepEqual(kat.sporsmal, sporsmal);
});

test('fornyer en enkelt rute med valgt poengverdi', async () => {
  const ny = { ...sporsmal[0], poeng: 750 };
  simuler((prompt) => {
    assert.match(prompt, /750 poeng/);
    assert.match(prompt, /Gammelt spørsmål/);
    return { kategorier: [{ navn: kategorier[0].navn, sporsmal: [ny] }] };
  });
  const resultat = await lagSporsmal([kategorier[0]], ingenMedier, 'middels', {
    poeng: 750, unngaa: [{ tekst: 'Gammelt spørsmål', svar: 'Gammel fasit' }]
  });
  assert.deepEqual(resultat.kategorier[0].sporsmal, [ny]);
});

test('tar med valgfri instruksjon for bare det ene spørsmålet', async () => {
  const instruksjon = 'Spør om en norsk julefilm';
  const ny = sporsmal[0];
  simuler((prompt, nr) => {
    assert.ok(prompt.includes('Ønske for dette spørsmålet: ' + JSON.stringify(instruksjon)));
    if (nr === 1) return 'uleselig';
    return { kategorier: [{ navn: kategorier[0].navn, sporsmal: [ny] }] };
  });
  const resultat = await lagSporsmal([kategorier[0]], ingenMedier, 'middels', {
    poeng: 100, unngaa: [], instruksjon
  });
  assert.deepEqual(resultat.kategorier[0].sporsmal, [ny]);
});

test('fornyer musikkspørsmålet med en annen innspilling', async () => {
  const artist = 'Testartist';
  const gammel = 'Gammel sang';
  const ny = 'Ny sang';
  const sp = (tittel) => ({ poeng: 100, tekst: 'Hva heter sangen?', svar: tittel, sang: { artist, tittel } });
  let kiKall = 0;
  let nedlastinger = 0;
  global.fetch = async (adresse, options) => {
    const url = new URL(adresse);
    if (url.hostname === 'generativelanguage.googleapis.com') {
      const prompt = JSON.parse(options.body).contents[0].parts[0].text;
      assert.ok(prompt.includes(`${artist} – ${gammel}`));
      const svar = ++kiKall === 1 ? { kategorier: [{ navn: 'Musikk', sporsmal: [sp(gammel)] }] }
        : { sporsmal: [{ kategori: 'Musikk', ...sp(ny) }] };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(svar) }] } }] });
    }
    if (url.hostname === 'itunes.apple.com') {
      const tittel = url.searchParams.get('term').includes(gammel) ? gammel : ny;
      return Response.json({ results: [{ artistName: artist, trackName: tittel, previewUrl: `https://example.org/${encodeURIComponent(tittel)}` }] });
    }
    assert.equal(decodeURIComponent(url.pathname), '/' + ny);
    nedlastinger++;
    return new Response('nytt klipp');
  };
  const resultat = await lagSporsmal([{ navn: 'Musikk', type: 'lyd' }], (data, ext) => {
    assert.equal(data.toString(), 'nytt klipp');
    assert.equal(ext, '.m4a');
    return 'media/ny.m4a';
  }, 'middels', { poeng: 100, unngaa: [{ svar: gammel, sang: `${artist} – ${gammel}` }] });
  assert.equal(kiKall, 2);
  assert.equal(nedlastinger, 1);
  assert.deepEqual(resultat.merknader, []);
  assert.deepEqual(resultat.kategorier[0].sporsmal[0], {
    poeng: 100, tekst: 'Hva heter sangen?', svar: ny, start: 0, fil: 'media/ny.m4a', sang: `${artist} – ${ny}`
  });
});

test('prøver igjen hvis KI-svaret ikke kan leses og avviser ufullstendige kategorier', async () => {
  const kall = simuler((prompt, nr) => {
    if (nr === 1) return '{"kategorier": uleselig}';
    assert.match(prompt, /Forrige svar kunne ikke leses/);
    return { kategorier: [{ navn: kategorier[0].navn, sporsmal: sporsmal.slice(0, 4) }] };
  });
  await assert.rejects(lagSporsmal([kategorier[0]], ingenMedier), /fem hele spørsmål/);
  assert.equal(kall(), 2);
});

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { lagSporsmal } = require('../ki');

const env = { ...process.env };
const fetchOriginal = global.fetch;
const kategori = { navn: 'Norske fjell', type: 'tekst' };
const navn = ['Galdhøpiggen', 'Glittertind', 'Store Skagastølstind', 'Snøhetta', 'Rondslottet'];
const forslag = navn.map((svar, i) => ({ poeng: (i + 1) * 100, tekst: `Hva heter fjell nummer ${i + 1}?`,
  svar, kildeId: 1, sitat: `Fjell nummer ${i + 1} i oversikten heter ${svar}.` }));
const side = { pageid: 42, index: 1, title: 'Norske fjell', extract: forslag.map((sp) => sp.sitat).join('\n') };
const ingenMedier = () => assert.fail('Ingen mediefiler forventet');

beforeEach(() => {
  delete process.env.OPENAI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  process.env.GEMINI_API_KEY = 'test';
});
afterEach(() => {
  for (const key of ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) {
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  global.fetch = fetchOriginal;
});

function simuler({ utdata = forslag, sider = [side], wikiStatus = 200, paaki = () => {} } = {}) {
  global.fetch = async (adresse, options) => {
    const url = new URL(adresse);
    if (url.hostname.endsWith('.wikipedia.org')) {
      assert.equal(url.searchParams.get('generator'), 'search');
      assert.equal(url.searchParams.get('gsrsearch'), kategori.navn);
      return Response.json({ query: { pages: sider } }, { status: wikiStatus });
    }
    assert.equal(url.hostname, 'generativelanguage.googleapis.com');
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    paaki(prompt);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ sporsmal: utdata }) }] } }] });
  };
}

test('lager fem tekstspørsmål fra utdrag uten OpenAI-nøkkel og bruker den hentede kildelenken', async () => {
  simuler({ paaki: (prompt) => assert.ok(prompt.includes(forslag[0].sitat)) });
  const { kategorier } = await lagSporsmal([kategori], ingenMedier);
  assert.deepEqual(kategorier[0].sporsmal.map((sp) => sp.svar), navn);
  for (const sp of kategorier[0].sporsmal) assert.equal(sp.kilde, 'https://no.wikipedia.org/w/index.php?curid=42');
});

test('avviser oppdiktet sitat, ukjent kilde og fasit uten dekning', async () => {
  for (const overstyr of [{ sitat: 'Snøhetta ligger i Oslo kommune.' }, { kildeId: 9 }, { svar: 'Mount Everest' }]) {
    simuler({ utdata: [{ ...forslag[0], ...overstyr }, ...forslag.slice(1)] });
    await assert.rejects(lagSporsmal([kategori], ingenMedier), /kildedekning.*Norske fjell.*100 poeng/);
  }
});

test('støtter fornying av én rute og avviser tidligere fasit', async () => {
  const sp = { ...forslag[0], poeng: 750 };
  const enkelt = { poeng: 750, unngaa: [] };
  simuler({ utdata: [sp] });
  const { kategorier } = await lagSporsmal([kategori], ingenMedier, 'ekspert', enkelt);
  assert.equal(kategorier[0].sporsmal[0].poeng, 750);
  enkelt.unngaa = [{ tekst: 'Gammelt spørsmål', svar: sp.svar }];
  await assert.rejects(lagSporsmal([kategori], ingenMedier, 'ekspert', enkelt), /kildedekning/);
});

test('søker etter VM i fotball 2026 og prøver bare på nytt for en avvist rute', async () => {
  const sok = [];
  let kiKall = 0;
  const signaler = [];
  const vmForslag = { ...forslag[0], tekst: 'Hvilket land vant herre-VM i fotball i 2026?',
    svar: 'Spania', sitat: 'Spania vant verdensmesterskapet i fotball for menn i 2026.' };
  const vmSide = { ...side, pageid: 2026, title: 'VM i fotball 2026', extract: `${vmForslag.sitat}\n${side.extract}` };
  global.fetch = async (adresse, options) => {
    const url = new URL(adresse);
    if (url.hostname.endsWith('.wikipedia.org')) {
      sok.push(url.searchParams.get('gsrsearch'));
      const pages = url.hostname.startsWith('no.') ? [
        { ...side, title: 'VM i fotball for kvinner 2027' }, vmSide
      ] : [];
      return Response.json({ query: { pages } });
    }
    signaler.push(options.signal);
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    assert.ok(prompt.includes(vmForslag.sitat));
    assert.ok(!prompt.includes('VM i fotball for kvinner 2027'));
    const sporsmal = ++kiKall === 1
      ? [{ ...vmForslag, svar: 'Italia' }, ...forslag.slice(1)]
      : [{ ...vmForslag, poeng: '100' }];
    if (kiKall === 2) assert.match(prompt, /Lag bare erstatninger for poengverdiene 100\./);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ sporsmal }) }] } }] });
  };
  const { kategorier } = await lagSporsmal([{ navn: 'Fotball VM 26', type: 'tekst' }], ingenMedier);
  assert.deepEqual(sok, ['VM i fotball 2026', '2026 FIFA World Cup']);
  assert.equal(kiKall, 2);
  assert.equal(signaler[0], signaler[1]);
  assert.equal(kategorier[0].navn, 'Fotball VM 26');
  assert.deepEqual(kategorier[0].sporsmal.map((sp) => sp.svar), ['Spania', ...navn.slice(1)]);
  assert.equal(kategorier[0].sporsmal[0].kilde, 'https://no.wikipedia.org/w/index.php?curid=2026');
});

test('skiller mellom manglende treff og utilgjengelig Wikipedia', async () => {
  const paaki = () => assert.fail('KI skal ikke kalles uten kilder');
  simuler({ sider: [], paaki });
  await assert.rejects(lagSporsmal([kategori], ingenMedier), /Fant ingen Wikipedia-utdrag/);
  simuler({ wikiStatus: 503, paaki });
  await assert.rejects(lagSporsmal([kategori], ingenMedier), /Kunne ikke hente kilder fra Wikipedia/);
});

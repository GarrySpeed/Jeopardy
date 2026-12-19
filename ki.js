// Lager Jeopardy-spørsmål med en KI-tjeneste.
// Velg tjeneste med én av miljøvariablene GEMINI_API_KEY, ANTHROPIC_API_KEY eller OPENAI_API_KEY.
// KI_MODELL kan overstyre modellen som brukes.

const TJENESTER = {
  gemini: { nokkel: "GEMINI_API_KEY", modell: "gemini-flash-latest", navn: "Google Gemini" },
  anthropic: { nokkel: "ANTHROPIC_API_KEY", modell: "claude-sonnet-5-5", navn: "Anthropic Claude" },
  openai: { nokkel: "OPENAI_API_KEY", modell: "gpt-4.1-mini", navn: "OpenAI" }
};

function valgtTjeneste() {
  for (const [id, t] of Object.entries(TJENESTER)) {
    if (process.env[t.nokkel]) return { id, ...t, apiNokkel: process.env[t.nokkel], modell: process.env.KI_MODELL || t.modell };
  }
  return null;
}

function lagInstruks(kategorier) {
  const liste = kategorier.map((k, i) => `${i + 1}. «${k.navn}»${k.undertittel ? ` (${k.undertittel})` : ""}`).join("\n");
  return `Du lager spørsmål til et Jeopardy-spill med juletema for en norsk familie- eller firmafest.

Lag nøyaktig 5 spørsmål til hver av disse kategoriene:
${liste}

Regler:
- Skriv på norsk bokmål.
- Spørsmålene har poengene 100, 200, 300, 400 og 500. 100 er lett og 500 er vanskelig.
- Bruk bare fakta som du er helt sikker på. Unngå tall og årstall som er usikre.
- Hvert spørsmål skal ha ett klart og kort svar (helst 1 til 5 ord).
- Ikke gjenta det samme svaret eller det samme temaet i en kategori.
- Ikke la spørsmålet avsløre svaret.
- Hold spørsmålene korte: maks 200 tegn.
- Hvis en kategori ikke har med jul å gjøre, lag vanlige spørsmål om kategorien.

Svar BARE med JSON i dette formatet, uten annen tekst:
{"kategorier":[{"navn":"<kategorinavnet nøyaktig som over>","sporsmal":[{"poeng":100,"tekst":"...","svar":"..."}]}]}`;
}

async function sporKi(t, instruks) {
  const signal = AbortSignal.timeout(90000);
  let svar, data;
  if (t.id === "gemini") {
    svar = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(t.modell)}:generateContent`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": t.apiNokkel },
      body: JSON.stringify({
        contents: [{ parts: [{ text: instruks }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.9 }
      })
    });
    data = await svar.json().catch(() => ({}));
    if (!svar.ok) throw new Error(data.error?.message || "HTTP " + svar.status);
    return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  }
  if (t.id === "anthropic") {
    svar = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", "x-api-key": t.apiNokkel, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: t.modell, max_tokens: 6000, messages: [{ role: "user", content: instruks }] })
    });
    data = await svar.json().catch(() => ({}));
    if (!svar.ok) throw new Error(data.error?.message || "HTTP " + svar.status);
    return (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  }
  // gpt-5- og o-modellene godtar bare standard temperatur.
  const fastTemperatur = /^(gpt-5|o\d)/.test(t.modell);
  svar = await fetch((process.env.OPENAI_BASE_URL || "https://api.openai.com/v1") + "/chat/completions", {
    method: "POST", signal,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + t.apiNokkel },
    body: JSON.stringify({
      model: t.modell, ...(fastTemperatur ? {} : { temperature: 0.9 }), response_format: { type: "json_object" },
      messages: [{ role: "user", content: instruks }]
    })
  });
  data = await svar.json().catch(() => ({}));
  if (!svar.ok) throw new Error(data.error?.message || "HTTP " + svar.status);
  return data.choices?.[0]?.message?.content || "";
}

// Tar ut JSON-delen av svaret, også om KI-en har lagt til tekst rundt.
function tolkSvar(tekst) {
  const start = tekst.indexOf("{"), slutt = tekst.lastIndexOf("}");
  if (start < 0 || slutt <= start) throw new Error("KI-en svarte ikke med spørsmål.");
  return JSON.parse(tekst.slice(start, slutt + 1));
}

const kort = (v, maks) => String(v ?? "").trim().slice(0, maks);

// kategorier: [{ navn, undertittel }]. Gir [{ navn, sporsmal: [5 stk] }] i samme rekkefølge.
async function lagSporsmal(kategorier) {
  const t = valgtTjeneste();
  if (!t) throw new Error("Ingen KI-tjeneste er satt opp.");
  const tolket = tolkSvar(await sporKi(t, lagInstruks(kategorier)));
  const fraKi = Array.isArray(tolket.kategorier) ? tolket.kategorier : [];
  return kategorier.map((k, i) => {
    const treff = fraKi.find((f) => kort(f.navn, 200).toLowerCase() === k.navn.toLowerCase()) || fraKi[i];
    const liste = Array.isArray(treff?.sporsmal) ? treff.sporsmal : [];
    const sporsmal = [100, 200, 300, 400, 500].map((poeng, j) => {
      const s = liste.find((x) => Number(x.poeng) === poeng) || liste[j] || {};
      return { poeng, tekst: kort(s.tekst, 400), svar: kort(s.svar, 200) };
    });
    if (sporsmal.some((s) => !s.tekst || !s.svar)) throw new Error(`KI-en laget ikke fem hele spørsmål til «${k.navn}». Prøv igjen.`);
    return { navn: k.navn, sporsmal };
  });
}

module.exports = { valgtTjeneste, lagSporsmal };

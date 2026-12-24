// Webserver for Jeopardy med flere brukere.
// - Hver bruker har egen konto, egne lag og poeng, og en egen tavle for publikum (/t/<brukernavn>).
// - Hver bruker har egne spørsmål. Nye brukere får en kopi av standardspørsmålene.
// - Bare administratoren (med PASSORD) kan endre standardspørsmålene.
// - Endringer sendes til tavlene med en gang (Server-Sent Events).
//
// Miljøvariabler:
//   PORT      Porten serveren lytter på (Railway setter denne selv). Standard 8080.
//   PASSORD   Administratorpassord for å endre standardspørsmålene og se brukerne.
//   ADMIN_BRUKERNAVN  Reservert brukernavn for administratoren. Standard admin.
//   DATA_DIR  Mappe for lagrede data (Railway: stien til lagringsdisken, for eksempel /data).
//   HOST      Adressen serveren lytter på. Standard 127.0.0.1 lokalt og 0.0.0.0 på Railway.
//   MAKS_BRUKERE  Største antall kontoer. Standard 200.
//   KVOTE_MB      Største samlede størrelse på opplastede filer per bruker. Standard 100.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { exec } = require("child_process");
const ki = require("./ki");
const { sokBilder, hentBilde } = require("./wikimedia-bilder");
const KI_PER_DOGN = Number(process.env.KI_PER_DOGN) || 50;   // ganger per døgn med KI (sperre mot uventet regning)

const PAA_RAILWAY = !!process.env.RAILWAY_ENVIRONMENT;
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || (PAA_RAILWAY ? "0.0.0.0" : "127.0.0.1");
const PASSORD = process.env.PASSORD || "";
const MAKS_BRUKERE = Number(process.env.MAKS_BRUKERE) || 200;
const KVOTE = (Number(process.env.KVOTE_MB) || 100) * 1024 * 1024;
const ROT = __dirname;
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROT;
const INNHOLD = path.join(DATA, "innhold.json");
const BRUKERE = path.join(DATA, "brukere.json");
const OKTER = path.join(DATA, "okter.json");
const SPILLMAPPE = path.join(DATA, "spill");
const INNHOLDMAPPE = path.join(DATA, "innhold");
const BIBLIOTEK = path.join(DATA, "bibliotek");
const MAKS_BRETT = Number(process.env.MAKS_BRETT) || 50;   // lagrede brett per bruker
const OPPLASTET = process.env.DATA_DIR ? path.join(DATA, "opplastet") : path.join(ROT, "media", "opplastet");
const MAKS_FIL = 50 * 1024 * 1024;
const OKT_DAGER = 30;
const BRUKER_KAKE = "jj_okt";
const ADMIN_TOKEN = PASSORD ? crypto.createHmac("sha256", PASSORD).update("jule-jeopardy-admin").digest("hex") : "";
const NAVN_REGEL = /^[a-z0-9][a-z0-9-]{1,19}$/;
const ADMIN_NAVN = (process.env.ADMIN_BRUKERNAVN || "admin").trim().toLowerCase();

const TYPER = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg"
};
// Filer alle kan hente, filer som krever innlogget bruker, og filer bare for administrator.
const OFFENTLIGE = new Set(["start.html", "tavle.html", "tavle.js", "innlogging.js", "innlogging.css", "style.css", "bildevisning.js"]);
const FOR_BRUKERE = new Set(["index.html", "game.js"]);
const FOR_ALLE_INNLOGGEDE = new Set(["rediger.html", "rediger.js", "questions.js"]);

// ---------- Oppstart av datamappen ----------
fs.mkdirSync(OPPLASTET, { recursive: true });
fs.mkdirSync(SPILLMAPPE, { recursive: true });
fs.mkdirSync(INNHOLDMAPPE, { recursive: true });
if (!fs.existsSync(INNHOLD) && fs.existsSync(path.join(ROT, "innhold.json"))) {
  fs.copyFileSync(path.join(ROT, "innhold.json"), INNHOLD);
}
// Bilder og lyd som ble lastet opp lokalt, kopieres til lagringsdisken første gang.
const lokaleOpplastinger = path.join(ROT, "media", "opplastet");
if (process.env.DATA_DIR && fs.existsSync(lokaleOpplastinger)) {
  for (const f of fs.readdirSync(lokaleOpplastinger)) {
    const maal = path.join(OPPLASTET, f);
    if (!fs.existsSync(maal)) fs.copyFileSync(path.join(lokaleOpplastinger, f), maal);
  }
}

// ---------- Filhjelp ----------
function lesJsonFil(fil, standard) {
  try { return JSON.parse(fs.readFileSync(fil, "utf8")); } catch { return standard; }
}
function skrivJsonFil(fil, data) {
  const tmp = fil + "." + crypto.randomBytes(4).toString("hex") + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, fil);
}
function spillFil(bruker) { return path.join(SPILLMAPPE, bruker + ".json"); }
function brukerMappe(bruker) { return path.join(OPPLASTET, bruker); }
// Spørsmålene til en bruker. Første gang lages en kopi av standardspørsmålene.
function innholdFil(bruker) {
  const fil = path.join(INNHOLDMAPPE, bruker + ".json");
  if (!fs.existsSync(fil) && fs.existsSync(INNHOLD)) fs.copyFileSync(INNHOLD, fil);
  return fil;
}
function mappeStorrelse(mappe) {
  try { return fs.readdirSync(mappe).reduce((n, f) => n + fs.statSync(path.join(mappe, f)).size, 0); }
  catch { return 0; }
}

// Brukere og økter holdes i minnet og skrives til disken ved endring.
const brukere = Object.assign(Object.create(null), lesJsonFil(BRUKERE, {}));
const okter = Object.assign(Object.create(null), lesJsonFil(OKTER, {}));
const adminKlar = !!PASSORD && NAVN_REGEL.test(ADMIN_NAVN) && !brukere[ADMIN_NAVN];
function finnesKonto(navn) { return !!brukere[navn] || (adminKlar && navn === ADMIN_NAVN); }
function gyldigOkt(o) {
  if (!o || o.utloper <= Date.now()) return false;
  if (o.admin) return adminKlar && o.bruker === ADMIN_NAVN && likeTekster(o.admin, ADMIN_TOKEN);
  return !!brukere[o.bruker];
}
function lagreBrukere() { skrivJsonFil(BRUKERE, brukere); }
function lagreOkter() { skrivJsonFil(OKTER, okter); }
function ryddOkter() {
  let endret = false;
  for (const [t, o] of Object.entries(okter)) {
    if (!gyldigOkt(o)) { delete okter[t]; endret = true; }
  }
  if (endret) lagreOkter();
}
ryddOkter();
setInterval(ryddOkter, 60 * 60 * 1000);

// ---------- Passord ----------
function lagHash(passord, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, hash: crypto.scryptSync(String(passord), salt, 32).toString("hex") };
}
function riktigPassord(passord, lagret) {
  const { hash } = lagHash(passord, lagret.salt);
  return likeTekster(hash, lagret.hash);
}
function likeTekster(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---------- Forespørsler ----------
function svarJson(res, kode, data, ekstra = {}) {
  res.writeHead(kode, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...ekstra });
  res.end(JSON.stringify(data));
}
function lesKropp(req, maks) {
  return new Promise((ok, feil) => {
    const biter = [];
    let storrelse = 0;
    req.on("data", (b) => {
      storrelse += b.length;
      if (storrelse > maks) { feil(new Error("Filen er for stor (maks 50 MB).")); req.destroy(); return; }
      biter.push(b);
    });
    req.on("end", () => ok(Buffer.concat(biter)));
    req.on("error", feil);
  });
}
async function lesJsonKropp(req, maks) {
  return JSON.parse((await lesKropp(req, maks)).toString("utf8") || "{}");
}
function lesKaker(req) {
  const ut = {};
  (req.headers.cookie || "").split(";").forEach((d) => {
    const i = d.indexOf("=");
    if (i > 0) ut[d.slice(0, i).trim()] = decodeURIComponent(d.slice(i + 1).trim());
  });
  return ut;
}
function erHttps(req) { return req.headers["x-forwarded-proto"] === "https"; }
function kake(req, navn, verdi, sekunder) {
  return `${navn}=${verdi}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sekunder}${erHttps(req) ? "; Secure" : ""}`;
}
function ipFra(req) {
  return String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
}

// Hvem er innlogget?
function innloggetBruker(req) {
  const t = lesKaker(req)[BRUKER_KAKE];
  const o = t && okter[t];
  if (!gyldigOkt(o)) return null;
  return o.bruker;
}
function erAdmin(req) {
  return adminKlar && innloggetBruker(req) === ADMIN_NAVN;
}

// Enkel grense mot for mange forsøk fra samme adresse.
const forsok = new Map();
function forMangeForsok(nokkel, maks, minutter) {
  const naa = Date.now();
  const liste = (forsok.get(nokkel) || []).filter((t) => naa - t < minutter * 60000);
  liste.push(naa);
  forsok.set(nokkel, liste);
  return liste.length > maks;
}
setInterval(() => forsok.clear(), 6 * 60 * 60 * 1000);
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

// Grense for hvor ofte en bruker kan lage spørsmål med KI (siste 24 timer).
const kiBruk = new Map();
function forMangeKi(bruker) {
  const naa = Date.now();
  const liste = (kiBruk.get(bruker) || []).filter((t) => naa - t < 24 * 3600000);
  if (liste.length >= KI_PER_DOGN) { kiBruk.set(bruker, liste); return true; }
  liste.push(naa);
  kiBruk.set(bruker, liste);
  return false;
}

// ---------- Kontroll av data ----------
function gyldigInnhold(d) {
  return d && Array.isArray(d.kategorier) && d.kategorier.length > 0 &&
    d.kategorier.every((k) => typeof k.navn === "string" && Array.isArray(k.sporsmal));
}
function gyldigSpill(d) {
  return d && Array.isArray(d.lag) && Array.isArray(d.brukt) && d.lag.length <= 20 &&
    d.lag.every((l) => typeof l.navn === "string" && l.navn.length <= 60 && Number.isFinite(l.poeng)) &&
    d.brukt.every((b) => typeof b === "string" && b.length <= 10);
}

// ---------- Tavle for publikum (uten svar) ----------
function lagTavle(bruker) {
  const finnesBruker = finnesKonto(bruker);
  const innhold = lesJsonFil(finnesBruker ? innholdFil(bruker) : INNHOLD, { kategorier: [] });
  const kategorier = innhold.kategorier.map((k) => ({
    navn: k.navn, undertittel: k.undertittel || "", type: k.type || "tekst",
    poeng: k.sporsmal.map((s) => s.poeng)
  }));
  const finnes = finnesBruker;
  const spill = finnes ? lesJsonFil(spillFil(bruker), null) : null;
  const tom = { bruker, finnes, kategorier, startet: false, lag: [], brukt: [], aktiv: null };
  if (!spill || !gyldigSpill(spill)) return tom;
  let aktiv = null;
  const a = spill.aktiv;
  const kat = a && innhold.kategorier[a.k];
  const sp = kat && kat.sporsmal[a.s];
  if (sp) {
    aktiv = {
      k: a.k, s: a.s, kategori: kat.navn, undertittel: kat.undertittel || "", type: kat.type || "tekst",
      poeng: sp.poeng, tekst: sp.tekst || "", svarVist: !!a.svarVist,
      svar: a.svarVist ? sp.svar || "" : null,
      bilde: kat.type === "bit" ? sp.fil || null : null,
      bildeutsnitt: kat.type === "bit" ? sp.bildeutsnitt || null : null,
      bildekreditt: a.svarVist && kat.type === "bit" ? sp.bildekreditt || null : null,
      biter: Array.isArray(a.biter) ? a.biter.filter(Number.isInteger) : [],
      kolonner: 6, rader: 4
    };
  }
  return { ...tom, startet: true, lag: spill.lag, brukt: spill.brukt, aktiv };
}

// ---------- Sanntid ----------
const lyttere = new Map();   // brukernavn -> Set med åpne tavler
function sendTil(bruker) {
  const set = lyttere.get(bruker);
  if (!set || !set.size) return;
  const data = `data: ${JSON.stringify(lagTavle(bruker))}\n\n`;
  for (const res of set) res.write(data);
}
function sendTilAlle() { for (const bruker of lyttere.keys()) sendTil(bruker); }
setInterval(() => {
  for (const set of lyttere.values()) for (const res of set) res.write(": hold\n\n");
}, 25000);

// ---------- API ----------
async function api(req, res, sti) {
  const url = new URL(req.url, "http://x");
  const bruker = innloggetBruker(req);
  const admin = erAdmin(req);
  const nekt = (tekst) => svarJson(res, 401, { feil: tekst });
  try {
    // ----- Åpent for alle -----
    if (sti === "/api/meg" && req.method === "GET") {
      const t = ki.valgtTjeneste();
      return svarJson(res, 200, { bruker, admin, adminPassordKreves: !!PASSORD, ki: t && admin ? t.navn : null });
    }
    if (sti === "/api/lag-konto" && req.method === "POST") {
      const { brukernavn, passord } = await lesJsonKropp(req, 10000);
      const navn = String(brukernavn || "").trim().toLowerCase();
      if (!NAVN_REGEL.test(navn)) {
        return svarJson(res, 400, { feil: "Brukernavnet må ha 2–20 tegn: små bokstaver a–z, tall og bindestrek." });
      }
      if (String(passord || "").length < 4) return svarJson(res, 400, { feil: "Passordet må ha minst 4 tegn." });
      if (forMangeForsok("konto:" + ipFra(req), 5, 60)) {
        return svarJson(res, 429, { feil: "For mange nye kontoer fra denne adressen. Prøv igjen senere." });
      }
      if (navn === ADMIN_NAVN || brukere[navn]) return svarJson(res, 409, { feil: "Brukernavnet er tatt. Velg et annet." });
      if (Object.keys(brukere).length >= MAKS_BRUKERE) {
        return svarJson(res, 403, { feil: "Det er ikke plass til flere kontoer." });
      }
      brukere[navn] = { ...lagHash(passord), opprettet: new Date().toISOString() };
      lagreBrukere();
      return loggInn(req, res, navn);
    }
    if (sti === "/api/logg-inn" && req.method === "POST") {
      const { brukernavn, passord } = await lesJsonKropp(req, 10000);
      const navn = String(brukernavn || "").trim().toLowerCase();
      if (forMangeForsok("inn:" + ipFra(req), 20, 15)) {
        return svarJson(res, 429, { feil: "For mange forsøk. Vent litt og prøv igjen." });
      }
      if (adminKlar && navn === ADMIN_NAVN && typeof passord === "string" && likeTekster(passord, PASSORD)) {
        return loggInn(req, res, navn, true);
      }
      if (!brukere[navn] || typeof passord !== "string" || !riktigPassord(passord, brukere[navn])) {
        await vent(800);
        return nekt("Feil brukernavn eller passord.");
      }
      return loggInn(req, res, navn);
    }
    if (sti === "/api/logg-ut" && req.method === "POST") {
      const t = lesKaker(req)[BRUKER_KAKE];
      if (t && okter[t]) { delete okter[t]; lagreOkter(); }
      return svarJson(res, 200, { ok: true }, { "Set-Cookie": [kake(req, BRUKER_KAKE, "", 0), kake(req, "jj_admin", "", 0)] });
    }
    if (sti === "/api/tavle" && req.method === "GET") {
      return svarJson(res, 200, lagTavle(String(url.searchParams.get("bruker") || "").toLowerCase()));
    }
    if (sti === "/api/hendelser" && req.method === "GET") {
      const navn = String(url.searchParams.get("bruker") || "").toLowerCase();
      if (!finnesKonto(navn)) return svarJson(res, 404, { feil: "Fant ikke spillet." });
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive", "X-Accel-Buffering": "no"
      });
      res.write(`retry: 3000\ndata: ${JSON.stringify(lagTavle(navn))}\n\n`);
      if (!lyttere.has(navn)) lyttere.set(navn, new Set());
      lyttere.get(navn).add(res);
      req.on("close", () => {
        const set = lyttere.get(navn);
        if (set) { set.delete(res); if (!set.size) lyttere.delete(navn); }
      });
      return;
    }

    // ----- Spørsmål: egne for brukeren, eller standardspørsmålene (?mal=1) for administratoren -----
    const mal = url.searchParams.get("mal") === "1";
    if (sti === "/api/innhold" && (req.method === "GET" || req.method === "PUT")) {
      if (mal ? !admin : !bruker) return nekt(mal ? "Bare administratoren kan endre standardspørsmålene." : "Du må logge inn.");
      const fil = mal ? INNHOLD : innholdFil(bruker);
      if (req.method === "GET") return svarJson(res, 200, lesJsonFil(fil, { kategorier: [] }));
      const data = await lesJsonKropp(req, 5 * 1024 * 1024);
      if (!gyldigInnhold(data)) return svarJson(res, 400, { feil: "Ugyldig innhold" });
      if (fs.existsSync(fil)) fs.copyFileSync(fil, fil + ".bak");
      skrivJsonFil(fil, data);
      if (!mal) sendTil(bruker);
      return svarJson(res, 200, { ok: true });
    }
    if (sti === "/api/innhold/standard" && req.method === "POST") {
      if (!bruker) return nekt("Du må logge inn.");
      const fil = innholdFil(bruker);
      fs.copyFileSync(fil, fil + ".bak");
      fs.copyFileSync(INNHOLD, fil);
      sendTil(bruker);
      return svarJson(res, 200, { ok: true });
    }
    if (sti === "/api/lag-sporsmal" && req.method === "POST") {
      // Foreløpig bare for administratoren.
      if (!admin) return nekt("Bare administratoren kan lage spørsmål med KI.");
      if (!ki.valgtTjeneste()) return svarJson(res, 503, { feil: "Ingen KI-tjeneste er satt opp på serveren." });
      const data = await lesJsonKropp(req, 160000);
      const enkelt = data?.enkelt;
      if (enkelt != null && (!Number.isSafeInteger(enkelt.poeng) || enkelt.poeng < 0)) {
        return svarJson(res, 400, { feil: "Ugyldig poengverdi." });
      }
      const kategorier = (Array.isArray(data?.kategorier) ? data.kategorier : [])
        .map((k) => ({
          navn: String(k?.navn || "").trim().slice(0, 80),
          undertittel: String(k?.undertittel || "").trim().slice(0, 80),
          beskrivelse: String(k?.beskrivelse || "").trim().slice(0, 600),
          tidligere: Array.isArray(k?.tidligere) ? k.tidligere.slice(0, 5).map((sp) => ({
            tekst: String(sp?.tekst || "").trim().slice(0, 400),
            svar: String(sp?.svar || "").trim().slice(0, 200)
          })) : undefined,
          type: ["tekst", "lyd", "bit"].includes(k?.type) ? k.type : "tekst"
        }))
        .filter((k) => k.navn);
      if (!kategorier.length || kategorier.length > 8) return svarJson(res, 400, { feil: "Skriv inn mellom 1 og 8 kategorier." });
      if (enkelt != null && kategorier.length !== 1) return svarJson(res, 400, { feil: "Velg én kategori for enkeltspørsmålet." });
      if (forMangeKi("admin")) {
        return svarJson(res, 429, { feil: `Du kan lage spørsmål ${KI_PER_DOGN} ganger per døgn. Prøv igjen i morgen.` });
      }
      // Lydklipp og bilder lagres der administratoren redigerer: standardspørsmålene eller egen konto.
      const tilMal = mal || !bruker;
      const mappe = tilMal ? OPPLASTET : brukerMappe(bruker);
      const lagreFil = async (data, ext) => {
        fs.mkdirSync(mappe, { recursive: true });
        const filnavn = crypto.randomBytes(8).toString("hex") + ext;   // navnet røper ikke svaret
        fs.writeFileSync(path.join(mappe, filnavn), data);
        return "media/opplastet/" + (tilMal ? "" : bruker + "/") + filnavn;
      };
      try {
        return svarJson(res, 200, await ki.lagSporsmal(kategorier, lagreFil, String(data?.niva || "middels"), enkelt == null ? null : {
          poeng: enkelt.poeng,
          instruksjon: typeof enkelt.instruksjon === "string" ? enkelt.instruksjon.trim().slice(0, 600) : "",
          unngaa: (Array.isArray(enkelt.unngaa) ? enkelt.unngaa : []).slice(0, 8).map((s) => ({
            tekst: String(s?.tekst || "").slice(0, 400),
            svar: String(s?.svar || "").slice(0, 200),
            sang: typeof s?.sang === "string" ? s.sang.trim().slice(0, 300) || undefined : undefined
          }))
        }));
      } catch (e) {
        console.log("KI-feil:", e.message);
        return svarJson(res, 502, { feil: "Kunne ikke lage spørsmål: " + e.message });
      }
    }
    if (sti === "/api/bibliotek" || sti.startsWith("/api/bibliotek/")) {
      // Alle innloggede kan lese biblioteket. Endringer er forbeholdt eieren.
      const tilMal = mal || !bruker;
      if (tilMal ? !admin : !bruker) return nekt("Du må logge inn.");
      const egenEier = tilMal ? "_standard" : bruker;
      const mappe = path.join(BIBLIOTEK, egenEier);
      const deler = sti.slice("/api/bibliotek".length).split("/").filter(Boolean);
      const [id, handling] = deler;
      const eier = url.searchParams.get("eier") ?? egenEier;
      if (deler.length > 2 || (handling && handling !== "hent") ||
          (id && (!/^[a-f0-9]{12}$/.test(id) || (eier !== "_standard" && !NAVN_REGEL.test(eier))))) {
        return svarJson(res, 400, { feil: "Ugyldig brett." });
      }
      const brettFil = id ? path.join(BIBLIOTEK, eier, id + ".json") : null;
      const navnFra = (v) => String(v || "").trim().slice(0, 80);
      const innholdsfil = () => tilMal ? INNHOLD : innholdFil(bruker);
      const kanEndre = (navn) => navn === egenEier;
      const filerFor = (navn) => {
        const dir = path.join(BIBLIOTEK, navn);
        return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^[a-f0-9]{12}\.json$/.test(f)) : [];
      };

      if (!id && req.method === "GET") {
        const eiere = fs.existsSync(BIBLIOTEK) ? fs.readdirSync(BIBLIOTEK, { withFileTypes: true })
          .filter((d) => d.isDirectory() && (d.name === "_standard" || NAVN_REGEL.test(d.name))) : [];
        const brett = eiere.flatMap(({ name }) => filerFor(name).flatMap((f) => {
          const b = lesJsonFil(path.join(BIBLIOTEK, name, f), null);
          if (!gyldigInnhold(b?.innhold)) return [];
          return [{
            id: f.slice(0, 12), navn: b.navn, lagret: b.lagret, eier: name,
            opprettetAv: name === "_standard" ? b.opprettetAv || "Administrator" : name,
            kanEndre: kanEndre(name),
            kategorier: b.innhold.kategorier.map((k) => ({ navn: k.navn, type: k.type || "tekst" }))
          }];
        })).sort((a, b) => String(b.lagret).localeCompare(String(a.lagret)));
        return svarJson(res, 200, { brett, egne: filerFor(egenEier).length, maks: MAKS_BRETT });
      }
      if (!id && req.method === "POST") {
        const data = await lesJsonKropp(req, 10000);
        const navn = navnFra(data?.navn);
        if (!navn) return svarJson(res, 400, { feil: "Gi brettet et navn." });
        const innhold = lesJsonFil(innholdsfil(), null);
        if (!gyldigInnhold(innhold)) return svarJson(res, 400, { feil: "Det er ikke noe brett å lagre ennå." });
        fs.mkdirSync(mappe, { recursive: true });
        const antall = filerFor(egenEier).length;
        if (antall >= MAKS_BRETT) return svarJson(res, 400, { feil: `Biblioteket er fullt (${MAKS_BRETT} brett). Slett et brett først.` });
        const nyId = crypto.randomBytes(6).toString("hex");
        skrivJsonFil(path.join(mappe, nyId + ".json"), { navn, lagret: new Date().toISOString(), opprettetAv: bruker || "Administrator", innhold });
        return svarJson(res, 200, { ok: true, id: nyId });
      }
      if (id && (req.method === "PUT" || req.method === "DELETE") && !kanEndre(eier)) {
        return svarJson(res, 403, { feil: "Bare eieren kan endre eller slette brettet." });
      }
      if (id && !fs.existsSync(brettFil)) return svarJson(res, 404, { feil: "Fant ikke brettet." });
      if (id && handling === "hent" && req.method === "POST") {
        const b = lesJsonFil(brettFil, null);
        if (!gyldigInnhold(b?.innhold)) return svarJson(res, 400, { feil: "Brettet er ødelagt." });
        const innFil = innholdsfil();
        if (fs.existsSync(innFil)) fs.copyFileSync(innFil, innFil + ".bak");
        skrivJsonFil(innFil, b.innhold);
        if (!tilMal) sendTil(bruker);
        return svarJson(res, 200, { ok: true });
      }
      if (id && !handling && req.method === "PUT") {
        const data = await lesJsonKropp(req, 10000);
        const navn = navnFra(data?.navn);
        if (!navn) return svarJson(res, 400, { feil: "Gi brettet et navn." });
        const b = lesJsonFil(brettFil, null);
        if (!gyldigInnhold(b?.innhold)) return svarJson(res, 400, { feil: "Brettet er ødelagt." });
        // Med «erstatt» lagres brettet du har nå over det gamle.
        if (data?.erstatt) {
          const innhold = lesJsonFil(innholdsfil(), null);
          if (!gyldigInnhold(innhold)) return svarJson(res, 400, { feil: "Det er ikke noe brett å lagre ennå." });
          b.innhold = innhold;
          b.lagret = new Date().toISOString();
        }
        b.navn = navn;
        skrivJsonFil(brettFil, b);
        return svarJson(res, 200, { ok: true });
      }
      if (id && !handling && req.method === "DELETE") {
        fs.rmSync(brettFil, { force: true });
        return svarJson(res, 200, { ok: true });
      }
      return svarJson(res, 405, { feil: "Ikke støttet." });
    }
    if ((sti === "/api/bildesok" && req.method === "GET") || (sti === "/api/bildevalg" && req.method === "POST")) {
      if (mal ? !admin : !bruker) return nekt("Du må logge inn.");
      if (forMangeForsok("bilder:" + bruker, 45, 10)) {
        return svarJson(res, 429, { feil: "For mange bildeoppslag. Prøv igjen om noen minutter." });
      }
      try {
        if (sti === "/api/bildesok") {
          const ord = (url.searchParams.get("q") || "").trim();
          if (!ord || ord.length > 100) return svarJson(res, 400, { feil: "Skriv et søkeord på opptil 100 tegn." });
          return svarJson(res, 200, { treff: await sokBilder(ord) });
        }
        const data = await lesJsonKropp(req, 1024);
        const id = data?.id;
        if (!Number.isSafeInteger(id) || id <= 0) return svarJson(res, 400, { feil: "Velg et bilde fra trefflisten." });
        const foto = await hentBilde(id);
        if (!foto) return svarJson(res, 404, { feil: "Bildet kunne ikke hentes. Velg et annet treff." });
        return svarJson(res, 200, { fil: foto.bildeUrl, bildekreditt: foto.kreditt });
      } catch {
        return svarJson(res, 502, { feil: "Kunne ikke hente bildetreffet nå. Prøv igjen." });
      }
    }
    if (sti === "/api/opplasting" && req.method === "POST") {
      if (mal ? !admin : !bruker) return nekt("Du må logge inn.");
      const navn = url.searchParams.get("navn") || "fil";
      const ext = path.extname(navn).toLowerCase();
      if (!TYPER[ext] || !/^(image|audio)\//.test(TYPER[ext])) {
        return svarJson(res, 400, { feil: "Bare bilder og lydfiler kan lastes opp." });
      }
      const mappe = mal ? OPPLASTET : brukerMappe(bruker);
      const data = await lesKropp(req, MAKS_FIL);
      const bilde = TYPER[ext].startsWith("image/");
      const filnavn = (bilde ? crypto.createHash("sha256").update(data).digest("hex") : crypto.randomBytes(8).toString("hex")) + ext;
      const maal = path.join(mappe, filnavn);
      if (!bilde || !fs.existsSync(maal)) {
        if (!mal && mappeStorrelse(mappe) + data.length > KVOTE) {
          return svarJson(res, 413, { feil: `Du har brukt opp plassen din (${KVOTE / 1024 / 1024} MB). ${bilde ? "Bruk et mindre bilde, eller velg et bilde fra Wikimedia Commons uten å bruke lagringsplass." : "Bruk en mindre lydfil, eller Spotify for musikk."}` });
        }
        fs.mkdirSync(mappe, { recursive: true });
        fs.writeFileSync(maal, data);
      }
      return svarJson(res, 200, { fil: "media/opplastet/" + (mal ? "" : bruker + "/") + filnavn });
    }

    // ----- Innlogget bruker -----
    if (sti === "/api/spill") {
      if (!bruker) return nekt("Du må logge inn.");
      if (req.method === "GET") return svarJson(res, 200, lesJsonFil(spillFil(bruker), null));
      if (req.method === "PUT") {
        const data = await lesJsonKropp(req, 256 * 1024);
        if (!gyldigSpill(data)) return svarJson(res, 400, { feil: "Ugyldig spill" });
        skrivJsonFil(spillFil(bruker), data);
        sendTil(bruker);
        return svarJson(res, 200, { ok: true });
      }
    }

    // ----- Bare administrator -----
    if (!admin) return nekt(PASSORD ? "Bare administratoren har tilgang." : "PASSORD er ikke satt på serveren.");

    if (sti === "/api/brukere" && req.method === "GET") {
      const liste = Object.entries(brukere).map(([navn, b]) => ({
        navn, opprettet: b.opprettet, harSpill: fs.existsSync(spillFil(navn)),
        filerMB: Math.round(mappeStorrelse(brukerMappe(navn)) / 104857.6) / 10
      })).sort((a, b) => a.navn.localeCompare(b.navn));
      return svarJson(res, 200, { brukere: liste, maks: MAKS_BRUKERE });
    }
    if (sti.startsWith("/api/brukere/") && req.method === "DELETE") {
      const navn = sti.slice("/api/brukere/".length).toLowerCase();
      if (!brukere[navn]) return svarJson(res, 404, { feil: "Fant ikke brukeren." });
      delete brukere[navn];
      lagreBrukere();
      for (const [t, o] of Object.entries(okter)) if (o.bruker === navn) delete okter[t];
      lagreOkter();
      fs.rmSync(spillFil(navn), { force: true });
      fs.rmSync(path.join(INNHOLDMAPPE, navn + ".json"), { force: true });
      fs.rmSync(path.join(INNHOLDMAPPE, navn + ".json.bak"), { force: true });
      fs.rmSync(brukerMappe(navn), { recursive: true, force: true });
      fs.rmSync(path.join(BIBLIOTEK, navn), { recursive: true, force: true });
      sendTil(navn);
      return svarJson(res, 200, { ok: true });
    }
    svarJson(res, 404, { feil: "Ukjent adresse" });
  } catch (e) {
    svarJson(res, 500, { feil: e.message });
  }
}

function loggInn(req, res, navn, admin = false) {
  const token = crypto.randomBytes(32).toString("hex");
  okter[token] = { bruker: navn, utloper: Date.now() + OKT_DAGER * 86400000, ...(admin ? { admin: ADMIN_TOKEN } : {}) };
  lagreOkter();
  return svarJson(res, 200, { ok: true, bruker: navn }, { "Set-Cookie": kake(req, BRUKER_KAKE, token, OKT_DAGER * 86400) });
}

// ---------- Filer ----------
function sendFil(res, fil) {
  fs.readFile(fil, (feil, data) => {
    if (feil) { res.writeHead(404); return res.end("Fant ikke filen"); }
    res.writeHead(200, {
      "Content-Type": TYPER[path.extname(fil).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(data);
  });
}
function videresend(res, til) { res.writeHead(302, { Location: til }); res.end(); }

function filer(req, res, sti) {
  const bruker = innloggetBruker(req);
  const admin = erAdmin(req);
  let navn = sti.replace(/^\/+/, "");

  // Tavle for en bruker: /t/<brukernavn>
  if (/^t\/[^/]+\/?$/.test(navn)) return sendFil(res, path.join(ROT, "tavle.html"));
  if (navn === "logg-inn.html") {
    const sok = new URL(req.url, "http://localhost").searchParams;
    return videresend(res, !bruker && sok.has("ny") ? "/?ny=1" : "/");
  }
  if (navn === "") return sendFil(res, path.join(ROT, bruker ? "index.html" : "start.html"));

  if (navn.startsWith("media/opplastet/")) {
    const fil = path.normalize(path.join(OPPLASTET, navn.slice("media/opplastet/".length)));
    if (!fil.startsWith(OPPLASTET + path.sep)) { res.writeHead(403); return res.end(); }
    return sendFil(res, fil);
  }
  if (navn.startsWith("media/")) {
    const fil = path.normalize(path.join(ROT, navn));
    if (!fil.startsWith(path.join(ROT, "media") + path.sep)) { res.writeHead(403); return res.end(); }
    return sendFil(res, fil);
  }
  if (OFFENTLIGE.has(navn)) return sendFil(res, path.join(ROT, navn));
  if (FOR_BRUKERE.has(navn)) {
    if (bruker) return sendFil(res, path.join(ROT, navn));
    if (navn.endsWith(".html")) return videresend(res, "/logg-inn.html");
    res.writeHead(401); return res.end();
  }
  if (FOR_ALLE_INNLOGGEDE.has(navn)) {
    if (bruker || admin) return sendFil(res, path.join(ROT, navn));
    if (navn.endsWith(".html")) return videresend(res, "/logg-inn.html");
    res.writeHead(401); return res.end();
  }
  res.writeHead(404);
  res.end("Fant ikke filen");
}

http.createServer((req, res) => {
  let sti;
  try { sti = decodeURIComponent(req.url.split("?")[0]); } catch { res.writeHead(400); return res.end(); }
  if (sti.startsWith("/api/")) return api(req, res, sti);
  filer(req, res, sti);
}).listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Jeopardy kjører på ${url} (${Object.keys(brukere).length} brukere)`);
  if (PASSORD && !adminKlar) console.warn("ADVARSEL: ADMIN_BRUKERNAVN må være gyldig og ikke tilhøre en eksisterende konto.");
  if (PAA_RAILWAY && !PASSORD) console.log("ADVARSEL: PASSORD er ikke satt. Ingen kan endre standardspørsmålene.");
  if (PAA_RAILWAY && !process.env.DATA_DIR) console.log("ADVARSEL: DATA_DIR er ikke satt. Kontoer og spill forsvinner ved omstart.");
  if (!PAA_RAILWAY) {
    console.log("Lukk dette vinduet for å stoppe spillet.");
    if (process.platform === "win32" && !process.argv.includes("--ingen-nettleser")) exec(`start "" "${url}"`);
  }
});

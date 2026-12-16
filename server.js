// Webserver for Jule-Jeopardy.
// - Viser spillet for spilleder og en tavle for alle andre.
// - Lagrer innholdet fra redigeringssiden og spillet som pågår (poeng, brukte ruter).
// - Sender endringer til alle tavler med en gang (Server-Sent Events).
//
// Miljøvariabler:
//   PORT      Porten serveren lytter på (Railway setter denne selv). Standard 8080.
//   PASSORD   Passord for spilleder og redigering. Må settes når spillet ligger på nettet.
//   DATA_DIR  Mappe for lagrede data (Railway: stien til lagringsdisken, for eksempel /data).
//   HOST      Adressen serveren lytter på. Standard 127.0.0.1 lokalt og 0.0.0.0 på Railway.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { exec } = require("child_process");

const PAA_RAILWAY = !!process.env.RAILWAY_ENVIRONMENT;
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || (PAA_RAILWAY ? "0.0.0.0" : "127.0.0.1");
const PASSORD = process.env.PASSORD || "";
const ROT = __dirname;
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROT;
const INNHOLD = path.join(DATA, "innhold.json");
const SPILL = path.join(DATA, "spill.json");
const OPPLASTET = process.env.DATA_DIR ? path.join(DATA, "opplastet") : path.join(ROT, "media", "opplastet");
const MAKS_FIL = 50 * 1024 * 1024;
const KAKE = "jj_spilleder";
const TOKEN = PASSORD ? crypto.createHmac("sha256", PASSORD).update("jule-jeopardy-spilleder").digest("hex") : "";

const TYPER = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg"
};
// Bare disse filene kan hentes direkte. Alt annet (server.js, data-filer) er stengt.
const OFFENTLIGE = new Set(["tavle.html", "tavle.js", "logg-inn.html", "style.css"]);
const SPILLEDER = new Set(["index.html", "rediger.html", "game.js", "rediger.js", "questions.js"]);

// ---------- Oppstart av datamappen ----------
fs.mkdirSync(OPPLASTET, { recursive: true });
if (!fs.existsSync(INNHOLD) && fs.existsSync(path.join(ROT, "innhold.json"))) {
  fs.copyFileSync(path.join(ROT, "innhold.json"), INNHOLD);
}
// Bilder og lyd som ble lastet opp lokalt, kopieres til lagringsdisken første gang.
const lokaleOpplastinger = path.join(ROT, "media", "opplastet");
if (process.env.DATA_DIR && fs.existsSync(lokaleOpplastinger)) {
  for (const f of fs.readdirSync(lokaleOpplastinger)) {
    const mål = path.join(OPPLASTET, f);
    if (!fs.existsSync(mål)) fs.copyFileSync(path.join(lokaleOpplastinger, f), mål);
  }
}

// ---------- Hjelp ----------
function lesJsonFil(fil, standard) {
  try { return JSON.parse(fs.readFileSync(fil, "utf8")); } catch { return standard; }
}
function skrivJsonFil(fil, data) {
  const tmp = fil + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, fil);
}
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
function lesKaker(req) {
  const ut = {};
  (req.headers.cookie || "").split(";").forEach((d) => {
    const i = d.indexOf("=");
    if (i > 0) ut[d.slice(0, i).trim()] = decodeURIComponent(d.slice(i + 1).trim());
  });
  return ut;
}
function likeTekster(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
// Er dette spillederen? Lokalt uten passord er alle spilledere.
function erSpilleder(req) {
  if (!PASSORD) return !PAA_RAILWAY;
  return likeTekster(lesKaker(req)[KAKE] || "", TOKEN);
}
function erHttps(req) {
  return req.headers["x-forwarded-proto"] === "https";
}
function gyldigInnhold(d) {
  return d && Array.isArray(d.kategorier) && d.kategorier.length > 0 &&
    d.kategorier.every((k) => typeof k.navn === "string" && Array.isArray(k.sporsmal));
}
function gyldigSpill(d) {
  return d && Array.isArray(d.lag) && Array.isArray(d.brukt) &&
    d.lag.every((l) => typeof l.navn === "string" && Number.isFinite(l.poeng));
}

// ---------- Tavle for alle (uten svar) ----------
function lagTavle() {
  const innhold = lesJsonFil(INNHOLD, { kategorier: [] });
  const spill = lesJsonFil(SPILL, null);
  const kategorier = innhold.kategorier.map((k) => ({
    navn: k.navn, undertittel: k.undertittel || "", type: k.type || "tekst",
    poeng: k.sporsmal.map((s) => s.poeng)
  }));
  if (!spill || !gyldigSpill(spill)) return { kategorier, startet: false, lag: [], brukt: [], aktiv: null };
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
      biter: Array.isArray(a.biter) ? a.biter : [],
      kolonner: 6, rader: 4
    };
  }
  return { kategorier, startet: true, lag: spill.lag, brukt: spill.brukt, aktiv };
}

// ---------- Sanntid ----------
const lyttere = new Set();
function sendTilAlle() {
  const data = `data: ${JSON.stringify(lagTavle())}\n\n`;
  for (const res of lyttere) res.write(data);
}
setInterval(() => { for (const res of lyttere) res.write(": hold\n\n"); }, 25000);

// ---------- API ----------
async function api(req, res, sti) {
  const spilleder = erSpilleder(req);
  const krevSpilleder = () => {
    if (spilleder) return false;
    svarJson(res, 401, { feil: PASSORD ? "Du må logge inn som spilleder." : "PASSORD er ikke satt på serveren." });
    return true;
  };
  try {
    if (sti === "/api/status" && req.method === "GET") {
      return svarJson(res, 200, { spilleder, passordKreves: !!PASSORD });
    }
    if (sti === "/api/logg-inn" && req.method === "POST") {
      const { passord } = JSON.parse((await lesKropp(req, 10000)).toString("utf8") || "{}");
      if (!PASSORD || !likeTekster(passord || "", PASSORD)) {
        await new Promise((r) => setTimeout(r, 1000));
        return svarJson(res, 401, { feil: "Feil passord." });
      }
      const kake = `${KAKE}=${TOKEN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${erHttps(req) ? "; Secure" : ""}`;
      return svarJson(res, 200, { ok: true }, { "Set-Cookie": kake });
    }
    if (sti === "/api/logg-ut" && req.method === "POST") {
      return svarJson(res, 200, { ok: true }, { "Set-Cookie": `${KAKE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` });
    }
    if (sti === "/api/tavle" && req.method === "GET") {
      return svarJson(res, 200, lagTavle());
    }
    if (sti === "/api/hendelser" && req.method === "GET") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive", "X-Accel-Buffering": "no"
      });
      res.write(`retry: 3000\ndata: ${JSON.stringify(lagTavle())}\n\n`);
      lyttere.add(res);
      req.on("close", () => lyttere.delete(res));
      return;
    }

    if (krevSpilleder()) return;

    if (sti === "/api/innhold" && req.method === "GET") {
      if (!fs.existsSync(INNHOLD)) return svarJson(res, 404, { feil: "Ingen innhold.json" });
      return svarJson(res, 200, lesJsonFil(INNHOLD, null));
    }
    if (sti === "/api/innhold" && req.method === "PUT") {
      const data = JSON.parse((await lesKropp(req, 5 * 1024 * 1024)).toString("utf8"));
      if (!gyldigInnhold(data)) return svarJson(res, 400, { feil: "Ugyldig innhold" });
      if (fs.existsSync(INNHOLD)) fs.copyFileSync(INNHOLD, INNHOLD + ".bak");
      skrivJsonFil(INNHOLD, data);
      sendTilAlle();
      return svarJson(res, 200, { ok: true });
    }
    if (sti === "/api/spill" && req.method === "GET") {
      return svarJson(res, 200, lesJsonFil(SPILL, null));
    }
    if (sti === "/api/spill" && req.method === "PUT") {
      const data = JSON.parse((await lesKropp(req, 1024 * 1024)).toString("utf8"));
      if (!gyldigSpill(data)) return svarJson(res, 400, { feil: "Ugyldig spill" });
      skrivJsonFil(SPILL, data);
      sendTilAlle();
      return svarJson(res, 200, { ok: true });
    }
    if (sti === "/api/opplasting" && req.method === "POST") {
      const navn = new URL(req.url, "http://x").searchParams.get("navn") || "fil";
      const ext = path.extname(navn).toLowerCase();
      if (!TYPER[ext] || !/^(image|audio)\//.test(TYPER[ext])) {
        return svarJson(res, 400, { feil: "Bare bilder og lydfiler kan lastes opp." });
      }
      const data = await lesKropp(req, MAKS_FIL);
      // Tilfeldig filnavn, så navnet ikke røper svaret.
      const filnavn = crypto.randomBytes(8).toString("hex") + ext;
      fs.writeFileSync(path.join(OPPLASTET, filnavn), data);
      return svarJson(res, 200, { fil: "media/opplastet/" + filnavn });
    }
    svarJson(res, 404, { feil: "Ukjent adresse" });
  } catch (e) {
    svarJson(res, 500, { feil: e.message });
  }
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

function filer(req, res, sti) {
  const spilleder = erSpilleder(req);
  let navn = sti.replace(/^\/+/, "");
  if (navn === "") navn = spilleder ? "index.html" : "tavle.html";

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
  if (SPILLEDER.has(navn)) {
    if (spilleder) return sendFil(res, path.join(ROT, navn));
    if (navn.endsWith(".html")) {
      res.writeHead(302, { Location: "/logg-inn.html?neste=" + encodeURIComponent("/" + navn) });
      return res.end();
    }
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
  console.log(`Jule-Jeopardy kjører på ${url}`);
  if (PAA_RAILWAY && !PASSORD) console.log("ADVARSEL: PASSORD er ikke satt. Ingen kan styre eller redigere spillet.");
  if (PAA_RAILWAY && !process.env.DATA_DIR) console.log("ADVARSEL: DATA_DIR er ikke satt. Endringer forsvinner ved omstart.");
  if (!PAA_RAILWAY) {
    console.log(`Tavle for publikum: ${url}/tavle.html`);
    console.log("Lukk dette vinduet for å stoppe spillet.");
    if (process.platform === "win32" && !process.argv.includes("--ingen-nettleser")) exec(`start "" "${url}"`);
  }
});

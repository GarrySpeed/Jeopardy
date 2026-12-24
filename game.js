// Jeopardy – spillogikk
const LAGRING = "jule-jeopardy-v1";
const BIT_KOLONNER = 6;
const BIT_RADER = 4;

let tilstand = { lag: [], brukt: [] };
let aktiv = null;        // { k, s } for åpent spørsmål
let autoTimer = null;
let spotifyAPI = null;   // Spotify iFrame API
let spotifyKontroll = null;

const $ = (id) => document.getElementById(id);

window.onSpotifyIframeApiReady = (api) => { spotifyAPI = api; };

function lesJson(n) {
  try { return JSON.parse(localStorage.getItem(n)); } catch { return null; }
}

// Henter låt-ID fra en Spotify-lenke, eller godtar en ren låt-ID.
function spotifyId(tekst) {
  const t = String(tekst || "").trim();
  const m = t.match(/track[\/:]([A-Za-z0-9]{22})/);
  if (m) return m[1];
  return /^[A-Za-z0-9]{22}$/.test(t) ? t : null;
}

function visMangler(media, tekst) {
  media.innerHTML = `<div class="mangler">${tekst}<br>Legg det inn på siden <b>✏️ Rediger spillet</b>.</div>`;
}

// ---------- Snø ----------
function lagSno() {
  const sno = $("sno");
  for (let i = 0; i < 40; i++) {
    const f = document.createElement("div");
    f.className = "fnugg";
    f.textContent = Math.random() > 0.5 ? "❄" : "•";
    f.style.left = Math.random() * 100 + "vw";
    f.style.fontSize = 8 + Math.random() * 16 + "px";
    f.style.animationDuration = 6 + Math.random() * 10 + "s";
    f.style.animationDelay = -Math.random() * 15 + "s";
    sno.appendChild(f);
  }
}

// ---------- Lagring av spillet ----------
const PAA_SERVER = location.protocol !== "file:";
let lagretSpill = null;  // spillet som er lagret fra før (på serveren eller i nettleseren)

// Lagrer spillet. På serveren ser alle tavlene endringen med en gang.
function lagre() {
  localStorage.setItem(LAGRING, JSON.stringify(tilstand));
  lagretSpill = tilstand;
  if (!PAA_SERVER) return;
  fetch("/api/spill", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(tilstand) })
    .then((svar) => {
      if (svar.status === 401) location.href = "/logg-inn.html";
      visTilkobling(svar.ok);
    })
    .catch(() => visTilkobling(false));
}

function visTilkobling(ok) {
  const s = $("tilkobling");
  if (!s) return;
  s.textContent = ok ? "" : "⚠️ Får ikke lagret – tavlene blir ikke oppdatert";
}

async function hentLagretSpill() {
  if (PAA_SERVER) {
    try {
      const svar = await fetch("/api/spill", { cache: "no-store" });
      if (svar.status === 401) { location.href = "/logg-inn.html"; return null; }
      if (svar.ok) return await svar.json();
    } catch {}
  }
  return lesJson(LAGRING);
}

// ---------- Skjermer ----------
function visSkjerm(id) {
  ["oppsett", "spill"].forEach((s) => $(s).classList.toggle("skjult", s !== id));
}

function leggTilLagFelt() {
  const boks = $("lag-inndata");
  const inp = document.createElement("input");
  inp.placeholder = "Lagnavn";
  inp.setAttribute("aria-label", "Lagnavn for lag " + (boks.children.length + 1));
  boks.appendChild(inp);
}

function visOppsett() {
  visSkjerm("oppsett");
  $("lag-inndata").innerHTML = "";
  for (let i = 0; i < 3; i++) leggTilLagFelt();

  const lagret = lagretSpill;
  $("fortsett").classList.toggle("skjult", !(lagret && lagret.lag && lagret.lag.length));
  $("fil-advarsel").classList.toggle("skjult", location.protocol !== "file:");
}

function startSpill() {
  const felt = [...$("lag-inndata").querySelectorAll("input")];
  const lag = felt.map((f) => f.value.trim()).filter(Boolean).map((navn) => ({ navn, poeng: 0 }));
  if (!lag.length) return alert("Skriv inn navn på minst ett lag.");
  tilstand = { lag, brukt: [], aktiv: null };
  lagre();
  visSpill();
}

function visSpill() {
  visSkjerm("spill");
  tegnBrett();
  tegnLag();
}

// ---------- Brett ----------
function tegnBrett() {
  const brett = $("brett");
  brett.innerHTML = "";
  KATEGORIER.forEach((kat) => {
    const d = document.createElement("div");
    d.className = "kat-topp";
    d.innerHTML = `${esc(kat.navn)}${kat.undertittel ? `<small>${esc(kat.undertittel)}</small>` : ""}`;
    brett.appendChild(d);
  });
  brett.style.gridTemplateColumns = `repeat(${KATEGORIER.length}, 1fr)`;
  const rader = Math.max(...KATEGORIER.map((k) => k.sporsmal.length));
  for (let s = 0; s < rader; s++) {
    KATEGORIER.forEach((kat, k) => {
      const sp = kat.sporsmal[s];
      const nokkel = `${k}-${s}`;
      const r = document.createElement("div");
      if (!sp) { r.className = "rute brukt"; brett.appendChild(r); return; }
      r.className = "rute" + (tilstand.brukt.includes(nokkel) ? " brukt" : "");
      r.textContent = sp.poeng;
      r.onclick = () => { if (!tilstand.brukt.includes(nokkel)) aapne(k, s); };
      brett.appendChild(r);
    });
  }
}

// ---------- Lag / resultater ----------
function tegnLag(blinkIndeks = -1) {
  const liste = $("lagliste");
  liste.innerHTML = "";
  const maks = Math.max(...tilstand.lag.map((l) => l.poeng));
  tilstand.lag.forEach((lag, i) => {
    const leder = lag.poeng === maks && maks > 0;
    const d = document.createElement("div");
    d.className = "lag" + (leder ? " leder" : "");
    d.innerHTML = `
      <div class="lag-navn"><span>${leder ? "👑 " : ""}${esc(lag.navn)}</span></div>
      <div class="lag-poeng ${lag.poeng < 0 ? "neg" : ""} ${i === blinkIndeks ? "blink" : ""}">${lag.poeng}</div>
      <div class="knapperad">
        <button class="knapp sekundar liten" data-d="-100">−100</button>
        <button class="knapp sekundar liten" data-d="100">+100</button>
      </div>`;
    d.querySelectorAll("button").forEach((b) => { b.onclick = () => endrePoeng(i, Number(b.dataset.d)); });
    liste.appendChild(d);
  });
}

function endrePoeng(i, delta) {
  tilstand.lag[i].poeng += delta;
  lagre();
  tegnLag(i);
}

function esc(t) {
  return String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ---------- Spørsmål ----------
async function aapne(k, s) {
  aktiv = { k, s };
  tilstand.aktiv = { k, s, svarVist: false, biter: [] };
  lagre();
  const kat = KATEGORIER[k];
  const sp = kat.sporsmal[s];
  $("m-kategori").textContent = kat.navn + (kat.undertittel ? " – " + kat.undertittel : "");
  $("m-poeng").textContent = sp.poeng + " poeng";
  $("m-tekst").textContent = sp.tekst;
  $("m-svar").textContent = sp.svar;
  if (kat.type === "bit" && sp.bildekreditt) {
    const kreditt = document.createElement("small");
    kreditt.className = "bildekreditt";
    kreditt.textContent = bildeOpphav(sp.bildekreditt, sp.bildeutsnitt);
    $("m-svar").append(kreditt);
  }
  $("m-svar").classList.add("skjult");
  $("m-poengvalg").classList.add("skjult");
  $("m-kontroll").innerHTML = `<button class="knapp" id="vis-svar">Vis svar</button>`;
  $("vis-svar").onclick = visSvar;
  lagPoengvalg(sp.poeng);
  $("m-media").innerHTML = "";
  $("modal").classList.remove("skjult");

  if (kat.type === "lyd") await lagLyd(k, s);
  if (kat.type === "bit") await lagBit(k, s);
}

async function lagLyd(k, s) {
  const media = $("m-media");
  const sp = KATEGORIER[k].sporsmal[s];
  const v = { spotify: spotifyId(sp.spotify) || "", start: Number(sp.start) || 0 };
  if (v.spotify) return lagSpotify(media, v);
  if (!sp.fil) return visMangler(media, "Ingen musikk er lagt inn for dette spørsmålet.");
  const src = sp.fil;
  media.innerHTML = `
    <div class="lyd-boks">
      <button class="spill-knapp" id="spill-knapp">▶</button>
      <audio id="lyd" controls src="${esc(src)}"></audio>
    </div>`;
  const lyd = $("lyd");
  const knapp = $("spill-knapp");
  lyd.onloadedmetadata = () => { if (v.start) lyd.currentTime = v.start; };
  knapp.onclick = () => (lyd.paused ? lyd.play() : lyd.pause());
  lyd.onplay = () => { knapp.textContent = "⏸"; knapp.classList.add("spiller"); };
  lyd.onpause = lyd.onended = () => { knapp.textContent = "▶"; knapp.classList.remove("spiller"); };
  lyd.onerror = () => visMangler(media, "Fant ikke lydfilen for dette spørsmålet.");
}

function lagSpotify(media, v) {
  media.innerHTML = `
    <div class="lyd-boks">
      <button class="spill-knapp" id="spill-knapp">▶</button>
      <div class="spotify-ramme">
        <div id="spotify-plass"></div>
        <div class="spotify-dekke" id="spotify-dekke">🎵 Spotify – tittelen er skjult</div>
      </div>
      <button class="knapp sekundar liten" id="fra-start">⏮ Spill fra start</button>
    </div>`;
  if (!spotifyAPI) {
    media.innerHTML = `<div class="mangler">Spotify er ikke tilgjengelig.<br>
      Start spillet med <code>start.bat</code> og sjekk at PC-en er koblet til internett.</div>`;
    return;
  }
  const knapp = $("spill-knapp");
  knapp.disabled = true;
  spotifyAPI.createController($("spotify-plass"),
    { uri: `spotify:track:${v.spotify}`, width: "100%", height: 152 },
    (kontroll) => {
      spotifyKontroll = kontroll;
      let startet = false;
      let hoppet = false;
      kontroll.addListener("ready", () => { knapp.disabled = false; });
      kontroll.addListener("playback_update", (e) => {
        const pause = e.data.isPaused;
        knapp.textContent = pause ? "▶" : "⏸";
        knapp.classList.toggle("spiller", !pause);
        if (!pause && v.start > 0 && !hoppet && e.data.position < (v.start - 1) * 1000) {
          hoppet = true;
          kontroll.seek(v.start);
        }
      });
      knapp.onclick = () => {
        if (!startet) { startet = true; kontroll.play(); } else kontroll.togglePlay();
      };
      $("fra-start").onclick = () => { startet = true; hoppet = true; kontroll.play(); setTimeout(() => kontroll.seek(v.start || 0), 300); };
    });
}

async function lagBit(k, s) {
  const media = $("m-media");
  const sp = KATEGORIER[k].sporsmal[s];
  const src = bildekilde(sp.fil);
  if (!src) return visMangler(media, "Ikke noe bilde er lagt inn for dette spørsmålet.");
  media.innerHTML = `
    <div class="bit-ramme">
      <img id="bit-bilde" src="${esc(src)}" alt="" referrerpolicy="no-referrer">
      <div class="bit-rutenett" id="bit-rutenett"
        style="grid-template-columns:repeat(${BIT_KOLONNER},1fr);grid-template-rows:repeat(${BIT_RADER},1fr)"></div>
    </div>
    <div class="knapperad">
      <button class="knapp" id="neste-bit">Vis en bit</button>
      <button class="knapp sekundar" id="auto-bit">▶ Automatisk</button>
      <button class="knapp sekundar" id="alle-bit">Vis hele bildet</button>
    </div>`;
  const nett = $("bit-rutenett");
  for (let i = 0; i < BIT_KOLONNER * BIT_RADER; i++) {
    const b = document.createElement("div");
    b.className = "bit";
    b.dataset.i = i;
    b.textContent = "🎄";
    nett.appendChild(b);
  }
  visBildeutsnitt($("bit-bilde"), sp.bildeutsnitt);
  $("bit-bilde").onerror = () => visMangler(media, "Fant ikke bildet for dette spørsmålet.");
  $("neste-bit").onclick = visNesteBit;
  $("alle-bit").onclick = visAlleBiter;
  $("auto-bit").onclick = (e) => {
    if (autoTimer) return stoppAuto();
    e.target.textContent = "⏸ Pause";
    visNesteBit();
    autoTimer = setInterval(() => { if (!visNesteBit()) stoppAuto(); }, 1500);
  };
}

function visNesteBit() {
  const igjen = [...document.querySelectorAll(".bit:not(.borte)")];
  if (!igjen.length) return false;
  const bit = igjen[Math.floor(Math.random() * igjen.length)];
  bit.classList.add("borte");
  if (tilstand.aktiv) { tilstand.aktiv.biter.push(Number(bit.dataset.i)); lagre(); }
  return igjen.length > 1;
}

function visAlleBiter() {
  stoppAuto();
  const alle = [...document.querySelectorAll(".bit")];
  alle.forEach((b) => b.classList.add("borte"));
  if (tilstand.aktiv && alle.length && tilstand.aktiv.biter.length < alle.length) {
    tilstand.aktiv.biter = alle.map((b) => Number(b.dataset.i));
    lagre();
  }
}

function stoppAuto() {
  clearInterval(autoTimer);
  autoTimer = null;
  const k = $("auto-bit");
  if (k) k.textContent = "▶ Automatisk";
}

function visSvar() {
  $("m-svar").classList.remove("skjult");
  $("m-poengvalg").classList.remove("skjult");
  $("vis-svar").classList.add("skjult");
  const dekke = $("spotify-dekke");
  if (dekke) dekke.classList.add("borte");
  if (tilstand.aktiv) tilstand.aktiv.svarVist = true;
  visAlleBiter();
  lagre();
}

function lagPoengvalg(poeng) {
  const boks = $("m-lagknapper");
  boks.innerHTML = "";
  tilstand.lag.forEach((lag, i) => {
    const d = document.createElement("div");
    d.className = "lagvalg";
    d.innerHTML = `<b>${esc(lag.navn)}</b>`;
    const riktig = document.createElement("button");
    riktig.className = "knapp gronn liten";
    riktig.textContent = `✔ +${poeng}`;
    const galt = document.createElement("button");
    galt.className = "knapp liten";
    galt.textContent = `✘ −${poeng}`;
    riktig.onclick = () => { endrePoeng(i, poeng); riktig.disabled = galt.disabled = true; };
    galt.onclick = () => { endrePoeng(i, -poeng); riktig.disabled = galt.disabled = true; };
    d.append(riktig, " ", galt);
    boks.appendChild(d);
  });
}

function stoppMedia() {
  stoppAuto();
  const lyd = $("lyd");
  if (lyd) lyd.pause();
  if (spotifyKontroll) {
    try { spotifyKontroll.pause(); spotifyKontroll.destroy(); } catch {}
    spotifyKontroll = null;
  }
}

function lukk(markerBrukt) {
  stoppMedia();
  $("modal").classList.add("skjult");
  $("m-media").innerHTML = "";
  tilstand.aktiv = null;
  if (markerBrukt && aktiv) {
    const n = `${aktiv.k}-${aktiv.s}`;
    if (!tilstand.brukt.includes(n)) tilstand.brukt.push(n);
  }
  lagre();
  if (markerBrukt && aktiv) {
    tegnBrett();
    if (tilstand.brukt.length >= KATEGORIER.reduce((n, k) => n + k.sporsmal.length, 0)) setTimeout(visVinner, 400);
  }
  aktiv = null;
}

function visVinner() {
  const sortert = [...tilstand.lag].sort((a, b) => b.poeng - a.poeng);
  alert(`🎉 Spillet er ferdig! 🎉\n\nVinner: ${sortert[0].navn} med ${sortert[0].poeng} poeng!\n\n` +
    sortert.map((l, i) => `${i + 1}. ${l.navn}: ${l.poeng}`).join("\n"));
}

// ---------- Hendelser ----------
$("legg-til-lag").onclick = () => leggTilLagFelt();
$("fjern-lag").onclick = () => {
  const b = $("lag-inndata");
  if (b.children.length > 1) b.lastChild.remove();
};
$("start").onclick = startSpill;
$("fortsett").onclick = () => { tilstand = { aktiv: null, ...lagretSpill }; tilstand.aktiv = null; lagre(); visSpill(); };
$("nytt-spill").onclick = () => { if (confirm("Starte et nytt spill? Poengene blir nullstilt.")) visOppsett(); };
$("lukk").onclick = () => lukk(true);
$("avbryt").onclick = () => lukk(false);
document.addEventListener("keydown", (e) => {
  if ($("modal").classList.contains("skjult")) return;
  if (e.key === "Escape") lukk(false);
  if (e.key === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); visNesteBit(); }
});

// Hent innholdet som er lagret fra redigeringssiden. Uten server brukes questions.js.
async function hentInnhold() {
  if (location.protocol === "file:") return;
  try {
    const svar = await fetch("/api/innhold", { cache: "no-store" });
    if (svar.status === 401) { location.href = "/logg-inn.html"; return; }
    if (svar.ok) KATEGORIER = (await svar.json()).kategorier;
  } catch {}
}

lagSno();
// Hvem er logget inn? Viser lenken til tavlen og knappene som passer.
async function hentMeg() {
  if (!PAA_SERVER) return;
  try {
    const meg = await (await fetch("/api/meg", { cache: "no-store" })).json();
    if (!meg.bruker) { location.href = "/logg-inn.html"; return; }
    const adresse = location.origin + "/t/" + meg.bruker;
    $("min-tavle").href = "/t/" + meg.bruker;
    $("tavle-adresse").textContent = adresse;
    $("del-boks").classList.remove("skjult");
    $("innlogget-som").textContent = "Logget inn som " + meg.bruker + (meg.admin ? " (administrator)" : "");
    $("vis-media").classList.remove("skjult");
    $("rediger-knapp").classList.remove("skjult");
    $("kopier").onclick = async () => {
      try { await navigator.clipboard.writeText(adresse); $("kopier").textContent = "✔ Kopiert"; }
      catch { prompt("Kopier adressen:", adresse); }
    };
  } catch {}
}
async function loggUt() {
  await fetch("/api/logg-ut", { method: "POST" }).catch(() => {});
  localStorage.removeItem(LAGRING);
  location.href = "/";
}
$("logg-ut").onclick = loggUt;
$("logg-ut-start").onclick = loggUt;

Promise.all([hentInnhold(), hentLagretSpill(), hentMeg()]).then(([, lagret]) => {
  lagretSpill = lagret;
  // Kommer du tilbake fra redigeringssiden, fortsetter spillet der du var.
  if (new URLSearchParams(location.search).has("fortsett") && lagret && lagret.lag && lagret.lag.length) {
    tilstand = { ...lagret, aktiv: null };
    lagre();
    visSpill();
  } else {
    visOppsett();
  }
  history.replaceState(null, "", location.pathname);
});

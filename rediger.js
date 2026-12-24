// Jeopardy – redigeringsside
const $ = (id) => document.getElementById(id);
const TYPE_IKON = { tekst: "📝", lyd: "🎵", bit: "🖼" };
const RADER = 5;

let data = { kategorier: [] };
let ulagret = false;
let aktivKat = -1;
let fornyer = false;
let aktivSp = null;     // { k, s, kladd }
// MAL = administratoren redigerer standardspørsmålene som nye brukere får.
let MAL = new URLSearchParams(location.search).has("mal");
let meg = { bruker: null, admin: false };
const malDel = () => (MAL ? "mal=1" : "");
const tilInnlogging = () => { location.href = "/"; };

// ---------- Hjelp ----------
function esc(t) {
  return String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function spotifyId(tekst) {
  const t = String(tekst || "").trim();
  const m = t.match(/track[\/:]([A-Za-z0-9]{22})/);
  if (m) return m[1];
  return /^[A-Za-z0-9]{22}$/.test(t) ? t : null;
}
function settStatus(tekst, type = "") {
  const s = $("status");
  s.textContent = tekst;
  s.className = "lagre-status " + type;
  $("lagre").classList.toggle("har-endringer", ulagret);
}
function markerUlagret() {
  ulagret = true;
  settStatus("Ulagrede endringer", "advarsel");
}
function nyttSporsmal(poeng) {
  return { poeng, tekst: "", svar: "" };
}
function mangler(kat, sp) {
  if (!sp.svar || !sp.tekst) return true;
  if (kat.type === "lyd") return !sp.spotify && !sp.fil;
  if (kat.type === "bit") return !sp.fil;
  return false;
}

// ---------- Hent og lagre ----------
async function hentMeg() {
  try { meg = await (await fetch("/api/meg", { cache: "no-store" })).json(); } catch {}
  if (!meg.bruker && !meg.admin) { location.href = "/logg-inn.html"; return false; }
  if (!meg.bruker) MAL = true;        // bare administrator: rediger standardspørsmålene
  if (!meg.admin) MAL = false;
  $("tittel").textContent = MAL ? "Standardspørsmål" : "Mine spørsmål";
  $("hjelp-tekst").textContent = MAL
    ? "Dette er spørsmålene nye brukere starter med. Brukere som allerede har en konto, beholder sine egne spørsmål."
    : "Dette er dine egne spørsmål. Endringene påvirker ikke andre brukere.";
  $("admin-meny").classList.toggle("skjult", !meg.admin);
  $("til-mine").toggleAttribute("hidden", !meg.bruker);
  if (MAL) {
    $("til-mine").removeAttribute("aria-current");
    $("til-mal").setAttribute("aria-current", "page");
  } else {
    $("til-mal").removeAttribute("aria-current");
    $("til-mine").setAttribute("aria-current", "page");
  }
  $("hent-standard").classList.toggle("skjult", MAL);
  $("til-spillet").href = meg.bruker ? "/?fortsett=1" : "/";
  // KI-knappene vises bare for administratoren, og bare når serveren har en nøkkel.
  $("nb-ki").classList.toggle("skjult", !meg.ki);
  $("forny-brett").classList.toggle("skjult", !meg.ki);
  $("nb-niva-felt").classList.toggle("skjult", !meg.ki);
  // Husk valgt vanskelighetsgrad til neste gang.
  const lagretNiva = localStorage.getItem("jj-niva");
  if (lagretNiva) $("nb-niva").value = $("k-niva").value = lagretNiva;
  return true;
}

async function hent() {
  if (location.protocol !== "file:" && !(await hentMeg())) return;
  try {
    const svar = await fetch("/api/innhold?" + malDel(), { cache: "no-store" });
    if (svar.status === 401) { tilInnlogging(); return; }
    if (!svar.ok) throw new Error();
    data = await svar.json();
  } catch {
    data = { kategorier: JSON.parse(JSON.stringify(KATEGORIER)) };
  }
  hentGamleValg();
  tegn();
}

// Tar med Spotify-lenker fra den gamle siden «Musikk og bilder».
function hentGamleValg() {
  let gamle;
  try { gamle = JSON.parse(localStorage.getItem("jule-jeopardy-media")); } catch {}
  if (!gamle) return;
  let endret = false;
  for (const [nokkel, v] of Object.entries(gamle)) {
    const [k, s] = nokkel.split("-").map(Number);
    const sp = data.kategorier[k]?.sporsmal[s];
    if (!sp || data.kategorier[k].type !== "lyd") continue;
    if (v.spotify) { sp.spotify = v.spotify; endret = true; }
    if (v.start) { sp.start = v.start; endret = true; }
  }
  localStorage.removeItem("jule-jeopardy-media");
  if (endret) markerUlagret();
}

async function lagre() {
  settStatus("Lagrer …");
  try {
    const svar = await fetch("/api/innhold?" + malDel(), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    if (svar.status === 401) { tilInnlogging(); return; }
    if (!svar.ok) throw new Error((await svar.json()).feil || "Ukjent feil");
    ulagret = false;
    settStatus("✔ Lagret", "ok");
  } catch (e) {
    settStatus("Kunne ikke lagre: " + e.message, "feil");
  }
}

async function lastOpp(fil) {
  const svar = await fetch("/api/opplasting?navn=" + encodeURIComponent(fil.name) + (MAL ? "&mal=1" : ""), { method: "POST", body: fil });
  const svarData = await svar.json();
  if (svar.status === 401) throw new Error("Du er logget ut. Last siden på nytt og logg inn.");
  if (!svar.ok) throw new Error(svarData.feil || "Opplastingen feilet");
  return svarData.fil;
}

// ---------- Brettet ----------
function tegn() {
  const brett = $("brett");
  brett.innerHTML = "";
  brett.style.gridTemplateColumns = `repeat(${data.kategorier.length}, 1fr)`;

  data.kategorier.forEach((kat, k) => {
    const d = document.createElement("div");
    d.className = "kat-topp redigerbar";
    d.innerHTML = `<span>${esc(kat.navn) || "<i>Uten navn</i>"}</span>
      <small>${TYPE_IKON[kat.type] || ""} ${esc(kat.undertittel)}</small><span class="blyant">✏️</span>`;
    d.onclick = () => aapneKategori(k);
    brett.appendChild(d);
  });

  for (let s = 0; s < RADER; s++) {
    data.kategorier.forEach((kat, k) => {
      const sp = kat.sporsmal[s] || (kat.sporsmal[s] = nyttSporsmal((s + 1) * 100));
      const r = document.createElement("button");
      r.type = "button";
      const ikon = kat.type === "lyd" ? (sp.spotify ? "🎵 Spotify" : sp.fil ? "🎵 Lydfil" : "")
        : kat.type === "bit" ? (sp.fil ? "🖼 Bilde" : "") : "";
      const ufullstendig = mangler(kat, sp);
      const tekst = sp.tekst || "Ikke noe spørsmål";
      const svar = sp.svar || "Ikke noe svar";
      r.className = "rute redigerbar" + (ufullstendig ? " ufullstendig" : "");
      r.title = `Spørsmål: ${tekst}\nSvar: ${svar}`;
      r.innerHTML = `
        <span class="r-topp">
          <span class="r-ikon">${ufullstendig ? "⚠️ " : ""}${ikon}</span>
          <span class="r-poeng">${esc(sp.poeng)}</span>
        </span>
        <span class="r-sporsmal">${esc(tekst)}</span>
        <span class="r-svar">Svar: ${esc(svar)}</span>`;
      r.onclick = () => aapneSporsmal(k, s);
      brett.appendChild(r);
    });
  }
}

// ---------- Kategori ----------
function aapneKategori(k) {
  aktivKat = k;
  const kat = data.kategorier[k];
  $("k-navn").value = kat.navn;
  $("k-under").value = kat.undertittel || "";
  $("k-beskrivelse").value = kat.beskrivelse || "";
  $("k-type").value = kat.type || "tekst";
  $("k-venstre").disabled = k === 0;
  $("k-hoyre").disabled = k === data.kategorier.length - 1;
  $("k-ki").classList.toggle("skjult", !meg.ki);
  $("kat-modal").classList.remove("skjult");
  $("k-navn").focus();
}

function lukkKategori(lagreEndring) {
  if (lagreEndring) {
    const kat = data.kategorier[aktivKat];
    kat.navn = $("k-navn").value.trim();
    kat.undertittel = $("k-under").value.trim();
    kat.beskrivelse = $("k-beskrivelse").value.trim();
    kat.type = $("k-type").value;
    markerUlagret();
    tegn();
  }
  $("kat-modal").classList.add("skjult");
}

function flyttKategori(retning) {
  lukkKategori(true);
  const ny = aktivKat + retning;
  const [kat] = data.kategorier.splice(aktivKat, 1);
  data.kategorier.splice(ny, 0, kat);
  markerUlagret();
  tegn();
}

function slettKategori() {
  if (data.kategorier.length <= 1) return alert("Spillet må ha minst én kategori.");
  if (!confirm(`Slette kategorien «${data.kategorier[aktivKat].navn}» med alle spørsmålene?`)) return;
  data.kategorier.splice(aktivKat, 1);
  $("kat-modal").classList.add("skjult");
  markerUlagret();
  tegn();
}

function leggTilKategori() {
  if (data.kategorier.length >= 8) return alert("Spillet kan ha maks 8 kategorier.");
  data.kategorier.push({
    navn: "Ny kategori", undertittel: "", type: "tekst",
    sporsmal: Array.from({ length: RADER }, (_, i) => nyttSporsmal((i + 1) * 100))
  });
  markerUlagret();
  tegn();
  aapneKategori(data.kategorier.length - 1);
}

// ---------- Spørsmål ----------
function aapneSporsmal(k, s) {
  const kat = data.kategorier[k];
  aktivSp = { k, s, kladd: { ...kat.sporsmal[s] } };
  const sp = aktivSp.kladd;
  $("sp-tittel").textContent = `${kat.navn || "Kategori"} – ${sp.poeng} poeng`;
  $("s-poeng").value = sp.poeng;
  $("s-tekst").value = sp.tekst || "";
  $("s-svar").value = sp.svar || "";
  visKilde();
  $("s-spotify").value = sp.spotify ? "https://open.spotify.com/track/" + sp.spotify : "";
  $("s-spotify").classList.remove("feil");
  $("s-start").value = sp.start || "";
  $("s-lydfil").value = "";
  $("s-bildefil").value = "";
  $("s-bildesok").open = false;
  $("s-bildeord").value = sp.svar || "";
  $("s-bildetreff").replaceChildren();
  $("s-bildesok-status").textContent = "";
  $("s-lyd").classList.toggle("skjult", kat.type !== "lyd");
  $("s-bilde").classList.toggle("skjult", kat.type !== "bit");
  $("s-fjern-media").classList.toggle("skjult", kat.type === "tekst");
  if (!sp.tekst) {
    if (kat.type === "lyd") $("s-tekst").placeholder = "For eksempel: Hvilken julefilm hører denne musikken til?";
    else if (kat.type === "bit") $("s-tekst").placeholder = "For eksempel: Hvilken julefilm er dette?";
    else $("s-tekst").placeholder = "";
  }
  $("sp-modal").querySelectorAll("input, textarea, button").forEach((el) => { el.disabled = false; });
  visMedia();
  $("sp-modal").classList.remove("skjult");
  $("s-ki-instruks").value = "";
  $("s-ki-felt").classList.toggle("skjult", !meg.ki);
  $("s-ki-status").classList.add("skjult");
  $("s-tekst").focus();
}

function visKilde() {
  const sp = aktivSp?.kladd;
  let url;
  if (sp?.kilde && $("s-tekst").value.trim() === sp.tekst && $("s-svar").value.trim() === sp.svar) {
    try { url = new URL(sp.kilde); } catch {}
  }
  const gyldig = url?.protocol === "https:" && !url.username && !url.password;
  const lenke = $("s-kilde");
  if (gyldig) lenke.href = url.href;
  else lenke.removeAttribute("href");
  $("s-kilde-felt").classList.toggle("skjult", !gyldig);
}

function visMedia() {
  const sp = aktivSp.kladd;
  const id = spotifyId(sp.spotify);
  $("s-spotify-vis").innerHTML = id
    ? `<iframe src="https://open.spotify.com/embed/track/${id}" width="100%" height="80" frameborder="0" allow="autoplay; clipboard-write; encrypted-media" loading="lazy"></iframe>`
    : "";
  const lydFil = sp.fil && /\.(mp3|m4a|wav|ogg)$/i.test(sp.fil) ? sp.fil : "";
  $("s-lyd-vis").innerHTML = lydFil && !id ? `<audio controls src="${esc(lydFil)}"></audio>` : "";
  $("s-lyd-status").textContent = id ? "Spillet bruker Spotify-låten."
    : lydFil ? "Spillet bruker lydfilen." : "Ingen musikk er lagt inn ennå.";
  const bilde = !lydFil && bildekilde(sp.fil);
  $("s-bilde-vis").innerHTML = bilde
    ? `<div class="bit-ramme bilde-forhandsvisning"><img src="${esc(bilde)}" alt="Forhåndsvisning" draggable="false" referrerpolicy="no-referrer"></div>`
    : '<div class="tomt-bilde">Ikke noe bilde ennå</div>';
  $("s-bildejustering").classList.toggle("skjult", !bilde);
  if (bilde) {
    const img = $("s-bilde-vis").querySelector("img");
    img.onerror = () => {
      if (!img.isConnected) return;
      $("s-bilde-vis").textContent = "Kunne ikke vise bildet. Velg et annet bilde eller prøv igjen.";
      $("s-bildejustering").classList.add("skjult");
    };
    draBilde(img.parentElement);
  }
  if (bilde && sp.bildekreditt) {
    const kreditt = document.createElement("small");
    kreditt.className = "bildekreditt";
    $("s-bilde-vis").append(kreditt);
  }
  oppdaterBildeutsnitt();
}

function oppdaterBildeutsnitt() {
  const sp = aktivSp.kladd;
  const ramme = $("s-bilde-vis").querySelector(".bilde-forhandsvisning");
  if (!ramme) return;
  const { zoom, x, y } = normaliserBildeutsnitt(sp.bildeutsnitt);
  $("s-bilde-zoom").value = zoom;
  $("s-bilde-x").value = x;
  $("s-bilde-y").value = y;
  $("s-bilde-x").disabled = $("s-bilde-y").disabled = zoom === 100;
  ramme.classList.toggle("kan-panorere", zoom > 100);
  visBildeutsnitt(ramme.firstElementChild, sp.bildeutsnitt);
  const kreditt = $("s-bilde-vis").querySelector(".bildekreditt");
  if (kreditt) kreditt.textContent = bildeOpphav(sp.bildekreditt, sp.bildeutsnitt);
}

function endreBildeutsnitt(utsnitt) {
  if (!aktivSp || aktivSp.genererer || aktivSp.lasterOpp) return;
  const nytt = normaliserBildeutsnitt(utsnitt);
  if (nytt.zoom === 100) delete aktivSp.kladd.bildeutsnitt;
  else aktivSp.kladd.bildeutsnitt = nytt;
  oppdaterBildeutsnitt();
}

function draBilde(ramme) {
  let start;
  ramme.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || !ramme.classList.contains("kan-panorere")) return;
    start = { id: e.pointerId, px: e.clientX, py: e.clientY, ...normaliserBildeutsnitt(aktivSp.kladd.bildeutsnitt) };
    ramme.setPointerCapture(e.pointerId);
  };
  ramme.onpointermove = (e) => {
    if (!start || start.id !== e.pointerId) return;
    const margin = (start.zoom - 100) / 200;
    endreBildeutsnitt({ zoom: start.zoom,
      x: start.x + (e.clientX - start.px) * 100 / (ramme.firstElementChild.clientWidth * margin),
      y: start.y + (e.clientY - start.py) * 100 / (ramme.firstElementChild.clientHeight * margin) });
  };
  ramme.onlostpointercapture = () => { start = null; };
}

async function bildeKall(sti, valg) {
  const svar = await fetch(sti, valg);
  const resultat = await svar.json().catch(() => ({}));
  if (!svar.ok) throw new Error(resultat.feil || "Kunne ikke hente bilder. Prøv igjen.");
  return resultat;
}

async function sokEtterBilder() {
  const aapen = aktivSp;
  if (!aapen || aapen.genererer || aapen.lasterOpp || aapen.sokerBilder) return;
  const ord = $("s-bildeord").value.trim();
  const status = $("s-bildesok-status");
  if (!ord) { status.textContent = "Skriv inn et søkeord først."; return; }
  const liste = $("s-bildetreff");
  aapen.sokerBilder = true;
  liste.replaceChildren();
  status.textContent = "Søker …";
  try {
    const { treff } = await bildeKall("/api/bildesok?" + new URLSearchParams({ q: ord, mal: MAL ? "1" : "0" }));
    if (aktivSp !== aapen || aapen.genererer) return;
    status.textContent = treff.length ? "Velg et bilde nedenfor." : "Ingen egnede bilder. Prøv andre søkeord, gjerne på engelsk.";
    for (const { id, tittel, bildeUrl } of treff) {
      const knapp = document.createElement("button");
      knapp.type = "button";
      knapp.className = "knapp sekundar liten";
      const bilde = document.createElement("img");
      bilde.src = bildeUrl;
      bilde.alt = "";
      bilde.loading = "lazy";
      knapp.append(bilde, tittel, "Bruk dette bildet");
      knapp.onclick = () => settInnBilde(aapen, id);
      liste.append(knapp);
    }
  } catch (e) {
    if (aktivSp === aapen) status.textContent = e.message;
  } finally {
    aapen.sokerBilder = false;
  }
}

async function settInnBilde(aapen, id) {
  if (aktivSp !== aapen || aapen.genererer || aapen.lasterOpp) return;
  const status = $("s-bildesok-status");
  aapen.lasterOpp = true;
  status.textContent = "Henter bildet …";
  try {
    const { fil, bildekreditt } = await bildeKall("/api/bildevalg?" + malDel(), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id })
    });
    if (aktivSp !== aapen) return;
    if (aapen.tidligereBilder?.has(bildekilde(fil))) throw new Error("Velg et annet bilde enn det som ble brukt før fornyelsen.");
    aapen.kladd.fil = fil;
    aapen.kladd.bildekreditt = bildekreditt;
    delete aapen.kladd.bildeutsnitt;
    $("s-bildefil").value = "";
    $("s-bildetreff").replaceChildren();
    visMedia();
    status.textContent = "Bildet er satt inn. Velg Ferdig for å bruke det.";
  } catch (e) {
    if (aktivSp === aapen) status.textContent = e.message;
  } finally {
    aapen.lasterOpp = false;
  }
}

async function velgFil(fil, type) {
  const aapen = aktivSp;
  if (!fil || !aapen || aapen.genererer || aapen.lasterOpp) return;
  if (type === "bit" && !fil.type.startsWith("image/")) return alert("Velg en bildefil.");
  if (type === "lyd" && !fil.type.startsWith("audio/")) return alert("Velg en lydfil.");
  const statusId = type === "lyd" ? "s-lyd-status" : "s-bilde-vis";
  $(statusId).textContent = "Laster opp …";
  aapen.lasterOpp = true;
  try {
    const sti = await lastOpp(fil);
    if (aktivSp !== aapen) return;
    if (type === "bit" && aapen.tidligereBilder?.has(bildekilde(sti))) throw new Error("Velg en annen bildefil enn den som ble brukt før fornyelsen.");
    aapen.kladd.fil = sti;
    delete aapen.kladd.bildekreditt;
    delete aapen.kladd.bildeutsnitt;
    if (type === "lyd") { aktivSp.kladd.spotify = ""; $("s-spotify").value = ""; }
  } catch (e) {
    if (aktivSp === aapen) alert(e.message);
  } finally {
    aapen.lasterOpp = false;
  }
  if (aktivSp === aapen) visMedia();
}

function lukkSporsmal(lagreEndring) {
  if (lagreEndring) {
    if (!aktivSp || aktivSp.genererer || aktivSp.lasterOpp) return;
    const sp = aktivSp.kladd;
    if (aktivSp.tidligereBilder?.size && !sp.fil) return alert("Velg et nytt bilde før du trykker Ferdig.");
    const lenke = $("s-spotify").value.trim();
    const id = lenke ? spotifyId(lenke) : "";
    if (id === null) {
      $("s-spotify").classList.add("feil");
      return alert("Spotify-lenken er ikke gyldig. Bruk Del → Kopier lenke til sang i Spotify.");
    }
    sp.poeng = Math.max(0, Number($("s-poeng").value) || 0);
    const tekst = $("s-tekst").value.trim(), svar = $("s-svar").value.trim();
    if (tekst !== sp.tekst || svar !== sp.svar) delete sp.kilde;
    sp.tekst = tekst;
    sp.svar = svar;
    sp.spotify = id;
    sp.start = Math.max(0, Number($("s-start").value) || 0);
    if (!sp.spotify) delete sp.spotify;
    if (!sp.start) delete sp.start;
    if (!sp.fil) delete sp.fil;
    data.kategorier[aktivSp.k].sporsmal[aktivSp.s] = sp;
    markerUlagret();
    tegn();
  }
  $("sp-modal").classList.add("skjult");
  aktivSp = null;
}

// ---------- Brukere ----------
async function visBrukere() {
  $("brukere-modal").classList.remove("skjult");
  const liste = $("brukerliste");
  liste.innerHTML = "<p>Henter …</p>";
  try {
    const svar = await fetch("/api/brukere", { cache: "no-store" });
    if (svar.status === 401) { tilInnlogging(); return; }
    const data = await svar.json();
    $("brukere-antall").textContent = `${data.brukere.length} av maks ${data.maks} kontoer`;
    if (!data.brukere.length) { liste.innerHTML = "<p>Ingen har laget konto ennå.</p>"; return; }
    liste.innerHTML = "";
    for (const b of data.brukere) {
      const rad = document.createElement("div");
      rad.className = "bruker-rad";
      rad.innerHTML = `<b>${esc(b.navn)}</b>
        <span>${new Date(b.opprettet).toLocaleDateString("no-NO")}${b.harSpill ? " · har et spill" : ""}${b.filerMB ? " · " + b.filerMB + " MB filer" : ""}</span>
        <a href="/t/${encodeURIComponent(b.navn)}" target="_blank" class="knapp sekundar liten">📺 Tavle</a>
        <button class="knapp liten">🗑 Slett</button>`;
      rad.querySelector("button").onclick = async () => {
        if (!confirm(`Slette kontoen «${b.navn}» og spillet til brukeren?`)) return;
        const s = await fetch("/api/brukere/" + encodeURIComponent(b.navn), { method: "DELETE" });
        if (!s.ok) return alert((await s.json()).feil || "Kunne ikke slette.");
        visBrukere();
      };
      liste.appendChild(rad);
    }
  } catch {
    liste.innerHTML = "<p>Kunne ikke hente brukerne.</p>";
  }
}

// Henter standardspørsmålene på nytt. Brukerens egne spørsmål blir erstattet.
async function hentStandard() {
  if (!confirm("Erstatte alle spørsmålene dine med standardspørsmålene? Det du har laget selv, blir borte.")) return;
  const svar = await fetch("/api/innhold/standard", { method: "POST" });
  if (svar.status === 401) return tilInnlogging();
  if (!svar.ok) return alert("Kunne ikke hente standardspørsmålene.");
  ulagret = false;
  settStatus("✔ Standardspørsmålene er hentet", "ok");
  hent();
}

// ---------- Nytt brett og KI ----------
function feltRad(verdi = "") {
  const rad = document.createElement("div");
  rad.className = "nb-rad";
  const i = document.createElement("input");
  i.type = "text";
  i.maxLength = 80;
  i.value = verdi;
  i.placeholder = "Kategori " + ($("nb-felt").children.length + 1);
  i.onkeydown = (e) => { if (e.key === "Enter") (meg.ki ? $("nb-ki") : $("nb-tomt")).click(); };
  const valg = document.createElement("select");
  valg.title = "Type spørsmål";
  valg.innerHTML = `<option value="tekst">📝 Tekst</option><option value="lyd">🎵 Musikk</option><option value="bit">🧩 Bilde</option>`;
  valg.setAttribute("aria-label", "Spørsmålstype for " + i.placeholder.toLowerCase());
  i.setAttribute("aria-label", i.placeholder);
  const etikett = document.createElement("label");
  etikett.className = "nb-beskrivelse";
  etikett.textContent = "Beskrivelse til KI (valgfritt)";
  const beskrivelse = document.createElement("textarea");
  beskrivelse.rows = 2;
  beskrivelse.maxLength = 600;
  beskrivelse.placeholder = "For eksempel: bare norske filmer fra 1990-tallet";
  beskrivelse.setAttribute("aria-label", "Beskrivelse for " + i.placeholder.toLowerCase());
  etikett.appendChild(beskrivelse);
  rad.append(i, valg, etikett);
  $("nb-felt").appendChild(rad);
  $("nb-flere").disabled = $("nb-felt").children.length >= 8;
  return i;
}

function aapneNyttBrett() {
  $("nb-felt").innerHTML = "";
  for (let i = 0; i < 5; i++) feltRad();
  $("nb-hjelp").textContent = meg.ki
    ? "Skriv inn kategoriene. Bruk beskrivelsen til å avgrense hva KI-en skal spørre om. Trykk «✨ Lag spørsmål», så lager KI-en fem spørsmål med svar til hver kategori, fra lett (100) til vanskelig (500). Velg type til høyre: til musikk henter den lydklipp. Du velger bilder selv i hvert bildespørsmål. Det tar opptil to minutter. Les gjennom spørsmålene før dere spiller."
    : "Skriv inn kategoriene. Du får et tomt brett, og så skriver du spørsmålene selv.";
  settNbStatus("");
  $("brett-modal").classList.remove("skjult");
  $("nb-felt").querySelector("input").focus();
}

function settNbStatus(tekst, type = "") {
  $("nb-status").textContent = tekst;
  $("nb-status").className = "lagre-status " + type;
}

const UNDERTITTEL = { tekst: "", lyd: "Lytt til musikken", bit: "Bit for bit" };

function nyeKategorier() {
  return [...$("nb-felt").querySelectorAll(".nb-rad")]
    .map((rad) => ({ navn: rad.querySelector("input").value.trim(), type: rad.querySelector("select").value, beskrivelse: rad.querySelector("textarea").value.trim() }))
    .filter((k) => k.navn);
}

function tomKategori(navn, type = "tekst", beskrivelse = "") {
  return { navn, undertittel: UNDERTITTEL[type], type, beskrivelse, sporsmal: Array.from({ length: RADER }, (_, i) => nyttSporsmal((i + 1) * 100)) };
}

function bekreftErstatt() {
  return confirm("Det nye brettet erstatter alle spørsmålene du har nå. Fortsette?");
}

async function sporKi(kategorier, niva, enkelt) {
  const svar = await fetch("/api/lag-sporsmal?" + malDel(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kategorier, niva, enkelt })
  });
  const svarData = await svar.json().catch(() => ({}));
  if (!svar.ok) throw new Error(svarData.feil || "Ukjent feil");
  return svarData;
}

function visMerknader(merknader) {
  if (merknader?.length) alert("Nesten ferdig. Disse rutene må du se på (de har ⚠️):\n\n" + merknader.join("\n"));
}

async function lagBrettMedKi() {
  const valgte = nyeKategorier();
  if (!valgte.length) return settNbStatus("Skriv inn minst én kategori.", "feil");
  if (!bekreftErstatt()) return;
  const boks = $("brett-modal").querySelector(".modal-boks");
  boks.classList.add("venter");
  const medMusikk = valgte.some((k) => k.type === "lyd");
  settNbStatus(medMusikk ? "✨ Lager spørsmål og henter musikk … Dette kan ta opptil to minutter." : "✨ Lager spørsmål … Dette kan ta opptil ett minutt.", "advarsel");
  try {
    const svar = await sporKi(valgte, $("nb-niva").value);
    data.kategorier = svar.kategorier.map((k, i) => ({ ...tomKategori(k.navn, k.type, k.beskrivelse ?? valgte[i]?.beskrivelse), sporsmal: k.sporsmal }));
    $("brett-modal").classList.add("skjult");
    tegn();
    await lagre();
    settStatus("✔ Nytt brett er laget og lagret. Les gjennom spørsmålene.", "ok");
    visMerknader(svar.merknader);
  } catch (e) {
    settNbStatus(e.message, "feil");
  } finally {
    boks.classList.remove("venter");
  }
}

function lagTomtBrett() {
  const valgte = nyeKategorier();
  if (!valgte.length) return settNbStatus("Skriv inn minst én kategori.", "feil");
  if (!bekreftErstatt()) return;
  data.kategorier = valgte.map((k) => tomKategori(k.navn, k.type, k.beskrivelse));
  $("brett-modal").classList.add("skjult");
  markerUlagret();
  tegn();
}

function fornyValg(kat) {
  return { navn: kat.navn, undertittel: kat.undertittel, beskrivelse: kat.beskrivelse,
    type: kat.type, tidligere: kat.sporsmal.map(({ tekst, svar }) => ({ tekst, svar })) };
}

async function fornySporsmal(kategorier, niva) {
  const svar = await sporKi(kategorier.map(fornyValg), niva);
  if (svar.kategorier?.length !== kategorier.length || svar.kategorier.some((k) =>
      !Array.isArray(k?.sporsmal) || k.sporsmal.length !== RADER || k.sporsmal.some((sp) => !sp?.tekst || !sp?.svar))) {
    throw new Error("KI-en laget ikke alle spørsmålene. Ingen spørsmål ble erstattet.");
  }
  if (svar.merknader?.length) throw new Error("Kunne ikke fornye alle spørsmålene. Ingen spørsmål ble erstattet. " + svar.merknader.join(" "));
  return kategorier.map((kat, k) => ({ ...kat, sporsmal: svar.kategorier[k].sporsmal.map((sp, i) => ({
    ...sp, poeng: kat.sporsmal[i]?.poeng ?? sp.poeng
  })) }));
}

async function fornyBrett() {
  if (!meg.ki || fornyer || !data.kategorier.length) return;
  if (data.kategorier.some((kat) => !kat.navn.trim())) return settStatus("Gi alle kategoriene et navn først.", "feil");
  if (!confirm("Fornye alle spørsmål på brettet? Kategoriene beholdes. Endringene lagres ikke automatisk.")) return;
  fornyer = true;
  const layout = $("spill");
  layout.inert = true;
  settStatus("Lager nye spørsmål til hele brettet …", "advarsel");
  try {
    data.kategorier = await fornySporsmal(data.kategorier, $("nb-niva").value);
    markerUlagret();
    tegn();
    settStatus("Alle spørsmål er fornyet. Velg Lagre endringer.", "advarsel");
  } catch (e) {
    settStatus(e.message, "feil");
  } finally {
    layout.inert = false;
    fornyer = false;
    $("forny-brett").focus();
  }
}

async function kiForKategori() {
  if (!meg.ki || fornyer) return;
  const navn = $("k-navn").value.trim();
  if (!navn) return alert("Skriv inn et navn på kategorien først.");
  if (!confirm(`Fornye alle spørsmålene i «${navn}»? Resten av brettet beholdes.`)) return;
  const indeks = aktivKat;
  const kat = { ...data.kategorier[indeks], navn, undertittel: $("k-under").value.trim(),
    beskrivelse: $("k-beskrivelse").value.trim(), type: $("k-type").value };
  const boks = $("kat-modal").querySelector(".modal-boks");
  const knapp = $("k-ki");
  fornyer = true;
  boks.inert = true;
  knapp.textContent = "Lager nye spørsmål …";
  try {
    const [ny] = await fornySporsmal([kat], $("k-niva").value);
    data.kategorier[indeks] = ny;
    markerUlagret();
    tegn();
    lukkKategori(false);
    settStatus("Nye spørsmål i «" + navn + "». Velg Lagre endringer.", "advarsel");
  } catch (e) {
    alert(e.message);
  } finally {
    fornyer = false;
    boks.inert = false;
    knapp.textContent = "Forny alle spørsmål i kategorien";
    if (!$('kat-modal').classList.contains('skjult')) knapp.focus();
  }
}

// Bytt bare kladden i det åpne spørsmålsvinduet.
async function kiForSporsmal() {
  const aapen = aktivSp;
  if (!aapen || !meg.ki || aapen.genererer || aapen.lasterOpp || aapen.sokerBilder) return;
  const kat = data.kategorier[aapen.k];
  const poeng = Math.max(0, Number($("s-poeng").value) || 0);
  if (!Number.isSafeInteger(poeng)) return alert("Skriv inn en gyldig poengverdi.");
  if (!kat.navn.trim()) return alert("Gi kategorien et navn først.");
  const instruksjon = $("s-ki-instruks").value.trim();
  const status = $("s-ki-status");
  const vis = (tekst) => { status.textContent = tekst; status.classList.remove("skjult"); };
  const unngaa = [
    { tekst: $("s-tekst").value, svar: $("s-svar").value, sang: aapen.kladd.sang },
    kat.sporsmal[aapen.s], ...kat.sporsmal.filter((_, i) => i !== aapen.s)
  ].filter((sp) => sp && (sp.tekst || sp.svar || sp.sang))
    .map(({ tekst, svar, sang }) => ({ tekst, svar, sang }));
  const boks = $("sp-modal").querySelector(".modal-boks");
  const felt = [...boks.querySelectorAll("input, textarea, button")].filter((el) => el.id !== "s-avbryt" && !el.disabled);
  felt.forEach((el) => { el.disabled = true; });
  aapen.genererer = true;
  vis("Lager nytt spørsmål …");
  try {
    const { kategorier, merknader } = await sporKi([{ navn: kat.navn, undertittel: kat.undertittel,
      beskrivelse: kat.beskrivelse, type: kat.type }], $("k-niva").value, { poeng, unngaa, instruksjon });
    if (aktivSp !== aapen) return;
    const sp = kategorier?.[0]?.sporsmal?.[0];
    if (!sp?.tekst || !sp?.svar) throw new Error("KI-en ga ikke et fullstendig spørsmål.");
    if (kat.type === "lyd" && !sp.fil) {
      throw new Error("Fant ikke et nytt lydklipp. Spørsmålet og musikken er ikke endret. Prøv igjen.");
    }
    if (kat.type === "bit") {
      aapen.tidligereBilder ??= new Set();
      for (const fil of [kat.sporsmal[aapen.s]?.fil, aapen.kladd.fil]) {
        if (bildekilde(fil)) aapen.tidligereBilder.add(bildekilde(fil));
      }
      $("s-bildesok").open = true;
    }
    aapen.kladd = sp;
    $("s-bildeord").value = (sp.svar || "").slice(0, 100);
    $("s-bildetreff").replaceChildren();
    $("s-bildesok-status").textContent = "";
    $("s-tekst").value = sp.tekst;
    $("s-svar").value = sp.svar;
    visKilde();
    $("s-spotify").value = "";
    $("s-spotify").classList.remove("feil");
    $("s-start").value = sp.start || "";
    $("s-lydfil").value = $("s-bildefil").value = "";
    visMedia();
    if (kat.type === "bit") vis("Nytt spørsmål klart. Søk etter eller last opp et nytt bilde.");
    else vis(merknader?.length ? merknader.join(" ") : "Nytt spørsmål klart. Velg Ferdig for å bruke det.");
  } catch (e) {
    if (aktivSp === aapen) vis(e.message);
  } finally {
    if (aktivSp === aapen) {
      felt.forEach((el) => { el.disabled = false; });
      aapen.genererer = false;
    }
  }
}

// ---------- Bibliotek ----------
const TYPE_MERKE = { tekst: "📝", lyd: "🎵", bit: "🧩" };

function settBibStatus(tekst, type = "") {
  $("bib-status").textContent = tekst;
  $("bib-status").className = "lagre-status " + type;
}

async function bibKall(sti, valg = {}) {
  const sep = sti.includes("?") ? "&" : "?";
  const svar = await fetch("/api/bibliotek" + sti + (MAL ? sep + "mal=1" : ""), {
    cache: "no-store", ...valg,
    headers: valg.body ? { "Content-Type": "application/json" } : undefined
  });
  if (svar.status === 401) { tilInnlogging(); throw new Error("Du er logget ut."); }
  const data = await svar.json().catch(() => ({}));
  if (!svar.ok) throw new Error(data.feil || "Ukjent feil");
  return data;
}

// Brettet som lagres, er det som er lagret på serveren. Lagre derfor endringene først.
async function lagreForst() {
  if (!ulagret) return true;
  await lagre();
  return !ulagret;
}

async function visBibliotek() {
  $("bibliotek-modal").classList.remove("skjult");
  $("bib-hjelp").textContent = MAL
    ? "Du ser brett fra alle brukere. Når du henter et brett her, blir kopien nye standardspørsmål."
    : "Brett du lagrer her, kan hentes av alle brukere. Når du henter et brett, erstatter en kopi brettet du har nå.";
  settBibStatus("");
  await tegnBibliotek();
  $("bib-navn").focus();
}

async function tegnBibliotek() {
  const liste = $("bib-liste");
  liste.innerHTML = "<p>Henter …</p>";
  try {
    const data = await bibKall("");
    $("bib-antall").textContent = `${data.brett.length} brett i fellesbiblioteket · ${data.egne} av ${data.maks} egne`;
    if (!data.brett.length) { liste.innerHTML = "<p class='hjelp'>Biblioteket er tomt. Lagre brettet du har nå.</p>"; return; }
    liste.innerHTML = "";
    for (const b of data.brett) {
      const rad = document.createElement("div");
      rad.className = "bib-rad";
      const kat = b.kategorier.map((k) => `${TYPE_MERKE[k.type] || ""} ${esc(k.navn)}`).join(" · ");
      rad.innerHTML = `<div class="bib-info"><b>${esc(b.navn)} – ${esc(b.opprettetAv)}</b>
          <span>${new Date(b.lagret).toLocaleString("no-NO", { dateStyle: "medium", timeStyle: "short" })}</span>
          <small>${kat}</small></div>
        <div class="bib-knapper">
          <button class="knapp gronn liten" data-g="hent">📂 Hent</button>
          ${b.kanEndre ? `<button class="knapp sekundar liten" data-g="erstatt" title="Lagre brettet du har nå over dette">💾 Oppdater</button>
          <button class="knapp sekundar liten" data-g="navn">✏️ Nytt navn</button>
          <button class="knapp liten" data-g="slett" aria-label="Slett brett">🗑</button>` : ""}
        </div>`;
      rad.querySelector('[data-g="hent"]').onclick = () => hentBrett(b);
      if (b.kanEndre) {
        rad.querySelector('[data-g="erstatt"]').onclick = () => oppdaterBrett(b);
        rad.querySelector('[data-g="navn"]').onclick = () => nyttNavn(b);
        rad.querySelector('[data-g="slett"]').onclick = () => slettBrett(b);
      }
      liste.appendChild(rad);
    }
  } catch (e) {
    liste.innerHTML = `<p>Kunne ikke hente biblioteket: ${esc(e.message)}</p>`;
  }
}

async function lagreIBibliotek() {
  const navn = $("bib-navn").value.trim();
  if (!navn) return settBibStatus("Gi brettet et navn.", "feil");
  try {
    if (!(await lagreForst())) return settBibStatus("Kunne ikke lagre endringene først.", "feil");
    await bibKall("", { method: "POST", body: JSON.stringify({ navn }) });
    $("bib-navn").value = "";
    settBibStatus("✔ «" + navn + "» er lagret i biblioteket", "ok");
    tegnBibliotek();
  } catch (e) { settBibStatus(e.message, "feil"); }
}

function bibSti(b, handling = "") {
  return "/" + encodeURIComponent(b.id) + handling + "?eier=" + encodeURIComponent(b.eier);
}

async function hentBrett(b) {
  const tekst = ulagret
    ? `Hente «${b.navn}»? Brettet du har nå, har endringer som ikke er lagret. De blir borte.`
    : `Hente «${b.navn}»? Det erstatter brettet du har nå. Lagre det i biblioteket først hvis du vil ha det.`;
  if (!confirm(tekst)) return;
  try {
    await bibKall(bibSti(b, "/hent"), { method: "POST" });
    ulagret = false;
    $("bibliotek-modal").classList.add("skjult");
    await hent();
    settStatus("✔ «" + b.navn + "» er hentet", "ok");
  } catch (e) { settBibStatus(e.message, "feil"); }
}

async function oppdaterBrett(b) {
  if (!confirm(`Lagre brettet du har nå over «${b.navn}»? Det gamle innholdet i «${b.navn}» blir borte.`)) return;
  try {
    if (!(await lagreForst())) return settBibStatus("Kunne ikke lagre endringene først.", "feil");
    await bibKall(bibSti(b), { method: "PUT", body: JSON.stringify({ navn: b.navn, erstatt: true }) });
    settBibStatus("✔ «" + b.navn + "» er oppdatert", "ok");
    tegnBibliotek();
  } catch (e) { settBibStatus(e.message, "feil"); }
}

async function nyttNavn(b) {
  const navn = (prompt("Nytt navn på brettet:", b.navn) || "").trim();
  if (!navn || navn === b.navn) return;
  try {
    await bibKall(bibSti(b), { method: "PUT", body: JSON.stringify({ navn }) });
    tegnBibliotek();
  } catch (e) { settBibStatus(e.message, "feil"); }
}

async function slettBrett(b) {
  if (!confirm(`Slette «${b.navn}» fra biblioteket? Du kan ikke angre.`)) return;
  try {
    await bibKall(bibSti(b), { method: "DELETE" });
    tegnBibliotek();
  } catch (e) { settBibStatus(e.message, "feil"); }
}

// ---------- Tekstoversikt ----------
const RETTELSESINSTRUKS = `Kan du sjekke om disse spørsmålene er riktig
Kontroller fasitene mot pålitelige kilder. Gi bare rettelser for fasiter som er klart feil. Ikke gjett eller endre spørsmålene. Musikk- og bildespørsmål som ikke kan sjekkes uten klippet eller bildet, skal utelates.
Svar kun med én JSON-blokk i dette formatet: {"rettelser":[{"id":"1-1","sporsmal":"kopier spørsmålsteksten ordrett","gammeltSvar":"kopier den gamle fasiten ordrett","nyttSvar":"rettet fasit"}]}. Bruk ID-en fra ruten. Hvis ingen fasiter må rettes, svar {"rettelser":[]}.`;

function brettSomTekst(kategorier) {
  const felt = (verdi, reserve) => String(verdi ?? "").trim() || reserve;
  return kategorier.map((kat, i) => {
    const overskrift = `Kategori ${i + 1}: ${felt(kat.navn, "Uten navn")}`;
    const ruter = kat.sporsmal.map((sp, j) => [
      `ID: ${i + 1}-${j + 1} (${felt(sp?.poeng, "?")} poeng; ${kat.type === "lyd" ? "musikk" : kat.type === "bit" ? "bilde" : "tekst"})`,
      `Spørsmål: ${felt(sp?.tekst, "[mangler]")}`,
      `Svar: ${felt(sp?.svar, "[mangler]")}`
    ].join("\n"));
    return [overskrift, ...ruter].join("\n\n");
  }).join("\n\n---\n\n");
}

let valgbareRettelser = [];

function lesRettelser(tekst, kategorier) {
  const json = tekst.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1] ?? tekst;
  let rettelser;
  try { rettelser = JSON.parse(json)?.rettelser; } catch {}
  if (!Array.isArray(rettelser)) {
    throw new Error("Kunne ikke lese rettelsene. Kopier bare JSON-blokken fra ChatGPT og prøv igjen.");
  }
  const antallPerId = new Map();
  for (const rad of rettelser) {
    if (typeof rad?.id === "string") antallPerId.set(rad.id, (antallPerId.get(rad.id) || 0) + 1);
  }
  const forslag = [];
  const normaliser = (s) => typeof s === "string" ? s.trim().replace(/\r\n/g, "\n") : "";
  for (const rad of rettelser) {
    if (typeof rad?.id !== "string" || antallPerId.get(rad.id) !== 1) continue;
    const id = rad.id.match(/^([1-9]\d{0,5})-([1-9]\d{0,5})$/);
    if (!id) continue;
    const kat = kategorier[Number(id[1]) - 1];
    const sp = kat?.sporsmal[Number(id[2]) - 1];
    const sporsmal = normaliser(rad.sporsmal), gammeltSvar = normaliser(rad.gammeltSvar), nyttSvar = normaliser(rad.nyttSvar);
    if (!sp || !sporsmal || !gammeltSvar || !nyttSvar || nyttSvar.length > 1000 || nyttSvar === gammeltSvar ||
      normaliser(sp.tekst) !== sporsmal || normaliser(sp.svar) !== gammeltSvar) continue;
    forslag.push({ id: rad.id, kat, sp, sporsmal: sp.tekst, gammeltSvar: sp.svar, nyttSvar });
  }
  return { forslag, hoppetOver: rettelser.length - forslag.length };
}

function nullstillRettelsesvisning() {
  valgbareRettelser = [];
  $("rettelser-liste").replaceChildren();
  $("rettelser-status").textContent = "";
  $("rettelser-bruk").classList.add("skjult");
}

function visRettelser() {
  nullstillRettelsesvisning();
  const status = $("rettelser-status");
  try {
    const { forslag, hoppetOver } = lesRettelser($("rettelser-tekst").value, data.kategorier);
    for (const rad of forslag) {
      const label = document.createElement("label");
      const valg = document.createElement("input");
      valg.type = "checkbox";
      label.append(valg, ` ${rad.kat.navn} (${rad.id}): ${rad.sporsmal} — ${rad.gammeltSvar} → ${rad.nyttSvar}`);
      $("rettelser-liste").append(label);
      valgbareRettelser.push({ ...rad, valg });
    }
    status.textContent = forslag.length ? `${forslag.length} forslag. Velg fasitene du vil endre.` : "Ingen rettelser å bruke.";
    if (hoppetOver) status.textContent += ` ${hoppetOver} rader ble hoppet over fordi de var ugyldige, dupliserte eller ikke samsvarte med brettet.`;
    $("rettelser-bruk").classList.toggle("skjult", !forslag.length);
  } catch (e) {
    status.textContent = e.message;
  }
}

function brukRettelser() {
  let oppdatert = 0, hoppetOver = 0;
  for (const rad of valgbareRettelser) {
    if (!rad.valg.checked || rad.valg.disabled) continue;
    const [k, s] = rad.id.split("-").map(Number);
    if (data.kategorier[k - 1] !== rad.kat || rad.kat.sporsmal[s - 1] !== rad.sp ||
      rad.sp.tekst !== rad.sporsmal || rad.sp.svar !== rad.gammeltSvar) {
      hoppetOver++;
    } else {
      rad.sp.svar = rad.nyttSvar;
      delete rad.sp.kilde;
      oppdatert++;
    }
    rad.valg.disabled = true;
  }
  if (oppdatert) {
    markerUlagret();
    tegn();
    $("oversikt-tekst").value = `${RETTELSESINSTRUKS}\n\n${brettSomTekst(data.kategorier)}`;
  }
  $("rettelser-status").textContent = oppdatert ? `${oppdatert} oppdatert. Lukk oversikten og velg Lagre endringer.`
    : hoppetOver ? "Ingen fasiter oppdatert." : "Velg minst én rettelse.";
  if (hoppetOver) $("rettelser-status").textContent += ` ${hoppetOver} rader ble hoppet over fordi brettet er endret.`;
}

function visTekstoversikt() {
  const tekst = brettSomTekst(data.kategorier);
  $("oversikt-tekst").value = tekst ? `${RETTELSESINSTRUKS}\n\n${tekst}` : "";
  $("rettelser-tekst").value = "";
  nullstillRettelsesvisning();
  $("oversikt-kopier").disabled = !tekst;
  $("oversikt-status").textContent = tekst ? "" : "Brettet har ingen kategorier ennå.";
  $("tekstoversikt").showModal();
}

async function kopierTekstoversikt() {
  const felt = $("oversikt-tekst");
  const status = $("oversikt-status");
  try {
    await navigator.clipboard.writeText(felt.value);
    status.textContent = "Kopiert. Du kan nå lime teksten inn i en KI-agent.";
  } catch {
    felt.focus();
    felt.select();
    status.textContent = "Teksten er markert. Bruk Ctrl+C eller Cmd+C, eller velg Kopier.";
  }
}

// ---------- Hendelser ----------
$("vis-tekstoversikt").onclick = visTekstoversikt;
$("oversikt-kopier").onclick = kopierTekstoversikt;
$("rettelser-vis").onclick = visRettelser;
$("rettelser-bruk").onclick = brukRettelser;
$("rettelser-tekst").oninput = nullstillRettelsesvisning;
$("vis-bibliotek").onclick = visBibliotek;
$("bib-lagre").onclick = lagreIBibliotek;
$("bib-navn").onkeydown = (e) => { if (e.key === "Enter") lagreIBibliotek(); };
$("bib-lukk").onclick = () => $("bibliotek-modal").classList.add("skjult");
$("nytt-brett").onclick = aapneNyttBrett;
$("nb-flere").onclick = () => feltRad().focus();
$("nb-ki").onclick = lagBrettMedKi;
$("nb-tomt").onclick = lagTomtBrett;
$("nb-avbryt").onclick = () => $("brett-modal").classList.add("skjult");
$("k-ki").onclick = kiForKategori;
$("forny-brett").onclick = fornyBrett;
$("nb-niva").onchange = $("k-niva").onchange = (e) => {
  localStorage.setItem("jj-niva", e.target.value);
  $("nb-niva").value = $("k-niva").value = e.target.value;
};
$("vis-brukere").onclick = visBrukere;
$("hent-standard").onclick = hentStandard;
$("til-mine").onclick = $("til-mal").onclick = (e) => {
  if (e.currentTarget.hasAttribute("aria-current")) e.preventDefault();
  else if (ulagret && !confirm("Du har endringer som ikke er lagret. Fortsette likevel?")) e.preventDefault();
};
$("rediger-logg-ut").onclick = async () => {
  if (ulagret && !confirm("Du har endringer som ikke er lagret. Logge ut likevel?")) return;
  const knapp = $("rediger-logg-ut");
  knapp.disabled = true;
  try {
    const svar = await fetch("/api/logg-ut", { method: "POST" });
    if (!svar.ok) throw new Error();
    ulagret = false;
    try { localStorage.removeItem("jule-jeopardy-v1"); } catch {}
    location.replace("/");
  } catch {
    settStatus("Kunne ikke logge ut. Prøv igjen.", "feil");
    knapp.disabled = false;
  }
};
$("brukere-lukk").onclick = () => $("brukere-modal").classList.add("skjult");
$("lagre").onclick = lagre;
$("ny-kategori").onclick = leggTilKategori;
$("k-ferdig").onclick = () => lukkKategori(true);
$("k-avbryt").onclick = () => lukkKategori(false);
$("k-venstre").onclick = () => flyttKategori(-1);
$("k-hoyre").onclick = () => flyttKategori(1);
$("k-slett").onclick = slettKategori;
$("s-tekst").oninput = $("s-svar").oninput = visKilde;
$("s-ki").onclick = kiForSporsmal;
$("s-ferdig").onclick = () => lukkSporsmal(true);
$("s-avbryt").onclick = () => lukkSporsmal(false);
$("s-spotify").onchange = () => {
  const id = $("s-spotify").value.trim() ? spotifyId($("s-spotify").value) : "";
  $("s-spotify").classList.toggle("feil", id === null);
  if (id !== null) { aktivSp.kladd.spotify = id; visMedia(); }
};
$("s-lydfil").onchange = (e) => velgFil(e.target.files[0], "lyd");
$("s-bildefil").onchange = (e) => velgFil(e.target.files[0], "bit");
$("s-sok-bilder").onclick = sokEtterBilder;
for (const felt of ["zoom", "x", "y"]) {
  $("s-bilde-" + felt).oninput = (e) => endreBildeutsnitt({ ...aktivSp.kladd.bildeutsnitt, [felt]: Number(e.target.value) });
}
$("s-nullstill-bilde").onclick = () => endreBildeutsnitt(null);
$("s-bildeord").onkeydown = (e) => {
  if (e.key === "Enter") { e.preventDefault(); sokEtterBilder(); }
};
$("s-fjern-media").onclick = () => {
  if (!aktivSp || aktivSp.genererer || aktivSp.lasterOpp) return;
  delete aktivSp.kladd.fil;
  delete aktivSp.kladd.bildekreditt;
  delete aktivSp.kladd.bildeutsnitt;
  aktivSp.kladd.spotify = "";
  $("s-spotify").value = "";
  visMedia();
};

// Dra og slipp en fil inn i spørsmålsvinduet
const spModal = $("sp-modal");
spModal.addEventListener("dragover", (e) => { e.preventDefault(); spModal.classList.add("dra"); });
spModal.addEventListener("dragleave", () => spModal.classList.remove("dra"));
spModal.addEventListener("drop", (e) => {
  e.preventDefault();
  spModal.classList.remove("dra");
  const type = data.kategorier[aktivSp.k].type;
  if (type !== "tekst") velgFil(e.dataTransfer.files[0], type);
});

document.addEventListener("keydown", (e) => {
  if ($("tekstoversikt").open) return;
  if (fornyer) {
    if (e.key === "Escape" || (e.key === "s" && (e.ctrlKey || e.metaKey))) e.preventDefault();
    return;
  }
  if (e.key === "Escape") {
    if (!$("sp-modal").classList.contains("skjult")) lukkSporsmal(false);
    if (!$("kat-modal").classList.contains("skjult")) lukkKategori(false);
    $("brukere-modal").classList.add("skjult");
    $("brett-modal").classList.add("skjult");
    $("bibliotek-modal").classList.add("skjult");
  }
  if (e.key === "s" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); lagre(); }
});
$("til-spillet").onclick = (e) => {
  if (ulagret && !confirm("Du har endringer som ikke er lagret. Gå til spillet likevel?")) e.preventDefault();
};
window.addEventListener("beforeunload", (e) => { if (ulagret || fornyer) { e.preventDefault(); e.returnValue = ""; } });

if (location.protocol === "file:") {
  $("fil-advarsel").classList.remove("skjult");
  $("lagre").disabled = true;
}
hent();

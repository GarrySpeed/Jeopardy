// Jeopardy – tavle for publikum. Viser brettet og poengene, og oppdateres med en gang.
const $ = (id) => document.getElementById(id);
let forrige = null;      // forrige tilstand, for å se hva som endret seg
let bildeNokkel = "";    // hvilket bilde som vises nå
// Tavlen hører til brukeren i adressen: /t/<brukernavn>
const BRUKER = decodeURIComponent(location.pathname.split("/")[2] || "").toLowerCase();

function esc(t) {
  return String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function lagSno() {
  for (let i = 0; i < 40; i++) {
    const f = document.createElement("div");
    f.className = "fnugg";
    f.textContent = Math.random() > 0.5 ? "❄" : "•";
    f.style.left = Math.random() * 100 + "vw";
    f.style.fontSize = 8 + Math.random() * 16 + "px";
    f.style.animationDuration = 6 + Math.random() * 10 + "s";
    f.style.animationDelay = -Math.random() * 15 + "s";
    $("sno").appendChild(f);
  }
}

// ---------- Brett ----------
function tegnBrett(t) {
  const brett = $("brett");
  brett.innerHTML = "";
  brett.style.gridTemplateColumns = `repeat(${t.kategorier.length}, 1fr)`;
  t.kategorier.forEach((kat) => {
    const d = document.createElement("div");
    d.className = "kat-topp";
    d.innerHTML = `${esc(kat.navn)}${kat.undertittel ? `<small>${esc(kat.undertittel)}</small>` : ""}`;
    brett.appendChild(d);
  });
  const rader = Math.max(0, ...t.kategorier.map((k) => k.poeng.length));
  for (let s = 0; s < rader; s++) {
    t.kategorier.forEach((kat, k) => {
      const r = document.createElement("div");
      const poeng = kat.poeng[s];
      const aktiv = t.aktiv && t.aktiv.k === k && t.aktiv.s === s;
      r.className = "rute tavle-rute" + (poeng === undefined || t.brukt.includes(`${k}-${s}`) ? " brukt" : "") + (aktiv ? " aktiv-rute" : "");
      if (poeng !== undefined) r.textContent = poeng;
      brett.appendChild(r);
    });
  }
}

// ---------- Poeng ----------
function tegnLag(t) {
  const liste = $("lagliste");
  liste.innerHTML = "";
  const maks = Math.max(...t.lag.map((l) => l.poeng));
  t.lag.forEach((lag, i) => {
    const leder = lag.poeng === maks && maks > 0;
    const endret = forrige && forrige.lag[i] && forrige.lag[i].poeng !== lag.poeng;
    const d = document.createElement("div");
    d.className = "lag" + (leder ? " leder" : "");
    d.innerHTML = `
      <div class="lag-navn"><span>${leder ? "👑 " : ""}${esc(lag.navn)}</span></div>
      <div class="lag-poeng ${lag.poeng < 0 ? "neg" : ""} ${endret ? "blink" : ""}">${lag.poeng}</div>`;
    liste.appendChild(d);
  });
}

// ---------- Åpent spørsmål ----------
function tegnSporsmal(a) {
  if (!a) {
    $("modal").classList.add("skjult");
    $("m-media").innerHTML = "";
    bildeNokkel = "";
    return;
  }
  $("modal").classList.remove("skjult");
  $("m-kategori").textContent = a.kategori + (a.undertittel ? " – " + a.undertittel : "");
  $("m-poeng").textContent = a.poeng + " poeng";
  $("m-tekst").textContent = a.tekst;
  $("m-svar").textContent = a.svar || "";
  if (a.svarVist && a.bildekreditt) {
    const kreditt = document.createElement("small");
    kreditt.className = "bildekreditt";
    kreditt.textContent = bildeOpphav(a.bildekreditt, a.bildeutsnitt);
    $("m-svar").append(kreditt);
  }
  $("m-svar").classList.toggle("skjult", !a.svarVist);

  const media = $("m-media");
  const nokkel = `${a.k}-${a.s}`;
  const bilde = a.type === "bit" && bildekilde(a.bilde);
  if (bilde) {
    if (bildeNokkel !== nokkel) {
      bildeNokkel = nokkel;
      media.innerHTML = `
        <div class="bit-ramme">
          <img id="bit-bilde" src="${esc(bilde)}" alt="" referrerpolicy="no-referrer">
          <div class="bit-rutenett" id="bit-rutenett"
            style="grid-template-columns:repeat(${a.kolonner},1fr);grid-template-rows:repeat(${a.rader},1fr)"></div>
        </div>`;
      visBildeutsnitt($("bit-bilde"), a.bildeutsnitt);
      const nett = $("bit-rutenett");
      for (let i = 0; i < a.kolonner * a.rader; i++) {
        const b = document.createElement("div");
        b.className = "bit";
        b.textContent = "🎄";
        nett.appendChild(b);
      }
    }
    document.querySelectorAll("#bit-rutenett .bit").forEach((b, i) => {
      b.classList.toggle("borte", a.svarVist || a.biter.includes(i));
    });
  } else if (a.type === "lyd") {
    if (bildeNokkel !== nokkel) {
      bildeNokkel = nokkel;
      media.innerHTML = `<div class="lyd-boks"><div class="spill-knapp spiller lytt">🎵</div><p>Lytt godt …</p></div>`;
    }
  } else {
    bildeNokkel = nokkel;
    media.innerHTML = "";
  }
}

function tegn(t) {
  $("spillnavn").textContent = BRUKER ? "– " + BRUKER : "";
  document.title = "Jeopardy – " + BRUKER;
  $("vente-tekst").textContent = t.finnes === false
    ? "Fant ikke noe spill med brukernavnet «" + BRUKER + "»."
    : "Venter på at " + BRUKER + " starter spillet …";
  const startet = t.startet && t.lag.length;
  $("venter").classList.toggle("skjult", !!startet);
  $("spill").classList.toggle("skjult", !startet);
  if (!startet) { tegnSporsmal(null); forrige = t; return; }
  tegnBrett(t);
  tegnLag(t);
  tegnSporsmal(t.aktiv);
  forrige = t;
}

// ---------- Sanntid ----------
function kobleTil() {
  if (!BRUKER) { tegn({ finnes: false, startet: false }); return; }
  const kilde = new EventSource("/api/hendelser?bruker=" + encodeURIComponent(BRUKER));
  kilde.onopen = () => { $("tilkobling").textContent = ""; };
  kilde.onmessage = (e) => { try { tegn(JSON.parse(e.data)); } catch {} };
  kilde.onerror = async () => {
    // Finnes ikke spillet, stopper vi forsøkene. Ellers prøver nettleseren igjen selv.
    try {
      const t = await (await fetch("/api/tavle?bruker=" + encodeURIComponent(BRUKER))).json();
      if (t.finnes === false) { kilde.close(); tegn(t); return; }
    } catch {}
    $("tilkobling").textContent = "⚠️ Kobler til på nytt …";
  };
}

lagSno();
kobleTil();

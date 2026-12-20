const felt = (id) => document.getElementById(id);
const brukernavn = felt("brukernavn"), passord = felt("passord"), gjenta = felt("gjenta");
const send = felt("send"), feil = felt("feil"), inn = felt("velg-inn"), ny = felt("velg-ny");
let opprett = false;

function visModus(opprettBruker) {
  opprett = opprettBruker;
  inn.setAttribute("aria-pressed", String(!opprett));
  ny.setAttribute("aria-pressed", String(opprett));
  felt("gjenta-felt").hidden = gjenta.disabled = !opprett;
  gjenta.required = opprett;
  gjenta.value = "";
  passord.autocomplete = opprett ? "new-password" : "current-password";
  passord.minLength = opprett ? 4 : 0;
  send.textContent = opprett ? "Opprett bruker" : "Logg inn";
  feil.hidden = true;
}

function visFeil(tekst) {
  feil.textContent = tekst;
  feil.hidden = false;
}

inn.onclick = () => visModus(false);
ny.onclick = () => visModus(true);
felt("konto").onsubmit = async (e) => {
  e.preventDefault();
  if (send.disabled) return;
  feil.hidden = true;
  if (opprett && passord.value !== gjenta.value) {
    visFeil("Passordene er ikke like.");
    gjenta.focus();
    return;
  }
  send.disabled = inn.disabled = ny.disabled = true;
  try {
    const svar = await fetch(opprett ? "/api/lag-konto" : "/api/logg-inn", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brukernavn: brukernavn.value, passord: passord.value })
    });
    if (!svar.ok) {
      const data = await svar.json().catch(() => ({}));
      return visFeil(data.feil || "Prøv igjen.");
    }
    location.replace("/rediger.html");
  } catch {
    visFeil("Får ikke kontakt med spillet. Prøv igjen.");
  } finally {
    send.disabled = inn.disabled = ny.disabled = false;
  }
};
visModus(new URLSearchParams(location.search).has("ny"));
send.disabled = false;

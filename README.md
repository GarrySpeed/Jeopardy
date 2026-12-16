# 🎄 Jule-Jeopardy

Et Jeopardy-spill med juletema. Spillet går i nettleseren.

## Start
Dobbeltklikk på `start.bat`. Spillet åpner i nettleseren på http://localhost:8080.
Lukk det svarte vinduet for å stoppe spillet.

Spotify virker bare når du starter med `start.bat`, og PC-en må være koblet til internett.

## Kategorier
1. Julefilm – lytt til musikken (Spotify)
2. Julefilm – bit for bit (egne tegninger)
3. Norske juletradisjoner
4. Internasjonale juletradisjoner
5. Julekalender – lytt til musikken (Spotify)

## Rediger spillet
Trykk **✏️ Rediger spillet** på startsiden (eller gå til http://localhost:8080/rediger.html).
Siden ser ut som spillbrettet:
- Klikk på en kategori for å endre navn, undertittel og type (tekst, musikk eller bilde bit for bit).
  Her kan du også flytte eller slette kategorien.
- Klikk på en rute for å skrive poeng, spørsmål og svar.
  - Musikk: lim inn en Spotify-lenke (Del → Kopier lenke til sang), eller velg en lydfil.
    «Start ved» er antall sekunder ut i låten.
  - Bilde: velg et bilde, eller dra bildet inn i vinduet.
- Ruter med ⚠️ mangler spørsmål, svar, musikk eller bilde.
- **+ Kategori** legger til en ny kategori (maks 8).
- Trykk **💾 Lagre** (eller Ctrl+S). Innholdet lagres i filen `innhold.json`.
  Bilder og lydfiler du laster opp, legges i mappen `media/opplastet`.
  Den forrige versjonen ligger i `innhold.json.bak`.

## Spotify
- Logg inn på Spotify i den samme nettleseren. Da spilles hele låten.
  Er du ikke logget inn, spiller Spotify bare 30 sekunder.
- Låtnavnet er skjult til du trykker **Vis svar**.
- Hør gjennom låtene før spillet. Noen av lenkene er kanskje ikke den versjonen du vil ha.

## Slik spiller dere
- Skriv inn navn på lagene og trykk **Start spillet**.
- Klikk på en rute for å åpne spørsmålet.
- Musikk: trykk på den store ▶-knappen.
- Bit for bit: trykk **Vis en bit** (eller mellomromstasten), eller **Automatisk**.
- Trykk **Vis svar**. Gi poeng med ✔ (riktig) eller ✘ (feil) for hvert lag.
- Trykk **Lukk og marker som brukt**.
- Resultatene står til høyre. Juster poeng med −100 / +100 ved behov.
- Spillet lagres automatisk. Bruk **Fortsett forrige spill** hvis du lukker nettleseren.

## Spilleder og tavle for publikum
- **Spilleder** styrer spillet på startsiden (`/`). Med passord må du logge inn først.
- **Publikum** åpner tavlen (`/tavle.html`). Tavlen viser brettet, poengene og spørsmålet som er åpent.
  Den oppdateres med en gang spillederen gjør noe. Svaret vises først når spillederen trykker **Vis svar**.
  I «bit for bit» ser publikum de samme bitene som spillederen.
- Musikken spilles bare hos spillederen. Publikum ser «Lytt godt …».
- Knappen **📺 Tavle** i spillet åpner tavlen i en ny fane.

## Legg spillet ut på Railway
1. Installer Railway-programmet: `npm install -g @railway/cli`
2. Logg inn: `railway login`
3. Gå til spillmappen og lag et prosjekt: `railway init`
4. Last opp spillet: `railway up`
5. I Railway (nettsiden), på tjenesten:
   - **Variables:** legg til `PASSORD` (passordet til spilleder) og `DATA_DIR` = `/data`.
   - **Volume:** legg til en lagringsdisk med «Mount path» `/data`. Her lagres spørsmål, opplastede filer og poeng.
   - **Settings → Networking:** trykk **Generate Domain** for å få en nettadresse.
6. Del adressen med publikum. Den viser tavlen. Spilleder trykker **🔑 Spilleder** og logger inn.

Når du har endret noe i koden, kjører du `railway up` igjen.
Innholdet du har lagret på Railway (på lagringsdisken), blir ikke overskrevet.

### Miljøvariabler
| Navn | Betydning |
|---|---|
| `PASSORD` | Passord for spilleder og redigering. Uten passord kan ingen styre spillet på Railway. |
| `DATA_DIR` | Mappen for lagrede data. Sett den til stien til lagringsdisken (`/data`). |
| `PORT` | Settes av Railway. Lokalt brukes 8080. |

# 🎄 Jeopardy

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

## Brukere, spill og tavler
- **Startsiden** (`/`) har knappene **Logg inn** og **Lag konto**, og et felt der publikum skriver brukernavnet til spillederen.
- **Alle kan lage konto.** Brukernavnet har 2–20 tegn (a–z, tall og bindestrek), og passordet har minst 4 tegn.
- **Hver bruker har sitt eget spill** med egne lag og poeng. Flere spill kan pågå samtidig.
- **Hver bruker har sin egen tavle** for publikum: `/t/<brukernavn>`. Adressen vises på startsiden til spillet, med en knapp for å kopiere den.
  Tavlen oppdateres med en gang. Svaret vises først når spillederen trykker **Vis svar**.
  I «bit for bit» ser publikum de samme bitene som spillederen. Musikken spilles bare hos spillederen.
- **Hver bruker har egne spørsmål.** En ny bruker får en kopi av standardspørsmålene og kan endre dem på **✏️ Rediger**.
  Endringene påvirker ikke andre brukere. Knappen **↺ Hent standardspørsmålene** erstatter brukerens spørsmål med standardspørsmålene.
- **Opplastede bilder og lydfiler** lagres per bruker. Hver bruker har plass til 100 MB (`KVOTE_MB`).
- **Administratoren** bruker samme innlogging som alle andre, med brukernavnet `admin` og passordet fra `PASSORD`. Sett `ADMIN_BRUKERNAVN` til et ledig brukernavn hvis `admin` allerede er registrert som vanlig bruker.
  Administratoren endrer **standardspørsmålene** som nye brukere starter med. Brukere som allerede har en konto, beholder sine egne spørsmål.
  **👥 Brukere** viser alle kontoene. Der kan administratoren åpne tavlene og slette kontoer.
- Uten `PASSORD` kan vanlige brukere fremdeles redigere sine egne spørsmål, men ingen har administratorrettigheter.

## Legg spillet ut på Railway
1. Installer Railway-programmet: `npm install -g @railway/cli`
2. Logg inn: `railway login`
3. Gå til spillmappen og lag et prosjekt: `railway init`
4. Last opp spillet: `railway up`
5. I Railway (nettsiden), på tjenesten:
   - **Variables:** legg til `PASSORD` (passordet til spilleder) og `DATA_DIR` = `/data`.
   - **Volume:** legg til en lagringsdisk med «Mount path» `/data`. Her lagres spørsmål, opplastede filer, kontoer og spill.
   - **Settings → Networking:** trykk **Generate Domain** for å få en nettadresse.
6. Åpne adressen og lag en konto. Publikum åpner `/t/<brukernavnet ditt>`.

Når du har endret noe i koden, kjører du `railway up` igjen.
Innholdet du har lagret på Railway (på lagringsdisken), blir ikke overskrevet.

### Miljøvariabler
| Navn | Betydning |
|---|---|
| `PASSORD` | Administratorpassordet for å endre standardspørsmålene og se brukerne. |
| `MAKS_BRUKERE` | Største antall kontoer (standard 200). |
| `KVOTE_MB` | Plass til opplastede filer per bruker, i MB (standard 100). |
| `MAKS_BRETT` | Valgfri. Hvor mange brett hver bruker kan ha i biblioteket (standard 50). |
| `OPENAI_API_KEY` | Nøkkel fra platform.openai.com. Slår på «✨ Lag spørsmål» for administratoren. (`GEMINI_API_KEY` eller `ANTHROPIC_API_KEY` virker også.) |
| `KI_MODELL` | Valgfri. Modellen som lager spørsmålene (standard `gpt-4.1-mini`). |
| `KI_PER_DOGN` | Valgfri. Hvor mange ganger per døgn administratoren kan lage spørsmål (standard 50). |
| `DATA_DIR` | Mappen for lagrede data. Sett den til stien til lagringsdisken (`/data`). |
| `PORT` | Settes av Railway. Lokalt brukes 8080. |

## Nytt brett og spørsmål laget av KI

- **🆕 Nytt brett** på redigeringssiden lager et nytt brett. Du skriver inn 1 til 8 kategorier og velger type: 📝 Tekst, 🎵 Musikk eller 🧩 Bilde.
- **Lag tomt brett** gir et tomt brett, og du skriver spørsmålene selv. Alle brukere kan gjøre dette.
- **✨ Lag spørsmål** lager fem spørsmål med svar til hver kategori, fra lett (100) til vanskelig (500). Foreløpig kan bare administratoren bruke dette, og bare når `OPENAI_API_KEY` er satt.
- **Musikk:** KI-en velger sangene. Serveren henter et lydklipp på 30 sekunder av hver sang fra Apples gratis musikksøk (iTunes) og lagrer det. Sanger som ikke finnes, blir byttet ut. Ruter uten lydklipp får ⚠️.
- **Bilder:** Åpne et bildespørsmål og velg **Søk etter bilde på nettet**. Skriv søkeord, velg **Søk etter bilde**, og trykk **Bruk dette bildet** på et treff fra Wikimedia Commons. Bildet vises fra Wikimedia Commons med bildekreditt og bruker ikke opplastingskvoten. Du kan zoome og dra bildet, eller bruke skyveknappene. Samme utsnitt vises i spillet og på publikumstavla. Velg **Ferdig** og deretter **Lagre endringer**. KI lager spørsmål og fasit uten bilder. Du kan fortsatt laste opp en egen bildefil.
- Under hver kategori i **Nytt brett** kan du legge inn en valgfri **Beskrivelse til KI**, for eksempel «Bare norske filmer fra 1990-tallet». Beskrivelsen lagres med kategorien og brukes også når du lager nye spørsmål senere.
- Administratoren kan lage nye spørsmål til en hel kategori eller velge **Generer nytt spørsmål** i én rute. Bruk det valgfrie feltet **Instruksjon til KI** for å styre det nye spørsmålet. Instruksjonen gjelder bare denne ruten og lagres ikke i brettet. Den nye ruten beholder poengverdien og blir først tatt i bruk i brettet når du velger **Ferdig**. Hvis det ikke finnes et nytt lydklipp, beholdes det gamle musikkspørsmålet. Når du fornyer en rute som har et bilde, må du velge eller laste opp et nytt bilde før du kan trykke **Ferdig**. Velg **Lagre endringer** for å lagre brettet.
- **Forny alle spørsmål** i venstremenyen lager nye spørsmål i de eksisterende kategoriene. Klikk på en kategori og velg **Forny alle spørsmål i kategorien** for bare å endre den. Begge bruker det valgte vanskelighetsnivået og beholder poengverdiene. Velg **Lagre endringer** for å ta i bruk de nye spørsmålene.
- **Vanskelighetsgrad:** Velg Lett, Middels, Vanskelig eller Ekspert. Valget blir husket til neste gang.
- Nye KI-genererte tekstspørsmål lages uten kildeoppslag eller automatisk faktasjekk. Se over fasiten før du tar spørsmålene i bruk. Eventuelle kildelenker på tidligere lagrede spørsmål kan fortsatt åpnes i spørsmålsredigeringen.

## Sjekk fasiten i ChatGPT

1. I redigeringsmenyen velger du **Spørsmål og svar som tekst → Kopier alt**. Lim teksten inn i ChatGPT.
2. Kopier JSON-svaret fra ChatGPT og lim det inn i feltet **Lim inn rettelsene fra ChatGPT**. Velg **Vis foreslåtte rettelser**.
3. Kryss av fasitene du vil endre, og velg **Bruk valgte rettelser**. Lukk oversikten og velg **Lagre endringer**.

Jeopardy sender ingenting automatisk til ChatGPT. Bare valgte fasiter endres. For musikk- og bildespørsmål må du selv sjekke at fasiten passer til klippet eller bildet.

## Bibliotek

- **📚 Bibliotek** på redigeringssiden lagrer brettet du har nå, med et navn. Senere kan du hente det fram igjen.
- Når du henter et brett, erstatter det brettet du har nå. Lagre det i biblioteket først hvis du vil beholde det.
- **💾 Oppdater** lagrer brettet du har nå over et brett i biblioteket. **✏️ Nytt navn** og **🗑** endrer navnet og sletter.
- Alle innloggede brukere kan se og hente brett fra fellesbiblioteket. Brukernavnet til den som lagret brettet, står etter brettnavnet. Eldre standardbrett uten registrert brukernavn vises med «Administrator».
- Å hente et brett kopierer spørsmålene til den aktive redigeringen. Endringer påvirker ikke originalen. Bare eieren kan oppdatere, gi nytt navn til eller slette originalen. Administratoren kan også lagre og administrere standardbrett i standardvisningen.
- Når en konto blir slettet, forsvinner brettene den eier fra fellesbiblioteket. Kopier av spørsmålene som andre har hentet, blir værende, men medier fra den slettede kontoen kan forsvinne.

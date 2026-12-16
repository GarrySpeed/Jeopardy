// Spørsmål og svar for Jule-Jeopardy.
// type: "lyd"  -> spiller av Spotify-låten (spotify = låt-ID), ellers lydfilen i "media"
// type: "bit"  -> viser bildet bit for bit
// type: "tekst"-> vanlig spørsmål
// Bytt gjerne ut tekst, svar og filnavn her.

var KATEGORIER = [
  {
    navn: "Julefilm 🎵",
    undertittel: "Lytt til musikken",
    type: "lyd",
    sporsmal: [
      { poeng: 100, tekst: "Hvilken julefilm hører denne musikken til?", fil: "media/film-lyd-100.mp3", spotify: "1FlxqJmoZWS2q1uRlyZVur", svar: "Alene hjemme (Home Alone)" },
      { poeng: 200, tekst: "Hvilken julefilm hører denne musikken til?", fil: "media/film-lyd-200.mp3", spotify: "2bWizjWMdoTFUmMdaZsZsi", svar: "Love Actually" },
      { poeng: 300, tekst: "Hvilken julefilm hører denne musikken til?", fil: "media/film-lyd-300.mp3", spotify: "1Gi37i20j7uydKwNnNcbkz", svar: "Polarekspressen (The Polar Express)" },
      { poeng: 400, tekst: "Hvilken julefilm hører denne musikken til?", fil: "media/film-lyd-400.mp3", spotify: "3fytQQcjEOWXlvI9BDXVcK", svar: "The Nightmare Before Christmas" },
      { poeng: 500, tekst: "Hvilken julefilm hører denne musikken til?", fil: "media/film-lyd-500.mp3", spotify: "7BICrbcGYePY7CIrMDZcbC", svar: "Tre nøtter til Askepott" }
    ]
  },
  {
    navn: "Julefilm 🧩",
    undertittel: "Bit for bit",
    type: "bit",
    sporsmal: [
      { poeng: 100, tekst: "Hvilken julefilm er dette?", fil: "media/film-bilde-100.svg", svar: "Grinchen" },
      { poeng: 200, tekst: "Hvilken julefilm er dette?", fil: "media/film-bilde-200.svg", svar: "Elf" },
      { poeng: 300, tekst: "Hvilken julefilm er dette?", fil: "media/film-bilde-300.svg", svar: "Alene hjemme (Home Alone)" },
      { poeng: 400, tekst: "Hvilken julefilm er dette?", fil: "media/film-bilde-400.svg", svar: "Die Hard" },
      { poeng: 500, tekst: "Hvilken julefilm er dette?", fil: "media/film-bilde-500.svg", svar: "Reisen til julestjernen" }
    ]
  },
  {
    navn: "Norske juletradisjoner",
    undertittel: "",
    type: "tekst",
    sporsmal: [
      { poeng: 100, tekst: "Mange setter ut en bolle med denne til nissen på julaften.", svar: "Risgrøt (julegrøt)" },
      { poeng: 200, tekst: "Den som finner denne i grøten, vinner ofte en marsipangris.", svar: "Mandelen" },
      { poeng: 300, tekst: "Tradisjonen sier at man skal ha dette antallet kakesorter til jul.", svar: "Syv (sju slag)" },
      { poeng: 400, tekst: "Denne julemiddagen av saltet og tørket lammeribbe er særlig vanlig på Vestlandet.", svar: "Pinnekjøtt" },
      { poeng: 500, tekst: "Tradisjonen der man kler seg ut og går fra dør til dør i romjulen.", svar: "Å gå julebukk" }
    ]
  },
  {
    navn: "Internasjonale juletradisjoner",
    undertittel: "",
    type: "tekst",
    sporsmal: [
      { poeng: 100, tekst: "I dette landet er det blitt tradisjon å spise KFC på julaften.", svar: "Japan" },
      { poeng: 200, tekst: "Denne snille heksen kommer med gaver til barn i Italia natt til 6. januar.", svar: "La Befana" },
      { poeng: 300, tekst: "I Mexico går man i prosesjon i ni netter før jul. Hva heter tradisjonen?", svar: "Las Posadas" },
      { poeng: 400, tekst: "På Island kommer 13 slike skøyere med gaver i dagene før jul.", svar: "Julesveinene (Jólasveinar)" },
      { poeng: 500, tekst: "I Catalonia har mange en figur i julekrybben som gjør fra seg. Hva heter figuren?", svar: "Caganer" }
    ]
  },
  {
    navn: "Julekalender 🎵",
    undertittel: "Lytt til musikken",
    type: "lyd",
    sporsmal: [
      { poeng: 100, tekst: "Hvilken julekalender hører denne musikken til?", fil: "media/kalender-lyd-100.mp3", spotify: "2Hjryt7bUZlpMJ5jYlTcw6", svar: "Jul i Blåfjell" },
      { poeng: 200, tekst: "Hvilken julekalender hører denne musikken til?", fil: "media/kalender-lyd-200.mp3", spotify: "16UZEYxHr3k0aowVmJlFyl", svar: "Jul på Månetoppen" },
      { poeng: 300, tekst: "Hvilken julekalender hører denne musikken til?", fil: "media/kalender-lyd-300.mp3", spotify: "5JSZuKJHv7rKNk2PR59w8o", svar: "Snøfall" },
      { poeng: 400, tekst: "Hvilken julekalender hører denne musikken til?", fil: "media/kalender-lyd-400.mp3", spotify: "0dnbA39dWsYCOPdpt0w9Gg", svar: "Amalies jul" },
      { poeng: 500, tekst: "Hvilken julekalender hører denne musikken til?", fil: "media/kalender-lyd-500.mp3", spotify: "3bkUbXxiyupA2pKgbfldLP", svar: "Jul i Skomakergata" }
    ]
  }
];

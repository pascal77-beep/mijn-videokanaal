// Afwerking van Mijn Videokanaal. Laden na het bestaande script.

const zoekveld = document.createElement("input");
zoekveld.type = "search";
zoekveld.placeholder = "Zoek een video";
zoekveld.setAttribute("aria-label", "Zoek een video");
document.getElementById("videoList").before(zoekveld);

function filterLijst() {
  const term = zoekveld.value.trim().toLowerCase();
  document.querySelectorAll("#videoList .video-item").forEach(item => {
    item.hidden = !item.dataset.filename.toLowerCase().includes(term);
  });
}
zoekveld.addEventListener("input", filterLijst);

// Lijst op naam sorteren (deel 2 komt vóór deel 10)
const laadOrigineel = laadVideos;
laadVideos = async function () {
  await laadOrigineel();
  const lijst = document.getElementById("videoList");
  Array.from(lijst.querySelectorAll(".video-item"))
    .sort((a, b) => a.dataset.filename.localeCompare(
      b.dataset.filename, "nl", { numeric: true }))
    .forEach(item => lijst.appendChild(item));
  filterLijst();
};

// Fix: knoppen bleven uitgeschakeld na een upload
const uploadOrigineel = uploadBestand;
uploadBestand = async function (soort) {
  await uploadOrigineel(soort);
  if (uploadBezig || verwijderBezig) return;
  const resultaat = message.textContent;
  await laadVideos();
  melding(resultaat);
};

// Fix: de melding na verwijderen werd meteen overschreven
const verwijderOrigineel = verwijderBestand;
const meldingOrigineel = melding;
let verwijderResultaat = null;
melding = function (tekst) {
  if (tekst.startsWith("Verwijderen mislukt") ||
      tekst.includes("is verwijderd uit")) verwijderResultaat = tekst;
  meldingOrigineel(tekst);
};
verwijderBestand = async function (file, soort) {
  verwijderResultaat = null;
  await verwijderOrigineel(file, soort);
  if (verwijderResultaat) meldingOrigineel(verwijderResultaat);
};

// Afspelen: verder kijken, accenten in ondertitels, snel wisselen
const sleutel = naam => "positie:" + naam;
let keuze = 0;

speelVideo = async function (file) {
  const dezeKeuze = ++keuze;
  player.pause();
  verwijderOndertitels();
  huidigeVideoNaam = file.filename;

  document.querySelectorAll(".video-item").forEach(item => {
    item.classList.toggle("active", item.dataset.filename === file.filename);
  });
  document.getElementById("currentVideo").textContent =
    "Nu geselecteerd: " + file.filename;

  player.src = file.url;
  player.onloadedmetadata = () => {
    let positie = 0;
    try { positie = Number(localStorage.getItem(sleutel(file.filename))); } catch {}
    if (positie > 0 && positie < player.duration - 10) player.currentTime = positie;
  };
  player.load();
  player.scrollIntoView({ behavior: "smooth", block: "center" });
  melding("Video klaar om af te spelen.");

  const info = document.getElementById("subtitleInfo");
  const srtBestand = bestanden.find(item =>
    isOndertitel(item) && basisNaam(item.filename) === basisNaam(file.filename));
  if (!srtBestand) {
    info.textContent = "Geen bijpassend SRT-bestand gevonden.";
    return;
  }

  try {
    const response = await fetch(srtBestand.url);
    if (!response.ok) throw new Error();
    const bytes = await response.arrayBuffer();
    if (dezeKeuze !== keuze) return;

    let srt;
    try {
      srt = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      srt = new TextDecoder("windows-1252").decode(bytes);
    }
    const vtt = "WEBVTT\n\n" +
      srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
    subtitleObjectUrl = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));

    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = "Nederlands";
    track.srclang = "nl";
    track.src = subtitleObjectUrl;
    track.default = true;
    player.appendChild(track);
    track.track.mode = "showing";
    huidigeOndertitelNaam = srtBestand.filename;
    info.textContent = "Ondertitels gevonden: " + srtBestand.filename;
  } catch {
    if (dezeKeuze === keuze) info.textContent = "Ondertitels konden niet worden opgehaald.";
  }
};

player.addEventListener("timeupdate", () => {
  if (!huidigeVideoNaam || player.currentTime < 5) return;
  try { localStorage.setItem(sleutel(huidigeVideoNaam), player.currentTime); } catch {}
});
player.addEventListener("ended", () => {
  try { localStorage.removeItem(sleutel(huidigeVideoNaam)); } catch {}
});
player.addEventListener("error", () => {
  if (player.getAttribute("src")) {
    melding("Deze video kan niet worden afgespeeld. Vernieuw de lijst. " +
      "Lukt het dan nog niet, zet de video om naar MP4 (H.264).");
  }
});

// Waarschuwen als je de pagina sluit tijdens een upload
window.addEventListener("beforeunload", event => {
  if (uploadBezig) {
    event.preventDefault();
    event.returnValue = "";
  }
});

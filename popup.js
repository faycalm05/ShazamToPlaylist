const tracksEl = document.getElementById("tracks");
const apiKeyEl = document.getElementById("apiKey");
const statusEl = document.getElementById("status");
const countEl = document.getElementById("count");
const btnIdentify = document.getElementById("btnIdentify");

function setStatus(msg, isError = false) {
  statusEl.style.color = isError ? "#fc8181" : "#9ae6b4";
  statusEl.textContent = msg;
}

function updateCount() {
  const n = tracksEl.value.split(/\r?\n/).filter((l) => l.trim()).length;
  countEl.textContent = n;
}

function addTrack(line) {
  const existing = tracksEl.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (existing.some((l) => l.toLowerCase() === line.toLowerCase())) {
    setStatus(`Déjà dans la liste : ${line}`);
    return;
  }
  existing.unshift(line);
  const content = existing.join("\n");
  tracksEl.value = content;
  updateCount();
  chrome.storage.local.set({ trackList: content });
  setStatus(`Ajouté : ${line}`);
}

// Encode un AudioBuffer mono en fichier WAV 16-bit PCM léger
function encodeWavMono(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  function writeString(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: "audio/wav" });
}

// Convertit un Blob WebM en WAV mono 22050 Hz (env. 180 Ko pour 4s)
async function webmToWavBlob(webmBlob) {
  const arrayBuffer = await webmBlob.arrayBuffer();
  const audioCtx = new AudioContext();
  const decoded = await audioCtx.decodeAudioData(arrayBuffer);
  audioCtx.close();

  const targetRate = 22050;
  const duration = Math.min(decoded.duration, 4);
  const offlineCtx = new OfflineAudioContext(1, Math.floor(targetRate * duration), targetRate);
  const src = offlineCtx.createBufferSource();
  src.buffer = decoded;
  src.connect(offlineCtx.destination);
  src.start(0);

  const rendered = await offlineCtx.startRendering();
  return encodeWavMono(rendered.getChannelData(0), targetRate);
}

chrome.storage.local.get(["trackList", "rapidApiKey"], (res) => {
  if (res.trackList) tracksEl.value = res.trackList;
  if (res.rapidApiKey) apiKeyEl.value = res.rapidApiKey;
  updateCount();
});

tracksEl.addEventListener("input", () => {
  updateCount();
  chrome.storage.local.set({ trackList: tracksEl.value });
});

function extractRapidApiKey(raw) {
  const match = raw.match(/x-rapidapi-key['"\s:]+([a-z0-9]{40,60})/i);
  return match ? match[1] : raw.trim().replace(/^['"]|['"]$/g, "");
}

apiKeyEl.addEventListener("input", () => {
  const cleaned = extractRapidApiKey(apiKeyEl.value);
  if (cleaned !== apiKeyEl.value) {
    apiKeyEl.value = cleaned;
  }
  chrome.storage.local.set({ rapidApiKey: cleaned });
  if (cleaned.length >= 40) {
    setStatus("Clé RapidAPI enregistrée !");
  }
});

document.getElementById("btnClear").addEventListener("click", () => {
  tracksEl.value = "";
  updateCount();
  chrome.storage.local.set({ trackList: "" });
  setStatus("Liste vidée.");
});

// Capture 4s d'audio -> WAV -> Shazam Core (RapidAPI)
btnIdentify.addEventListener("click", () => {
  const apiKey = apiKeyEl.value.trim();
  if (!apiKey) {
    setStatus("Colle d'abord ta clé RapidAPI.", true);
    return;
  }

  btnIdentify.disabled = true;
  setStatus("Écoute en cours (4 secondes)...");

  chrome.tabCapture.capture({ audio: true, video: false }, (stream) => {
    if (chrome.runtime.lastError || !stream) {
      btnIdentify.disabled = false;
      setStatus("Impossible de capturer l'audio de cet onglet.", true);
      return;
    }

    // Garde le son audible pendant l'écoute
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(stream);
    source.connect(audioCtx.destination);

    const chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      audioCtx.close();
      setStatus("Conversion WAV & identification...");

      try {
        const webmBlob = new Blob(chunks, { type: "audio/webm" });
        const wavBlob = await webmToWavBlob(webmBlob);

        const formData = new FormData();
        formData.append("file", wavBlob, "sample.wav");

        const resp = await fetch("https://shazam-core.p.rapidapi.com/v1/tracks/recognize", {
          method: "POST",
          headers: {
            "x-rapidapi-key": apiKey,
            "x-rapidapi-host": "shazam-core.p.rapidapi.com"
          },
          body: formData
        });

        const json = await resp.json();

        if (!resp.ok) {
          setStatus(`Erreur API (${resp.status}) : ${json.message || "vérifie ta clé"}`, true);
          return;
        }

        const track = json.track || (json.tracks && json.tracks[0]);
        if (track && (track.title || track.subtitle)) {
          const artist = (track.subtitle || "").trim();
          const title = (track.title || "").trim();
          const line = artist ? `${artist} - ${title}` : title;
          addTrack(line);
        } else {
          setStatus("Morceau non reconnu. Réessaie sur le refrain.", true);
        }
      } catch (err) {
        setStatus("Erreur : " + err.message, true);
      } finally {
        btnIdentify.disabled = false;
      }
    };

    recorder.start();
    setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, 4000);
  });
});

// Envoi vers TuneMyMusic jusqu'à l'étape 4/4
document.getElementById("btnTransfer").addEventListener("click", async () => {
  const content = tracksEl.value.trim();
  if (!content) {
    setStatus("La liste est vide.", true);
    return;
  }
  await chrome.storage.local.set({ trackList: content, autoRun: true });
  chrome.tabs.create({ url: "https://www.tunemymusic.com/fr/transfer" });
});

// Guide dépliable pour la clé RapidAPI
const btnHelp = document.getElementById("btnHelp");
const helpBox = document.getElementById("helpBox");
if (btnHelp && helpBox) {
  btnHelp.addEventListener("click", () => {
    const isOpen = helpBox.style.display === "block";
    helpBox.style.display = isOpen ? "none" : "block";
    btnHelp.textContent = isOpen ? "Comment obtenir ma clé gratuite ?" : "Masquer l'aide";
  });
}


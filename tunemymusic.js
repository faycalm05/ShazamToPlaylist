function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForText(text, timeout = 20000, exact = false) {
  const start = Date.now();
  const target = text.toLowerCase();
  while (Date.now() - start < timeout) {
    const candidates = Array.from(document.querySelectorAll("button, a, [role='button'], span, div"))
      .filter((el) => {
        if (el.offsetParent === null) return false;
        const t = (el.innerText || "").trim().toLowerCase();
        return exact ? t === target : t.includes(target);
      });

    if (candidates.length > 0) {
      const btn = candidates.find((el) =>
        el.tagName === "BUTTON" || el.tagName === "A" || el.getAttribute("role") === "button"
      );
      if (btn) return btn;
      return candidates[candidates.length - 1];
    }
    await sleep(400);
  }
  throw new Error(`Élément introuvable : "${text}"`);
}

function smartClick(el) {
  const clickable = el.closest("button, a, [role='button']") || el;
  clickable.scrollIntoView({ block: "center" });
  clickable.focus?.();
  clickable.click();
}

async function runAutomation(content) {
  console.log("[ShazamToPlaylist] Démarrage TuneMyMusic...");
  await sleep(1500);

  // 1. Clic sur "Texte"
  let textarea = document.querySelector("textarea");
  if (!textarea || textarea.offsetParent === null) {
    const textCard = await waitForText("Texte", 15000, true);
    smartClick(textCard);
    await sleep(1200);
    textarea = document.querySelector("textarea");
  }

  // 2. Collage compatible React
  if (!textarea) throw new Error("Zone de texte introuvable.");
  textarea.focus();
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value").set;
  setter.call(textarea, content);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  textarea.dispatchEvent(new Event("change", { bubbles: true }));
  await sleep(800);

  // 3. Convertir -> Choisissez la destination (arrêt propre pour laisser le choix du service)
  const convertBtn = await waitForText("Convertir la liste de chansons", 15000);
  smartClick(convertBtn);
  await sleep(1000);

  const destBtn = await waitForText("Choisissez la destination", 30000);
  smartClick(destBtn);
  console.log("[ShazamToPlaylist] Prêt ! Choisis ta plateforme de destination (Spotify, Apple Music, Deezer, etc.).");
}

chrome.storage.local.get(["autoRun", "trackList"], async (res) => {
  if (!res.autoRun || !res.trackList) return;
  await chrome.storage.local.set({ autoRun: false });
  try {
    await runAutomation(res.trackList);
  } catch (err) {
    console.error("[ShazamToPlaylist] Erreur :", err);
  }
});

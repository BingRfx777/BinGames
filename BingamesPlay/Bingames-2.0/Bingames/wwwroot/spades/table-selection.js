/* Original BingSpades cosmetic table selection.
   A selection is local to this browser; network gameplay is never touched. */
(() => {
  "use strict";
  const STORAGE_KEY = "bingspades.tableSkin.v1";
  const skins = Object.freeze([
    { id: "royal-purple", name: "Royal Purple" },
    { id: "classic-green", name: "Classic Green" },
    { id: "black-gold", name: "Black & Gold" },
    { id: "vegas-red", name: "Vegas Red" }
  ]);
  const knownSkin = id => skins.find(skin => skin.id === id);
  const fallback = skins[0];
  let current = fallback;
  try { current = knownSkin(localStorage.getItem(STORAGE_KEY)) || fallback; }
  catch (_) { /* private browser mode or disabled storage */ }
  const root = document.documentElement;
  root.dataset.tableSkin = current.id;
  function init() {
    if (document.querySelector(".table-picker")) return;
    const header = document.querySelector(".shell > .topbar");
    if (!header) return;
    let actions = header.querySelector(".top-actions");
    if (!actions) {
      actions = document.createElement("div");
      actions.className = "top-actions";
      header.appendChild(actions);
    }

    const picker = document.createElement("details");
    picker.className = "table-picker";
    const summary = document.createElement("summary");
    summary.setAttribute("aria-label", "Choose table. Current: " + current.name);
    const chip = document.createElement("span");
    chip.className = "table-chip";
    chip.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "table-picker-label";
    label.textContent = "Table";
    const currentName = document.createElement("span");
    currentName.className = "table-current";
    currentName.textContent = current.name;
    const caret = document.createElement("span");
    caret.className = "table-caret";
    caret.setAttribute("aria-hidden", "true");
    caret.textContent = "▾";
    summary.append(chip, label, currentName, caret);
    const menu = document.createElement("div");
    menu.className = "table-picker-menu";
    const heading = document.createElement("h2");
    heading.textContent = "Choose your table";
    const list = document.createElement("div");
    list.className = "table-options";
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Table styles");
    const buttons = [];

    function select(id, persist = true) {
      current = knownSkin(id) || fallback;
      root.dataset.tableSkin = current.id;
      currentName.textContent = current.name;
      summary.setAttribute("aria-label", "Choose table. Current: " + current.name);
      buttons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.skinId === current.id)));
      if (persist) {
        try { localStorage.setItem(STORAGE_KEY, current.id); } catch (_) {}
      }
    }

    skins.forEach(skin => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "table-option";
      button.dataset.skinId = skin.id;
      button.setAttribute("aria-pressed", String(skin.id === current.id));
      const preview = document.createElement("span");
      preview.className = "table-preview";
      preview.setAttribute("aria-hidden", "true");
      const caption = document.createElement("span");
      caption.className = "table-option-label";
      const name = document.createElement("span");
      name.textContent = skin.name;
      const check = document.createElement("span");
      check.className = "table-option-check";
      check.textContent = "✓";
      check.setAttribute("aria-hidden", "true");
      caption.append(name, check);
      button.append(preview, caption);
      button.addEventListener("click", () => {
        select(skin.id);
        picker.open = false;
        summary.focus();
      });
      buttons.push(button);
      list.appendChild(button);
    });
    menu.append(heading, list);
    picker.append(summary, menu);
    actions.insertBefore(picker, actions.firstChild);

    document.addEventListener("pointerdown", event => {
      if (picker.open && !picker.contains(event.target)) picker.open = false;
    });
    picker.addEventListener("keydown", event => {
      if (event.key === "Escape" && picker.open) {
        event.stopPropagation();
        picker.open = false;
        summary.focus();
      }
    });
    window.addEventListener("storage", event => {
      if (event.key === STORAGE_KEY) select(event.newValue, false);
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else init();
})();

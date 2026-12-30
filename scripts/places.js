// Public map pins are opt-in. Never mirror GM notes, journal HTML or exploration.
import { MOD, coord, esc, expeditionScene, getState, hexCenter, island, isIsle, openDiaryPage } from "./isle.js";
import { openBook } from "./book.js";

const HUNT = "Охоты", CUSTOM = "Свои места";
const icons = new Map([[HUNT,"paw"],["Места","mountain"],["Данжи","dungeon"],["Логова боссов","skull"],["Квесты","scroll"],["Улики","magnifying-glass"]]);
const glyph = group => `<i class="fa-solid fa-${icons.get(group) ?? "location-dot"}" aria-hidden="true"></i>`;
let panel, layer, raf, coords = [], muted = false, pending = Promise.resolve();
function read(scene) {
  const pins = scene?.getFlag(MOD, "mapPins");
  return Array.isArray(pins) ? pins.filter(p => p?.at?.length === 2 && p.at.every(Number.isInteger) && typeof p.name === "string") : [];
}
function write(scene, change) {
  if (!game.user.isGM || !isIsle(scene)) return;
  // Serialize rapid clicks. Use the latest scene flags for every operation.
  pending = pending.then(async () => {
    const before = read(scene), next = change(before);
    if (JSON.stringify(before) !== JSON.stringify(next)) await scene.setFlag(MOD, "mapPins", next);
  }).catch(error => {
    console.error("lizard-isle | mapPins", error);
    ui.notifications.error("Не удалось сохранить метки острова.");
  });
  return pending;
}
export function removePlace(scene, key) {
  return write(scene, pins => pins.filter(p => p.key !== key));
}
function pin(item, name) {
  return { key: item.key, group: item.group, name: name.trim().slice(0,80), at: [...item.at] };
}
async function edit(scene, item, name) {
  if (!game.user.isGM || !item) return;
  const label = await foundry.applications.api.DialogV2.prompt({
    window: { title: `Метка для игроков · ${coord(await island(), ...item.at)}` },
    content: `<label>Подпись на карте<input type="text" name="label" maxlength="80" required value="${esc(name)}" placeholder="Например, Заброшенная переправа"></label><p>Игроки увидят название, значок и гекс. Содержимое дневника останется прежним.</p>`,
    ok: { label: "Показать на карте", callback: (_e, b) => b.form.elements.label.value.trim() }, rejectClose: false
  });
  if (label) await write(scene, pins => [...pins.filter(p => p.key !== item.key), pin(item,label)]);
}
export function addPlace(r,c) {
  if (game.user.isGM && isIsle()) return edit(canvas.scene, { key: "custom-" + foundry.utils.randomID(), at:[r,c], group:CUSTOM }, "");
}

class Places extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "isle-places", classes: ["isle-places"],
    window: { title: "Остров · Места на карте", resizable: true },
    position: { width: 490, height: 585 }
  };
  search = "";
  focusKey = null;
  hex = null;
  async _renderHTML() {
    const I = await island(), scene = expeditionScene(), gm = game.user.isGM;
    const pins = read(scene), shown = new Map(pins.map(p => [p.key,p]));
    const known = new Map(getState(scene).revealed.map(x => [x.key,x.name]));
    const available = gm ? [...I.reveal, ...pins.filter(p => p.group === CUSTOM)] : pins;
    const hunts = gm ? I.reveal.filter(it => it.group === HUNT) : [];
    const n = hunts.filter(it => shown.has(it.key)).length;
    const root = document.createElement("section");
    root.className = "ip-root";
    const limited = this.focusKey || this.hex;
    const matches = available.filter(it => (!this.focusKey || this.focusKey === it.key) && (!this.hex || it.at.join(",") === this.hex));
    const groups = [...new Set([HUNT, CUSTOM, ...matches.map(it => it.group)])];
    const label = it => shown.get(it.key)?.name ?? known.get(it.key) ?? it.name;
    root.innerHTML = `<div class="ip-head"><span>Карта экспедиции</span><strong>${pins.length} на карте</strong></div>
      ${gm ? `<p class="ip-note">Игрокам видны только значок, подпись и гекс. Записи дневника и исследование не меняются.</p>` : ""}
      ${limited ? '<button data-all>← Все места</button>' : gm ? `<div class="ip-hunts">
        <span>${glyph(HUNT)} Охоты · ${n}/${hunts.length}</span>
        <button data-hunts="add" ${n===hunts.length ? "disabled":""}>Показать все охоты</button>
        <button data-hunts="del" ${!n ? "disabled":""}>Убрать</button></div>` : ""}
      <div class="ip-filter"><input type="search" placeholder="Найти место или гекс" aria-label="Найти место или гекс" value="${esc(this.search)}">
        <button data-mute aria-pressed="${muted}">${muted ? "Показать у себя" : "Скрыть у себя"}</button></div>
      <div class="ip-list">${groups.map(g => {
        const items = matches.filter(it => it.group === g);
        if (!items.length) return "";
        return `<section><h3>${glyph(g)} ${esc(g)}</h3>${items.map(it => {
          const on = shown.has(it.key), pos = coord(I,...it.at);
          return `<div class="ip-row ${on ? "is-on":""}" data-key="${esc(it.key)}">
            <button data-at title="${isIsle() ? "Перейти к гексу" : "Координаты на карте острова"}">${esc(pos)}</button>
            <span>${esc(label(it))}${gm && label(it)!==it.name ? `<small>${esc(it.name)}</small>`:""}</span>
            ${known.has(it.key) && it.group !== "Квесты" ? '<button data-book aria-label="Открыть запись" title="Открыть запись"><i class="fa-solid fa-book-open"></i></button>' : ""}
            ${gm ? `<button data-edit title="Подписать для игроков" aria-label="Подписать для игроков"><i class="fa-solid fa-pen"></i></button>
            <button data-toggle aria-pressed="${on}">${on ? (g===CUSTOM?"Удалить":"Убрать") : "Показать"}</button>` : ""}
          </div>`;
        }).join("")}</section>`;
      }).join("")}<p class="ip-empty">${matches.length ? "Ничего не найдено." : "На карте пока нет отмеченных мест."}</p></div>
      ${gm ? '<p class="ip-note">Своё место добавь двойным кликом по гексу острова. Карандаш меняет подпись для игроков.</p>' : ""}`;
    const filter = () => {
      const term = this.search.toLowerCase().trim();
      let total = 0;
      for (const group of root.querySelectorAll(".ip-list section")) {
        let count = 0;
        for (const row of group.querySelectorAll(".ip-row")) {
          row.hidden = !(row.textContent + group.querySelector("h3").textContent).toLowerCase().includes(term);
          if (!row.hidden) count++;
        }
        group.hidden = !count; total += count;
      }
      root.querySelector(".ip-empty").hidden = !!total;
    };
    root.querySelector("input").oninput = e => { this.search = e.target.value; filter(); };
    filter();
    root.onclick = async e => {
      const btn = e.target.closest("button");
      if (!btn || btn.disabled || !scene) return;
      const d = btn.dataset;
      if ("all" in d) return openPlaces();
      if ("mute" in d) { muted = !muted; refreshPlaces(); return; }
      const key = btn.closest(".ip-row")?.dataset.key;
      const it = matches.find(x => x.key === key);
      if (it && "at" in d) {
        if (!isIsle()) return ui.notifications.info(`Остров · ${coord(I,...it.at)}. Открой карту острова для перехода.`);
        if (muted && shown.has(key)) { muted = false; refreshPlaces(); }
        return canvas.animatePan({ ...hexCenter(...it.at), scale: Math.max(canvas.stage.scale.x,0.76), duration: 650 });
      }
      if (it && "book" in d && known.has(key)) return openBook("finds", key);
      if (!gm || !game.user.isGM) return;
      if (d.hunts) {
        const keys = new Set(hunts.map(it => it.key));
        return write(scene, prev => d.hunts === "del" ? prev.filter(p => !keys.has(p.key)) :
          [...prev, ...hunts.filter(it => !prev.some(p => p.key === it.key)).map(it => pin(it,label(it)))]);
      }
      if (!it) return;
      if ("edit" in d) return edit(scene,it,label(it));
      if ("toggle" in d) {
        if (shown.has(key)) return removePlace(scene,key);
        return write(scene, prev => prev.some(p => p.key === key) ? prev : [...prev, pin(it,label(it))]);
      }
    };
    return root;
  }
  _replaceHTML(result, content) {
    const scroll = content.querySelector(".ip-list")?.scrollTop ?? 0;
    content.replaceChildren(result);
    result.querySelector(".ip-list").scrollTop = scroll;
  }
}

export function openPlaces(key = null, hex = null) {
  if (!expeditionScene()) return;
  panel ??= new Places();
  panel.search = ""; panel.focusKey = key; panel.hex = hex;
  panel.render({ force: true });
  panel.bringToFront?.();
}
function position() {
  raf = 0;
  if (!layer || !canvas.ready || !isIsle()) return;
  const scale = canvas.stage.scale.x, used = [];
  layer.classList.toggle("ip-far", scale < 0.48);
  for (const [el, point] of coords) {
    const {x,y} = canvas.clientCoordinatesFromCanvas(point);
    el.hidden = x < -20 || x > innerWidth + 20 || y < 0 || y > innerHeight + 60;
    if (el.hidden) continue;
    el.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
    const crowded = used.some(p => Math.abs(p.x-x)<160 && Math.abs(p.y-y)<53);
    el.classList.toggle("ip-compact", crowded || scale < 0.35);
    if (!crowded) used.push({x,y});
  }
}
function move() { if (layer && !raf) raf = requestAnimationFrame(position); }
export function clearPlaces() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0; coords = []; layer?.remove(); layer = null;
}
export function refreshPlaces() {
  clearPlaces();
  if (panel?.rendered) panel.render();
  if (muted || !canvas?.ready || !isIsle()) return;
  const scene = canvas.scene, hexes = new Map();
  for (const p of read(scene)) {
    const id = p.at.join(",");
    if (!hexes.has(id)) hexes.set(id,[]);
    hexes.get(id).push(p);
  }
  if (!hexes.size) return;
  layer = document.createElement("div");
  layer.id = "isle-map-places";
  for (const [id, entries] of hexes) {
    const p = entries.find(x => x.group === HUNT) ?? entries[0];
    const b = document.createElement("button");
    b.type = "button"; b.className = "ip-marker";
    b.title = entries.map(x => x.name).join(" · ");
    b.setAttribute("aria-label", b.title);
    b.classList.toggle("ip-hunt",p.group===HUNT);
    b.innerHTML = `<span>${glyph(p.group)}</span><strong>${esc(p.name)}</strong>${entries.length>1 ? `<b>${entries.length}</b>` : ""}`;
    b.onclick = () => {
      const record = getState(scene).revealed.find(x => x.key===p.key);
      if (record && entries.length === 1) {
        if (p.group === "Квесты") return openDiaryPage(record.pageId);
        return openBook("finds",p.key);
      }
      openPlaces(null,id);
    };
    coords.push([b,hexCenter(...p.at)]);
    layer.appendChild(b);
  }
  document.body.appendChild(layer); move();
}
export function registerPlaces() {
  Hooks.on("canvasPan",move);
  window.addEventListener("resize",move);
  Hooks.on("renderJournalDirectory", (_app,html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || !expeditionScene() || root.querySelector("[data-isle-book]")) return;
    const b = document.createElement("button");
    b.type = "button"; b.dataset.isleBook = "";
    b.textContent = "Журнал экспедиции";
    b.onclick = () => openBook();
    const header = root.querySelector(".directory-header");
    if (header) header.appendChild(b); else root.querySelector(".directory-list")?.before(b);
  });
}

// Public map pins are opt-in. Never mirror GM notes, journal HTML or exploration.
import { MOD, coord, esc, expeditionScene, getState, hexCenter, island, isIsle, openDiaryPage } from "./isle.js";
import { openBook } from "./book.js";

const HUNT = "Охоты", CUSTOM = "Свои места";
const icons = new Map([[HUNT,"paw"],["Места","mountain"],["Данжи","dungeon"],["Логова боссов","skull"],["Квесты","scroll"],["Улики","magnifying-glass"]]);
const glyph = group => `<i class="fa-solid fa-${icons.get(group) ?? "location-dot"}" aria-hidden="true"></i>`;
let panel, layer, signature = "", muted = false, pending = Promise.resolve();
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
// One scene-space sprite per hex. The very tip of the pin is the local origin.
// The camera transforms the map and its pins together, including during animated pans.
const W = 136, H = 100, RES = 3;
function drawSymbol(ctx, group) {
  ctx.save();
  ctx.translate(W/2, H-29);
  ctx.fillStyle = ctx.strokeStyle = "#fff1cf";
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.lineWidth = 2.8;
  if (group === HUNT) {
    for (const [x,y,a] of [[-9,-3,-.4],[-3.5,-8,-.14],[3.5,-8,.14],[9,-3,.4]]) {
      ctx.beginPath(); ctx.ellipse(x,y,2.5,3.8,a,0,Math.PI*2); ctx.fill();
    }
    ctx.fill(new Path2D("M -8 5 Q 0 -8 8 5 Q 12 14 0 10 Q -12 14 -8 5"));
  } else if (group === "Места") {
    ctx.stroke(new Path2D("M -12 8 L -3 -10 L 6 8 Z M 3 1 L 7 -5 L 13 8 H 6 M -7 -1 L -3 1 L 0 -2"));
  } else if (group === "Улики") {
    ctx.beginPath(); ctx.arc(-3,-3,7,0,Math.PI*2); ctx.stroke();
    ctx.stroke(new Path2D("M 2 2 L 10 10"));
  } else if (group === "Данжи") {
    ctx.stroke(new Path2D("M -10 9 V -1 A 10 10 0 0 1 10 -1 V 9 H 5 V -1 A 5 5 0 0 0 -5 -1 V 9 Z"));
  } else if (group === "Квесты") {
    ctx.stroke(new Path2D("M -9 -10 H 6 V 10 H -6 V -7 M -2 -4 H 2 M -2 1 H 2 M -6 10 H 9 V 7"));
  } else if (group === "Логова боссов") {
    ctx.fill(new Path2D("M -6 10 V 6 A 10 10 0 1 1 6 6 V 10 Z"));
    ctx.fillStyle = "#16453e";
    for (const x of [-4,4]) { ctx.beginPath(); ctx.arc(x,-1,2.6,0,Math.PI*2); ctx.fill(); }
    ctx.fillRect(-1,6,2,5);
  } else {
    ctx.fill(new Path2D("M 0 -12 L 3 -3 L 11 0 L 3 3 L 0 12 L -3 3 L -11 0 L -3 -3 Z"));
  }
  ctx.restore();
}

function markerTexture(p, count) {
  const surface = document.createElement("canvas");
  surface.width = W*RES; surface.height = H*RES;
  const ctx = surface.getContext("2d");
  ctx.scale(RES,RES);
  const gold = "#ffdb98", ink = "#291b12";
  const words = p.name.trim().split(/\s+/);
  ctx.font = "bold 17px Georgia, serif";
  const width = s => ctx.measureText(s).width;
  let lines = [p.name];
  if (width(p.name)>122 && words.length>1) {
    let best = Infinity;
    for (let n=1;n<words.length;n++) {
      const pair = [words.slice(0,n).join(" "), words.slice(n).join(" ")];
      const max = Math.max(...pair.map(width));
      if (max<best) { best=max; lines=pair; }
    }
  }
  // Fixed label footprint, even on adjacent hexes.
  lines = lines.map(line => {
    if (width(line)<=158) return line;
    const chars = Array.from(line);
    while (chars.length && width(chars.join("")+"…")>158) chars.pop();
    return chars.join("")+"…";
  });
  const labelW = Math.min(122,Math.max(...lines.map(width)))+12;
  const labelH = lines.length*18+6;
  ctx.fillStyle = ink; ctx.strokeStyle = gold; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect((W-labelW)/2,44-labelH,labelW,labelH,5); ctx.fill(); ctx.stroke();
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff0ce";
  lines.forEach((s,i)=>ctx.fillText(s,W/2,44-labelH+13+i*18,122));
  ctx.fillStyle = p.group===HUNT ? "#86351e" : "#16453e";
  const pin = new Path2D("M 68 98 C 63 91 47 85 47 71 A 21 21 0 1 1 89 71 C 89 85 73 91 68 98 Z");
  ctx.lineJoin = "round"; ctx.strokeStyle = ink; ctx.lineWidth = 4;
  ctx.stroke(pin); ctx.fill(pin); ctx.strokeStyle = gold; ctx.lineWidth = 2; ctx.stroke(pin);
  drawSymbol(ctx,p.group);
  if (count>1) {
    ctx.beginPath(); ctx.arc(89,60,10,0,Math.PI*2);
    ctx.fillStyle=gold; ctx.fill(); ctx.strokeStyle=ink; ctx.stroke();
    ctx.fillStyle=ink; ctx.font="bold 14px Georgia, serif"; ctx.fillText(String(count),89,61,17);
  }
  return PIXI.Texture.from(surface);
}

export function clearPlaces() {
  if (layer && !layer.destroyed) {
    layer.parent?.removeChild(layer);
    layer.destroy({children:true, texture:true, baseTexture:true});
  }
  layer = null;
  signature = "";
}
export function refreshPlaces() {
  if (panel?.rendered) panel.render();
  if (muted || !canvas?.ready || !isIsle()) return clearPlaces();
  const scene = canvas.scene, pins = read(scene);
  const parent = canvas.interface ?? canvas.stage;
  const rect = canvas.dimensions.sceneRect;
  const next = JSON.stringify([scene.id, rect?.x, rect?.y, rect?.width, rect?.height, pins]);
  if (layer && !layer.destroyed && layer.parent === parent && signature === next) return;
  clearPlaces();
  if (!pins.length) return;
  const hexes = new Map();
  for (const p of pins) {
    const id = p.at.join(",");
    if (!hexes.has(id)) hexes.set(id,[]);
    hexes.get(id).push(p);
  }
  layer = new PIXI.Container();
  layer.name = "isle-map-places";
  layer.eventMode = "passive";
  layer.zIndex = 10000;
  for (const [id,entries] of hexes) {
    const p = entries.find(x => x.group === HUNT) ?? entries[0];
    const point = hexCenter(...p.at);
    const marker = new PIXI.Sprite(markerTexture(p,entries.length));
    marker.name = id;
    marker.anchor.set(.5,1);
    marker.position.set(point.x,point.y);
    marker.scale.set((rect?.width ?? 3990)/3990/RES, (rect?.height ?? 2587)/2587/RES);
    // Only the medallion intercepts clicks. Labels and the hex centre pass through.
    marker.hitArea = new PIXI.Circle(0,-29*RES,21*RES);
    marker.eventMode = "static";
    marker.cursor = "pointer";
    marker.on("pointertap", event => {
      if (event.button > 0) return;
      event.stopPropagation();
      const record = getState(scene).revealed.find(x => x.key===p.key);
      if (record && entries.length === 1) {
        if (p.group === "Квесты") return openDiaryPage(record.pageId);
        return openBook("finds",p.key);
      }
      openPlaces(null,id);
    });
    layer.addChild(marker);
  }
  parent.addChild(layer);
  signature = next;
}

export function registerPlaces() {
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

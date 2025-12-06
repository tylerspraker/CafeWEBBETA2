/* Static site with: multi-allergen filters, suggestions, item detail, and reasons from colored X's */
const DATA_URL = "./data/menu_allergens.json";

function slugify(s){
  return String(s || "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const $ = (q, ctx=document) => ctx.querySelector(q);
const $$ = (q, ctx=document) => [...ctx.querySelectorAll(q)];

function groupByCategory(items){
  const map = new Map();
  for(const it of items){
    const k = it.category || "Uncategorized";
    if(!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  for(const [k, arr] of map){
    arr.sort((a,b)=> a.item.localeCompare(b.item));
  }
  return [...map.entries()].sort((a,b)=> a[0].localeCompare(b[0]));
}

function h(tag, props={}, ...children){
  const el = document.createElement(tag);
  for(const [k,v] of Object.entries(props)){
    if(k === "class") el.className = v;
    else if(k === "aria-pressed") el.setAttribute("aria-pressed", String(v));
    else if(k.startsWith("aria-") || k === "role" || k === "id" || k === "title" || k==="href") el.setAttribute(k, v);
    else if(k === "onClick") el.addEventListener("click", v);
    else el[k] = v;
  }
  for(const ch of children.flat()){
    if(ch == null) continue;
    el.appendChild(typeof ch === "string" ? document.createTextNode(ch) : ch);
  }
  return el;
}

function accordion(title, items, badgeClass, reasonGetter){
  if(!items.length) return null;
  let open = true;
  const btn = h("button", {class:"acc-btn", role:"button", "aria-expanded":open, onClick: ()=>{
    open = !open;
    btn.setAttribute("aria-expanded", String(open));
    content.style.display = open ? "" : "none";
    caret.textContent = open ? "▾" : "▸";
  }}, title, h("span", {id:""}, "▾"));
  const caret = btn.lastChild;
  const content = h("div", {class:"acc-content"});
  for(const it of items){
    let label = it.item;
    let titleAttr;
    if(reasonGetter){
      const info = reasonGetter(it);
      if(info){ label += "*"; titleAttr = info; }
    }
    const chip = h("div", {class:`badge ${badgeClass}`});
    chip.textContent = label;
    if(titleAttr) chip.setAttribute("title", titleAttr);
    content.appendChild(chip);
  }
  return h("div", {class:"accordion"},
    h("div", {class:"acc-item"},
      btn,
      content
    )
  );
}

function renderLists(container, title, items, badgeClass, reasonGetter){
  const card = h("section", {class:"card"});
  card.appendChild(h("h2", {}, title, h("span", {class:"count"}, ` ${items.length} items`)));
  const section = h("div", {class:"section"});
  const groups = groupByCategory(items);
  for(const [cat, list] of groups){
    const acc = accordion(cat, list, badgeClass, reasonGetter);
    if(acc) section.appendChild(acc);
  }
  if(!items.length){
    section.appendChild(h("p", {class:"section muted"}, "No items."));
  }
  card.appendChild(section);
  container.appendChild(card);
}

function reasonLabel(code){
  if(code === "modifiable") return "modifiable to avoid allergen";
  if(code === "cross") return "contains due to cross contamination";
  if(code === "cannot") return "cannot be modified to avoid allergen";
  return null;
}

function listLabel(selected){
  if(selected.size === 0) return "";
  const arr = [...selected];
  if(arr.length === 1) return arr[0];
  return arr.slice(0, -1).join(", ") + " + " + arr[arr.length - 1];
}

async function main(){
  $("#year").textContent = new Date().getFullYear();
  const res = await fetch(DATA_URL);
  const data = await res.json();

  // strip any stray "Print Date" rows defensively
  if (Array.isArray(data.items)) {
    data.items = data.items.filter(x => !/^\s*print\s+date\b/i.test(x.item || ""));
  }

  const state = {
    allergens: data.allergens || [],
    items: data.items || [],
    selected: new Set(),   // multiple allergens
    query: ""
  };

  // Quick lookup for detail routing
  const bySlug = new Map();
  for(const it of state.items){ bySlug.set(slugify(it.item), it); }

  // Allergen buttons
  const btnWrap = $("#allergenButtons");
  function rebuildButtons(){
    btnWrap.innerHTML = "";
    for(const a of state.allergens){
      const pressed = state.selected.has(a);
      const btn = h("button", {
        class:"pill focus-ring",
        role:"button",
        "aria-pressed": pressed,
        title: pressed ? "Remove filter" : "Add filter",
        onClick: ()=>{
          if(state.selected.has(a)) state.selected.delete(a);
          else state.selected.add(a);
          rebuildButtons();
          renderOrRoute();
        }
      }, a);
      if(pressed) btn.setAttribute("aria-pressed", "true");
      btnWrap.appendChild(btn);
    }
  }

  // Search + suggestions
  const search = $("#search");
  const suggBox = document.createElement("div");
  suggBox.className = "suggestions";
  suggBox.style.display = "none";
  document.getElementById("searchWrap").appendChild(suggBox);

  let suggIndex = -1;
  function buildSuggestions(){
    const q = state.query.trim();
    if(!q){ suggBox.style.display = "none"; suggBox.innerHTML = ""; return; }
    const ql = q.toLowerCase();
    const results = state.items.filter(x => x.item.toLowerCase().includes(ql)).slice(0,8);
    if(results.length === 0){ suggBox.style.display = "none"; suggIndex = -1; suggBox.innerHTML = ""; return; }
    suggBox.innerHTML = "";
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for(const it of results){
      const name = it.item;
      const hl = name.replace(new RegExp(safe, "ig"), m=>`<em>${m}</em>`);
      const el = document.createElement("div");
      el.className = "sugg-item"; el.setAttribute("role","option");
      el.innerHTML = `<span>${hl}<span class="sugg-cat">• ${it.category || "Uncategorized"}</span></span>`;
      el.addEventListener("mousedown", (ev)=>{ ev.preventDefault(); goToItem(it); });
      suggBox.appendChild(el);
    }
    suggIndex = -1; suggBox.style.display = "";
  }

  search.addEventListener("input", (e)=>{
    state.query = e.target.value.toLowerCase();
    buildSuggestions();
    renderOrRoute();
  });
  search.addEventListener("keydown", (e)=>{
    const items = Array.from(suggBox.children);
    if(e.key === "ArrowDown"){ e.preventDefault(); if(items.length){ suggIndex = (suggIndex+1)%items.length; updateActive(); } }
    else if(e.key === "ArrowUp"){ e.preventDefault(); if(items.length){ suggIndex = (suggIndex-1+items.length)%items.length; updateActive(); } }
    else if(e.key === "Enter"){
      if(suggIndex>=0 && items[suggIndex]){ items[suggIndex].dispatchEvent(new MouseEvent("mousedown")); }
      else if(state.query.trim()){
        const pick = state.items.find(x => x.item.toLowerCase() === state.query.trim().toLowerCase());
        if(pick) goToItem(pick);
      }
    } else if(e.key === "Escape"){ suggBox.style.display = "none"; }
    function updateActive(){ items.forEach((el,i)=> el.setAttribute("aria-selected", i===suggIndex ? "true" : "false")); }
  });

  function goToItem(it){
    const slug = slugify(it.item);
    location.hash = `#item/${slug}`;
    suggBox.style.display = "none";
  }

  function filteredItems(){
    if(!state.query) return state.items;
    return state.items.filter(x => x.item.toLowerCase().includes(state.query) || (x.category||"").toLowerCase().includes(state.query));
  }

  function hasPresent(it, a){ return it.allergens?.[a]?.present === true; }
  function isFree(it, a){ return it.allergens?.[a]?.present === false; }
  function reasonFor(it, a){ return reasonLabel(it.allergens?.[a]?.reason || null); }

  function splitItems(items){
    if(state.selected.size === 0) return {contains:[], free:[]};
    const sel = [...state.selected];
    const contains = items.filter(x => sel.some(a => hasPresent(x,a)));
    const free = items.filter(x => sel.every(a => isFree(x,a)));
    return {contains, free};
  }

  function containsReasonTooltip(it){
    const sel = [...state.selected];
    const parts = [];
    for(const a of sel){
      if(hasPresent(it,a)){
        const r = reasonFor(it,a);
        if(r){ parts.push(`${a}: ${r}`); }
      }
    }
    if(parts.length) return parts.join("; ");
    return null;
  }

  function renderListView(){
    const mount = $("#app");
    mount.innerHTML = "";
    const items = filteredItems();
    if(state.selected.size === 0){
      mount.appendChild(h("div", {class:"card"},
        h("h2", {}, "Pick allergen(s)"),
        h("div", {class:"section"},
          h("p", {class:"muted"}, "Tap one or more allergen buttons to see items that contain ANY of them vs items that are free of ALL of them—grouped by category."),
          h("div", {class:"legend"},
            h("span", {class:"dot yes"}), " Contains any",
            h("span", {class:"spacer"}),
            h("span", {class:"dot no"}), " Free of all",
          )
        )
      ));
      return;
    }
    const split = splitItems(items);
    const selLabel = listLabel(state.selected);
    const grid = h("div", {class:"columns"});
    renderLists(grid, `Contains (any): ${selLabel}`, split.contains, "yes", containsReasonTooltip);
    renderLists(grid, `Free of (all): ${selLabel}`, split.free, "no", null);
    mount.appendChild(grid);
  }

  function renderItemDetail(slug){
    const it = bySlug.get(slug);
    const mount = $("#app");
    mount.innerHTML = "";
    if(!it){
      mount.appendChild(h('div',{class:'card'}, h('h2',{},'Item not found'), h('div',{class:'section'}, 'Please check the name.')));
      return;
    }
    const card = h('div',{class:'card'});
    card.appendChild(h('h2',{}, it.item, h('span',{class:'count'}, ` ${it.category || 'Uncategorized'}`)));
    const sec = h('div',{class:'section'});
    sec.appendChild(h('a',{href:'#', class:'back-link'}, '← Back to list'));
    const table = h('table',{class:'table', role:'table'});
    const thead = h('thead',{}, h('tr',{}, h('th',{},'Allergen'), h('th',{},'Status')));
    const tbody = h('tbody',{});
    for(const a of state.allergens){
      const cell = it.allergens?.[a];
      const present = cell?.present === true;
      const reason = reasonLabel(cell?.reason || null);
      const status = present ? 'Contains' : (cell?.present === false ? 'Free' : 'Unknown');
      const extra = present && reason ? ` (${reason})` : "";
      const badgeClass = present ? 'badge contain' : (cell?.present === false ? 'badge free' : 'badge');
      tbody.appendChild(h('tr',{}, h('td',{}, a), h('td',{}, h('span',{class:badgeClass}, status + extra))));
    }
    table.appendChild(thead); table.appendChild(tbody);
    sec.appendChild(table);
    card.appendChild(sec);
    mount.appendChild(card);
  }

  function route(){
    const hash = location.hash || '';
    const m = hash.match(/^#item\/([a-z0-9\-]+)$/i);
    if(m){ renderItemDetail(m[1]); return; }
    renderListView();
  }

  function renderOrRoute(){ route(); }

  window.addEventListener('hashchange', route);
  rebuildButtons();
  route();
}

main().catch(err => {
  const mount = document.getElementById("app");
  mount.innerHTML = `<div class="card"><h2>Error</h2><div class="section"><p>Failed to load data. ${String(err)}</p></div></div>`;
});

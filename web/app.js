'use strict';

const icons = {
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  external:'<path d="M13 5h6v6m0-6-8 8m5 1v5H5V8h5"/>',
  book:'<path d="M12 21c-1.4-1.8-3.5-2.5-8-2.5H2V4h2c4.5 0 6.6.7 8 2.5m0 14.5c1.4-1.8 3.5-2.5 8-2.5h2V4h-2c-4.5 0-6.6.7-8 2.5m0 0V21"/>',
  sword:'<path d="m6 15 12-12 3 0v3L9 18M4 13l7 7m-4-3-4 4"/>',
  craft:'<path d="M3 7h18l-3 5h-4l2 4v2H7v-2l3-4H7M3 7v3l4 2"/>',
  eye:'<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
  user:'<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  trees:'<path d="m9 3-5 7h2l-3 5h12l-3-5h2L9 3Zm0 12v5m9-15 3 5h-2l3 5h-4m0 0v5"/>',
  grid:'<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><rect x="14.5" y="14.5" width="6" height="6" rx="1"/>',
  pin:'<path d="M12 21s6-6 6-11a6 6 0 0 0-12 0c0 5 6 11 6 11Z"/><circle cx="12" cy="10" r="2"/>',
  star:'<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>',
  bookmark:'<path d="M6 4h12v16l-6-4-6 4V4Z"/>',
  left:'<path d="m15 6-6 6 6 6"/>',
  right:'<path d="m9 6 6 6-6 6"/>',
  flag:'<path d="M5 21V4m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  box:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm-8 4.5 8 4.5 8-4.5M12 12v9"/>',
  history:'<path d="M4 11a8 8 0 1 1 1.5 6M4 5v6h6m2-4v5l3 2"/>',
  x:'<path d="m6 6 12 12M18 6 6 18"/>',
};
const icon = (name, size = 20) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[name] ?? icons.book}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key = value => String(value ?? '').normalize('NFKC').replaceAll('_',' ').trim().toLowerCase();
const display = entry => entry.label || entry.title;
const compact = value => key(value).replace(/[\s·'’_-]+/g, '');
const num = number => (number || 0).toLocaleString('zh-CN');
const cnDate = value => value ? new Date(value).toLocaleDateString('sv-SE', { timeZone:'Asia/Shanghai' }) : '';
const browseLink = (query = '', kind = '', extras = {}) => {
  const entries = Object.entries({ q:query, kind, ...extras }).filter(([, value]) => value);
  return '#/browse' + (entries.length ? '?' + new URLSearchParams(entries) : '');
};
const entryLink = id => '#/entry/' + id;
const names = { item:'物品', boss:'Boss', enemy:'敌怪', npc:'城镇 NPC', biome:'生物群落', guide:'攻略', article:'维基文章' };
const kindIcon = { item:'sword', boss:'eye', enemy:'eye', npc:'user', biome:'trees', guide:'book', article:'book' };
const groups = [
  ['item','物品','武器、饰品与材料','sword','泰拉刃', 'moss'],
  ['craft','配方','材料与制作站','craft','工作台', 'clay'],
  ['boss','Boss','召唤条件与战利品','eye','克苏鲁之眼', 'berry'],
  ['npc','城镇 NPC','居民与入住条件','user','向导', 'gold'],
  ['biome','生物群落','世界地层与环境','trees','森林', 'jade'],
  ['guide','攻略','游戏进度与技巧','book','', 'slate'],
];
const main = document.querySelector('main');
const footer = document.querySelector('footer');
const headerSearch = document.querySelector('#header-search');
headerSearch.innerHTML = icon('search', 19);
const shards = new Map();
const loading = new Map();
const byId = new Map();
const byName = new Map();
const index = [];
let meta;
let revision = 0;
let focusSearch = false;
let favoriteStorage = readLocal('terraria-favorites');
let historyStorage = readLocal('terraria-recent');

function readLocal(storageKey) {
  try {
    const result = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(result) ? result.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}
function writeLocal(storageKey, value) {
  try { localStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* The page still works for this session. */ }
}
function find(title) { return byName.get(key(title)); }

window.terrariaIndex = (metadata, entries) => {
  meta = metadata;
  for (const entry of entries) {
    entry.titleKey = key(display(entry));
    entry.enKey = key(entry.en);
    entry.compactKey = compact(entry.en);
    entry.altKeys = [key(entry.title), ...entry.search.map(key)];
    index.push(entry);
    byId.set(entry.id, entry);
    byName.set(key(entry.title), entry);
  }
  for (const entry of index) {
    for (const alias of [entry.titleKey, entry.enKey, ...entry.altKeys].filter(Boolean)) {
      if (!byName.has(alias)) byName.set(alias, entry);
    }
  }
  footer.innerHTML = `<div><strong>泰拉瑞亚离线维基</strong><span>本地资料库 · ${num(meta.total)} 个条目</span></div>
    <div><span>${meta.live ? `在线采集 ${num(meta.live)} 页 · ${esc(cnDate(meta.checkedAt))}` : `仓库快照 · ${esc(meta.legacyDate)}`}</span>
    <a href="https://terraria.wiki.gg/zh/" target="_blank" rel="noopener">官方中文 Wiki ${icon('external', 15)}</a>
    <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a></div>`;
  render();
};
window.terrariaShard = (part, entries) => shards.set(part, entries);

async function getEntry(id) {
  const part = id.slice(0, 2);
  if (!shards.has(part)) {
    if (!loading.has(part)) {
      const request = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `library/${part}.js`;
        script.onload = () => { script.remove(); shards.has(part) ? resolve() : reject(new Error('资料分片为空')); };
        script.onerror = () => { script.remove(); reject(new Error('无法读取本地资料分片')); };
        document.head.append(script);
      });
      loading.set(part, request);
      request.finally(() => loading.delete(part)).catch(() => {});
    }
    await loading.get(part);
  }
  return shards.get(part)?.[id];
}

function sourceGraphic(image, label, decorative = true) {
  return image ? `<img src="assets/sprites/${esc(image)}" alt="${decorative ? '' : esc(label)}" draggable="false">` : '';
}
function tile(entry, style = '') {
  return `<span class="sprite ${style}">${sourceGraphic(entry.image, entry.title) || icon(kindIcon[entry.kind], 21)}</span>`;
}
function categoryName(entry) { return entry.category || names[entry.kind]; }
function badge(text, cls = '') { return `<span class="tag ${cls}">${esc(text)}</span>`; }

function renderHome() {
  const picks = ['天顶剑','泰拉刃','生命水晶','魔镜','熔岩镐','克苏鲁之眼'].map(find).filter(Boolean);
  const forest = find('森林');
  const release = find(meta.version);
  const version = release ?? find('电脑版版本历史');
  main.innerHTML = `
    <section class="hero" aria-labelledby="home-title">
      <div class="hero-image" aria-hidden="true"></div>
      <div class="hero-content">
        <h1 id="home-title">泰拉瑞亚<span>离线维基</span></h1>
        <p>随手查物品、制作配方和敌怪掉落。</p>
        ${searchForm('', true)}
        <div class="quick-search"><span>热门查询</span>${['天顶剑','泰拉刃','克苏鲁之眼'].map(title => {
          const entry = find(title);
          return `<a href="${entry ? entryLink(entry.id) : browseLink(title)}">${title}</a>`;
        }).join('')}</div>
      </div>
      ${forest ? `<a class="hero-location" href="${entryLink(forest.id)}">${icon('pin', 15)} 森林 <span>·</span> 地表生态</a>` : ''}
    </section>
    <section class="category-section" aria-labelledby="category-title">
      <div class="section-head"><div><h2 id="category-title">浏览图鉴</h2></div><a class="more-link" href="#/browse">查看全部 ${icon('arrow', 17)}</a></div>
      <div class="category-grid">${groups.map(categoryCard).join('')}</div>
    </section>
    <div class="home-lower">
      <section aria-labelledby="picks-title">
        <div class="section-head"><div><h2 id="picks-title">常用条目</h2></div><a class="more-link" href="#/browse">打开索引 ${icon('arrow', 17)}</a></div>
        <div class="pick-list">${picks.map(pickCard).join('')}</div>
      </section>
      <aside class="world-panel" aria-labelledby="version-title">
        <div class="world-top"><span class="world-icon">${icon('layers', 20)}</span><h2 id="version-title">资料版本</h2></div>
        <div class="world-version"><strong>${meta.version ? esc(meta.version) : '历史快照'}</strong>${meta.version ? '<span>电脑版</span>' : ''}</div>
        <dl><div><dt>可查阅条目</dt><dd>${num(meta.total)}</dd></div>
        <div><dt>已采集页面</dt><dd>${num(meta.live)} 页</dd></div>
        <div><dt>最近检查</dt><dd>${esc(cnDate(meta.checkedAt) || meta.legacyDate)}</dd></div></dl>
        ${version ? `<a class="more-link" href="${entryLink(version.id)}">${release ? '查看更新日志' : '电脑版版本历史'} ${icon('arrow', 17)}</a>` : ''}
      </aside>
    </div>`;
  attachSearch();
}

function categoryCard([id, label, caption, glyph, title, theme]) {
  const artwork = id === 'boss' ? '<img src="assets/boss.png" alt="">' :
    id === 'biome' ? '<img src="assets/tree.png" alt="">' : sourceGraphic(find(title)?.image);
  return `<a class="category-card category-${theme}" href="${browseLink('',id)}">
    <span class="category-glyph">${artwork || icon(glyph, 24)}</span><span class="category-text"><strong>${label}</strong><small>${caption}</small></span>${icon('right', 15)}
  </a>`;
}

function pickCard(entry) {
  return `<a class="pick-card" href="${entryLink(entry.id)}">${tile(entry)}<span><strong>${esc(display(entry))}</strong><small>${esc(entry.en || categoryName(entry))}</small></span>${icon('right', 15)}</a>`;
}

function searchForm(value, hero = false) {
  return `<div class="search-wrap ${hero ? 'hero-search' : ''}">
    <form class="search-form" role="search" autocomplete="off">
      <label class="sr-only" for="wiki-search">搜索维基</label>${icon('search', 22)}
      <input id="wiki-search" type="search" placeholder="输入中英文名或别名" value="${esc(value)}" role="combobox" aria-controls="suggestions" aria-autocomplete="list" aria-expanded="false">
      <kbd title="搜索快捷键">/</kbd><button type="submit">${hero ? '搜索' : '<span class="sr-only">搜索</span>' + icon('arrow', 19)}</button>
    </form><div class="suggestions" id="suggestions" role="listbox" aria-label="搜索建议" hidden></div>
  </div>`;
}

function score(entry, query) {
  const { titleKey, enKey, compactKey, altKeys } = entry;
  const simple = compact(query);
  if (titleKey === query) return 0;
  if (enKey === query || (simple && compactKey === simple)) return 1;
  if (altKeys.includes(query)) return 2;
  if (titleKey.startsWith(query)) return 3;
  if (enKey.startsWith(query) || (simple && compactKey.startsWith(simple))) return 4;
  if (titleKey.includes(query)) return 5;
  if (enKey.includes(query) || altKeys.some(alias => alias.includes(query))) return 6;
  return 100;
}

function results(query, kind = '', type = '', hard = '', origin = '') {
  query = key(query);
  return index.filter(entry => (!kind || kind === entry.kind || (kind === 'craft' && entry.craft))
    && (!type || entry.category === type)
    && (!hard || (hard === 'yes' ? entry.hard : entry.kind === 'item' && entry.hard === false))
    && (!origin || (origin === 'fresh' ? entry.live : !entry.live)))
    .map(entry => ({ entry, rank:query ? score(entry, query) : 0 }))
    .filter(item => item.rank < 100)
    .sort((a,b) => a.rank - b.rank || Number(b.entry.live) - Number(a.entry.live) || a.entry.title.localeCompare(b.entry.title, 'zh-CN'))
    .map(item => item.entry);
}

function attachSearch(state = {}) {
  const wrapper = main.querySelector('.search-wrap');
  const form = wrapper.querySelector('form');
  const input = form.querySelector('input');
  const menu = wrapper.querySelector('.suggestions');
  let active = -1;
  let suggestions = [];
  let textTimer;
  const close = () => {
    clearTimeout(textTimer);
    menu.hidden = true;
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const open = () => {
    const query = input.value.trim();
    if (!query || document.activeElement !== input) { close(); return; }
    suggestions = results(query, state.kind, state.type, state.hard, state.origin).slice(0, 6);
    if (!suggestions.length) { close(); return; }
    active = -1;
    menu.innerHTML = suggestions.map((entry, i) => `<a href="${entryLink(entry.id)}" id="suggestion-${i}" role="option" aria-selected="false" tabindex="-1">${tile(entry)}<span><strong>${esc(display(entry))}</strong><small>${esc(entry.en || categoryName(entry))}</small></span>${icon('right', 15)}</a>`).join('');
    menu.hidden = false;
    input.setAttribute('aria-expanded','true');
    input.removeAttribute('aria-activedescendant');
  };
  input.addEventListener('input', event => {
    clearTimeout(textTimer);
    if (!event.isComposing) textTimer = setTimeout(open, 55);
  });
  input.addEventListener('compositionend', open);
  input.addEventListener('focus', () => { if (input.value !== state.q) open(); });
  wrapper.addEventListener('focusout', event => { if (!wrapper.contains(event.relatedTarget)) close(); });
  menu.addEventListener('mousedown', event => { if (event.target.closest('a')) event.preventDefault(); });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') { close(); return; }
    if (menu.hidden || !['ArrowDown','ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    active = active >= 0 ? (active + step + suggestions.length) % suggestions.length
      : step === 1 ? 0 : suggestions.length - 1;
    [...menu.children].forEach((element,i) => {
      element.classList.toggle('active', i === active);
      element.setAttribute('aria-selected', String(i === active));
    });
    input.setAttribute('aria-activedescendant', `suggestion-${active}`);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const query = input.value.trim();
    location.hash = active >= 0 && !menu.hidden ? entryLink(suggestions[active].id)
      : browseLink(query, state.kind, { type:state.type, hard:state.hard, origin:state.origin });
    close();
  });
  if (focusSearch) {
    focusSearch = false;
    input.focus();
    input.select();
  }
}

function renderBrowse(params) {
  const state = { q:params.get('q') || '', kind:params.get('kind') || '', type:params.get('type') || '',
    hard:params.get('hard') || '', origin:params.get('origin') || '' };
  const { q, kind, type, hard, origin } = state;
  const chosen = groups.find(group => group[0] === kind)?.[1] ?? names[kind];
  const list = results(q, kind, type, hard, origin);
  const perPage = 28;
  const max = Math.max(1, Math.ceil(list.length / perPage));
  const page = Math.max(1, Math.min(max, Number.parseInt(params.get('page'), 10) || 1));
  const pageLink = next => browseLink(q, kind, { type, hard, origin, page:next > 1 ? next : '' });
  const itemTypes = [...new Set(index.filter(entry => entry.category).map(entry => entry.category))].sort((a,b) => a.localeCompare(b,'zh-CN'));
  const categories = [['','全部','grid'], ...groups.map(([id,label,,glyph]) => [id,label,glyph]), ['enemy','敌怪','eye'], ['article','维基文章','book']];
  const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
  main.innerHTML = `<section class="page-head"><div class="breadcrumbs"><a href="#/">首页</a>${icon('right',14)} <span>图鉴</span></div>
    <h1>${esc(chosen || '泰拉瑞亚图鉴')}</h1>${searchForm(q)}</section>
    <nav class="filter-nav" aria-label="条目分类">${categories.map(([id,label,glyph]) =>
      `<a href="${esc(browseLink(q,id,{ origin }))}" ${kind === id ? 'aria-current="page"' : ''}>${icon(glyph,17)}${label}</a>`).join('')}</nav>
    <div class="listing-bar"><div aria-live="polite"><strong>${num(list.length)}</strong> 个条目${q ? ` · “${esc(q)}”` : ''}</div>
    <div class="filter-selects">
      ${kind === 'item' || kind === 'craft' ? `<label>物品类型<select data-filter="type">${option('','全部',type)}${itemTypes.map(label => option(label,label,type)).join('')}</select></label>
      <label>游戏进度<select data-filter="hard">${option('','全部',hard)}${option('no','困难模式前',hard)}${option('yes','困难模式',hard)}</select></label>` : ''}
      <label>资料来源<select data-filter="origin">${option('','全部',origin)}${option('fresh','已采集',origin)}${option('archive','历史快照',origin)}</select></label>
    </div></div>
    ${list.length ? `<div class="results-list">${list.slice((page - 1) * perPage, page * perPage).map(resultCard).join('')}</div>` :
      `<div class="empty-state">${icon('search', 28)}<h2>没有匹配的条目</h2><p>试试缩短名称、使用别名，或清除筛选。</p><a class="button" href="#/browse">重置搜索</a></div>`}
    ${max > 1 ? `<nav class="pagination" aria-label="搜索结果分页">${page > 1 ? `<a href="${esc(pageLink(page - 1))}">${icon('left',16)} 上一页</a>` : '<span></span>'}
    <span>第 ${page} / ${max} 页</span>${page < max ? `<a href="${esc(pageLink(page + 1))}">下一页 ${icon('right',16)}</a>` : '<span></span>'}</nav>` : ''}`;
  attachSearch(state);
  main.querySelectorAll('[data-filter]').forEach(element => {
    element.addEventListener('change', () => {
      const filters = { type, hard, origin, [element.dataset.filter]:element.value };
      location.hash = browseLink(q, kind, filters);
    });
  });
}

function resultCard(entry) {
  return `<a class="result-card" href="${entryLink(entry.id)}">${tile(entry)}<span class="result-title"><strong>${esc(display(entry))}</strong><small>${esc(entry.en || categoryName(entry))}</small></span>
    <span class="result-badges">${badge(categoryName(entry))}${entry.craft ? badge('配方','quiet') : ''}${entry.drop ? badge('掉落','quiet') : ''}</span>
    ${icon('right', 17)}</a>`;
}

function renderSaved() {
  const saved = favoriteStorage.map(id => byId.get(id)).filter(Boolean);
  const recent = historyStorage.map(id => byId.get(id)).filter(Boolean).slice(0, 12);
  main.innerHTML = `<section class="page-head"><div class="breadcrumbs"><a href="#/">首页</a>${icon('right',14)} <span>收藏</span></div><h1>我的收藏</h1></section>
    ${saved.length ? `<div class="results-list saved-list">${saved.map(resultCard).join('')}</div>` :
    `<div class="empty-state">${icon('bookmark', 29)}<h2>还没有收藏</h2><p>打开条目后点收藏，常用资料就会出现在这里。</p><a class="button" href="#/browse">浏览图鉴</a></div>`}
    ${recent.length ? `<section class="recent"><h2>最近查看</h2><div class="results-list">${recent.map(resultCard).join('')}</div></section>` : ''}`;
}

const link = part => part.id && byId.has(part.id)
  ? `<a href="${entryLink(part.id)}">${esc(part.text)}</a>` : esc(part.text);
const inline = parts => (parts || []).map(part => typeof part === 'string' ? esc(part) : link(part)).join('');
const recipeCitation = recipe => recipe.legacy ? badge(recipe.legacy,'quiet') : recipe.current ? '' : badge('历史快照','quiet');
function recipeTable(recipes, method = 'craft') {
  const shimmer = method === 'shimmer';
  const startsWithOutput = method !== 'used';
  return `<div class="recipe-list">${recipes.length >= 30 ? `<div class="table-filter">
      <label>筛选配方 <input type="search" data-recipe-filter placeholder="输入产物或材料名"></label><output aria-live="polite"></output>
    </div>` : ''}
    <div class="data-scroll"><table class="data-table"><thead><tr><th>${shimmer ? '转化结果' : startsWithOutput ? '产物' : '用于制作'}</th><th>${shimmer ? '投入物品' : '材料'}</th>${shimmer ? '' : '<th>制作站</th>'}</tr></thead>
    <tbody>${recipes.map(recipe => `<tr><td>${link(recipe.result)} <span class="muted">× ${esc(recipe.amount)}</span>${recipeCitation(recipe)}
      ${recipe.platform && !recipe.legacy ? `<small>${esc(recipe.platform)}</small>` : ''}</td>
      <td><ul>${recipe.items.map(item => `<li>${link(item)} <span class="muted">× ${esc(item.count)}</span></li>`).join('')}</ul></td>
      ${shimmer ? '' : `<td>${recipe.stations.map(link).join(' <span class="muted">或</span> ') || '—'}</td>`}</tr>`).join('')}</tbody></table></div></div>`;
}

const modeNames = { normal:'经典', expert:'专家', master:'大师' };
function dropTable(drops, incoming = false) {
  const filter = drops.length > 5 && new Set(drops.map(row => row.modes?.join(','))).size > 1;
  return `${filter ? `<div class="table-filter">
    <label>难度 <select data-drop-filter><option value="">全部</option>${Object.entries(modeNames).map(([mode,label]) =>
      `<option value="${mode}">${label}</option>`).join('')}</select></label><output aria-live="polite"></output></div>` : ''}
    <div class="data-scroll"><table class="data-table"><thead><tr><th>${incoming ? '来源' : '掉落物'}</th><th class="numeric">数量</th><th class="numeric">概率</th><th>难度</th></tr></thead><tbody>
    ${drops.map(row => `<tr data-modes="${esc(row.modes?.join(' ') || '')}"><td>${link(incoming ? row.source : row.item)}${row.bag ? `<small>开袋 · ${link(row.bag)}</small>` : ''}
    ${row.condition ? `<small>${esc(row.condition)}</small>` : ''}${row.current ? '' : badge('历史快照','quiet')}</td>
      <td class="numeric">${esc(row.quantity)}</td><td class="numeric">${esc(row.rate || '—')}</td>
      <td>${row.modes?.map(mode => badge(modeNames[mode],mode)).join(' ') || '—'}</td></tr>`).join('')}</tbody></table></div>`;
}

function articleBlock(block) {
  if (block.type === 'p') return `<p>${inline(block.content)}</p>`;
  if (block.type === 'table') return `<div class="data-scroll"><table class="data-table article-table"><tbody>${block.rows.map(row =>
    `<tr>${row.map(cell => {
      const tag = cell.head ? 'th' : 'td';
      return `<${tag} colspan="${Number(cell.col) || 1}" rowspan="${Number(cell.row) || 1}">${inline(cell.content)}</${tag}>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  const tag = block.type === 'ol' ? 'ol' : 'ul';
  return `<${tag}>${block.rows.map(parts => `<li>${inline(parts)}</li>`).join('')}</${tag}>`;
}
function statsPanel(entry) {
  if (!entry.stats.length && !entry.variants?.length) return '';
  const list = (table, offset) => `<div class="stat-group">${table.name && offset > 0 ? `<h3>${esc(table.name)}</h3>` : ''}
    <dl>${table.rows.map(([name,value]) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></div>`;
  return `<section class="stat-panel"><div class="stat-head"><h2>属性</h2>${entry.statsLegacy ? badge('历史快照','quiet') : ''}</div>
    ${entry.stats.slice(0,2).map(list).join('')}${entry.stats.length > 2 || entry.variants?.length ? `<details>
    <summary>查看变体属性</summary>${(entry.variants?.length ? entry.variants : entry.stats.slice(2)).map((table,i) => list(table,i+1)).join('')}</details>` : ''}</section>`;
}

function renderEntry(entry, requestedSection) {
  const intro = entry.sections.filter(section => !section.title);
  const sections = entry.sections.filter(section => section.title
    && !(entry.recipes.length && /^(?:制作|配方)$/.test(section.title))
    && !((entry.usedIn.length || entry.madeHere?.length) && /^(?:用于|用于制作)$/.test(section.title))
    && !(entry.transforms?.length && /^微光(?:嬗变|转化)?$/.test(section.title)));
  const rows = [];
  const recipes = entry.recipes.filter(recipe => !recipe.legacy);
  const legacyRecipes = entry.recipes.filter(recipe => recipe.legacy);
  if (recipes.length || legacyRecipes.length) rows.push(['recipe','制作配方',
    `${recipes.length ? recipeTable(recipes) : ''}${legacyRecipes.length ? `<details><summary>旧平台配方 (${legacyRecipes.length})</summary>${recipeTable(legacyRecipes)}</details>` : ''}`]);
  if (entry.foundAt.length) rows.push(['found','掉落来源', dropTable(entry.foundAt, true)]);
  if (entry.drops.length) rows.push(['drops','掉落物', dropTable(entry.drops)]);
  if (entry.usedIn.length) rows.push(['uses','用于制作', (entry.usedIn.some(row => !row.legacy) ? recipeTable(entry.usedIn.filter(row => !row.legacy), 'used') : '') +
    (entry.usedIn.some(row => row.legacy) ? `<details><summary>旧平台用途</summary>${recipeTable(entry.usedIn.filter(row => row.legacy),'used')}</details>` : '')]);
  if (entry.madeHere?.length) {
    const current = entry.madeHere.filter(row => !row.legacy);
    const historical = entry.madeHere.filter(row => row.legacy);
    rows.push(['station','在此制作', (current.length ? recipeTable(current) : '') +
      (historical.length ? `<details><summary>旧平台产物</summary>${recipeTable(historical)}</details>` : '')]);
  }
  if (entry.transforms?.length) rows.push(['shimmer','微光转化', recipeTable(entry.transforms, 'shimmer')]);
  if (entry.unlock.length && !entry.live) rows.push(['unlock','获取方式', entry.unlock.map(parts => `<p>${inline(parts)}</p>`).join('')]);
  for (const [i, section] of sections.entries()) rows.push([`read-${i}`,section.title,section.blocks.map(articleBlock).join('')]);
  const favorite = favoriteStorage.includes(entry.id);
  const updated = entry.live ? `采集于 ${cnDate(entry.fetchedAt)}${entry.articleDate ? ` · Wiki 页面编辑于 ${entry.articleDate}` : ''}`
    : `历史快照 · ${meta.legacyDate}`;
  const jumpLink = ([id,title]) => `<a href="${entryLink(entry.id)}?section=${id}" data-section="${id}">${esc(title)}</a>`;
  const shortcuts = rows.filter(([id]) => !id.startsWith('read-'));
  main.innerHTML = `<section class="entry-head page-head">
    <div class="breadcrumbs"><a href="#/">首页</a>${icon('right',14)} <a href="${browseLink('',entry.kind)}">${names[entry.kind]}</a>${icon('right',14)} <span>${esc(display(entry))}</span></div>
    <div class="entry-lead">${tile(entry,'sprite-large')}<div><h1>${esc(display(entry))}</h1>${entry.en && entry.en !== entry.title ? `<p>${esc(entry.en)}</p>` : ''}</div>
      <button class="button save-button" type="button" aria-pressed="${favorite}">${icon('bookmark', 18)} <span>${favorite ? '已收藏' : '收藏'}</span></button></div>
    <div class="entry-meta">${badge(categoryName(entry))}${entry.hard ? badge('困难模式','quiet') : ''}${entry.live ? badge('已采集','fresh') : badge('历史快照','quiet')}${entry.bodyLegacy ? badge('正文历史快照','quiet') : ''}
    <a href="${esc(entry.source)}" target="_blank" rel="noopener">Wiki 原文 ${icon('external',15)}</a></div>
    ${shortcuts.length ? `<nav class="entry-jumps" aria-label="快速查看">${shortcuts.map(jumpLink).join('')}</nav>` : ''}
  </section>
  <div class="entry-layout">
    <article class="reading">
      ${intro.length ? `<div class="entry-intro">${intro.flatMap(section => section.blocks.map(articleBlock)).join('')}</div>` : ''}
      ${rows.map(([id,title,content]) => `<section id="section-${id}"><h2>${esc(title)}</h2>${content}</section>`).join('')}
    </article>
    <aside class="entry-aside">
      ${statsPanel(entry)}
      ${rows.length ? `<nav class="toc" aria-label="本页目录"><h2>本页目录</h2>${rows.map(jumpLink).join('')}</nav>` : ''}
      <p class="source-date">${esc(updated)}</p>
    </aside>
  </div>`;
  const button = main.querySelector('.save-button');
  button.addEventListener('click', () => {
    const saved = favoriteStorage.includes(entry.id);
    favoriteStorage = saved ? favoriteStorage.filter(id => id !== entry.id) : [entry.id, ...favoriteStorage];
    writeLocal('terraria-favorites', favoriteStorage);
    button.setAttribute('aria-pressed', String(!saved));
    button.querySelector('span').textContent = saved ? '收藏' : '已收藏';
  });
  main.querySelectorAll('[data-section]').forEach(element => element.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const section = document.getElementById('section-' + element.dataset.section);
    if (!section) return;
    event.preventDefault();
    history.replaceState(null, '', element.getAttribute('href'));
    section.scrollIntoView();
    const heading = section.querySelector('h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll:true });
  }));
  if (requestedSection) document.getElementById('section-' + requestedSection)?.scrollIntoView();
  main.querySelectorAll('[data-drop-filter]').forEach(select => {
    const rows = [...select.closest('section').querySelectorAll('tr[data-modes]')];
    select.addEventListener('change', () => {
      for (const row of rows) row.hidden = !!select.value && !row.dataset.modes.split(' ').includes(select.value);
      select.closest('.table-filter').querySelector('output').value = `${rows.filter(row => !row.hidden).length} 条掉落`;
    });
  });
  main.querySelectorAll('[data-recipe-filter]').forEach(input => {
    const list = input.closest('.recipe-list');
    const rows = [...list.querySelectorAll('tbody tr')].map(node => ({ node, text:key(node.textContent) }));
    input.addEventListener('input', () => {
      const query = key(input.value);
      let count = 0;
      for (const row of rows) {
        row.node.hidden = !row.text.includes(query);
        if (!row.node.hidden) count++;
      }
      list.querySelector('output').value = `${count} 条配方`;
    });
  });
  writeLocal('terraria-recent', historyStorage = [entry.id, ...historyStorage.filter(id => id !== entry.id)].slice(0, 30));
}

function unavailable() {
  main.innerHTML = `<div class="empty-state">${icon('box',29)}<h1>找不到这个条目</h1><p>请在图鉴中按名称查找。</p><a class="button" href="#/browse">打开图鉴</a></div>`;
}

async function render() {
  if (!meta) return;
  const token = ++revision;
  const [path, query = ''] = location.hash.replace(/^#/, '').split('?');
  const view = path.startsWith('/entry/') ? 'entry' : path === '/browse' ? 'browse' : path === '/saved' ? 'saved' : 'home';
  const current = view === 'entry' ? 'browse' : view;
  document.querySelectorAll('[data-nav]').forEach(anchor => {
    if (anchor.dataset.nav === current) anchor.setAttribute('aria-current','page');
    else anchor.removeAttribute('aria-current');
  });
  const keepFocus = focusSearch;
  window.scrollTo(0,0);
  document.title = '泰拉瑞亚离线维基';
  if (view === 'home') renderHome();
  if (view === 'browse') renderBrowse(new URLSearchParams(query));
  if (view === 'saved') renderSaved();
  if (view === 'entry') {
    const id = path.slice('/entry/'.length);
    if (!byId.has(id)) { unavailable(); return; }
    main.innerHTML = '<p class="initial" role="status">正在读取条目…</p>';
    try {
      const entry = await getEntry(id);
      if (token !== revision) return;
      if (!entry) { unavailable(); return; }
      renderEntry(entry, new URLSearchParams(query).get('section'));
      document.title = display(entry) + ' · 泰拉瑞亚离线维基';
    } catch (error) {
      if (token === revision) main.innerHTML = `<div class="empty-state"><h1>条目加载失败</h1><p>${esc(error.message)}。请刷新，或重新运行 npm run build。</p><a class="button" href="#/browse">返回图鉴</a></div>`;
    }
  }
  if (!keepFocus) main.focus({ preventScroll:true });
}

function goSearch() {
  const input = document.querySelector('#wiki-search');
  if (input) {
    input.focus();
    input.select();
    return;
  }
  focusSearch = true;
  location.hash = '#/browse';
}
headerSearch.addEventListener('click', goSearch);
document.addEventListener('keydown', event => {
  const typing = event.target.closest?.('input,select,textarea,[contenteditable]');
  if ((event.key === '/' && !typing && !event.altKey) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
    event.preventDefault();
    goSearch();
  }
});
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', render);
window.addEventListener('load', () => {
  if (!meta) main.innerHTML = '<div class="empty-state"><h1>本地图鉴尚未生成</h1><p>在项目目录运行 <code>npm run build</code>，然后重新打开本页。</p></div>';
});

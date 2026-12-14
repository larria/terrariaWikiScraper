import { access, mkdir, open, readFile, readdir, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dataPath, idFor, readJSON, root, shard, spriteName, titleKey, unique, wikiPage, fileFor } from './shared.mjs';
import { cargoText, parseWiki, redirectTarget } from './wikitext.mjs';

const categoryNames = [
  ['weapon', '武器'], ['armor', '盔甲'], ['accessory', '饰品'], ['tool', '工具'],
  ['potion', '药水'], ['food', '食物'], ['ammunition', '弹药'], ['crafting station', '制作站'],
  ['furniture', '家具'], ['block', '物块'], ['wall', '墙'], ['crafting material', '制作材料'],
  ['boss summon', 'Boss 召唤物'], ['pet summon', '宠物'], ['mount summon', '坐骑'],
  ['ore', '矿石'], ['bar', '锭'], ['vanity', '时装'], ['dye', '染料'], ['mechanism', '机械'],
  ['宝藏袋', '宝藏袋'], ['grab bag','宝藏袋'], ['永久增益', '永久增益'], ['permanent booster','永久增益']
];
const itemLabels = { damage:'伤害', damagetype:'伤害类型', defense:'防御', critical:'暴击率', knockback:'击退',
  usetime:'使用时间', velocity:'射弹速度', pick:'镐力', axe:'斧力', hammer:'锤力', mana:'魔力消耗', hheal:'生命恢复',
  mheal:'魔力恢复', fishing:'渔力', bait:'鱼饵力', rare:'稀有度', stack:'最大堆叠', sell:'卖出',
  buy:'买入', research:'研究数量', tooltip:'工具提示', itemid:'物品 ID' };
const npcLabels = { life:'最大生命值', damage:'伤害', defense:'防御', knockback:'击退抗性', environment:'环境', ai:'AI 类型', npcid:'NPC ID' };
const towns = new Set('向导,商人,护士,爆破专家,染料商,渔夫,动物学家,树妖,画家,高尔夫球手,军火商,酒馆老板,发型师,哥布林工匠,巫医,服装商,机械师,派对女孩,巫师,税收官,松露人,海盗,蒸汽朋克人,机器侠,公主,骷髅商人,旅商,游客,老人,NPC,城镇史莱姆'.split(','));
const biomes = new Set('森林,丛林,地下丛林,地狱,腐化之地,猩红之地,神圣之地,雪原生物群落,冰雪生物群系,沙漠,地下沙漠,地牢,蘑菇生物群落,太空,天空,洞穴,地下,地层,海洋,微光,以太,墓地,花岗岩洞,大理石洞,蜘蛛洞,神庙,丛林神庙,地表,绿洲'.split(','));
const guides = /^(指南:|Guide:)|^(?:电脑版版本历史|主机版版本历史|移动版版本历史|困难模式|Boss|事件|制作站|制作)$/i;
const data = file => readJSON(join(dataPath, 'cargo_tables', file + '.json'));
const group = (rows, key) => {
  const map = new Map();
  for (const row of rows) {
    const name = row[key];
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(row);
  }
  return map;
};
const itemGroup = group(await data('Items'), '_pageName');
const npcGroup = group(await data('NPCs'), '_pageName');
const sourceWeapons = group((await data('Weapon_source')).filter(row => row.lang === 'zh'), 'weapon');
const snapshot = await readJSON(join(dataPath, 'current.json'), { format:1, pages:{} });
if (snapshot.format !== 1) throw new Error('无法识别在线快照格式');
const rawPath = join(dataPath, 'raw_wikitext');
const files = new Map((await readdir(rawPath)).map(file => [file.normalize('NFC'), file]));
const titles = unique([
  ...await readJSON(join(dataPath, 'all_pages.json')), ...itemGroup.keys(),
  ...npcGroup.keys(), ...Object.keys(snapshot.pages)
]).filter(title => !/^(?:模板:|Template:|文件:|File:|语言包[:/]|旧版:)/i.test(title));
const raw = new Map();
const redirects = new Map();

for (let i = 0; i < titles.length; i += 150) {
  await Promise.all(titles.slice(i, i + 150).map(async title => {
    const file = files.get(fileFor(title).normalize('NFC'));
    if (!file) return;
    const source = await readFile(join(rawPath, file), 'utf8');
    const redirect = redirectTarget(source);
    if (redirect && !snapshot.pages[title]) redirects.set(titleKey(title), redirect);
    else if (source.trim()) raw.set(title, source);
  }));
}

function wikiEnglish(source) {
  return source?.slice(0, 2500).match(/<!--\s*\$E\$\s*(.*?)\s*\$E\$\s*-->/)?.[1];
}
function picture(value) {
  return value?.match(/\[\[(?:file|image):([^\]|]+)[|\]]/i)?.[1] ?? '';
}
function cargoStats(rows, labels, name) {
  return (rows ?? []).map(row => ({
    name:cargoText(row[name] || ''),
    rows:Object.entries(labels).map(([key, label]) => [label, cargoText(row[key])]).filter(([, value]) => value),
  })).filter(record => record.rows.length);
}
function itemCategory(types) {
  return categoryNames.find(([key]) => types.includes(key))?.[1] ?? '其他物品';
}
function liveCategory(page) {
  const value = page?.stats?.[0]?.rows.find(([key]) => key === '类型')?.[1] ?? '';
  return categoryNames.find(([, label]) => value.includes(label))?.[1];
}

const records = new Map();
const byEnglish = new Map();
const aliases = new Map();
const sprites = new Set(await readdir(join(root, 'web/assets/sprites')).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return [];
}));
for (const title of titles) {
  const redirectKey = titleKey(title);
  if (redirects.has(redirectKey)) continue;
  const old = raw.get(title);
  const live = snapshot.pages[title];
  const items = itemGroup.get(title);
  const npcs = npcGroup.get(title);
  if (!old && !live && !items && !npcs) continue;
  const representative = items?.[0];
  const mainNpc = npcs?.find(row => cargoText(row.name) === title) ?? npcs?.[0];
  const types = unique(items?.flatMap(row => row.type?.toLowerCase().split('^')) ?? []);
  const isItem = !!items || live?.kind === 'item';
  const boss = !isItem && (live?.kind === 'boss' || /\|[ \t]*type\d*[ \t]*=[ \t]*boss[ \t]*(?=\r?$|[|}])/im.test(old ?? ''));
  const kind = boss ? 'boss' : biomes.has(title) ? 'biome' : towns.has(title) ? 'npc' : guides.test(title) ? 'guide'
    : isItem ? 'item' : npcs || live?.kind === 'npc' ? 'enemy' : 'article';
  const category = kind === 'item' ? liveCategory(live) || itemCategory(types) : '';
  const en = representative?.name ?? mainNpc?.nameraw ?? wikiEnglish(old) ?? '';
  const imageFile = representative?.imagefile || picture(mainNpc?.image);
  const cachedSprite = imageFile && spriteName(imageFile);
  const image = live?.image && sprites.has(live.image) ? live.image : sprites.has(cachedSprite) ? cachedSprite : '';
  const id = idFor(title);
  const record = {
    id, title, label:title.replace(/^(?:Guide|指南):/i,''), en, kind, category, image, live:!!live,
    hard:items ? items.some(row => row.hardmode === '1') : undefined,
    source:live?.source || wikiPage(title), articleDate:live?.revisionDate, fetchedAt:live?.fetchedAt,
    aliases:[], stats:[], recipes:[], usedIn:[], madeHere:[], transforms:[], drops:[], foundAt:[], unlock:[], sections:[],
  };
  records.set(title, record);
  aliases.set(titleKey(title), record);
  if (en && !byEnglish.has(titleKey(en))) byEnglish.set(titleKey(en), { record, text:title });
  for (const row of items ?? []) {
    for (const name of [row.name, row.internalname].filter(n => n && n !== 'None')) {
      const variant = titleKey(row.name) === titleKey(en) ? title : row.name;
      if (!byEnglish.has(titleKey(name))) byEnglish.set(titleKey(name), { record, text:variant });
      if (name !== en) record.aliases.push(name);
    }
  }
  for (const row of npcs ?? []) {
    const name = cargoText(row.name);
    if (row.nameraw && !byEnglish.has(titleKey(row.nameraw))) byEnglish.set(titleKey(row.nameraw), { record, text:name || title });
    if (row.nameraw !== en) record.aliases.push(row.nameraw);
    if (name !== title) record.aliases.push(name);
  }
  const cargo = items ? cargoStats(items, itemLabels, 'name') : cargoStats(npcs, npcLabels, 'name');
  record.stats = live?.stats?.length
    ? live.stats.map(table => ({ ...table, rows:table.rows.map(([label,value]) =>
      [label, label === '类型' ? value.replace(/(武器|家具)(制作材料|制作站)/g,'$1 / $2') : value]) }))
    : cargo;
  record.statsLegacy = !!live && !live.stats?.length && !!cargo.length;
  if (cargo.length > 1 && live?.stats?.length && items) record.variants = cargo;
}

function find(target) {
  const input = titleKey(target);
  let key = input;
  const seen = new Set();
  while (!seen.has(key) && redirects.has(key)) {
    seen.add(key);
    key = titleKey(redirects.get(key));
  }
  const record = aliases.get(key);
  return record ? { record, text:record.title } : byEnglish.get(key) ?? byEnglish.get(input);
}
function ref(target, label) {
  const result = find(target);
  const alias = byEnglish.get(titleKey(target));
  const variant = alias?.record === result?.record ? alias?.text : undefined;
  return { id:result?.record.id, text:label || variant || result?.text || target };
}

for (const [alias] of redirects) {
  const result = find(alias);
  if (result && alias !== titleKey(result.record.title)) result.record.aliases.push(alias);
}
for (const record of records.values()) {
  const live = snapshot.pages[record.title];
  const old = raw.get(record.title);
  const oldSections = !live?.sections?.length && old
    ? parseWiki(old, term => find(term)?.text ?? term) : [];
  record.sections = live?.sections?.length ? live.sections : oldSections;
  record.bodyLegacy = !!live && !!oldSections.length;
  for (const row of sourceWeapons.get(record.en) ?? []) {
    const sections = parseWiki(row.source, term => find(term)?.text ?? term);
    record.unlock.push(...sections.flatMap(section => section.blocks).filter(block => block.type === 'p').map(block => block.content));
  }
  record.aliases = unique(record.aliases);
}

const byId = new Map([...records.values()].map(record => [record.id, record]));
const shimmerId = records.get('微光')?.id;
function addTransform(recipe, sourceId) {
  const linked = unique([shimmerId, sourceId, recipe.result.id, ...recipe.items.map(item => item.id)]);
  for (const id of linked) byId.get(id)?.transforms.push(recipe);
}
const oldPlatforms = { 'old-gen 3ds':'前代主机版、任天堂3DS版', 'old-gen':'前代主机版', '3ds':'任天堂3DS版' };
function recipePlatform(label) {
  if (!label) return '';
  const platforms = label.replace(/、和/g, '、').split('、');
  if (!platforms.every(platform => /^(?:前代主机版|(?:任天堂)?3DS版)$/.test(platform))) return '';
  return [platforms.includes('前代主机版') && '前代主机版',
    platforms.some(platform => /3DS版$/.test(platform)) && '任天堂3DS版'].filter(Boolean).join('、');
}

function variantsKey(part) {
  const target = byId.get(part.id);
  const normalized = titleKey(part.text);
  return target && normalized === titleKey(target.en) ? titleKey(target.title) : normalized;
}
function recipeKey(recipe) {
  return JSON.stringify([[recipe.result.id, variantsKey(recipe.result)], recipe.amount,
    recipe.items.map(item => [item.id, variantsKey(item), item.count]).sort(),
    recipe.stations.map(station => [station.id, variantsKey(station)]).sort(), recipe.legacy || '']);
}
function uniqueRecipes(rows) {
  const captured = new Map();
  for (const row of rows) {
    const key = recipeKey(row);
    const previous = captured.get(key);
    if (!previous || (row.current && !previous.current)) captured.set(key, row);
  }
  return [...captured.values()].sort((left, right) => Number(right.current) - Number(left.current));
}

const liveVariants = new Map();
for (const record of records.values()) {
  for (const row of snapshot.pages[record.title]?.recipes ?? []) {
    const result = ref(row.result.target || row.result.text, row.result.text);
    if (!result.text) continue;
    const oldSnapshotMethod = row.station.length ? 'craft'
      : row.used && record.category === '制作站' ? 'station' : 'shimmer';
    const method = row.method || oldSnapshotMethod;
    const recipe = {
      result, amount:row.amount,
      items:row.items.map(item => ({ ...ref(item.target || item.text, item.text), count:item.count })),
      stations:row.station.map(station => ref(station, station)),
      current:true, legacy:recipePlatform(row.platform), platform:row.platform
    };
    if (method === 'shimmer') {
      addTransform(recipe, record.id);
      continue;
    }
    if (method === 'station') {
      recipe.stations = [ref(record.title)];
      record.madeHere.push(recipe);
      continue;
    }
    if (row.used) {
      record.usedIn.push(recipe);
      continue;
    }
    if (result.id === record.id) {
      record.recipes.push(recipe);
      if (!recipe.legacy) {
        if (!liveVariants.has(record.id)) liveVariants.set(record.id, new Set());
        liveVariants.get(record.id).add(variantsKey(result));
      }
    }
  }
}

for (const row of await data('Recipes')) {
  const record = find(row.result)?.record;
  if (!record) continue;
  const result = ref(row.result);
  const shimmer = row.station === 'Shimmer';
  const stations = shimmer ? [] : [ref(row.station || '徒手')];
  if (!shimmer && row.legacy !== '1' && liveVariants.get(record.id)?.has(variantsKey(result))) continue;
  const items = (row.args || row.ings || '').split('^').map(part => part.replace(/^¦/, '').split('¦'))
    .map(([name,count]) => ({ ...ref(name.split('#')[0]), count:count || '1' })).filter(item => item.text);
  if (!items.length) continue;
  const recipe = { result, amount:row.amount || '1', items, stations,
    legacy:row.legacy === '1' ? oldPlatforms[row.version] || row.version || '旧平台' : '', current:false };
  if (shimmer) addTransform(recipe);
  else record.recipes.push(recipe);
}

for (const record of records.values()) {
  record.recipes = uniqueRecipes(record.recipes);
  for (const recipe of record.recipes) {
    for (const id of unique(recipe.items.map(item => item.id))) byId.get(id)?.usedIn.push(recipe);
    for (const id of unique(recipe.stations.map(station => station.id))) byId.get(id)?.madeHere.push(recipe);
  }
}
for (const record of records.values()) {
  record.usedIn = uniqueRecipes(record.usedIn);
  record.madeHere = uniqueRecipes(record.madeHere);
  record.transforms = uniqueRecipes(record.transforms);
}

const liveDropSources = new Set(Object.entries(snapshot.pages).filter(([, page]) => page.hasDropTable).map(([title]) => title));
let dropsCount = 0;
function addDrop(source, drop, current) {
  const record = byId.get(source.id);
  const dropper = { ...drop, source, current };
  record?.drops.push(dropper);
  byId.get(drop.item.id)?.foundAt.push(dropper);
  dropsCount++;
}
for (const row of await data('Drops')) {
  if (!row.item) continue;
  const source = ref(row._pageName, cargoText(row.name) || row.nameraw || row._pageName);
  if (liveDropSources.has(byId.get(source.id)?.title)) continue;
  const modes = ['normal', 'expert', 'master'].filter(mode => row[mode] === '1');
  const condition = cargoText(row.custom?.match(/<span class="note[^"]*">([\s\S]*?)<\/span>/)?.[1] ?? '');
  addDrop(source, { item:ref(row.item), quantity:row.quantity || '1', rate:cargoText(row.rate), modes, condition }, false);
}
for (const title of liveDropSources) {
  for (const row of snapshot.pages[title].drops) {
    addDrop(ref(title), { ...row, item:ref(row.item.target, row.item.text),
      bag:row.bag ? ref(row.bag.target, row.bag.text) : null }, true);
  }
}

const index = [];
const shards = new Map();
const counts = {};
const active = [...records.values()].filter(record => record.sections.length || record.stats.length || record.recipes.length || record.usedIn.length || record.madeHere.length || record.transforms.length || record.drops.length || record.foundAt.length);
for (const record of active) {
  record.sections = record.sections.map(section => ({ ...section, blocks:section.blocks.map(block => {
    const resolve = parts => parts.map(part => typeof part === 'string' ? part : ref(part.target, part.text));
    if (block.type === 'p') return { ...block, content:resolve(block.content) };
    if (block.type === 'table') return { ...block, rows:block.rows.map(row => row.map(cell => ({ ...cell, content:resolve(cell.content) }))) };
    return { ...block, rows:block.rows.map(resolve) };
  }) }));
  record.unlock = record.unlock.map(parts => parts.map(part => typeof part === 'string' ? part : ref(part.target, part.text)));
  const { id, title, label, en, kind, category, image, live, hard, aliases: search } = record;
  index.push({ id, title, label:label === title ? undefined : label, en, kind, category, image, live, hard, search,
    craft:record.recipes.some(r => !r.legacy), drop:!!record.foundAt.length || !!record.drops.length });
  delete record.aliases;
  const part = shard(id);
  if (!shards.has(part)) shards.set(part, {});
  shards.get(part)[id] = record;
  counts[kind] = (counts[kind] ?? 0) + 1;
}
const indexIds = new Set(index.map(entry => entry.id));
for (const map of shards.values()) {
  for (const record of Object.values(map)) {
    const sanitize = value => {
      if (!value || typeof value !== 'object') return;
      if ('id' in value && !indexIds.has(value.id)) delete value.id;
      for (const item of Object.values(value)) sanitize(item);
    };
    sanitize(record);
  }
}

const web = join(root, 'web');
const target = join(web, 'library');
const temp = join(web, `.library-${process.pid}`);
const old = `${temp}-previous`;
const js = (handler, ...args) => `window.${handler}(${args.map(value => JSON.stringify(value)).join(',')});\n`;
await mkdir(temp, { recursive:true });
try {
  const recipesCount = active.reduce((count, record) => count + record.recipes.length, 0);
  const metadata = { counts, total:index.length, recipes:recipesCount, drops:dropsCount,
    live:index.filter(row => row.live).length, version:snapshot.version, checkedAt:snapshot.checkedAt,
    sitemapDate:snapshot.sitemapDate, sitemapCount:snapshot.sitemapCount, legacyDate:'2025-11-20' };
  await writeFile(join(temp, 'index.js'), js('terrariaIndex', metadata, index));
  await Promise.all([...shards].map(([part, records]) => writeFile(join(temp, `${part}.js`), js('terrariaShard', part, records))));
  const lockPath = join(web, '.library-publish.lock');
  const lock = await open(lockPath, 'wx').catch(error => {
    if (error.code === 'EEXIST') throw new Error(`另一个构建正在发布；如已退出，删除 ${lockPath} 后重试。`);
    throw error;
  });
  try {
    const exists = await access(target).then(() => true, () => false);
    if (exists) await rename(target, old);
    try {
      await rename(temp, target);
    } catch (error) {
      if (exists) await rename(old, target);
      throw error;
    }
    await rm(old, { recursive:true, force:true });
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
  console.log(`完成：${index.length} 个索引条目、${recipesCount} 条配方、${dropsCount} 条掉落、${metadata.live} 个在线采集条目。`);
} finally {
  await rm(temp, { recursive:true, force:true });
}

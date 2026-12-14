import { load } from 'cheerio';
import { plainSpace, unique, wiki } from './shared.mjs';

const skip = '.reference,.mw-editsection,.mw-cite-backlink,.only-external';
const dropDifficulties = ['normal', 'expert', 'master'];

export function wikiTitle(href) {
  if (!href) return '';
  try {
    const url = new URL(href, wiki);
    if (url.origin !== wiki || !url.pathname.startsWith('/zh/wiki/')) return '';
    return decodeURIComponent(url.pathname.slice(9)).replaceAll('_', ' ');
  } catch {
    return '';
  }
}

export function parseSitemap(xml, index = false) {
  const $ = load(xml, { xml: true });
  return $(index ? 'sitemap' : 'url').map((_, el) => {
    const loc = $(el).children('loc').text();
    const lastmod = $(el).children('lastmod').text();
    return { loc, lastmod };
  }).get().filter(entry => entry.loc);
}

export function desktopVersion(html) {
  const $ = load(html);
  return $('.platform-and-version-text').filter((_, el) => /Steam|GOG/.test($(el).children('.platform').text()))
    .first().find('.versionnumber').text().match(/\d+(?:\.\d+){2,3}/)?.[0] ?? '';
}

export function parsePage(html, title) {
  const $ = load(html);
  const article = $('#mw-content-text .mw-parser-output').first();
  if (!article.length) throw new Error(`无法找到正文：${title}`);
  article.find(skip).remove();
  article.find('br').before(' / ');
  const text = el => plainSpace(el.text());
  const linkRef = el => {
    const label = el.is('.i') ? el : el.find('.i').first();
    const within = label.length ? label : el;
    const anchors = within.find('a[href]').filter((_, anchor) => wikiTitle($(anchor).attr('href'))
      && !$(anchor).closest('.note,.eico,.id,.version-note').length);
    const self = within.find('.mw-selflink').first();
    const link = anchors.filter((_, anchor) => text($(anchor))).first();
    const anchor = link.length ? link : anchors.first();
    const hint = el.attr('data-sort-value') || text(self) || within.find('img').filter((_, img) =>
      !$(img).closest('.eico,.version-note').length).first().attr('alt');
    const target = wikiTitle(anchor.attr('href')) || hint || '';
    return { target, text:text(anchor) || hint || target || text(within) };
  };
  const boxes = article.find('.infobox');
  const firstBox = boxes.first();
  const stats = boxes.map((_, el) => {
    const box = $(el);
    const rows = box.find('tr').map((_, tr) => {
      const cells = $(tr).children('td,th');
      if (cells.length !== 2) return null;
      const key = text(cells.eq(0));
      let value = text(cells.eq(1).clone().find('.eico').remove().end());
      if (!value && key === '稀有度') value = cells.eq(1).find('img').first().attr('alt') ?? '';
      return key && value ? [[key, value]] : null;
    }).get();
    return rows.length ? { name: text(box.find('.namesub,.namesub2').first()), rows } : null;
  }).get();

  const recipes = [];
  let usedIn = false;
  let shimmer = false;
  let inHistory = false;
  article.children().each((_, node) => {
    const el = $(node);
    const heading = el.is('.mw-heading') ? el.children('h2,h3').first() : el;
    if (heading.is('h2,h3')) {
      if (heading.is('h2')) {
        inHistory = /历史|历史变更|版本记录/.test(text(heading));
        usedIn = false;
        shimmer = false;
      }
      if (/^微光(?:嬗变|转化)?$/.test(text(heading))) shimmer = true;
      else if (/^(?:配方|合成|用于(?:制作)?)$/.test(text(heading))) shimmer = false;
      if (/用于|用来制作|可用来制作/.test(text(heading))) usedIn = true;
      else if (/^(?:配方|合成|制作树)$/.test(text(heading))) usedIn = false;
    }
    if (el.is('table.recipes') && !inHistory) {
      const headers = el.find('tr').first().children('th').map((_, th) => text($(th))).get();
      const method = shimmer || headers.some(header => /^(?:输出|输入)$/.test(header))
        ? 'shimmer' : usedIn && !headers.some(header => /制作站/.test(header)) ? 'station' : 'craft';
      recipes.push(...readRecipes(el, method, usedIn));
    }
  });

  function readRecipes(table, method, used) {
    const resultRows = [];
    const inherited = new Map();
    for (const row of table.find('tr').toArray()) {
      const el = $(row);
      const storedCell = key => {
        const cell = el.children(`td.${key}`).first();
        if (cell.length) {
          inherited.set(key, { el:cell, left:Number(cell.attr('rowspan') ?? 1) - 1 });
          return cell;
        }
        const stored = inherited.get(key);
        if (stored?.left > 0) {
          stored.left--;
          return stored.el;
        }
        return cell;
      };
      const result = storedCell('result');
      const station = storedCell('station');
      const ingredients = el.children('td.ingredients').find('li');
      if (!result.length || !ingredients.length) continue;
      const resultRef = linkRef(result);
      if (!resultRef.text || /^(?:电脑版|主机版|移动版|物品 ID|任天堂.*版)$/.test(resultRef.text)) continue;
      const amount = text(result.find('.nowrap')).match(/[\d,.]+/)?.[0] ?? '1';
      const items = ingredients.map((_, item) => {
        const el = $(item);
        const ref = linkRef(el);
        const count = text(el.find('.nowrap')).match(/[\d,.]+/)?.[0]
          ?? text(el).match(/\((\d+)\)\s*$/)?.[1] ?? '1';
        return { ...ref, count };
      }).get().filter(item => item.text);
      const stationNodes = station.find('.i');
      const stations = unique((stationNodes.length
        ? stationNodes.map((_, node) => linkRef($(node)).text)
        : station.find('a[href]').map((_, a) => wikiTitle($(a).attr('href')))).get());
      const platform = unique(result.find('.version-note img,.eico[title]').map((_, tag) =>
        $(tag).attr('alt') || $(tag).attr('title')).get()).join('、');
      resultRows.push({ result:resultRef, amount, items, station:stations.length ? stations : [text(station)].filter(Boolean),
        method, used, ...(platform ? { platform } : {}) });
    }
    return resultRows;
  }

  const drops = [];
  for (const list of article.find('.drops.items').toArray()) {
    let condition = '';
    let bag = null;
    let previous = null;
    $(list).children('li').each((_, el) => {
      const row = $(el);
      const cells = row.children('div');
      if (row.is('.groupstart')) { condition = text(row); return; }
      if (row.is('.groupend')) { condition = ''; return; }
      if (row.is('.lootstart')) { bag = previous?.item ?? null; return; }
      if (row.is('.lootend')) { bag = null; return; }
      if (cells.length !== 2 || !cells.first().find('a[href]').length) return;
      const classes = (row.attr('class') ?? '').split(/\s+/).find(c => /^m-(?:normal|master|expert)/.test(c));
      const modes = classes ? dropDifficulties.filter(difficulty => classes.includes(difficulty)) : dropDifficulties;
      const quantity = text(cells.first().find('> .nowrap')).replace(/^[（(]|[）)]$/g, '') || '1';
      const item = linkRef(cells.first());
      const rate = text(cells.last());
      if (!item.text || !rate) return;
      const drop = { item, quantity, rate, modes, condition:plainSpace(`${condition} ${text(cells.first().find('.note'))}`), bag };
      drops.push(drop);
      previous = drop;
    });
  }

  function inline(node) {
    const parts = [];
    function walk(child) {
      if (child.type === 'text') {
        parts.push(child.data.replace(/\s+/g, ' '));
        return;
      }
      if (!child.tagName || ['img','style','script','audio','video'].includes(child.tagName)) return;
      const element = $(child);
      if (element.is('.eico')) return;
      const target = child.tagName === 'a' && wikiTitle(element.attr('href'));
      if (target && text(element)) {
        parts.push({ text:text(element), target });
        return;
      }
      for (const nested of child.children ?? []) walk(nested);
    }
    for (const child of node.children ?? []) walk(child);
    return parts;
  }

  const sections = [{ title:'', blocks:[] }];
  function append(node) {
    const el = $(node);
    if (/^h[2-6]$/.test(node.tagName)) {
      const title = text(el);
      if (title) sections.push({ title, blocks:[] });
    } else if (el.is('p,blockquote,.history-header') && text(el)) {
      sections.at(-1).blocks.push({ type:'p', content:inline(node) });
    } else if (el.is('ul,ol')) {
      const rows = el.children('li').map((_, item) => [inline(item)]).get();
      if (rows.length) sections.at(-1).blocks.push({ type:node.tagName, rows });
    } else if (el.is('table') && !el.is('.recipes,.navbox,.mainpage-table')) {
      const rows = el.find('tr').map((_, tr) => {
        const cells = $(tr).children('th,td').map((_, cell) => [{ content:inline(cell), head:cell.tagName === 'th',
          col:Number($(cell).attr('colspan')) || 1, row:Number($(cell).attr('rowspan')) || 1 }]).get();
        return cells.length ? [cells] : null;
      }).get();
      if (rows.length && rows.length <= 450) sections.at(-1).blocks.push({ type:'table', rows });
    } else if (el.is('.mw-heading,.mw-collapsible-content,.column-count,.columns,.div-col')) {
      for (const child of el.children().toArray()) append(child);
    }
  }
  for (const node of article.children().toArray()) append(node);
  const footerDate = $('#footer-info-lastmod').text().match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
  const revisionDate = footerDate ? footerDate.slice(1).map(part => part.padStart(2, '0')).join('-') : undefined;
  const type = stats[0]?.rows.find(([key]) => key === '类型')?.[1] ?? '';
  return {
    title, kind:firstBox.is('.item') ? 'item' : firstBox.is('.npc') ? (/\bBoss\b/i.test(type) ? 'boss' : 'npc') : undefined,
    revisionDate, stats, recipes, drops, hasDropTable:drops.length > 0,
    image:firstBox.find('img').first().attr('src'),
    sections:sections.filter(section => section.blocks.length)
  };
}

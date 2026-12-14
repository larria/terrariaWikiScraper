import { readFile, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import robotsParser from 'robots-parser';
import { redirectTarget } from './wikitext.mjs';
import { parsePage, parseSitemap, desktopVersion, wikiTitle } from './html.mjs';
import { atomicWrite, dataPath, priority, readJSON, root, idFor, spriteName, wiki, fileFor, matchesPageVersion, partialUpdateStatus } from './shared.mjs';

const { values: options, positionals } = parseArgs({
  options: { limit:{ type:'string', default:'30' }, all:{ type:'boolean' }, help:{ type:'boolean' }, delay:{ type:'string', default:'2300' } },
  allowPositionals:true
});
if (options.help) {
  console.log('npm run wiki:fetch -- [--limit 30 | --all] [--delay 2300] [指定条目 …]');
  process.exit(0);
}
const limit = Number(options.limit);
const spacing = Number(options.delay);
if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(spacing) || spacing < 1500) {
  throw new Error('--limit 必须是正整数；--delay 至少 1500 毫秒。');
}
const agent = 'TerrariaOfflineWiki/2.0 (personal offline reference)';
const lockPath = join(dataPath, '.wiki.lock');
let robots;
let lastRequest = 0;

async function get(url, nullable = false) {
  const address = new URL(url, wiki);
  if (address.origin !== wiki || robots?.isAllowed(address.href, agent) === false) throw new Error(`robots.txt 限制：${address.href}`);
  for (let attempt = 0; attempt < 3; attempt++) {
    await pause(Math.max(0, lastRequest + spacing - Date.now()));
    lastRequest = Date.now();
    let response;
    try {
      response = await fetch(address, { redirect:'manual', signal:AbortSignal.timeout(20_000), headers:{ 'User-Agent':agent } });
    } catch (error) {
      if (attempt === 2) throw error;
      await pause(4000 * (attempt + 1));
      continue;
    }
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    if (nullable && [404, 410].includes(response.status)) return null;
    if (response.status === 429 || response.status >= 500) {
      if (attempt === 2) throw new Error(`HTTP ${response.status} ${address.href}`);
      const header = response.headers.get('retry-after');
      const wait = header ? (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()) : 0;
      await response.body?.cancel();
      const delay = Math.max(Number.isFinite(wait) ? wait : 0, response.status === 429 ? 15_000 * (attempt + 1) : 4000 * (attempt + 1));
      if (delay > 180_000) throw new Error(`HTTP ${response.status}；服务器要求等待 ${Math.ceil(delay / 1000)} 秒后再试`);
      console.warn(`HTTP ${response.status}，等待 ${delay / 1000} 秒重试`);
      await pause(delay);
      continue;
    }
    throw new Error(`HTTP ${response.status} ${address.href}`);
  }
}

async function sprite(url) {
  if (!url) return undefined;
  const address = new URL(url, wiki);
  if (address.origin !== wiki || !/^\/(?:zh\/)?images\//.test(address.pathname)) return undefined;
  const file = decodeURIComponent(address.pathname.split('/').at(-1)).replaceAll('_', ' ');
  if (!/\.(?:png|gif|webp|jpe?g)$/i.test(file)) return undefined;
  const local = spriteName(file);
  const destination = join(root, 'web/assets/sprites', local);
  const present = await readFile(destination).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (present) return local;
  const bytes = await get(address, true);
  if (!bytes || bytes.length > 12 * 1024 * 1024 ||
      !(bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) || bytes.subarray(0,3).toString() === 'GIF'
        || bytes.subarray(8,12).toString() === 'WEBP' || bytes.subarray(0,2).equals(Buffer.from('ffd8','hex')))) return undefined;
  await atomicWrite(destination, bytes);
  return local;
}

async function knownPage(title, byTitle) {
  const seen = new Set();
  while (title && !seen.has(title)) {
    if (byTitle.has(title)) return byTitle.get(title);
    seen.add(title);
    const old = await readFile(join(dataPath, 'raw_wikitext', fileFor(title)), 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    title = redirectTarget(old);
  }
}

function snapshotJSON(snapshot) {
  const { pages, ...meta } = snapshot;
  const rows = Object.entries(pages).sort(([a], [b]) => a.localeCompare(b, 'zh-CN'))
    .map(([title, page]) => `  ${JSON.stringify(title)}: ${JSON.stringify(page)}`);
  return `${JSON.stringify(meta).slice(0,-1)},
"pages": {
${rows.join(',\n')}
}}
`;
}

async function refresh() {
  robots = robotsParser(`${wiki}/robots.txt`, (await get('/robots.txt')).toString());
  const site = await get('/zh/');
  const version = desktopVersion(site.toString());
  const index = parseSitemap((await get('/sitemaps/sitemap-index-terraria_zh.xml')).toString(), true)
    .filter(entry => /-NS_(?:0|10000)-\d+\.xml(?:\.gz)?$/.test(entry.loc));
  if (!index.length) throw new Error('Sitemap 没有正文或指南分片');
  const byTitle = new Map();
  for (const entry of index) {
    let xml = await get(entry.loc);
    if (xml[0] === 0x1f && xml[1] === 0x8b) xml = gunzipSync(xml);
    for (const row of parseSitemap(xml.toString())) {
      const url = new URL(row.loc);
      const title = wikiTitle(row.loc);
      if (url.search || !title || robots.isAllowed(row.loc, agent) === false) continue;
      byTitle.set(title, { ...row, title });
    }
  }
  if (!byTitle.size) throw new Error('Sitemap 无可抓取条目');
  const snapshotFile = join(dataPath, 'current.json');
  const snapshot = await readJSON(snapshotFile, { format:1, pages:{} });
  if (snapshot.format !== 1 || !snapshot.pages || Array.isArray(snapshot.pages)) throw new Error('无法识别在线快照格式');
  const requested = positionals.length ? positionals : [version, ...priority].filter(Boolean);
  const preferred = (await Promise.all([...new Set(requested)].map(async title => {
    const row = await knownPage(title, byTitle);
    if (!row && positionals.length) console.warn(`Sitemap 未收录：${title}`);
    return row;
  }))).filter(Boolean);
  if (positionals.length && !preferred.length) throw new Error('没有可以更新的指定条目');
  const recent = [...byTitle.values()].sort((a,b) => b.lastmod.localeCompare(a.lastmod));
  const ordered = new Map([...preferred, ...(positionals.length ? [] : recent)].map(row => [row.title, row]));
  const versionAtFetch = version || snapshot.version;
  const unavailable = { ...snapshot.unavailable };
  const pending = [...ordered.values()].filter(row => positionals.length
    || (!matchesPageVersion(snapshot.pages[row.title], row, versionAtFetch, snapshot.version)
      && !matchesPageVersion(unavailable[row.title], row, versionAtFetch, snapshot.version)));
  const batch = options.all || positionals.length ? pending : pending.slice(0, limit);
  console.log(`Sitemap 共 ${byTitle.size} 个条目。电脑版 ${version || '未识别'}。本批 ${batch.length} 页。`);
  const completed = {};
  let failure;
  for (const [index, row] of batch.entries()) {
    const cache = join(dataPath, '.wiki-pages', `${idFor(row.title)}.json`);
    try {
      const cached = await readJSON(cache, null);
      if (!positionals.length && matchesPageVersion(cached, row, versionAtFetch)) {
        completed[row.title] = cached;
        continue;
      }
      const html = await get(row.loc, true);
      if (!html) {
        unavailable[row.title] = { lastmod:row.lastmod, checkedVersion:versionAtFetch };
        console.warn(`已下线：${row.title}`);
        continue;
      }
      const capture = parsePage(html.toString(), row.title);
      const imageUrl = capture.image;
      delete capture.image;
      const page = { ...capture, source:row.loc, lastmod:row.lastmod, checkedVersion:versionAtFetch,
        fetchedAt:new Date().toISOString(), imageSource:imageUrl };
      page.image = await sprite(imageUrl) ?? (imageUrl ? snapshot.pages[row.title]?.image : undefined);
      await atomicWrite(cache, JSON.stringify(page));
      completed[row.title] = page;
      delete unavailable[row.title];
      console.log(`[${index + 1}/${batch.length}] ${row.title}`);
    } catch (error) {
      failure = error;
      break;
    }
  }
  const pages = { ...snapshot.pages, ...completed };
  for (const [title, capture] of Object.entries(pages)) {
    if (!capture.checkedVersion && snapshot.version) pages[title] = { ...capture, checkedVersion:snapshot.version };
  }
  const metadata = { format:1, version:versionAtFetch, unavailable, checkedAt:new Date().toISOString(),
    sitemapDate:index.map(row => row.lastmod).sort().at(-1), sitemapCount:byTitle.size, pages };
  await atomicWrite(snapshotFile, snapshotJSON(metadata));
  console.log(`已保存 ${Object.keys(completed).length} 页，本地在线采集记录 ${Object.keys(pages).length} 页。`);
  if (failure) {
    console.error(failure.message);
    process.exitCode = partialUpdateStatus;
  }
}

let lock;
try {
  lock = await open(lockPath, 'wx');
  await lock.writeFile(String(process.pid));
  await refresh();
} catch (error) {
  console.error(error.code === 'EEXIST' ? `另一个更新正在运行；如已退出，删除 ${lockPath} 后重试。` : error.message);
  process.exitCode = 1;
} finally {
  if (lock) {
    await lock.close();
    await unlink(lockPath);
  }
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desktopVersion, parsePage, parseSitemap, wikiTitle } from './html.mjs';
import { matchesPageVersion } from './shared.mjs';
import { cargoText, parseWiki, redirectTarget } from './wikitext.mjs';

test('preserves locale titles and sitemap modification timestamps', () => {
  assert.equal(wikiTitle('https://terraria.wiki.gg/zh/wiki/Guide%3A%E5%85%A5%E9%97%A8'), 'Guide:入门');
  assert.equal(wikiTitle('https://elsewhere.invalid/zh/wiki/Foo'), '');
  const rows = parseSitemap('<urlset><url><loc>https://example.com/?a=1&amp;b=2</loc><lastmod>2026-12-12</lastmod></url></urlset>');
  assert.deepEqual(rows, [{ loc:'https://example.com/?a=1&b=2', lastmod:'2026-12-12' }]);
});

test('reads the desktop version from the Steam/GOG platform row', () => {
  const row = (platform, version) => `<div class="platform-and-version-text"><div class="platform">${platform}</div><div class="versionnumber">${version}</div></div>`;
  assert.equal(desktopVersion(row('iOS', '1.4.5.8') + row('Steam • GOG.com', '1.4.6.2')), '1.4.6.2');
});

test('invalidates old captures on a game update even when Sitemap dates are unchanged', () => {
  const row = { lastmod:'2026-12-12' };
  const capture = { lastmod:row.lastmod, checkedVersion:'1.4.6.1' };
  assert.equal(matchesPageVersion(capture, row, '1.4.6.2', '1.4.6.2'), false);
  assert.equal(matchesPageVersion(capture, row, '1.4.6.1'), true);
  assert.equal(matchesPageVersion({ lastmod:row.lastmod }, row, '1.4.6.1', '1.4.6.1'), true);
  assert.equal(matchesPageVersion({ lastmod:row.lastmod }, row, '1.4.6.1'), false);
  assert.equal(matchesPageVersion(capture, { lastmod:'' }, '1.4.6.1'), false);
});

const page = body => `<main id="mw-content-text"><div class="mw-parser-output">${body}</div></main>`;
const item = (title, count = '') => `<span class="i"><a href="/zh/wiki/${encodeURIComponent(title)}"><img alt="${title}" src="/images/example.png"></a>
  <span><a href="/zh/wiki/${encodeURIComponent(title)}">${title}</a></span></span>${count ? ` <span class="nowrap">(${count})</span>` : ''}`;

test('extracts a recipe with inherited station alternatives and preserves usage context', () => {
  const html = page(`<div class="infobox item"><table><tr><th>伤害</th><td>85</td></tr></table></div>
    <p>由<a href="/zh/wiki/材料">材料</a>制作。</p><div class="mw-heading"><h2>制作</h2></div>
    <h3>配方</h3><table class="recipes"><tbody>
    <tr><td class="result" rowspan="2">${item('测试剑')}</td><td class="ingredients"><ul><li>${item('铜锭', '3')}</li></ul></td>
    <td class="station" rowspan="2">${item('铁砧')} 或 ${item('铅砧')}</td></tr>
    <tr><td class="ingredients"><ul><li>${item('锡锭', '2')}</li></ul></td></tr>
    </tbody></table>
    <h3>用于制作</h3><h3>后续武器</h3><table class="recipes"><tbody>
    <tr><td class="result">${item('第二把剑')}</td><td class="ingredients"><ul><li>${item('测试剑')}</li></ul></td>
    <td class="station">${item('秘银砧')}</td></tr>
    </tbody></table>`);
  const result = parsePage(html, '测试剑');
  assert.equal(result.kind, 'item');
  assert.deepEqual(result.sections[0].blocks[0].content, ['由', { target:'材料', text:'材料' }, '制作。']);
  assert.deepEqual(result.recipes.map(({ result,items,station,used }) => [result.target,items[0].count,station,used]), [
    ['测试剑','3',['铁砧','铅砧'],false], ['测试剑','2',['铁砧','铅砧'],false],
    ['第二把剑','1',['秘银砧'],true]
  ]);
});

test('ignores item ID and platform links when extracting named work bench variants', () => {
  const idLink = '<span class="id"><a href="/zh/wiki/物品_ID">物品 ID</a></span>';
  const version = '<span class="version-note"><a href="/zh/wiki/前代主机版"><img alt="前代主机版"></a></span>';
  const generatedRow = (attributes, label) => `<tr><td class="result" ${attributes}><span class="i">
    ${label}${idLink}</span>${version}</td><td class="ingredients"><ul><li>${item('木材', '10')}</li></ul></td>
    <td class="station">徒手</td></tr>`;
  const html = page(`<h2>制作</h2><table class="recipes">
    <tr><th>产物</th><th>材料</th><th>制作站</th></tr>
    ${generatedRow('data-sort-value="乌木工作台"', '<img alt="摆放的乌木工作台">')}
    ${generatedRow('', '<img alt="松木工作台">')}
  </table>`);
  const { recipes } = parsePage(html, '工作台');
  assert.deepEqual(recipes.map(recipe => recipe.result.target), ['乌木工作台','松木工作台']);
  assert.deepEqual(recipes.map(recipe => [recipe.platform,recipe.method,recipe.station]), [
    ['前代主机版','craft',['徒手']], ['前代主机版','craft',['徒手']]
  ]);
});

test('distinguishes station-only listings from Shimmer conversions and handcrafting', () => {
  const row = `<tr><td class="result">${item('金锭')}</td><td class="ingredients">
    <ul><li>${item('金矿', '4')}</li></ul></td></tr>`;
  const html = page(`<h2>制作</h2><h3>用于制作</h3>
    <table class="recipes"><tr><th>产物</th><th>材料</th></tr>${row}</table>
    <h3>微光嬗变</h3><table class="recipes"><tr><th>输出</th><th>输入</th></tr>${row}</table>
    <h3>配方</h3><table class="recipes"><tr><th>产物</th><th>材料</th><th>制作站</th></tr>${row}</table>
    <h2>历史</h2><table class="recipes">${row}</table>`);
  assert.deepEqual(parsePage(html, '熔炉').recipes.map(recipe => [recipe.method,recipe.station]), [
    ['station',[]], ['shimmer',[]], ['craft',[]]
  ]);
});

test('preserves difficulty, conditions, quantities, and treasure-bag context', () => {
  const html = page(`<ul class="drops items">
    <li class="m-expert-master"><div>${item('宝藏袋')}</div><div>100%</div></li>
    <li class="lootstart m-expert-master">内含</li>
    <li class="groupstart caption">仅腐化世界</li>
    <li class="m-expert-master loot"><div>${item('魔矿', '30–90')}</div><div>100%</div></li>
    <li class="groupend"></li><li class="lootend"></li>
    <li class="m-master"><div>${item('圣物')}</div><div>100%</div></li></ul>`);
  const result = parsePage(html, 'Boss');
  assert.equal(result.hasDropTable, true);
  assert.deepEqual(result.drops[1], { item:{ target:'魔矿', text:'魔矿' }, quantity:'30–90', rate:'100%',
    modes:['expert','master'], condition:'仅腐化世界', bag:{ target:'宝藏袋', text:'宝藏袋' } });
  assert.equal(result.drops[2].bag, null);
  assert.deepEqual(result.drops[2].modes, ['master']);
});

test('keeps boss summons under items and preserves historical drops if no current rows were parsed', () => {
  const summarize = type => parsePage(page(`<div class="infobox ${type}"><table>
    <tr><th>类型</th><td>${type === 'item' ? 'Boss 召唤物' : 'Boss'}</td></tr></table></div>
    <ul class="drops items"><li class="caption">没有可解析的掉落</li></ul>`), '测试');
  assert.equal(summarize('item').kind, 'item');
  assert.equal(summarize('npc').kind, 'boss');
  assert.equal(summarize('item').hasDropTable, false);
  assert.deepEqual(summarize('item').drops, []);
});

test('resolves history redirects and strips Cargo markup', () => {
  assert.equal(redirectTarget('<!-- top -->\n#REDIRECT [[森林#树木]]'), '森林');
  assert.equal(cargoText('<span>[[铜矿|铜矿石]]</span><br/>30&#37;'), '铜矿石 / 30%');
  const sections = parseWiki("{{infobox|nested={{tr|Sword}}}}\n'''{{tr|Sword}}'''\n== 获取 ==\n* [[铜矿|铜矿石]]<ref>注释</ref>", key => key === 'Sword' ? '剑' : key);
  assert.equal(sections[0].blocks[0].content[0], '剑');
  assert.deepEqual(sections[1].blocks[0].rows[0], [{ target:'铜矿', text:'铜矿石' }]);
});

import { plainSpace } from './shared.mjs';

const entities = { nbsp:' ', amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", ndash:'–', mdash:'—', times:'×', minus:'−' };

export function decode(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
    if (!code.startsWith('#')) return entities[code.toLowerCase()] ?? whole;
    const number = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : whole;
  });
}

export function cargoText(value) {
  return plainSpace(decode(String(value ?? '')
    .replace(/<br\s*\/?\s*>|<\/?(?:p|div)\b[^>]*>/gi, ' / ')
    .replace(/<[^>]*>/g, '')
    .replace(/\[\[(?:file|image):[^\]]+\]\]/gi, '')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, text) => text ?? target)
    .replace(/\s*\/\s*$/, '')
    .replace(/^\s*\/\s*/, '')));
}

export function redirectTarget(source) {
  return source.match(/^\s*(?:<!--[\s\S]*?-->\s*)*#\s*(?:redirect|重定向|重新導向)\s*\[\[([^\]|#]+)(?:#[^\]|]*)?/i)?.[1].trim();
}

function expand(source, translate) {
  let previous;
  do {
    previous = source;
    source = source.replace(/\{\{([^{}]*)\}\}/g, (_, inner) => {
      const [name, ...args] = inner.split('|').map(value => value.trim());
      const key = name.toLowerCase();
      const value = args[0] ?? '';
      if (['tr','trans','translation','lc','ucfirst'].includes(key)) return translate(value);
      if (['item','i','npc','buff','biome','tile','station','ilink','link','plink'].includes(key)) return value ? `[[${translate(value)}]]` : '';
      if (['note','nowrap','small','abbr','color','tip','tooltip','expert','master','classic'].includes(key)) return args.find(arg => !arg.includes('=')) ?? '';
      if (key === 'e') return value;
      if (key === '!' || key === '•') return key === '!' ? '|' : ' · ';
      return '';
    });
  } while (previous !== source);
  return source;
}

export function parseWiki(source, translate) {
  const input = expand(source
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*\/>|<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\{\|[\s\S]*?\|\}/g, '')
    .replace(/__\w+__/g, ''), translate);
  const sections = [{ title: '', blocks: [] }];
  let lines = [];
  let list = [];
  function flush() {
    const content = inline(lines.join(' '), translate);
    if (content.length) sections.at(-1).blocks.push({ type:'p', content });
    if (list.length) sections.at(-1).blocks.push({ type:'ul', rows:list });
    lines = [];
    list = [];
  }
  for (const line of input.split(/\r?\n/)) {
    const heading = line.match(/^\s*(={2,6})\s*(.+?)\s*\1\s*$/);
    if (heading) {
      flush();
      const title = inline(heading[2], translate).map(part => typeof part === 'string' ? part : part.text).join('');
      if (title && !/^(参考|参见|導航|导航)$/.test(title)) sections.push({ title, blocks:[] });
      continue;
    }
    if (/^\s*[*#;:]+\s*\S/.test(line)) {
      if (lines.length) flush();
      const content = inline(line.replace(/^\s*[*#;:]+\s*/, ''), translate);
      if (content.length) list.push(content);
    } else if (!line.trim()) {
      flush();
    } else {
      if (list.length) flush();
      lines.push(line);
    }
  }
  flush();
  return sections.filter(section => section.blocks.length);
}

function inline(value, translate) {
  value = decode(value.replace(/<br\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/'{2,5}/g, '').replace(/\[\[(?:file|image|category|分类|文件):[^\]]*\]\]/gi, '')
    .replace(/\[https?:\/\/[^\s\]]+\s*([^\]]*)\]/g, '$1'))
    .replace(/-\{[^{}]*?(?:zh-cn|zh-hans):([^;}]+)[^{}]*\}-/gi, '$1');
  const parts = [];
  let cursor = 0;
  for (const match of value.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    parts.push(value.slice(cursor, match.index));
    const target = match[1].split('#')[0].trim();
    const text = match[2] ?? translate(target);
    parts.push(target ? { target, text } : text);
    cursor = match.index + match[0].length;
  }
  parts.push(value.slice(cursor));
  if (!parts.map(p => typeof p === 'string' ? p : p.text).join('').trim()) return [];
  if (typeof parts[0] === 'string') parts[0] = parts[0].trimStart();
  if (typeof parts.at(-1) === 'string') parts[parts.length - 1] = parts.at(-1).trimEnd();
  return parts.filter(Boolean);
}

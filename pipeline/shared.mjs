import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const dataPath = join(root, 'data');
export const wiki = 'https://terraria.wiki.gg';
export const wikiPage = title => `${wiki}/zh/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
export const titleKey = value => String(value ?? '').normalize('NFKC').replaceAll('_', ' ').trim().toLowerCase();
export const idFor = title => createHash('sha256').update(title.normalize('NFC')).digest('hex').slice(0, 14);
export const shard = id => id.slice(0, 2);
export const spriteName = file => `${idFor(file)}${file.match(/\.(?:png|gif|webp|jpe?g)$/i)?.[0].toLowerCase() ?? '.png'}`;
export const fileFor = title => title.replace(/[\\/:*?"<>|]/g, '_') + '.txt';
export const priority = [
  '天顶剑', '泰拉刃', '克苏鲁之眼', '魔镜', '生命水晶', '熔岩镐', '月亮领主',
  '电脑版版本历史', '森林', 'Guide:制作速查手册', 'Guide:通关攻略', 'Guide:入门', 'Guide:职业设置', 'Guide:制作入门', 'Boss', 'NPC',
  '永夜刃', '铜短剑', '木剑', '木材', '凝胶', '火把', '工作台', '熔炉', '铁砧', '秘银砧',
  '钩爪', '赫尔墨斯靴', '云朵瓶', '克苏鲁护盾', '铁皮药水', '治疗药水', '狱石', '神圣锭',
  '断裂英雄剑', '真永夜刃', '真断钢剑', '断钢剑', '彩虹猫之刃', '星怒', '可疑眼球',
  '史莱姆王', '血肉墙', '世界吞噬怪', '克苏鲁之脑', '骷髅王', '蜂王', '世纪之花',
  '机械骷髅王', '双子魔眼', '毁灭者', '光之女皇', '猪龙鱼公爵', '石巨人', '史莱姆皇后',
  '向导', '商人', '护士', '哥布林工匠', '丛林', '雪原生物群落', '腐化之地', '猩红之地',
  '沙漠', '地狱', '地下', '神圣之地', '微光', '哥布林军队', '血月', '困难模式'
];

export async function readJSON(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (fallback !== undefined && error.code === 'ENOENT') return fallback;
    throw error;
  }
}

export async function atomicWrite(file, content) {
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await writeFile(temporary, content);
  await rename(temporary, file);
}

export const unique = values => [...new Set(values.filter(Boolean))];
export const plainSpace = value => String(value ?? '').replace(/\s+/g, ' ').trim();
export const partialUpdateStatus = 2;

export function matchesPageVersion(capture, row, version, previousVersion) {
  return !!row.lastmod && capture?.lastmod === row.lastmod
    && (!version || (capture.checkedVersion ?? previousVersion) === version);
}

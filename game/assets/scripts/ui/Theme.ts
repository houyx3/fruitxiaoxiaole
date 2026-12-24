import { Color } from 'cc';
import { FruitType } from '../core/types';

export function hex(s: string, alpha = 255): Color {
  const clean = s.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return new Color(r, g, b, alpha);
}

export function rgba(r: number, g: number, b: number, a = 255): Color {
  return new Color(r, g, b, a);
}

export const PAL = {
  ink: hex('#4A3328'),
  muted: hex('#8A725C'),
  paper: hex('#FFFDF7'),
  cream: hex('#FFF6E3'),
  creamDeep: hex('#F9E8C8'),
  chipBg: hex('#FFF0D2'),
  chipBorder: hex('#E9D0A5'),
  gold: hex('#FFB53F'),
  goldDeep: hex('#D98E1E'),
  goldText: hex('#7A4E14'),
  leaf: hex('#6CBF5A'),
  leafDeep: hex('#3F8E3B'),
  leafSoft: hex('#E7F5D9'),
  wood: hex('#C98F5A'),
  woodLight: hex('#DDA56C'),
  woodDark: hex('#8F5F3D'),
  woodGroove: hex('#FFE6C0'),
  cellLight: hex('#FFF5DF'),
  cellDark: hex('#F5E1BE'),
  red: hex('#E84B60'),
  blue: hex('#63B9C7'),
  white: hex('#FFFFFF'),
};

export interface FruitMeta {
  key: FruitType;
  name: string;
  color: Color;
  soft: Color;
  dark: Color;
  powerName: string;
  lv1: string;
  lv2: string;
  unlockText: string;
  role: string;
}

export const FRUIT_META: Record<string, FruitMeta> = {
  watermelon: {
    key: 'watermelon',
    name: '西瓜',
    color: hex('#FF5B6E'),
    soft: hex('#FFE0E4'),
    dark: hex('#C73549'),
    powerName: '西瓜爆破',
    lv1: '3×3 / 4×4 / 6×6 爆破',
    lv2: '四连1级 · L/T形2级 · 直线5出3级',
    unlockText: '初始解锁',
    role: '范围爆破 · 正方块清场',
  },
  banana: {
    key: 'banana',
    name: '香蕉',
    color: hex('#F0C22E'),
    soft: hex('#FFF4CC'),
    dark: hex('#B9871A'),
    powerName: '香蕉横扫',
    lv1: '横扫横排 3 / 4 / 6 行',
    lv2: '以消除位置为中心清横排',
    unlockText: '初始解锁',
    role: '横向扫排 · 多行清场',
  },
  apple: {
    key: 'apple',
    name: '苹果',
    color: hex('#FF4B2E'),
    soft: hex('#FFE4DE'),
    dark: hex('#B82E14'),
    powerName: '苹果竖斩',
    lv1: '竖劈竖列 3 / 4 / 6 列',
    lv2: '以消除位置为中心清竖列',
    unlockText: '初始解锁',
    role: '纵向竖劈 · 整列贯通',
  },
  starfruit: {
    key: 'starfruit',
    name: '杨桃',
    color: hex('#A9C83B'),
    soft: hex('#EEF7D2'),
    dark: hex('#6F8D1C'),
    powerName: '杨桃星芒',
    lv1: '4×4X / 6×6X / 全屏X',
    lv2: 'X 交点永远在棋盘正中心',
    unlockText: '初始解锁',
    role: '居中星芒 · X 形爆发',
  },
  cherry: {
    key: 'cherry',
    name: '车厘子',
    color: hex('#C91E3B'),
    soft: hex('#FFE0E6'),
    dark: hex('#8C1230'),
    powerName: '车厘子双响炮',
    lv1: '2×2 / 3×3 / 5×5 炸两次',
    lv2: '两颗车厘子错位连环双爆！',
    unlockText: '第 2 关起登场',
    role: '连炸两次 · 双倍清场',
  },
  lemon: {
    key: 'lemon',
    name: '柠檬',
    color: hex('#EAC923'),
    soft: hex('#FFF8CE'),
    dark: hex('#B39216'),
    powerName: '柠檬环切',
    lv1: '后续关卡解锁',
    lv2: '第 10 关闪亮登场',
    unlockText: '第 10 关解锁',
    role: '环切外圈 · 敬请期待',
  },
};

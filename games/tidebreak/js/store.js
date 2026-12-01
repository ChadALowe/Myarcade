// Progress saved on the device.
import { LEVELS, HEROES, HERO_ORDER, ARMOURY } from './data.js';
const KEY = 'tidebreak_save_v1';
const blank = () => ({ stars: Array(LEVELS.length).fill(0), armoury: {}, heroXp: {}, endless: {}, seen: [], settings: { sound: true, music: true, quality: 'auto' } });
let save;
try { save = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { save = blank(); }
export const S = save;
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* full or blocked */ } }
export const totalStars = () => save.stars.reduce((a, b) => a + b, 0);
export const spentStars = () => ARMOURY.reduce((t, a) => t + a.cost.slice(0, save.armoury[a.id] || 0).reduce((x, y) => x + y, 0), 0);
export const freeStars = () => totalStars() - spentStars();
export const unlocked = i => i === 0 || save.stars[i - 1] > 0;
export const highestUnlocked = () => { let m = 0; for (let i = 0; i < LEVELS.length; i++) if (unlocked(i)) m = i; return m; };
export const heroesFor = levelIdx => HERO_ORDER.filter(k => HEROES[k].unlock <= levelIdx);
export function reset() { Object.assign(save, blank()); persist(); }

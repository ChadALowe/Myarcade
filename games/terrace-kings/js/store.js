// Saving to the phone (localStorage) and share codes.
import { CLUBS, clubTeam, autoLineup, FORMATIONS, teamRating } from './teams.js?v=202612011447';

const get = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
const del = k => { try { localStorage.removeItem(k); } catch { /* ignore */ } };

export const DEFAULT_SETTINGS = { half: 3, difficulty: 1, graphics: 'auto', camera: 'broadcast', sound: true, assist: true };
export const settings = Object.assign({}, DEFAULT_SETTINGS, get('tk_settings', {}));
export const saveSettings = () => set('tk_settings', settings);

export function customTeams() { return get('tk_teams', []); }
export function saveCustomTeam(team) {
  const all = customTeams();
  const i = all.findIndex(t => t.id === team.id);
  if (i >= 0) all[i] = team; else all.push(team);
  set('tk_teams', all);
}
export function deleteCustomTeam(id) { set('tk_teams', customTeams().filter(t => t.id !== id)); }

export function getTeam(id) {
  if (!id) return null;
  const c = customTeams().find(t => t.id === id);
  if (c) { c.rating = teamRating(c); return c; }
  return clubTeam(id);
}
export function allTeamIds() { return [...CLUBS.map(c => c.id), ...customTeams().map(t => t.id)]; }

export const loadLeague = () => get('tk_league', null);
export const saveLeague = l => set('tk_league', l);
export const clearLeague = () => del('tk_league');
export const loadCup = () => get('tk_cup', null);
export const saveCup = c => set('tk_cup', c);
export const clearCup = () => del('tk_cup');

// ---------- share codes ----------
function toB64(bytes) { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function fromB64(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0));
}
async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function exportCode(team) {
  const slim = { ...team };
  delete slim.rating;
  const bytes = new TextEncoder().encode(JSON.stringify(slim));
  if (typeof CompressionStream !== 'undefined') {
    try { return 'TK1Z.' + toB64(await pipe(bytes, new CompressionStream('deflate-raw'))); } catch { /* fall through */ }
  }
  return 'TK1.' + toB64(bytes);
}

export async function importCode(code) {
  code = code.trim().replace(/\s+/g, '');
  let bytes;
  if (code.startsWith('TK1Z.')) bytes = await pipe(fromB64(code.slice(5)), new DecompressionStream('deflate-raw'));
  else if (code.startsWith('TK1.')) bytes = fromB64(code.slice(4));
  else throw new Error('That is not a Terrace Kings team code.');
  const t = JSON.parse(new TextDecoder().decode(bytes));
  if (!t || !Array.isArray(t.squad) || t.squad.length < 11 || !t.kits) throw new Error('That team code is damaged.');
  t.id = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  t.custom = true; t.region = 'My Teams';
  if (!FORMATIONS[t.formation]) t.formation = '4-4-2';
  if (!Array.isArray(t.lineup) || t.lineup.length !== 11) t.lineup = autoLineup(t.squad, t.formation);
  return t;
}

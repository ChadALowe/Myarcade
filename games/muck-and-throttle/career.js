// Cups, medals, prize money, upgrades and extras. Progress is saved on this device.
import { SPECS } from './vehicle.js';

const race = (track, level, weather = 'dry', time = 'day') => ({ mode: 'race', track, level, weather, time });
const ev = (mode, time = 'day') => ({ mode, weather: 'dry', time, level: 'medium' });
export const CUPS = [
  { name: 'Village Show', pay: 1, events: [race('farmyard', 'easy'), ev('balerun'), race('testfield', 'easy'), race('wheatfield', 'easy')] },
  { name: 'County Fair', pay: 1.6, events: [race('farmyard', 'medium', 'dry', 'sunset'), ev('pull'), race('testfield', 'medium', 'change', 'sunset'), race('muddybottom', 'medium')] },
  { name: 'Royal Ploughman', pay: 2.4, events: [ev('plough'), race('testfield', 'medium', 'dry', 'night'), race('farmyard', 'hard', 'rain'), ev('pull', 'sunset'), race('hilltop', 'hard', 'change')] }
];
export const PRICES = { oldbess: 0, pip: 1200, hedgehopper: 1800, meadowlark: 2500, bramble: 4000, redbaron: 6000, haymaker: 7500, roadrunner: 9000, ox: 11000, thundermuck: 15000 };
export const UPGRADES = {
  engine: { name: 'Engine', help: 'Higher top speed and pull', cost: [700, 1400, 2600] },
  tyres: { name: 'Tyres', help: 'More grip, much better in mud', cost: [500, 1000, 1900] },
  gearbox: { name: 'Gearbox', help: 'Quicker pick-up, longer boost', cost: [600, 1200, 2200] },
  weights: { name: 'Weights', help: 'Shove harder and pull the sled further', cost: [400, 800, 1500] }
};
export const EXTRAS = {
  dog: { name: 'Sheepdog passenger', cost: 800 }, horn: { name: 'Musical horn', cost: 400 },
  wheels: { name: 'Gold wheels', cost: 900 }, flag: { name: 'Show flag', cost: 300 }
};
export const PLACE_PRIZE = [1200, 800, 500, 250, 180, 120];

const fresh = () => ({ money: 500, tractor: 'oldbess', owned: { oldbess: {} }, extras: {}, medals: {} });
export function makeCareer(store) {
  let s = Object.assign(fresh(), store.get('career', {}));
  if (!s.owned?.oldbess) s = fresh();
  const save = () => store.set('career', s);
  const api = {
    get state() { return s; },
    // a cup already being played stays open, even when new rounds are added to the one before
    unlocked: c => c === 0 || CUPS[c - 1].events.every((_, i) => s.medals[`${c - 1}_${i}`] > 0) || CUPS[c].events.some((_, i) => s.medals[`${c}_${i}`] > 0),
    medal: (c, i) => s.medals[`${c}_${i}`] || 0,
    award(c, i, medal, prize) {
      const key = `${c}_${i}`, was = CUPS.map((_, k) => api.unlocked(k));
      s.money += prize; if (medal > (s.medals[key] || 0)) s.medals[key] = medal; save();
      const opened = CUPS.findIndex((_, k) => !was[k] && api.unlocked(k));
      return opened > 0 ? CUPS[opened].name : null;
    },
    level: (t, u) => s.owned[t]?.[u] || 0,
    spec(t) {
      const base = SPECS[t], l = u => api.level(t, u);
      return { ...base, max: base.max * (1 + l('engine') * 0.028), acc: base.acc * (1 + l('engine') * 0.035 + l('gearbox') * 0.035), hand: base.hand * (1 + l('tyres') * 0.025),
        mudUp: l('tyres') * 0.045, tank: 1 + l('gearbox') * 0.14, mass: (base.mass || 1) * (1 + l('weights') * 0.18), sled: (base.sled || 1) * (1 - l('weights') * 0.055) };
    },
    // the pulling monster is the final prize: every cup round needs a medal first
    lockedWhy: t => t === 'thundermuck' && !CUPS.every((c, k) => c.events.every((_, i) => s.medals[`${k}_${i}`] > 0)) ? 'Win a medal in every cup event to unlock' : null,
    buyTractor(t) { if (!s.owned[t] && !api.lockedWhy(t) && s.money >= PRICES[t]) { s.money -= PRICES[t]; s.owned[t] = {}; s.tractor = t; save(); return true; } return false; },
    select(t) { if (s.owned[t]) { s.tractor = t; save(); } },
    upgrade(t, u) {
      const l = api.level(t, u), cost = UPGRADES[u].cost[l];
      if (!s.owned[t] || cost === undefined || s.money < cost) return false;
      s.money -= cost; s.owned[t][u] = l + 1; save(); return true;
    },
    extra(k) { // buy, then toggle on and off
      if (k in s.extras) { s.extras[k] = !s.extras[k]; save(); return true; }
      if (s.money < EXTRAS[k].cost) return false;
      s.money -= EXTRAS[k].cost; s.extras[k] = true; save(); return true;
    },
    has: k => !!s.extras[k],
    licence: id => s.medals[id] || 0,
    // each new licence medal level pays once into the career bank
    awardLicence(id, medal) { const gain = Math.max(0, medal - (s.medals[id] || 0)) * 250; if (gain) { s.medals[id] = medal; s.money += gain; save(); } return gain; },
    reset() { s = fresh(); save(); }
  };
  return api;
}

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const money = v => '£' + v.toLocaleString('en-GB');
const MEDAL = ['○', '●', '●', '●'];

export function renderCups(box, career, eventName, onStart) {
  box.replaceChildren(...CUPS.map((cup, c) => {
    const open = career.unlocked(c);
    const rows = cup.events.map((e, i) => {
      const m = career.medal(c, i);
      const b = el('button', { className: 'cupev', disabled: !open }, el('i', { className: 'm' + m, textContent: MEDAL[m] }), el('span', { textContent: eventName(e) }));
      b.dataset.cup = c; b.dataset.ev = i; b.onclick = () => onStart(c, i);
      return b;
    });
    return el('div', { className: 'cup' + (open ? '' : ' locked') }, el('h2', { textContent: open ? cup.name : `${cup.name} · locked` }),
      ...(open ? rows : [el('p', { textContent: `Win a medal in every ${CUPS[c - 1].name} event to unlock.` })]));
  }));
}

export function renderShop(box, career, selected, onChange) {
  const s = career.state, t = selected;
  const buy = (label, enabled, fn, id) => { const b = el('button', { className: 'buy', textContent: label, disabled: !enabled }); b.dataset.id = id; b.onclick = () => { if (fn() !== false) onChange(); }; return b; };
  const line = (title, help, button) => el('div', { className: 'item' }, el('span', {}, el('b', { textContent: title }), el('small', { textContent: help })), button);
  const tabs = el('div', { className: 'segs grid' }, ...Object.keys(PRICES).map(k => { const b = el('button', { className: 'seg' + (k === t ? ' sel' : ''), textContent: SPECS[k].name }); b.dataset.t = k; b.onclick = () => onChange(k); return b; }));
  const owned = !!s.owned[t];
  const rows = [tabs];
  const why = career.lockedWhy(t);
  if (!owned) rows.push(line(SPECS[t].name, why || SPECS[t].blurb, buy(why ? 'Locked' : `Buy ${money(PRICES[t])}`, !why && s.money >= PRICES[t], () => career.buyTractor(t), 'tractor')));
  else {
    rows.push(line(SPECS[t].name, SPECS[t].blurb, buy(s.tractor === t ? 'Your ride' : 'Drive this', s.tractor !== t, () => career.select(t), 'select')));
    for (const [k, u] of Object.entries(UPGRADES)) {
      const l = career.level(t, k);
      rows.push(line(`${u.name} ${'■'.repeat(l)}${'□'.repeat(3 - l)}`, u.help, buy(l < 3 ? money(u.cost[l]) : 'Max', l < 3 && s.money >= u.cost[l], () => career.upgrade(t, k), k)));
    }
  }
  rows.push(el('h2', { textContent: 'Extras (for every tractor)' }));
  for (const [k, x] of Object.entries(EXTRAS)) {
    const have = k in s.extras;
    rows.push(line(x.name, have ? 'Owned' : 'Career extra', buy(have ? (s.extras[k] ? 'Fitted ✓' : 'Fit') : money(x.cost), have || s.money >= x.cost, () => career.extra(k), k)));
  }
  box.replaceChildren(...rows);
}
export function renderLicence(box, career, tests, onStart) {
  const ids = Object.keys(tests), passed = ids.filter(id => career.licence(id) > 0).length;
  box.replaceChildren(el('h2', { textContent: passed === ids.length ? 'Farm Licence earned ✓' : `Farm Licence: ${passed} of ${ids.length} passed` }),
    ...ids.map(id => {
      const m = career.licence(id), b = el('button', { className: 'cupev' }, el('i', { className: 'm' + m, textContent: MEDAL[m] }), el('span', {}, el('b', { textContent: tests[id].name }), el('small', { textContent: tests[id].help })));
      b.dataset.lic = id; b.onclick = () => onStart(id); return b;
    }));
}
export { money };

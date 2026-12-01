// Menus: title, island map, beach intro, Armoury, heroes, Endless and How to play.
import { LEVELS, ISLANDS, ENEMIES, BOSSES, SHIP, HEROES, HERO_ORDER, ARMOURY, WALLS, heroLevel } from './data.js';
import { S, persist, freeStars, totalStars, unlocked, reset } from './store.js';

const $ = id => document.getElementById(id);
let api, root, sound, island = 0;
const HERO_ICON = { knight: '🛡️', ranger: '🏹', cleric: '✨', dwarf: '⚒️' };
const ENEMY_ICON = { goblin: '👺', drowned: '🧟', crab: '🦀', siren: '🧜', troll: '👹', wisp: '👻', ship: '⛵', wall_stone: '🧱' };

function screen(html, cls = '') { root.innerHTML = `<div class="screen ${cls}">${html}</div>`; root.scrollTop = 0; return root.firstElementChild; }
function bind(el, h) { el.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (!t) return; const f = h[t.dataset.act]; if (f) { sound.click(); f(t.dataset.arg, t); } }); }
const top = (title, back = true) => `<div class="topbar">${back ? '<button class="back" data-act="back">‹ Back</button>' : '<span></span>'}<h1>${title}</h1><span class="starsLeft">★ ${totalStars()}</span></div>`;

function title() {
  const el = screen(`<div class="title"><div class="logo"><span>TIDEBREAK</span><small>Siege of Saltmere</small></div>
    <p class="tag">Hold the shore. Mind the tide.</p>
    <button class="big pulse" data-act="go">Tap to play</button></div>`, 'center');
  bind(el, { go: () => { api.goFullscreen(); sound.init(); map(); } });
}

function map() {
  const I = ISLANDS[island];
  const levels = LEVELS.map((L, i) => ({ L, i })).filter(o => o.L.island === island);
  const endlessOk = S.stars[3] > 0;
  const el = screen(`${top('Saltmere', false)}
    <div class="isleTabs">${ISLANDS.map((x, i) => `<button class="chip ${i === island ? 'on' : ''}" data-act="isle" data-arg="${i}" style="--c:${x.water}">${x.sub}: ${x.name}</button>`).join('')}</div>
    <div class="isle" style="--sand:${I.sand};--water:${I.water};--grass:${I.grass}">
      <svg class="path" viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M8 30 C 25 5, 40 35, 55 18 S 80 8, 92 24" /></svg>
      ${levels.map(({ L, i }, k) => {
        const pos = [[8, 74], [33, 30], [60, 62], [88, 38]][k];
        const open = unlocked(i), st = S.stars[i];
        return `<button class="node ${open ? '' : 'locked'} ${L.boss ? 'boss' : ''}" style="left:${pos[0]}%;top:${pos[1]}%" data-act="${open ? 'level' : 'locked'}" data-arg="${i}">
          <span class="num">${open ? (L.boss ? '☠' : i + 1) : '🔒'}</span><b>${L.name}</b><span class="st">${[1, 2, 3].map(n => `<i class="${n <= st ? 'on' : ''}">★</i>`).join('')}</span></button>`;
      }).join('')}
    </div>
    <div class="row">
      <button class="tile2" data-act="armoury">🏰 Armoury<small>${freeStars()} stars to spend</small></button>
      <button class="tile2" data-act="heroes">🛡️ Heroes<small>Your squad</small></button>
      <button class="tile2 ${endlessOk ? '' : 'dim'}" data-act="endless">🌊 Endless Tide<small>${endlessOk ? 'How long can you hold?' : 'Beat Kraken Point'}</small></button>
      <button class="tile2" data-act="help">📜 How to play<small>&nbsp;</small></button>
    </div>
    <div class="row"><button class="ghost small" data-act="sound">Sound: ${sound.on ? 'On' : 'Off'}</button><a class="ghost small" href="../../">⌂ Arcade</a></div>`);
  bind(el, {
    isle: i => { island = +i; map(); },
    level: i => levelIntro(+i),
    locked: () => toast('Win the beach before this one to unlock it'),
    armoury, heroes, help,
    endless: () => endlessOk ? endlessScreen() : toast('Beat Kraken Point to unlock Endless Tide'),
    sound: () => { sound.setOn(!sound.on); S.settings.sound = sound.on; persist(); map(); },
  });
}

function toast(msg) {
  const t = document.createElement('div'); t.className = 'mtoast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10); setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2200);
}

function levelIntro(i) {
  if (i >= LEVELS.length) return map();
  const L = LEVELS[i], I = ISLANDS[L.island];
  island = L.island;
  const foes = [...L.pool.map(k => ({ k, n: ENEMIES[k].name, d: ENEMIES[k].desc })), ...(L.ships ? [{ k: 'ship', n: SHIP.name, d: SHIP.desc }] : [])];
  const bossInfo = L.boss ? BOSSES[L.boss] : null;
  const newThing = L.newE === 'wall_stone' ? { k: 'wall_stone', n: 'New: Stone Walls', d: WALLS.wall_stone.desc } : null;
  const heroesNew = HERO_ORDER.filter(k => HEROES[k].unlock === i);
  const el = screen(`${top(L.name)}
    <div class="intro" style="--water:${I.water}">
      <p class="sub">${I.sub} · ${I.name} · ${L.waves} waves</p>
      ${bossInfo ? `<div class="bossCard"><b>☠ ${bossInfo.name}</b><span>${bossInfo.desc}</span></div>` : ''}
      ${newThing ? `<div class="newCard"><b>${ENEMY_ICON.wall_stone} ${newThing.n}</b><span>${newThing.d}</span></div>` : ''}
      ${heroesNew.map(k => `<div class="newCard"><b>${HERO_ICON[k]} New hero: ${HEROES[k].name}, ${HEROES[k].role}</b><span>${HEROES[k].ability.name}: ${HEROES[k].ability.desc}</span></div>`).join('')}
      <h3>Raiders on this beach</h3>
      <div class="foes">${foes.map(f => `<div class="foe ${L.newE === f.k ? 'new' : ''}"><i>${ENEMY_ICON[f.k]}</i><b>${f.n}</b><span>${f.d}</span></div>`).join('')}</div>
    </div>
    <button class="big" data-act="go">Defend the beach</button>`);
  bind(el, { back: map, go: () => api.startLevel(i, false) });
}

function armoury() {
  const el = screen(`${top('Castle Armoury')}
    <p class="sub">Spend the stars you win on permanent upgrades. You have <b>${freeStars()}</b> to spend.</p>
    <div class="list">${ARMOURY.map(a => {
      const r = S.armoury[a.id] || 0, next = a.cost[r];
      return `<div class="arm"><div><b>${a.name}</b><span>${a.desc}</span></div><div class="pips">${a.cost.map((c, k) => `<i class="${k < r ? 'on' : ''}"></i>`).join('')}</div>
        ${r < a.cost.length ? `<button class="buy ${freeStars() < next ? 'poor' : ''}" data-act="buy" data-arg="${a.id}">★ ${next}</button>` : '<span class="maxed">Max</span>'}</div>`;
    }).join('')}</div>
    <div class="row"><button class="ghost small" data-act="refund">Refund all stars</button></div>`);
  bind(el, {
    back: map,
    buy: id => { const a = ARMOURY.find(x => x.id === id), r = S.armoury[id] || 0; if (freeStars() < a.cost[r]) return toast('Not enough stars. Win beaches with fewer leaks for more.'); S.armoury[id] = r + 1; persist(); armoury(); },
    refund: () => { S.armoury = {}; persist(); armoury(); },
  });
}

function heroes() {
  const best = S.stars.findLastIndex ? S.stars.findLastIndex(s => s > 0) : -1;
  const el = screen(`${top('Heroes of Saltmere')}
    <div class="list">${HERO_ORDER.map(k => {
      const h = HEROES[k], xp = S.heroXp[k] || 0, lvl = heroLevel(xp), open = h.unlock <= best + 1;
      return `<div class="heroRow ${open ? '' : 'locked'}"><i style="--c:${h.color}">${open ? HERO_ICON[k] : '🔒'}</i>
        <div><b>${h.name}</b> <small>${h.role} · level ${lvl}</small><span>${open ? `${h.ability.name}: ${h.ability.desc}` : `Joins on ${LEVELS[h.unlock].name}`}</span>
        <div class="xpbar"><u style="width:${lvl >= 10 ? 100 : (xp % 120) / 1.2}%"></u></div></div>
        <div class="hstats">❤ ${h.hp}<br>⚔ ${h.dmg}<br>${h.block ? `🛡 blocks ${h.block}` : `🎯 range ${h.range}`}</div></div>`;
    }).join('')}</div>
    <p class="note">Heroes earn experience on every beach and keep it. Each level adds 8% health and damage.</p>`);
  bind(el, { back: map });
}

function endlessScreen() {
  const beaten = LEVELS.map((L, i) => ({ L, i })).filter(o => S.stars[o.i] > 0);
  const el = screen(`${top('Endless Tide')}
    <p class="sub">Waves never stop and keep getting harder, with a boss every 10 waves. Pick a beach.</p>
    <div class="grid">${beaten.map(({ L, i }) => `<button class="lvl" data-act="go" data-arg="${i}"><b>${L.name}</b><span>Best: ${S.endless['w' + i] || 0} waves</span></button>`).join('')}</div>`);
  bind(el, { back: map, go: i => api.startLevel(+i, true) });
}

function help() {
  const el = screen(`${top('How to play')}<div class="panel prose">
    <h3>The goal</h3><p>Raiders wash up from the sea and march on the <b>Lighthouse</b>. Each one that reaches it puts out some of its flame. Lose all your lives and Saltmere falls.</p>
    <h3>Building</h3><p>Tap any sand or grass to build. Tap a tower once to see its range, tap again to build it. Tap a built tower to upgrade or sell it. At the third level, choose one of two paths: Fire or Longbow, Frost or Storm, and so on.</p>
    <p><b>Barricades</b> are cheap. Use them to make raiders walk a long, winding route past your towers. You can never fully block the lighthouse: the game won't let you.</p>
    <h3>The tide</h3><p>The tide turns every wave. At <b>low tide</b> the sandbars rise: raiders can cross them from new directions and you can build there. At <b>high tide</b> they flood, and towers standing on them stop working until the water goes down. The top bar shows the tide.</p>
    <h3>Heroes</h3><p>Tap a hero card, then a spot on the map. Sir Brannoc and Thorin stand in the path and hold raiders back. Wren and Sister Maren fight from range. Each hero has a special move on the round button next to their card.</p>
    <h3>Raiders</h3><p>Crab Knights shrug off arrows, so use magic or poison. Drowned get back up unless you burn them. Sea Trolls smash barricades. Wisps are invisible until a Lighthouse Beam lights them up. Ghost Ships and bosses fire from the sea: Ballistas, Archers and Mages can hit back.</p>
    <h3>Tips</h3><p>Call the next wave early for bonus gold. Use 2× and 3× speed when you're winning. Win with fewer leaks for more stars, and spend them in the Armoury.</p>
  </div><div class="row"><button class="ghost small danger" data-act="reset">Reset all progress</button></div>`);
  bind(el, { back: map, reset: () => { if (confirm('Wipe all stars, hero levels and Armoury upgrades?')) { reset(); map(); } } });
}

export function initUI(a) {
  api = a; sound = a.sound; root = $('ui');
  title();
  return { map, levelIntro, title };
}

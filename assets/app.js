(() => {
  const $ = id => document.getElementById(id);
  const config = window.ARCADE || {};
  const siteName = config.name || "Ultimate Game Shed";
  const SHELLS = ["#ff5d52", "#ffce3a", "#31d6c4", "#a98bff", "#ff8fc7", "#63b7ff"];
  const IMAGE = /^(thumbnail|thumb|cover)\.(png|jpe?g|webp|gif)$/i;
  let games = [], filter = "All", query = "", current = null;

  document.title = siteName;
  // The neon sign: first word in script, the rest in big tube letters.
  const [first, ...rest] = siteName.trim().split(/\s+/);
  const neon = (cls, text) => Object.assign(document.createElement("span"), { className: cls, textContent: text });
  $("siteName").replaceChildren(...(rest.length ? [neon("neon-script", first), " ", neon("neon-big", rest.join(" "))] : [neon("neon-big", first)]));

  // String lights: two sagging runs of bulbs.
  const colours = ["#ffd45c", "#ff6b81", "#5ff2d6", "#8fb4ff"];
  for (let i = 0; i < 32; i++) {
    const bulb = document.createElement("i");
    bulb.style.setProperty("--x", (i + .5) / 32);
    bulb.style.setProperty("--y", Math.sin(((i % 16) + .5) / 16 * Math.PI).toFixed(3));
    bulb.style.setProperty("--c", colours[i % colours.length]);
    $("lights").append(bulb);
  }
  $("tagline").textContent = config.tagline || "";
  $("tagline").hidden = !config.tagline;

  // Saved per visitor. Storage can be blocked, so never rely on it.
  const load = key => { try { return JSON.parse(localStorage.getItem("arcade:" + key)) || []; } catch { return []; } };
  const save = (key, value) => { try { localStorage.setItem("arcade:" + key, JSON.stringify(value)); } catch {} };
  let favourites = load("favourites"), recent = load("recent");

  const url = path => path.split("/").map(encodeURIComponent).join("/");
  const prettify = s => s.replace(/\.html?$/i, "").replace(/[-_]+/g, " ").trim().replace(/\b\w/g, c => c.toUpperCase());
  const hash = s => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

  // Turn the list of files in /games into a list of games.
  function findGames(paths) {
    const folders = new Map(), loose = [], all = new Set();
    for (const full of paths) {
      const path = full.replace(/^\//, "");
      all.add(path);
      const parts = path.split("/").slice(1);
      if (parts.length === 1 && /\.html?$/i.test(parts[0])) loose.push(path);
      if (parts.length === 2) {
        if (!folders.has(parts[0])) folders.set(parts[0], []);
        folders.get(parts[0]).push(parts[1]);
      }
    }
    const found = [];
    for (const [folder, files] of folders) {
      const pages = files.filter(f => /\.html?$/i.test(f)).sort();
      const main = pages.find(f => /^index\.html?$/i.test(f)) ||
        pages.find(f => f.replace(/\.html?$/i, "").toLowerCase() === folder.toLowerCase()) || pages[0];
      if (!main) continue;
      const image = files.find(f => IMAGE.test(f));
      found.push({ id: folder, path: `games/${folder}/${main}`, image: image && `games/${folder}/${image}`,
        info: files.includes("info.json") ? `games/${folder}/info.json` : null });
    }
    for (const path of loose) {
      const base = path.replace(/\.html?$/i, "");
      const image = ["png", "jpg", "jpeg", "webp", "gif"].map(x => `${base}.${x}`).find(p => all.has(p));
      found.push({ id: path.slice(6), path, image, info: all.has(base + ".json") ? base + ".json" : null });
    }
    return found.map(g => ({ ...g, title: prettify(g.id), category: "", description: "", featured: false, added: "" }));
  }

  // Read only the top of a game file: enough for its title and meta tags.
  async function readHead(path) {
    const response = await fetch(url(path));
    if (!response.ok) return "";
    if (!response.body) return response.text();
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let text = "";
    while (text.length < 200000 && !/<\/head>|<body[\s>]/i.test(text)) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    reader.cancel().catch(() => {});
    return text.split(/<\/head>|<body[\s>]/i)[0];
  }

  async function describe(game) {
    try {
      const doc = new DOMParser().parseFromString(await readHead(game.path), "text/html");
      const meta = name => doc.querySelector(`meta[name="${name}"]`)?.content.trim() || "";
      game.title = doc.querySelector("title")?.textContent.trim() || game.title;
      game.description = meta("description");
      game.category = meta("game:category");
    } catch {}
    if (!game.info) return;
    try {
      const info = await (await fetch(url(game.info), { cache: "no-cache" })).json();
      for (const key of ["title", "category", "description", "added"])
        if (typeof info[key] === "string" && info[key].trim()) game[key] = info[key].trim();
      game.featured = info.featured === true;
      game.hidden = info.hidden === true;
    } catch { console.warn("Check the formatting of " + game.info); }
  }

  // Games without a thumbnail get their own pixel creature, drawn from the folder name.
  function pixelArt(id) {
    let seed = hash(id) || 1;
    const random = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
    const canvas = document.createElement("canvas");
    canvas.width = 160; canvas.height = 120; canvas.className = "art";
    const c = canvas.getContext("2d"), hue = hash(id) % 360;
    c.fillStyle = `hsl(${hue} 65% 22%)`; c.fillRect(0, 0, 160, 120);
    c.fillStyle = "#fff";
    for (let i = 0; i < 24; i++) c.fillRect(random() * 160 | 0, random() * 120 | 0, 2, 2);
    const body = `hsl(${(hue + 150) % 360} 95% 66%)`;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) {
      if (random() > (x > 1 ? .35 : .65)) continue;
      c.fillStyle = body;
      for (const column of [x, 8 - x]) c.fillRect(35 + column * 10, 20 + y * 10, 10, 10);
    }
    c.fillStyle = "#120c45"; c.fillRect(65, 50, 10, 10); c.fillRect(85, 50, 10, 10);
    return canvas;
  }

  function cartridge(game) {
    const make = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
    const button = make("button", "cart");
    button.type = "button";
    button.style.setProperty("--shell", SHELLS[hash(game.id) % SHELLS.length]);
    button.setAttribute("aria-label", "Play " + game.title);
    button.title = game.description;
    const label = make("span", "label");
    let art = pixelArt(game.id);
    if (game.image) {
      const img = make("img", "art");
      img.src = url(game.image); img.alt = ""; img.loading = "lazy";
      img.onerror = () => img.replaceWith(pixelArt(game.id));
      art = img;
    }
    label.append(art, make("span", "name", game.title), make("span", "cat", game.category));
    button.append(make("span", "ridges"), label, make("span", "arrow"));
    button.onclick = () => { location.hash = "play=" + encodeURIComponent(game.id); };
    return button;
  }

  // The featured game plays on the shed's old telly.
  function television(game) {
    const make = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
    const play = () => { location.hash = "play=" + encodeURIComponent(game.id); };
    const set = make("div", "tv"), screen = make("button", "screen"), panel = make("div", "panel");
    screen.type = "button"; screen.onclick = play; screen.setAttribute("aria-label", "Play " + game.title);
    let art = pixelArt(game.id);
    if (game.image) {
      const img = make("img", "art");
      img.src = url(game.image); img.alt = "";
      img.onerror = () => img.replaceWith(pixelArt(game.id));
      art = img;
    }
    screen.append(art);
    panel.append(make("span", "knob"), make("span", "speaker"), make("span", "knob"));
    set.append(screen, panel);
    const button = make("button", "btn", "Play now");
    button.type = "button"; button.onclick = play;
    const caption = make("div", "caption");
    caption.append(make("h2", "", game.title), make("p", "", game.description), button);
    return [set, caption];
  }

  function renderFilters() {
    const names = ["All"];
    if (favourites.some(id => games.some(g => g.id === id))) names.push("Favourites");
    if (recent.some(id => games.some(g => g.id === id))) names.push("Recently played");
    names.push(...[...new Set(games.map(g => g.category).filter(Boolean))].sort());
    if (!names.includes(filter)) filter = "All";
    $("filters").replaceChildren(...names.map(name => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = name; b.setAttribute("aria-pressed", name === filter);
      b.onclick = () => { filter = name; renderFilters(); renderGrid(); };
      return b;
    }));
  }

  function renderGrid() {
    let list = games.filter(g => filter === "All" ? true : filter === "Favourites" ? favourites.includes(g.id)
      : filter === "Recently played" ? recent.includes(g.id) : g.category === filter);
    if (filter === "Recently played") list.sort((a, b) => recent.indexOf(a.id) - recent.indexOf(b.id));
    list = list.filter(g => `${g.title} ${g.category} ${g.description}`.toLowerCase().includes(query));
    $("grid").replaceChildren(...list.map(g => { const li = document.createElement("li"); li.append(cartridge(g)); return li; }));
    $("status").textContent = list.length ? "" : games.length ? "No games match. Try another search or choose All."
      : "No games yet. Upload one to the games folder and it will appear here.";
  }

  function route() {
    let id = "";
    try { if (location.hash.startsWith("#play=")) id = decodeURIComponent(location.hash.slice(6)); } catch {}
    const game = games.find(g => g.id === id);
    $("stage").replaceChildren();
    $("player").hidden = !game;
    $("home").inert = !!game;
    document.body.classList.toggle("playing", !!game);
    current = game || null;
    document.title = game ? `${game.title} | ${siteName}` : siteName;
    if (!game) { renderFilters(); renderGrid(); return; }
    recent = [id, ...recent.filter(r => r !== id)].slice(0, 12); save("recent", recent);
    $("playTitle").textContent = game.title;
    $("newTab").href = url(game.path);
    $("fav").setAttribute("aria-pressed", favourites.includes(id));
    const frame = document.createElement("iframe");
    frame.title = game.title;
    frame.allow = "fullscreen; autoplay; gamepad; accelerometer; gyroscope";
    frame.src = url(game.path);
    frame.onload = () => frame.focus(); // so keyboard controls work straight away
    $("stage").append(frame);
  }

  $("search").oninput = e => { query = e.target.value.trim().toLowerCase(); renderGrid(); };
  $("surprise").onclick = () => { location.hash = "play=" + encodeURIComponent(games[Math.random() * games.length | 0].id); };
  $("back").onclick = () => { history.pushState("", "", location.pathname + location.search); route(); };
  $("fav").onclick = () => {
    if (!current) return;
    favourites = favourites.includes(current.id) ? favourites.filter(f => f !== current.id) : [...favourites, current.id];
    save("favourites", favourites);
    $("fav").setAttribute("aria-pressed", favourites.includes(current.id));
  };
  if (!$("stage").requestFullscreen) $("full").hidden = true; // e.g. iPhone
  $("full").onclick = () => { $("stage").requestFullscreen().then(() => $("stage").firstChild?.focus()).catch(() => {}); };
  addEventListener("hashchange", route);
  addEventListener("popstate", route);

  async function start() {
    try {
      const response = await fetch("games.json", { cache: "no-cache" });
      games = findGames(await response.json());
    } catch {
      $("status").textContent = "The game list didn't load. This works once published with GitHub Pages using “Deploy from a branch” (not by opening the file directly). Check that there is no .nojekyll file.";
      return;
    }
    await Promise.all(games.map(describe));
    games = games.filter(g => !g.hidden).sort((a, b) => b.added.localeCompare(a.added) || a.title.localeCompare(b.title));
    if (games.length) {
      $("featured").append(...television(games.find(g => g.featured) || games[0]));
      $("surprise").hidden = false;
    }
    route();
  }
  start();
})();

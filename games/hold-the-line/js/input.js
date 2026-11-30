// Keyboard/mouse (pointer lock) + touch controls (left stick, right-side look, buttons).
export const isTouch = ('ontouchstart' in window) || matchMedia('(pointer: coarse)').matches;

export const input = {
  move: { x: 0, y: 0 },      // x right, y forward (-1..1)
  look: { x: 0, y: 0 },      // accumulated pixels since last frame
  fire: false, ads: false, sprint: false, crouch: false,
  jump: false, reload: false, swap: false, grenade: false, use: false, // one-shot flags
  slot: undefined, locked: false,
  sens: isTouch ? 0.0042 : 0.0022,
};

const keys = {};
export function initInput(canvas, hud) {
  // ---------- desktop ----------
  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Space') input.jump = true;
    if (e.code === 'KeyR') input.reload = true;
    if (e.code === 'KeyQ') input.swap = true;
    if (e.code === 'Digit1') input.slot = 0;
    if (e.code === 'Digit2') input.slot = 1;
    if (e.code === 'Digit3') input.slot = 2;
    if (e.code === 'KeyV') input.bash = true;
    if (e.code === 'KeyX') input.seat = true;
    if (e.code === 'KeyG') input.grenade = true;
    if (e.code === 'KeyE' || e.code === 'KeyF') input.use = true;
    if (e.code === 'KeyC' || e.code === 'ControlLeft') input.crouch = !input.crouch;
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  canvas.addEventListener('mousedown', e => {
    if (isTouch) return;
    if (document.pointerLockElement !== canvas) { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch (_) {} return; }
    if (e.button === 0) input.fire = true;
    if (e.button === 2) input.ads = true;
  });
  addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; if (e.button === 2) input.ads = false; });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (document.pointerLockElement === canvas && Math.abs(e.deltaY) > 20) input.swap = true; });
  addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas) { input.look.x += e.movementX; input.look.y += e.movementY; }
  });

  if (!isTouch) return;
  // ---------- touch ----------
  document.body.classList.add('touch');
  const stick = hud.querySelector('#stick'), knob = hud.querySelector('#knob');
  let stickId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0;
  const R = 60;
  const btn = (id, down, up) => {
    const el = hud.querySelector(id);
    el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); down(); }, { passive: false });
    el.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); el.classList.remove('on'); up && up(); }, { passive: false });
    el.addEventListener('touchcancel', () => { el.classList.remove('on'); up && up(); });
  };
  // fire button doubles as a look pad (drag while firing, like CoD Mobile)
  const fireEl = hud.querySelector('#bFire');
  let fireId = null, fx = 0, fy = 0;
  fireEl.addEventListener('touchstart', e => {
    e.preventDefault(); e.stopPropagation();
    const t = e.changedTouches[0]; fireId = t.identifier; fx = t.clientX; fy = t.clientY; input.fire = true; fireEl.classList.add('on');
  }, { passive: false });
  btn('#bAds', () => { input.ads = !input.ads; });
  btn('#bJump', () => { input.jump = true; });
  btn('#bCrouch', () => { input.crouch = !input.crouch; });
  btn('#bReload', () => { input.reload = true; });
  btn('#bSprint', () => { input.sprint = !input.sprint; });
  btn('#bSwap', () => { input.swap = true; });
  btn('#bNade', () => { input.grenade = true; });
  btn('#bMelee', () => { input.meleeToggle = true; });
  btn('#bUse', () => { input.use = true; });
  btn('#bSeat', () => { input.seat = true; });

  const onStart = e => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth * 0.4 && stickId === null) {
        stickId = t.identifier; sx = t.clientX; sy = t.clientY;
        stick.style.left = (sx - 70) + 'px'; stick.style.top = (sy - 70) + 'px'; stick.classList.add('on');
      } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }
  };
  const onMove = e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy; const l = Math.hypot(dx, dy);
        if (l > R) { dx *= R / l; dy *= R / l; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        input.move.x = dx / R; input.move.y = -dy / R;
        // push the stick right to the top = auto sprint
        if (input.move.y > 0.92 && l >= R) input.sprint = true;
      } else if (t.identifier === lookId) {
        input.look.x += (t.clientX - lx) * 1.0; input.look.y += (t.clientY - ly) * 1.0; lx = t.clientX; ly = t.clientY;
      } else if (t.identifier === fireId) {
        input.look.x += (t.clientX - fx) * 0.8; input.look.y += (t.clientY - fy) * 0.8; fx = t.clientX; fy = t.clientY;
      }
    }
  };
  const onEnd = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        stickId = null; input.move.x = input.move.y = 0; knob.style.transform = ''; stick.classList.remove('on'); input.sprint = false;
      } else if (t.identifier === lookId) lookId = null;
      else if (t.identifier === fireId) { fireId = null; input.fire = false; fireEl.classList.remove('on'); }
    }
  };
  canvas.addEventListener('touchstart', onStart, { passive: false });
  hud.addEventListener('touchstart', e => { if (e.target === hud || e.target.closest('.pass')) onStart(e); }, { passive: false });
  addEventListener('touchmove', onMove, { passive: false });
  addEventListener('touchend', onEnd); addEventListener('touchcancel', onEnd);
}

export function pollKeys() {
  if (isTouch) return;
  input.move.x = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  input.move.y = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  input.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
}

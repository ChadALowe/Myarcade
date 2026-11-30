// Touch joystick + buttons, keyboard and gamepad, merged into one state.
// Buttons: A = Pass / Switch, B = Shoot / Tackle, S = Sprint.
export class Input {
  constructor(el) {
    this.el = el;
    this.move = { x: 0, y: 0 };       // screen space: x right, y up
    this.btn = { A: false, B: false, S: false };
    this.pressed = { A: false, B: false };
    this.released = { A: false, B: false };
    this.downAt = { A: 0, B: 0 };
    this.heldFor = { A: 0, B: 0 };
    this.keys = new Set();
    this.stick = null; this.touchMove = { x: 0, y: 0 };
    this.pause = false;
    this.lastTouch = 0;
    this._bind();
  }

  _bind() {
    const zone = this.el.querySelector('#stickZone');
    const knob = this.el.querySelector('#stick');
    const base = this.el.querySelector('#stickBase');
    const R = 56;
    const setStick = (cx, cy) => {
      const s = this.stick; let dx = cx - s.x, dy = cy - s.y;
      const d = Math.hypot(dx, dy); if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const m = Math.hypot(dx, dy) / R;
      this.touchMove.x = m < 0.15 ? 0 : dx / R; this.touchMove.y = m < 0.15 ? 0 : -dy / R;
    };
    zone.addEventListener('pointerdown', e => {
      e.preventDefault(); this.lastTouch = performance.now();
      if (this.stick) return;
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px'; base.classList.add('on');
      knob.style.transform = 'translate(0,0)';
      zone.setPointerCapture(e.pointerId);
    });
    zone.addEventListener('pointermove', e => { if (this.stick && e.pointerId === this.stick.id) setStick(e.clientX, e.clientY); });
    const end = e => {
      if (!this.stick || e.pointerId !== this.stick.id) return;
      this.stick = null; this.touchMove.x = this.touchMove.y = 0; base.classList.remove('on');
    };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

    for (const b of this.el.querySelectorAll('[data-btn]')) {
      const k = b.dataset.btn;
      const down = e => { e.preventDefault(); this.lastTouch = performance.now(); b.setPointerCapture?.(e.pointerId); b.classList.add('down'); this._press(k); };
      const up = e => { e.preventDefault(); b.classList.remove('down'); this._release(k); };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', e => e.preventDefault());
    }
    const keyMap = { KeyX: 'A', KeyK: 'A', KeyJ: 'A', Space: 'B', KeyL: 'B', KeyC: 'B', ShiftLeft: 'S', ShiftRight: 'S' };
    window.addEventListener('keydown', e => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.repeat) return;
      this.keys.add(e.code);
      if (keyMap[e.code]) { this._press(keyMap[e.code]); e.preventDefault(); }
      if (e.code === 'Escape' || e.code === 'KeyP') this.pause = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', e => { this.keys.delete(e.code); if (keyMap[e.code]) this._release(keyMap[e.code]); });
    window.addEventListener('blur', () => { this.keys.clear(); for (const k of ['A', 'B', 'S']) this._release(k); });
    this.padPrev = {};
  }

  _press(k) {
    if (this.btn[k]) return;
    this.btn[k] = true;
    if (k !== 'S') { this.pressed[k] = true; this.downAt[k] = performance.now(); }
  }
  _release(k) {
    if (!this.btn[k]) return;
    this.btn[k] = false;
    if (k !== 'S') { this.released[k] = true; this.heldFor[k] = (performance.now() - this.downAt[k]) / 1000; }
  }

  holdTime(k) { return this.btn[k] ? (performance.now() - this.downAt[k]) / 1000 : 0; }

  poll() {
    let x = 0, y = 0;
    const K = this.keys;
    if (K.has('ArrowLeft') || K.has('KeyA')) x -= 1;
    if (K.has('ArrowRight') || K.has('KeyD')) x += 1;
    if (K.has('ArrowUp') || K.has('KeyW')) y += 1;
    if (K.has('ArrowDown') || K.has('KeyS')) y -= 1;
    if (x || y) { const d = Math.hypot(x, y); x /= d; y /= d; }
    if (!x && !y) { x = this.touchMove.x; y = this.touchMove.y; }
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      if (Math.hypot(ax, ay) > 0.2) { x = ax; y = -ay; }
      const map = { A: [0], B: [1, 2], S: [5, 7, 4, 6] };
      for (const k in map) {
        const on = map[k].some(i => p.buttons[i] && p.buttons[i].pressed);
        const was = this.padPrev[k] || false;
        if (on && !was) this._press(k); if (!on && was) this._release(k);
        this.padPrev[k] = on;
      }
      const st = p.buttons[9] && p.buttons[9].pressed;
      if (st && !this.padPrev.start) this.pause = true;
      this.padPrev.start = st;
      break;
    }
    this.move.x = x; this.move.y = y;
  }

  endFrame() {
    this.pressed.A = this.pressed.B = false;
    this.released.A = this.released.B = false;
  }

  reset() {
    for (const k of ['A', 'B', 'S']) this.btn[k] = false;
    this.endFrame(); this.pause = false;
    this.el.querySelectorAll('.down').forEach(b => b.classList.remove('down'));
  }
}

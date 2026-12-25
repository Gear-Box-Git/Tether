// Keyboard, gamepads and touch, all read the same way: read(deviceId) -> { x, z, pull }.
// Two people often share one keyboard, so the two key sets are independent devices.

const KEYSETS = {
  wasd: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], pull: ['Space'] },
  arrows: {
    up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
    pull: ['Enter', 'NumpadEnter', 'ShiftRight'],
  },
};
const DIRECTIONS = ['up', 'down', 'left', 'right'];
const GAME_KEYS = new Set(Object.values(KEYSETS).flatMap((set) => Object.values(set).flat()));
const PADS = ['pad0', 'pad1', 'pad2', 'pad3'];
const DEADZONE = 0.22;
const STICK_RADIUS = 56; // px of thumb travel for full speed

export function createInput(root) {
  const held = new Set();
  const pressListeners = new Set();
  const deviceListeners = new Set();
  let mode = 'menu';
  let last = null; // the device touched most recently, so hints can show the right buttons
  let keyboardSeen = false;
  const coarse = !!globalThis.matchMedia?.('(pointer: coarse)').matches;
  let touchSeen = coarse;

  const results = {};
  for (const id of ['wasd', 'arrows', 'touch', 'any', ...PADS]) results[id] = { x: 0, z: 0, pull: false };

  const press = (action, device) => pressListeners.forEach((cb) => cb(action, device));
  const devicesChanged = () => deviceListeners.forEach((cb) => cb());

  // ---- Keyboard ----
  addEventListener('keydown', (e) => {
    // Leave browser shortcuts alone. This is also why Ctrl is not a pull key: Ctrl+W closes the page.
    if (e.metaKey) held.clear(); // macOS never sends key-ups for keys let go while Cmd is down
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    if (!keyboardSeen) {
      keyboardSeen = true;
      devicesChanged();
    }
    const game = GAME_KEYS.has(e.code);
    if (mode === 'play') {
      if (game) {
        e.preventDefault();
        last = KEYSETS.arrows.pull.includes(e.code) || e.code.startsWith('Arrow') ? 'arrows' : 'wasd';
        setTouchActive(false);
      }
    } else if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) {
      // Someone still holding pull when the round card appears must not press its button.
      e.preventDefault();
    }
    held.add(e.code);
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) press(mode === 'play' ? 'start' : 'back', 'keyboard');
      return;
    }
    if (mode === 'menu') {
      for (const set of Object.values(KEYSETS)) {
        for (const dir of DIRECTIONS) if (set[dir].includes(e.code)) press(dir, 'keyboard');
      }
    }
  });
  addEventListener('keyup', (e) => {
    held.delete(e.code);
    // Firefox clicks a focused button on Space keyup even if keydown was cancelled.
    if (mode === 'play' && GAME_KEYS.has(e.code)) e.preventDefault();
  });

  const down = (codes) => {
    for (const code of codes) if (held.has(code)) return true;
    return false;
  };
  function readKeys(id) {
    const set = KEYSETS[id];
    const out = results[id];
    const x = (down(set.right) ? 1 : 0) - (down(set.left) ? 1 : 0);
    const z = (down(set.down) ? 1 : 0) - (down(set.up) ? 1 : 0);
    const scale = x && z ? Math.SQRT1_2 : 1;
    out.x = x * scale;
    out.z = z * scale;
    out.pull = down(set.pull);
    return out;
  }

  // ---- Gamepads ----
  let pads = [];
  let padsReadAt = -1;
  // getGamepads() copies its data, so once every few milliseconds is plenty for a 120 Hz step.
  function refreshPads() {
    const now = performance.now();
    if (now - padsReadAt < 4) return;
    padsReadAt = now;
    try {
      pads = navigator.getGamepads ? navigator.getGamepads() : [];
    } catch {
      pads = []; // some sandboxed frames refuse
    }
  }
  const pressed = (pad, i) => !!pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.4);
  function readPad(id) {
    const out = results[id];
    refreshPads();
    const pad = pads[Number(id.slice(3))];
    out.x = out.z = 0;
    out.pull = false;
    if (!pad?.connected) return out;
    let x = pad.axes[0] || 0;
    let z = pad.axes[1] || 0;
    const mag = Math.hypot(x, z);
    if (mag < DEADZONE) x = z = 0;
    else {
      const scale = Math.min(1, (mag - DEADZONE) / (0.92 - DEADZONE)) / mag;
      x *= scale;
      z *= scale;
    }
    const dx = (pressed(pad, 15) ? 1 : 0) - (pressed(pad, 14) ? 1 : 0);
    const dz = (pressed(pad, 13) ? 1 : 0) - (pressed(pad, 12) ? 1 : 0);
    if (dx || dz) {
      const scale = dx && dz ? Math.SQRT1_2 : 1;
      x = dx * scale;
      z = dz * scale;
    }
    out.x = x;
    out.z = z;
    // Any face button, bumper or trigger pulls: nobody should have to be told which.
    for (let i = 0; i < 8 && !out.pull; i++) out.pull = pressed(pad, i);
    return out;
  }

  const padMenu = PADS.map(() => ({ select: false, back: false, start: false, dir: null, nextAt: 0 }));
  function pollPads(now) {
    requestAnimationFrame(pollPads);
    refreshPads();
    for (let i = 0; i < 4; i++) {
      const pad = pads[i];
      const was = padMenu[i];
      if (!pad?.connected) continue;
      const start = pressed(pad, 9);
      const select = pressed(pad, 0);
      const back = pressed(pad, 1);
      const r = readPad(PADS[i]);
      if (r.pull || r.x || r.z) {
        last = PADS[i];
        setTouchActive(false);
      }
      const strong = Math.hypot(r.x, r.z) > 0.5;
      const dir = !strong ? null : Math.abs(r.x) > Math.abs(r.z) ? (r.x > 0 ? 'right' : 'left') : r.z > 0 ? 'down' : 'up';
      if (start && !was.start) press('start', PADS[i]);
      if (mode === 'menu') {
        if (select && !was.select) press('select', PADS[i]);
        if (back && !was.back) press('back', PADS[i]);
        if (dir && (dir !== was.dir || now >= was.nextAt)) {
          press(dir, PADS[i]);
          was.nextAt = now + (dir !== was.dir ? 420 : 150);
        }
      }
      was.start = start;
      was.select = select;
      was.back = back;
      was.dir = dir;
    }
  }
  requestAnimationFrame(pollPads);
  addEventListener('gamepadconnected', devicesChanged);
  addEventListener('gamepaddisconnected', devicesChanged);

  // ---- Touch ----
  const layer = document.createElement('div');
  layer.className = 'touch';
  layer.hidden = true;
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML =
    '<div class="touch-stick"><div class="touch-knob"></div></div><div class="touch-pull"><span>Pull</span></div>';
  const host = root instanceof HTMLElement && !(root instanceof HTMLCanvasElement) ? root : document.body;
  host.append(layer);
  const stickEl = layer.children[0];
  const knobEl = stickEl.firstElementChild;
  const pullEl = layer.children[1];

  let touchWanted = false;
  let touchActive = coarse;
  let stickPointer = null;
  let originX = 0;
  let originY = 0;
  const pullPointers = new Set();

  function layoutTouch() {
    const show = touchWanted && touchActive && mode === 'play';
    if (layer.hidden === !show) return;
    layer.hidden = !show;
    if (!show) releaseTouch();
  }
  function setTouchActive(on) {
    if (touchActive === on) return;
    touchActive = on;
    layoutTouch();
  }
  function releaseTouch() {
    stickPointer = null;
    pullPointers.clear();
    results.touch.x = results.touch.z = 0;
    results.touch.pull = false;
    stickEl.classList.remove('held');
    stickEl.style.transform = knobEl.style.transform = '';
    pullEl.classList.remove('held');
  }

  function touchDown(e) {
    const box = layer.getBoundingClientRect();
    if (e.clientX - box.left < box.width / 2) {
      if (stickPointer !== null) return;
      stickPointer = e.pointerId;
      originX = e.clientX;
      originY = e.clientY;
      // The stick jumps to the thumb, so there is no need to look for it.
      const home = { x: box.left + stickEl.offsetLeft + stickEl.offsetWidth / 2, y: box.top + stickEl.offsetTop + stickEl.offsetHeight / 2 };
      stickEl.style.transform = `translate(${originX - home.x}px, ${originY - home.y}px)`;
      stickEl.classList.add('held');
    } else {
      pullPointers.add(e.pointerId);
      results.touch.pull = true;
      pullEl.classList.add('held');
    }
  }
  layer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try {
      layer.setPointerCapture(e.pointerId);
    } catch {
      // The pointer may already be gone.
    }
    touchDown(e);
  });
  layer.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickPointer) return;
    const dx = e.clientX - originX;
    const dy = e.clientY - originY;
    const d = Math.hypot(dx, dy);
    const k = d > STICK_RADIUS ? STICK_RADIUS / d : 1;
    knobEl.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const live = d < 8 ? 0 : 1;
    results.touch.x = ((dx * k) / STICK_RADIUS) * live;
    results.touch.z = ((dy * k) / STICK_RADIUS) * live;
  });
  const lift = (e) => {
    if (e.pointerId === stickPointer) {
      stickPointer = null;
      results.touch.x = results.touch.z = 0;
      stickEl.classList.remove('held');
      stickEl.style.transform = knobEl.style.transform = '';
    }
    if (pullPointers.delete(e.pointerId) && !pullPointers.size) {
      results.touch.pull = false;
      pullEl.classList.remove('held');
    }
  };
  layer.addEventListener('pointerup', lift);
  layer.addEventListener('pointercancel', lift);
  layer.addEventListener('lostpointercapture', lift);
  layer.addEventListener('contextmenu', (e) => e.preventDefault());

  addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch') return;
      last = 'touch';
      if (!touchSeen) {
        touchSeen = true;
        devicesChanged();
      }
      const wasHidden = layer.hidden;
      setTouchActive(true);
      // The touch that wakes the controls should also work them.
      if (wasHidden && !layer.hidden && !e.target.closest?.('button')) {
        try {
          layer.setPointerCapture(e.pointerId);
        } catch {
          return;
        }
        touchDown(e);
      }
    },
    true,
  );

  // Key-up events go to whatever took the focus, so without this a sock would run for ever.
  function clear() {
    held.clear();
    releaseTouch();
  }
  addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => document.hidden && clear());

  function readAny() {
    const out = results.any;
    out.x = out.z = 0;
    out.pull = false;
    let best = 0;
    for (const id in results) {
      if (id === 'any') continue;
      const r = read(id);
      const mag = Math.hypot(r.x, r.z);
      if (mag > best) {
        best = mag;
        out.x = r.x;
        out.z = r.z;
      }
      out.pull ||= r.pull;
    }
    return out;
  }

  function read(id) {
    if (id === 'any') return readAny();
    if (KEYSETS[id]) return readKeys(id);
    if (id === 'touch') return results.touch;
    if (results[id]) return readPad(id);
    return { x: 0, z: 0, pull: false };
  }

  function shake(id, strength) {
    refreshPads();
    const pad = pads[Number(id.slice(3))];
    const s = Math.min(1, Math.max(0, strength));
    try {
      pad?.vibrationActuator
        ?.playEffect?.('dual-rumble', { duration: 80 + 220 * s, strongMagnitude: s, weakMagnitude: s * 0.7 })
        ?.catch?.(() => {});
    } catch {
      // No motors, no matter.
    }
  }

  return {
    /** Everything a seat could use right now. 'any' (all of them at once) also works in read(). */
    devices() {
      refreshPads();
      const list = [];
      if (!coarse || keyboardSeen) list.push({ id: 'wasd', label: 'WASD + Space' }, { id: 'arrows', label: 'Arrows + Enter' });
      const connected = PADS.filter((_, i) => pads[i]?.connected);
      connected.forEach((id) => list.push({ id, label: connected.length > 1 ? `Gamepad ${Number(id.slice(3)) + 1}` : 'Gamepad' }));
      if (touchSeen) list.push({ id: 'touch', label: 'Touch' });
      return list;
    },
    /** The returned object is reused: read it, do not keep it. */
    read,
    onPress(cb) {
      pressListeners.add(cb);
      return () => pressListeners.delete(cb);
    },
    onDevices(cb) {
      deviceListeners.add(cb);
      return () => deviceListeners.delete(cb);
    },
    lastDevice: () => last,
    /** 'play': game keys belong to the game. 'menu': they move the focus. */
    setMode(next) {
      mode = next;
      layoutTouch();
    },
    rumble(id, strength = 0.5) {
      if (id === 'any') {
        if (last === 'touch' || last?.startsWith('pad')) this.rumble(last, strength);
      } else if (id === 'touch') {
        try {
          navigator.vibrate?.(Math.round(12 + 40 * strength));
        } catch {
          // Blocked in some frames.
        }
      } else if (id?.startsWith('pad')) shake(id, strength);
    },
    /** Allow the on-screen controls. They still only appear once touch is in use. */
    showTouch(on) {
      touchWanted = on;
      layoutTouch();
    },
  };
}

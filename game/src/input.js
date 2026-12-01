// Emberfall Vale — keyboard + mouse input, polled once per frame.
// Discrete actions are queued once per press and drained by
// takeActions(), so holding a key never repeats an action every frame.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SWING = 4;
export const ACTION_EAT = 8;
export const ACTION_BUILD_1 = 16;
export const ACTION_BUILD_2 = 32;
export const ACTION_BUILD_3 = 64;
export const ACTION_BUILD_4 = 128;
export const ACTION_CLICK = 256;
export const ACTION_MUTE = 512;
export const ACTION_STATUS = 1024;
export const ACTION_FEED = 2048;

export function createInput(canvas) {
  const keys = new Set();
  let queued = 0;
  const mouse = { x: 0, y: 0, clicked: false };
  const moveVec = { x: 0, y: 0 };

  // One-character keys are stored lowercased ('a', 'e', '1'); named keys
  // keep their name ('ArrowLeft', 'Escape', 'Enter').
  function keyName(event) {
    return event.key.length === 1 ? event.key.toLowerCase() : event.key;
  }

  function updateMouse(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 1280;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 720;
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    keys.add(keyName(event));
    let action = 0;
    switch (event.key) {
      case 'Enter':
      case ' ':
        // Space is Confirm only — it never also swings the axe.
        action = ACTION_CONFIRM;
        break;
      case 'p':
      case 'P':
      case 'Escape':
        action = ACTION_PAUSE;
        break;
      case 'e':
      case 'E':
        action = ACTION_SWING;
        break;
      case 'q':
      case 'Q':
        action = ACTION_EAT;
        break;
      case '1':
        action = ACTION_BUILD_1;
        break;
      case '2':
        action = ACTION_BUILD_2;
        break;
      case '3':
        action = ACTION_BUILD_3;
        break;
      case '4':
        action = ACTION_BUILD_4;
        break;
      case 'm':
      case 'M':
        action = ACTION_MUTE;
        break;
      case 'h':
      case 'H':
        action = ACTION_STATUS;
        break;
      case 'f':
      case 'F':
        action = ACTION_FEED;
        break;
      default:
        break;
    }
    if (action) {
      event.preventDefault();
      queued |= action;
    }
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(keyName(event));
  });

  // A stuck key after alt-tab would walk the player forever.
  window.addEventListener('blur', () => {
    keys.clear();
  });

  canvas.addEventListener('mousemove', updateMouse);
  canvas.addEventListener('mousedown', (event) => {
    updateMouse(event);
    mouse.clicked = true;
  });
  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });

  function move() {
    let x = 0;
    let y = 0;
    if (keys.has('a') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('d') || keys.has('ArrowRight')) x += 1;
    if (keys.has('w') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('s') || keys.has('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    moveVec.x = x;
    moveVec.y = y;
    return moveVec;
  }

  function takeActions() {
    let result = queued;
    queued = 0;
    if (mouse.clicked) {
      mouse.clicked = false;
      result |= ACTION_CLICK;
    }
    return result;
  }

  return { move, takeActions };
}

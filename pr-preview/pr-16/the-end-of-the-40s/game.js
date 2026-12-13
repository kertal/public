// "Spielen": Fang die 40er! A small black-and-white canvas game on its own page.
// script.js switches pages and sends "pageopen" / "pageclose" to the game page; the game only runs while it is open.
// A classic deferred script, like script.js, so the page also works when opened straight from disk.
'use strict';
{
  // Logical pixels; the canvas is scaled up without smoothing.
  const WIDTH = 192;
  const HEIGHT = 256;
  const GROUND_Y = 231; // feet
  const PLAYER_W = 39;
  const PLAYER_H = 56;
  const SIGN_W = 34;
  const SIGN_H = 33;
  const HANDS_H = 12; // the raised hands are the top of the player sprite
  const PLAYER_SPEED = 94; // px/s
  const JUMP_VELOCITY = -252; // px/s
  const GRAVITY = 420; // px/s²
  const SIGN_SPEED = 46; // px/s
  const SIGN_Y = 102; // the sign bobs around this, within jumping reach
  const SIGN_BOB = 11;
  const SIGN_BOB_SPEED = 2.7;
  const TIME_LIMIT = 25; // s
  const WIN_SCORE = 5000;
  const BONUS_PER_SECOND = 100;
  const RESTART_LOCK_S = 0.8; // so a jump at the very end does not restart at once
  const MAX_STEP_S = 0.05;

  const page = document.getElementById('game');
  const canvas = document.getElementById('game-screen');
  const ctx = canvas.getContext('2d');
  const images = {};
  for (const name of ['background', 'player', 'sign-40', 'sign-50']) {
    images[name] = new Image();
    images[name].src = `game/${name}.png`;
  }

  const held = { left: false, right: false };
  let state; // 'title' | 'play' | 'won' | 'lost'
  let player;
  let sign;
  let timeLeft;
  let score;
  let endedAgo;
  let running = false;
  let frameId = 0;
  let lastTime = 0;

  function reset() {
    state = 'title';
    player = { x: (WIDTH - PLAYER_W) / 2, y: GROUND_Y - PLAYER_H, vy: 0 };
    sign = { x: 12, y: SIGN_Y, direction: 1, t: 0 };
    timeLeft = TIME_LIMIT;
    score = 0;
    endedAgo = 0;
    release();
  }

  // Let go of both directions, e.g. when a keyup will never arrive.
  function release() {
    held.left = held.right = false;
  }

  function onGround() {
    return player.y >= GROUND_Y - PLAYER_H;
  }

  function jump() {
    if (state === 'won' || state === 'lost') {
      if (endedAgo < RESTART_LOCK_S) return;
      reset();
    }
    if (state === 'title') startRound();
    if (onGround()) player.vy = JUMP_VELOCITY;
  }

  // GoatCounter events: "spiel gestartet" for every round, then "level-50" (every win) and
  // "gewonnen nach <n> Sekunden", or "spiel verloren". Skipped if GoatCounter is blocked or not loaded yet.
  function countEvent(name) {
    window.goatcounter?.count?.({ path: name, title: name, event: true });
  }

  function startRound() {
    state = 'play';
    countEvent('spiel gestartet');
  }

  function end(result) {
    state = result;
    endedAgo = 0;
    release();
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  function update(dt) {
    if (state === 'won' || state === 'lost') endedAgo += dt;

    if (state === 'play') {
      const direction = Number(held.right) - Number(held.left);
      player.x = Math.min(WIDTH - PLAYER_W, Math.max(0, player.x + direction * PLAYER_SPEED * dt));
      timeLeft = Math.max(0, timeLeft - dt);
    }
    // Gravity also after a win, so the player lands.
    player.vy += GRAVITY * dt;
    player.y += player.vy * dt;
    if (onGround()) {
      player.y = GROUND_Y - PLAYER_H;
      player.vy = 0;
    }

    // The sign flies like a saucer, bouncing off the edges; it stops once caught.
    if (state !== 'won') {
      sign.t += dt;
      sign.x += sign.direction * SIGN_SPEED * dt;
      if (sign.x < 0) { sign.x = 0; sign.direction = 1; }
      if (sign.x > WIDTH - SIGN_W) { sign.x = WIDTH - SIGN_W; sign.direction = -1; }
      sign.y = SIGN_Y + Math.sin(sign.t * SIGN_BOB_SPEED) * SIGN_BOB;
    }

    if (state !== 'play') return;
    const hands = { x: player.x + 5, y: player.y, w: PLAYER_W - 10, h: HANDS_H };
    const target = { x: sign.x + 4, y: sign.y + 4, w: SIGN_W - 8, h: SIGN_H - 8 };
    if (!onGround() && overlaps(hands, target)) {
      score = WIN_SCORE + Math.ceil(timeLeft) * BONUS_PER_SECOND;
      end('won');
      const seconds = Math.max(1, Math.round(TIME_LIMIT - timeLeft)); // whole seconds, so wins group together
      countEvent('level-50');
      countEvent(`gewonnen nach ${seconds} ${seconds === 1 ? 'Sekunde' : 'Sekunden'}`);
    } else if (timeLeft === 0) {
      end('lost');
      countEvent('spiel verloren');
    }
  }

  function text(line, x, y, align = 'left') {
    ctx.textAlign = align;
    ctx.fillText(line, Math.round(x), Math.round(y));
  }

  // A black box with white lines, centred on the screen.
  function message(lines) {
    const lineHeight = 12;
    const boxHeight = lines.length * lineHeight + 12;
    const top = Math.round(HEIGHT / 2 - 40 - boxHeight / 2);
    ctx.fillStyle = '#000';
    ctx.fillRect(8, top, WIDTH - 16, boxHeight);
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(8.5, top + 0.5, WIDTH - 17, boxHeight - 1);
    ctx.fillStyle = '#fff';
    lines.forEach((line, i) => text(line, WIDTH / 2, top + 14 + i * lineHeight, 'center'));
  }

  // A picture that has not loaded, or failed to, is left out: drawing it would throw and stop the game.
  function drawImage(image, x, y, w, h) {
    if (image.complete && image.naturalWidth) ctx.drawImage(image, Math.round(x), Math.round(y), w, h);
  }

  function draw() {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, WIDTH, HEIGHT); // the canvas's CSS background shows through if background.png is missing
    drawImage(images.background, 0, 0, WIDTH, HEIGHT);
    drawImage(state === 'won' ? images['sign-50'] : images['sign-40'], sign.x, sign.y, SIGN_W, SIGN_H);
    drawImage(images.player, player.x, player.y, PLAYER_W, PLAYER_H);

    ctx.font = 'bold 8px monospace';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff';
    text(`ZEIT ${String(Math.ceil(timeLeft)).padStart(2, '0')}`, 6, 12);
    text(`PUNKTE ${score}`, WIDTH - 6, 12, 'right');

    if (state === 'title') message(['SPRINGEN ZUM STARTEN']);
    if (state === 'won') message(['LEVEL 50 FREIGESCHALTET!', 'WILLKOMMEN IN DEN 50ERN!']);
    if (state === 'lost') message(['ZEIT ABGELAUFEN!', 'SPRINGEN: NOCH EINMAL']);
  }

  function frame(time) {
    if (!running) return;
    const dt = Math.min(MAX_STEP_S, (time - lastTime) / 1000 || 0);
    lastTime = time;
    update(dt);
    draw();
    frameId = requestAnimationFrame(frame);
  }

  // One loop at most: a frame still queued from before is cancelled.
  function stop() {
    running = false;
    cancelAnimationFrame(frameId);
    release();
  }

  page.addEventListener('pageopen', () => {
    stop();
    reset();
    running = true;
    lastTime = performance.now();
    frameId = requestAnimationFrame(frame);
  });
  // The start screen, drawn ahead of time, so the page flies in with it rather than with an empty canvas.
  function drawStartScreen() {
    reset();
    draw();
  }

  page.addEventListener('pageclose', () => {
    stop();
    // script.js copies the canvas for the fly-out right after this event, in the same task;
    // a microtask runs only after that, so the last game screen flies out and the start screen waits.
    queueMicrotask(drawStartScreen);
  });
  addEventListener('blur', release); // keyups are lost while another window has focus

  // Keyboard: only while the game page is open.
  const KEYS = {
    ArrowLeft: 'left', a: 'left', A: 'left',
    ArrowRight: 'right', d: 'right', D: 'right',
    ' ': 'jump', ArrowUp: 'jump', w: 'jump', W: 'jump',
    r: 'restart', R: 'restart',
  };
  function onKey(event) {
    const action = KEYS[event.key];
    if (!running || !action) return;
    const down = event.type === 'keydown';
    if (!down && (action === 'left' || action === 'right')) {
      held[action] = false; // always, so a direction is never stuck
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // A focused link or button below the game keeps its keys, so Space still presses "Zurück zur Einladung".
    const control = event.target.closest?.('a, button, input, textarea, select');
    if (control && !control.closest('.game-controls')) return;
    event.preventDefault(); // no scrolling, no clicking a game button with Space
    if (action === 'left' || action === 'right') {
      if (state === 'play') held[action] = true;
      return;
    }
    if (!down || event.repeat) return;
    if (action === 'jump') jump();
    if (action === 'restart') reset();
  }
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKey);

  // On-screen buttons: hold the arrows, tap jump; both at once works with two fingers.
  function holdButton(button, direction) {
    button.addEventListener('pointerdown', (event) => {
      if (state === 'title') startRound();
      if (state !== 'play') return;
      held[direction] = true;
      button.setPointerCapture(event.pointerId);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, () => { held[direction] = false; });
    }
  }
  holdButton(document.getElementById('game-left'), 'left');
  holdButton(document.getElementById('game-right'), 'right');
  const jumpButton = document.getElementById('game-jump');
  jumpButton.addEventListener('pointerdown', jump);
  jumpButton.addEventListener('click', (event) => { if (event.detail === 0) jump(); }); // Enter on the focused button
  document.getElementById('game-restart').addEventListener('click', reset);
  for (const button of page.querySelectorAll('.game-controls button')) {
    button.addEventListener('contextmenu', (event) => event.preventDefault()); // long press
  }

  reset();
  for (const image of Object.values(images)) image.addEventListener('load', () => { if (!running) drawStartScreen(); });
}

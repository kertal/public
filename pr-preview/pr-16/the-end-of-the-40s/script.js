// "Teilen", the two arrest questions and the exploding page.
// A classic deferred script, not a module, so the page also works when opened straight from disk.
// The block keeps everything out of the global scope.
'use strict';
{
  const GRID_COLUMNS = 6;
  const GRID_ROWS = 8;
  const SEAM_OVERLAP_PX = 0.5; // pieces overlap a little so no gaps show between them
  const SHARE_FEEDBACK_MS = 2000;

  const invitation = document.getElementById('invitation');
  // The brunch time, from the invitation text, so the countdown follows when the date there is changed.
  const BRUNCH_START = Date.parse(invitation.querySelector('.details time').dateTime);
  const arrested = document.getElementById('arrested');
  const game = document.getElementById('game');
  const askName = document.getElementById('who');
  const askSure = document.getElementById('sure');
  const nameInput = document.getElementById('who-name');
  let isChanging = false;
  let villain = ''; // the name typed into the first arrest question

  document.getElementById('share').addEventListener('click', share);
  askName.addEventListener('close', onNameClosed);
  askSure.addEventListener('close', onSureClosed);
  document.getElementById('release').addEventListener('click', () => changePage(arrested, invitation));
  document.getElementById('play').addEventListener('click', () => changePage(invitation, game));
  document.getElementById('game-back').addEventListener('click', () => changePage(game, invitation));

  // "Verhunzen": each click switches to the next retro style by setting data-theme on <html>
  // (themes.css does the rest), after the last one back to the normal look. The choice is remembered.
  const STYLES = ['', 'pascal', 'nes', 'winamp', 'win95', 'terminal']; // '' is the normal look
  document.getElementById('style').addEventListener('click', () => {
    const root = document.documentElement;
    const next = STYLES[(STYLES.indexOf(root.dataset.theme ?? '') + 1) % STYLES.length];
    if (next) root.dataset.theme = next;
    else delete root.dataset.theme;
    try {
      localStorage.setItem('style', next);
    } catch {
      // Private browsing may refuse; the style then just is not remembered.
    }
    drawAsciiPhotos();
  });

  // Styles that set --photo-ascii: 1 in themes.css show the photos as ASCII art:
  // each photo is drawn small on a canvas and every pixel becomes a character by its brightness.
  const ASCII_COLUMNS = 64;
  const ASCII_RAMP = ' .:-=+*#%@'; // dark to bright
  const PHOTO_RATIO = 4 / 5; // as --photo-ratio in style.css

  function drawAsciiPhotos() {
    const root = document.documentElement;
    for (const old of document.querySelectorAll('.ascii')) old.remove();
    root.classList.remove('has-ascii');
    if (getComputedStyle(root).getPropertyValue('--photo-ascii').trim() !== '1') return;
    const style = root.dataset.theme;
    try {
      // How wide is one character of this style's font, relative to its height?
      const probe = document.createElement('pre');
      probe.className = 'ascii';
      probe.style.cssText = 'position:absolute;visibility:hidden;font-size:100px';
      probe.textContent = '@'.repeat(10);
      document.body.append(probe);
      const characterWidth = probe.getBoundingClientRect().width / 1000;
      probe.remove();
      const rows = Math.round(ASCII_COLUMNS * characterWidth / PHOTO_RATIO);
      for (const photo of document.querySelectorAll('img.photograph')) {
        if (!photo.complete || !photo.naturalWidth) {
          // Not loaded yet: try again when it is, unless the style has changed meanwhile.
          photo.addEventListener('load', () => { if (root.dataset.theme === style) drawAsciiPhotos(); }, { once: true });
          continue;
        }
        const art = document.createElement('pre');
        art.className = 'ascii';
        art.role = 'img';
        art.ariaLabel = photo.alt;
        art.style.setProperty('--ascii-line-em', ASCII_COLUMNS * characterWidth);
        art.append(...asciiLines(photo, rows).map((line) => {
          const row = document.createElement('span');
          row.textContent = line;
          return row;
        }));
        photo.after(art);
      }
      root.classList.add('has-ascii');
    } catch {
      // The browser would not let us read a picture (e.g. the page opened straight from disk): keep the photos.
      for (const art of document.querySelectorAll('.ascii')) art.remove();
    }
  }

  // The photo, centre-cropped to the page's photo shape, as lines of characters.
  function asciiLines(photo, rows) {
    const canvas = document.createElement('canvas');
    canvas.width = ASCII_COLUMNS;
    canvas.height = rows;
    const width = Math.min(photo.naturalWidth, photo.naturalHeight * PHOTO_RATIO);
    const height = width / PHOTO_RATIO;
    const context = canvas.getContext('2d');
    context.drawImage(photo, (photo.naturalWidth - width) / 2, (photo.naturalHeight - height) / 2, width, height, 0, 0, ASCII_COLUMNS, rows);
    const pixels = context.getImageData(0, 0, ASCII_COLUMNS, rows).data;
    const lines = [];
    for (let y = 0; y < rows; y++) {
      let line = '';
      for (let x = 0; x < ASCII_COLUMNS; x++) {
        const i = (y * ASCII_COLUMNS + x) * 4;
        const brightness = (pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114) / 255;
        line += ASCII_RAMP[Math.min(ASCII_RAMP.length - 1, Math.floor(brightness * ASCII_RAMP.length))];
      }
      lines.push(line);
    }
    return lines;
  }

  drawAsciiPhotos();

  // "Countdown": swaps the photo for the time left until the brunch, in milliseconds;
  // "Umrechnen" steps through other units (COUNTDOWN_UNITS) and back. The link again brings the photo back.
  const photo = invitation.querySelector('.photograph');
  const countdown = document.getElementById('countdown');
  const countdownLink = document.getElementById('countdown-link');
  const countdownValue = document.getElementById('countdown-value');
  const countdownUnit = document.getElementById('countdown-unit');
  const countdownConvert = document.getElementById('countdown-convert');
  let countdownUnitIndex = 0;
  let countdownFrame = 0;

  countdownLink.addEventListener('click', () => showCountdown(countdown.hidden));
  countdownConvert.addEventListener('click', () => {
    countdownUnitIndex = (countdownUnitIndex + 1) % COUNTDOWN_UNITS.length;
    updateCountdown();
  });
  // Bring the photo back before the page flies apart: fly() copies the page right after "pageclose",
  // and shredPhoto cuts the photo of that copy into the flying pieces.
  invitation.addEventListener('pageclose', () => showCountdown(false));

  function showCountdown(show) {
    countdown.hidden = !show;
    photo.hidden = show;
    countdownLink.textContent = show ? 'Foto' : 'Countdown';
    countdownLink.setAttribute('aria-expanded', String(show));
    cancelAnimationFrame(countdownFrame);
    if (!show) return;
    tickCountdown();
    if (countdown.getBoundingClientRect().top < 0) countdown.scrollIntoView({ behavior: 'smooth' });
  }

  // Every frame, so the milliseconds run; the browser pauses this in background tabs.
  // Once the brunch has started, "Jetzt!" stays and the loop ends.
  function tickCountdown() {
    if (updateCountdown()) countdownFrame = requestAnimationFrame(tickCountdown);
  }

  // The units "Umrechnen" steps through, starting with milliseconds; each turns the milliseconds left into a value and a unit.
  const MS_PER_HOUR = 3600000;
  const MS_PER_50_YEARS = 50 * 365.2425 * 24 * MS_PER_HOUR;
  const SPEED_KMH = 49; // 49 in the 40 zone: Matthias (49) speeding, as in the arrest notice
  const HEARTBEATS_PER_MINUTE = 70;
  const COUNTDOWN_UNITS = [
    (left) => [left.toLocaleString('de-DE'), 'Millisekunden bis zum Brunch'],
    (left) => [readableTime(left), 'bis zum Brunch'],
    (left) => [decimal(left / MS_PER_HOUR * SPEED_KMH, 3), `Kilometer mit ${SPEED_KMH} km/h durch die 40er-Zone bis zum Brunch`],
    (left) => [Math.floor(left / 60000 * HEARTBEATS_PER_MINUTE).toLocaleString('de-DE'), `Herzschläge (bei ${HEARTBEATS_PER_MINUTE} pro Minute) bis zum Brunch`],
    (left) => [`${decimal(left / MS_PER_50_YEARS * 100, 9)} %`, 'von 50 Jahren bis zum Brunch'],
  ];
  const READABLE_UNIT = 1; // shown on several lines, a little smaller

  function decimal(number, digits) {
    return number.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  // Days, hours, minutes and seconds, one per line.
  function readableTime(left) {
    const seconds = Math.floor(left / 1000);
    const parts = [
      [Math.floor(seconds / 86400), 'Tag', 'Tage'],
      [Math.floor(seconds / 3600) % 24, 'Stunde', 'Stunden'],
      [Math.floor(seconds / 60) % 60, 'Minute', 'Minuten'],
      [seconds % 60, 'Sekunde', 'Sekunden'],
    ];
    while (parts.length > 1 && parts[0][0] === 0) parts.shift(); // no "0 Tage" on the last day
    return parts.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join('\n');
  }

  // Shows the time left; returns whether there is any, i.e. whether the countdown still runs.
  function updateCountdown() {
    const left = BRUNCH_START - Date.now();
    const running = left > 0;
    const [value, unit] = running ? COUNTDOWN_UNITS[countdownUnitIndex](left) : ['Jetzt!', 'Es ist so weit'];
    countdown.classList.toggle('readable', running && countdownUnitIndex === READABLE_UNIT);
    countdownConvert.hidden = !running; // nothing left to convert
    if (countdownValue.textContent !== value) countdownValue.textContent = value;
    if (countdownUnit.textContent !== unit) countdownUnit.textContent = unit;
    return running;
  }

  // "Teilen": the device's own share sheet; where there is none, copy the link instead.
  async function share(event) {
    const button = event.currentTarget;
    const url = location.href.split('#')[0];
    const description = document.querySelector('meta[name="description"]').content;
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, text: `Das Ende der 40er Zone! ${description}`, url });
      } catch {
        // Closing the share sheet rejects too; nothing to do.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      button.textContent = 'Link kopiert';
      setTimeout(() => { button.textContent = 'Teilen'; }, SHARE_FEEDBACK_MS);
    } catch {
      prompt('Link kopieren:', url);
    }
  }

  // A dialog's returnValue survives Escape, so read it once and clear it.
  function takeConfirmation(dialog) {
    const confirmed = dialog.returnValue === 'ok';
    dialog.returnValue = '';
    return confirmed;
  }

  function onNameClosed() {
    if (!takeConfirmation(askName)) return;
    villain = nameInput.value.replace(/\s+/g, ' ').trim();
    for (const el of document.querySelectorAll('.by')) el.textContent = villain;
    askSure.showModal();
  }

  // GoatCounter events: "verhaftet" counts all arrests; "verhaftet von <name>" who arrested,
  // "fast verhaftet von <name>" who typed a name and then backed out at the second question.
  function onSureClosed() {
    if (!takeConfirmation(askSure)) {
      countEvent(`fast verhaftet von ${villain}`);
      return;
    }
    countEvent('verhaftet');
    countEvent(`verhaftet von ${villain}`);
    changePage(invitation, arrested);
  }

  // Skipped if GoatCounter is blocked or not loaded yet.
  function countEvent(name) {
    window.goatcounter?.count?.({ path: name, title: name, event: true });
  }

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  // In the copy, replace the photo by a grid of pieces that each show their part of it.
  function shredPhoto(page, copy) {
    const art = copy.querySelector('.ascii');
    if (art) return [...art.children]; // ASCII styles: the lines of the picture fly instead
    const photo = page.querySelector('.photograph');
    const placeholder = copy.querySelector('.photograph');
    if (!photo.naturalWidth) return [placeholder]; // not loaded yet: it flies in one piece

    const box = placeholder.getBoundingClientRect();
    // Same crop as object-fit: cover.
    const scale = Math.max(box.width / photo.naturalWidth, box.height / photo.naturalHeight);
    const width = photo.naturalWidth * scale;
    const height = photo.naturalHeight * scale;
    const offsetX = (box.width - width) / 2;
    const offsetY = (box.height - height) / 2;
    const pieceWidth = box.width / GRID_COLUMNS;
    const pieceHeight = box.height / GRID_ROWS;

    const grid = document.createElement('div');
    grid.className = 'photograph shreds';
    const pieces = [];
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let column = 0; column < GRID_COLUMNS; column++) {
        const x = column * pieceWidth;
        const y = row * pieceHeight;
        const piece = document.createElement('div');
        Object.assign(piece.style, {
          left: `${x}px`,
          top: `${y}px`,
          width: `${pieceWidth + SEAM_OVERLAP_PX}px`,
          height: `${pieceHeight + SEAM_OVERLAP_PX}px`,
          backgroundImage: `url("${photo.currentSrc}")`,
          backgroundSize: `${width}px ${height}px`,
          backgroundPosition: `${offsetX - x}px ${offsetY - y}px`,
        });
        pieces.push(piece);
      }
    }
    grid.append(...pieces);
    placeholder.replaceWith(grid);
    return pieces;
  }

  // In the copy, wrap every letter in its own element so it can fly on its own.
  function splitLetters(copy) {
    const textNodes = [];
    for (const root of copy.querySelectorAll('h1, .details')) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) textNodes.push(walker.currentNode);
    }
    const letters = [];
    for (const node of textNodes) {
      const parts = node.textContent.split(/(\s+)/).filter(Boolean).map((part) => {
        if (/^\s+$/.test(part)) return part;
        const word = document.createElement('span');
        word.className = 'word';
        for (const character of part) {
          const letter = document.createElement('span');
          letter.className = 'letter';
          letter.textContent = character;
          word.append(letter);
          letters.push(letter);
        }
        return word;
      });
      node.replaceWith(...parts);
    }
    return letters;
  }

  // Put an inert copy of the page in its place and let its pieces fly apart (out) or together (in).
  // The real pages are never changed; the copy is removed once every piece has landed.
  async function fly(page, direction) {
    const copy = page.cloneNode(true);
    copy.hidden = false;
    copy.inert = true;
    for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id');
    page.after(copy);
    // cloneNode leaves canvases blank: copy what is drawn on them (the game screen).
    const canvases = copy.querySelectorAll('canvas');
    page.querySelectorAll('canvas').forEach((canvas, i) => canvases[i].getContext('2d').drawImage(canvas, 0, 0));

    // The game's ◀ Springen ▶ buttons fly as whole pieces.
    const buttons = copy.querySelectorAll('.game-controls button');
    const pieces = [...shredPhoto(page, copy), ...splitLetters(copy), ...buttons];
    const flights = pieces.map((piece) => {
      const away = `translate(${random(-80, 80)}vw, ${random(-80, 80)}vh) rotate(${random(-540, 540)}deg) scale(${random(0.4, 2)})`;
      const frames = [{ transform: 'none', opacity: 1 }, { transform: away, opacity: 0 }];
      if (direction === 'in') frames.reverse();
      return piece.animate(frames, {
        duration: random(900, 1500),
        delay: random(0, 400),
        fill: 'both',
        easing: direction === 'in' ? 'cubic-bezier(.2, .7, .3, 1)' : 'cubic-bezier(.6, 0, .9, .4)',
      }).finished;
    });
    await Promise.all(flights);
    copy.remove();
  }

  // Explode the current page, then put the other one together out of the pieces.
  // The pages hear "pageclose" when they go and "pageopen" once they are shown (game.js starts and stops on these).
  async function changePage(from, to) {
    if (isChanging) return;
    from.hidden = true;
    from.dispatchEvent(new Event('pageclose'));
    scrollTo(0, 0);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      to.hidden = false;
      to.dispatchEvent(new Event('pageopen'));
      return;
    }
    isChanging = true;
    document.documentElement.classList.add('flying');
    await fly(from, 'out');
    await fly(to, 'in');
    to.hidden = false;
    document.documentElement.classList.remove('flying');
    isChanging = false;
    to.dispatchEvent(new Event('pageopen'));
  }
}

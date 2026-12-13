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
  const arrested = document.getElementById('arrested');
  const game = document.getElementById('game');
  const askName = document.getElementById('who');
  const askSure = document.getElementById('sure');
  const nameInput = document.getElementById('who-name');
  let isChanging = false;

  document.getElementById('share').addEventListener('click', share);
  askName.addEventListener('close', onNameClosed);
  askSure.addEventListener('close', onSureClosed);
  document.getElementById('release').addEventListener('click', () => changePage(arrested, invitation));
  document.getElementById('play').addEventListener('click', () => changePage(invitation, game));
  document.getElementById('game-back').addEventListener('click', () => changePage(game, invitation));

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
    const name = nameInput.value.replace(/\s+/g, ' ').trim();
    for (const el of document.querySelectorAll('.by')) el.textContent = name;
    askSure.showModal();
  }

  function onSureClosed() {
    if (!takeConfirmation(askSure)) return;
    // Counts the arrest in GoatCounter, without the name. Skipped if GoatCounter is blocked.
    window.goatcounter?.count?.({ path: 'verhaftet', title: 'Verhaftet', event: true });
    changePage(invitation, arrested);
  }

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  // In the copy, replace the photo by a grid of pieces that each show their part of it.
  function shredPhoto(page, copy) {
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

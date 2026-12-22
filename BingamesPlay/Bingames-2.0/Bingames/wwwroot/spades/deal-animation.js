/* Visual animation only — this never changes the shuffled deck or actual game state. */
(function(root) {
  'use strict';
  const STEP_MS = 31;       // Time between individual cards being dealt.
  const FLIGHT_MS = 330;    // Time for each card to glide from the deck to a seat.
  const CARDS_PER_PLAYER = 13;
  const ORDER = ['w', 'n', 'e', 's'];
  let current = null;

  function stop(notify) {
    const run = current;
    if (!run) return;
    current = null;
    clearTimeout(run.timeout);
    run.cleanupEvents();
    run.targets.forEach(target => target.classList.remove('deal-pending'));
    run.layer.remove();
    run.deck.remove();
    run.table.classList.remove('dealing-table');
    if (notify) run.onFinish();
  }

  function play({onFinish = () => {}} = {}) {
    stop(false);
    const table = document.querySelector('.table-area');
    const hand = document.getElementById('hand');
    const count = document.getElementById('handCount');
    const reduced = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!table || !hand || reduced || document.hidden || typeof root.requestAnimationFrame !== 'function') {
      onFinish(); return;
    }
    const groups = Object.fromEntries(ORDER.map(seat => [
      seat,
      [...document.querySelectorAll(seat === 's' ? '#hand .hand-card' : '.seat-' + seat + ' .back-mini')]
    ]));
    // The hand is already laid out but hidden, preserving the actual card spacing.
    if (groups.s.length !== CARDS_PER_PLAYER || ORDER.some(seat => groups[seat].length === 0)) {
      onFinish(); return;
    }
    const targets = ORDER.flatMap(seat => groups[seat]);
    const positions = new Map(targets.map(target => [target, target.getBoundingClientRect()]));
    const deck = document.createElement('div');
    deck.className = 'deal-deck';
    deck.setAttribute('aria-hidden', 'true');
    deck.innerHTML = '<span>♠</span>';
    table.classList.add('dealing-table');
    table.appendChild(deck);
    const origin = deck.getBoundingClientRect();
    const startX = origin.left + origin.width / 2, startY = origin.top + origin.height / 2;
    if (!origin.width || !origin.height) {
      deck.remove(); table.classList.remove('dealing-table'); onFinish(); return;
    }
    const layer = document.createElement('div');
    layer.className = 'deal-flight-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    targets.forEach(target => target.classList.add('deal-pending'));
    if (count) count.textContent = '0 / 13 cards';
    const run = {table, deck, layer, targets, onFinish, timeout: null, cleanupEvents: () => {}};
    current = run;
    let ownCards = 0, completed = 0;
    const total = CARDS_PER_PLAYER * ORDER.length;
    for (let i = 0; i < CARDS_PER_PLAYER; i++) {
      for (const [seatIndex, seat] of ORDER.entries()) {
        const row = groups[seat];
        // Mini card stacks display fewer slots than the actual hand; map 13 deliveries
        // to those slots without changing the real number of dealt cards.
        const target = row[Math.min(row.length - 1, Math.floor(i * row.length / CARDS_PER_PLAYER))];
        const rect = positions.get(target);
        const endX = rect.left + rect.width / 2;
        const endY = rect.top + rect.height / 2;
        const flying = document.createElement('div');
        flying.className = 'deal-flying-card';
        flying.innerHTML = '<span>♠</span>';
        flying.style.left = startX + 'px';
        flying.style.top = startY + 'px';
        flying.style.setProperty('--deal-x', endX - startX + 'px');
        flying.style.setProperty('--deal-y', endY - startY + 'px');
        flying.style.setProperty('--deal-scale-x', Math.max(.12, rect.width / 46));
        flying.style.setProperty('--deal-scale-y', Math.max(.12, rect.height / 64));
        flying.style.setProperty('--deal-angle', (seat === 'w' ? -18 : seat === 'e' ? 18 : seat === 'n' ? -8 : 6) + 'deg');
        flying.style.setProperty('--deal-duration', FLIGHT_MS + 'ms');
        flying.style.animationDelay = (i * ORDER.length + seatIndex) * STEP_MS + 'ms';
        flying.addEventListener('animationend', () => {
          if (current !== run) return;
          target.classList.remove('deal-pending');
          flying.remove();
          if (seat === 's' && count) count.textContent = (++ownCards) + ' / 13 cards';
          if (++completed === total) stop(true);
        }, {once:true});
        layer.appendChild(flying);
      }
    }
    // If the user resizes/scrolls while the cards are flying, end the cosmetic
    // transition instead of letting cards land at outdated screen coordinates.
    const finish = () => { if (current === run) stop(true); };
    const onVisibility = () => { if (document.hidden) finish(); };
    root.addEventListener('resize', finish);
    root.addEventListener('scroll', finish, {passive:true});
    document.addEventListener('visibilitychange', onVisibility);
    run.cleanupEvents = () => {
      root.removeEventListener('resize', finish);
      root.removeEventListener('scroll', finish);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // Guard against browsers suspending animationend callbacks.
    run.timeout = setTimeout(finish, (total - 1) * STEP_MS + FLIGHT_MS + 250);
  }

  root.DealAnimation = {
    play,
    cancel: () => stop(false),
    skip: () => stop(true),
    get active() { return current !== null; }
  };
})(window);

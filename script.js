const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ dust */
function dust() {
  const board = document.getElementById('dust');
  if (!board || calm) return;

  const ctx = board.getContext('2d');
  let w, h, grains;
  const dpr = Math.min(devicePixelRatio || 1, 2);

  function seed() {
    const count = Math.round((w * h) / 34000);
    grains = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.5 + 0.4,
      vy: -(Math.random() * 0.22 + 0.05),
      vx: (Math.random() - 0.5) * 0.12,
      a: Math.random() * 0.34 + 0.1,
    }));
  }

  function size() {
    w = board.width = Math.round(innerWidth * dpr);
    h = board.height = Math.round(innerHeight * dpr);
    board.style.width = innerWidth + 'px';
    board.style.height = innerHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    w = innerWidth;
    h = innerHeight;
    seed();
  }

  function tick() {
    ctx.clearRect(0, 0, w, h);
    for (const g of grains) {
      g.x += g.vx;
      g.y += g.vy;
      if (g.y < -4) { g.y = h + 4; g.x = Math.random() * w; }
      if (g.x < -4) g.x = w + 4;
      if (g.x > w + 4) g.x = -4;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(20,19,18,${g.a})`;
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }

  addEventListener('resize', size, { passive: true });
  size();
  requestAnimationFrame(tick);
}

/* ---------------------------------------------------------------- cursor */
function cursor() {
  const dot = document.querySelector('.pointer');
  if (!dot || calm || matchMedia('(pointer: coarse)').matches) return;

  let tx = innerWidth / 2, ty = innerHeight / 2, cx = tx, cy = ty;
  let live = false;

  function show() { dot.style.opacity = 1; }
  function hide() {
    live = false;
    dot.style.opacity = 0;
    dot.classList.remove('is-grown');
  }

  addEventListener('pointermove', e => {
    tx = e.clientX;
    ty = e.clientY;
    if (!live) { live = true; show(); }
  }, { passive: true });

  addEventListener('pointerover', e => {
    const hot = e.target.closest('a, button, .card, .chip');
    dot.classList.toggle('is-grown', !!hot);
  });

  // ignore the dot as soon as the pointer leaves the window (second screen,
  // browser chrome, off the edge of the viewport) or the tab loses focus
  addEventListener('pointerout', e => {
    if (!e.relatedTarget && !e.toElement) hide();
  });
  document.documentElement.addEventListener('mouseleave', hide);
  addEventListener('blur', hide);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });

  (function follow() {
    cx += (tx - cx) * 0.19;
    cy += (ty - cy) * 0.19;
    dot.style.transform = `translate(${cx}px, ${cy}px)`;
    requestAnimationFrame(follow);
  })();
}

/* ---------------------------------------------------------------- drawer */
function drawer() {
  const toggle = document.querySelector('.hamburger');
  const panel = document.getElementById('drawer');
  if (!toggle || !panel) return;

  const set = open => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };

  toggle.addEventListener('click', () => set(panel.hidden));
  panel.addEventListener('click', e => {
    if (e.target.matches('a')) set(false);
  });
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && !panel.hidden) { set(false); toggle.focus(); }
  });
  matchMedia('(min-width: 761px)').addEventListener('change', e => {
    if (e.matches) set(false);
  });
}

/* ---------------------------------------------------------------- reveal */
function reveal() {
  const targets = document.querySelectorAll('.reveal');
  if (!targets.length) return;

  if (CSS.supports('animation-timeline: view()') && !calm) return; // CSS handles it

  const watcher = new IntersectionObserver((entries, obs) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in');
      obs.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });

  targets.forEach(el => watcher.observe(el));
}

/* ----------------------------------------------------------------- board */
function board() {
  const stage = document.getElementById('workStage');
  const rail = document.getElementById('rail');
  if (!stage || !rail) return;

  const rig = stage.querySelector('.board');
  const panel = stage.querySelector('.board__panel');
  const images = [...stage.querySelectorAll('img[data-shot]')];
  const sign = stage.querySelector('[data-thanks]');
  const cards = [...rail.querySelectorAll('.card')];
  const chips = [...document.querySelectorAll('#work .chips .chip')];
  const none = document.querySelector('.gallery__none');
  const openBtn = stage.querySelector('[data-open]');
  const startBtn = stage.querySelector('[data-start]');

  const slot = {
    num: stage.querySelector('[data-num]'),
    total: stage.querySelector('[data-total]'),
    title: stage.querySelector('[data-title]'),
    cat: stage.querySelector('[data-cat]'),
    meta: stage.querySelector('[data-meta]'),
    desc: stage.querySelector('[data-desc]'),
  };

  const label = { poster: 'Posters', logo: 'Logos', branding: 'Branding', social: 'Social media' };
  const pad = n => String(n).padStart(2, '0');

  /* the sign-off panel that closes the board */
  const SIGN = sign ? {
    el: sign,
    card: null,
    pill: 'Thank you',
    meta: 'Vishal Graphics · Chitwan, Nepal',
    title: 'Thanks for going all the way through.',
    /* a board narrowed to one subject counts differently, so the page can
       hand the closing line in through data-sign-desc */
    desc: stage.dataset.signDesc || "Thirteen pieces from two years of work, and the board stays up. If your shop, club or campaign needs artwork next, tell me what you're building.",
  } : null;

  const entries = cards.map(card => ({
    card,
    pill: label[card.dataset.cat] || card.dataset.cat || '',
    meta: card.dataset.sub || '',
    title: card.dataset.title || '',
    desc: card.dataset.desc || '',
  }));

  const visible = () => entries.filter(e => !e.card.hidden);
  const list = () => (SIGN ? [...visible(), SIGN] : visible());
  const current = () => (sign && sign.classList.contains('is-live'))
    ? SIGN
    : entries.find(e => e.card.classList.contains('is-live'));

  let front = 0;
  let timer;

  function say(node, value) {
    if (node && node.textContent !== value) node.textContent = value;
  }

  /* the board is fixed — only the sheet on the panel is exchanged */
  function show(entry, dir, animate) {
    if (!entry) return;

    const all = list();
    const at = Math.max(0, all.indexOf(entry));
    const card = entry.card;
    const signOff = entry === SIGN;

    for (const e of entries) e.card.classList.toggle('is-live', e.card === card);

    say(slot.num, pad(at + 1));
    say(slot.total, pad(all.length));
    say(slot.title, entry.title);
    say(slot.cat, entry.pill);
    say(slot.meta, entry.meta);
    say(slot.desc, entry.desc);

    if (openBtn) openBtn.hidden = signOff;
    if (startBtn) startBtn.hidden = !signOff;

    const outgoing = [...images, sign].find(el => el && el.classList.contains('is-live'));
    let incoming;

    if (signOff) {
      incoming = sign;
      panel.style.setProperty('--src', 'none');
    } else {
      const img = card.querySelector('img');
      const src = img.currentSrc || img.src;
      front = front === 0 ? 1 : 0;
      incoming = images[front];
      if (incoming.getAttribute('src') !== src) incoming.src = src;
      panel.style.setProperty('--src', `url("${src}")`);
    }

    if (incoming && incoming !== outgoing) {
      if (animate && !calm) {
        incoming.style.setProperty('--from', dir < 0 ? '0 0 0 100%' : '0 100% 0 0');
        if (outgoing) {
          outgoing.classList.remove('is-in');
          outgoing.classList.add('is-out');
        }
        incoming.classList.remove('is-out');
        void incoming.offsetWidth;
        incoming.classList.add('is-in');

        rig.classList.remove('is-swap');
        void rig.offsetWidth;
        rig.classList.add('is-swap');

        slot.num.classList.remove('is-roll');
        void slot.num.offsetWidth;
        slot.num.classList.add('is-roll');

        clearTimeout(timer);
        timer = setTimeout(() => {
          rig.classList.remove('is-swap');
          incoming.classList.remove('is-in');
          if (outgoing) outgoing.classList.remove('is-out');
        }, 1200);
      } else {
        incoming.classList.remove('is-in', 'is-out');
        if (outgoing) outgoing.classList.remove('is-in', 'is-out');
      }

      incoming.classList.add('is-live');
      if (outgoing) outgoing.classList.remove('is-live');
    }

    /* replay the sign-off entrance every time it comes back around */
    if (sign) {
      sign.classList.remove('is-armed');
      if (signOff) {
        void sign.offsetWidth;
        sign.classList.add('is-armed');
      }
    }

    if (animate && card) nudge(card);
  }

  /* move the strip sideways only — the page itself must never scroll */
  function nudge(card) {
    const box = card.getBoundingClientRect();
    const view = rail.getBoundingClientRect();
    const pad = 8;
    let left = rail.scrollLeft;

    if (box.left < view.left + pad) left -= view.left + pad - box.left;
    else if (box.right > view.right - pad) left += box.right - (view.right - pad);

    left = Math.max(0, Math.min(left, rail.scrollWidth - rail.clientWidth));
    if (Math.abs(left - rail.scrollLeft) > 1) {
      rail.scrollTo({ left, behavior: calm ? 'auto' : 'smooth' });
    }
  }

  function step(delta) {
    const all = list();
    if (!all.length) return;
    const at = all.indexOf(current());
    const next = all[(((at < 0 ? 0 : at) + delta) % all.length + all.length) % all.length];
    show(next, delta, true);
  }

  for (const entry of entries) {
    entry.card.querySelector('button').addEventListener('click', () => show(entry, 1, true));
  }

  stage.querySelector('[data-prev]').addEventListener('click', () => step(-1));
  stage.querySelector('[data-next]').addEventListener('click', () => step(1));

  for (const chip of chips) {
    chip.addEventListener('click', () => {
      for (const c of chips) c.classList.toggle('is-on', c === chip);

      const run = () => {
        for (const card of cards) {
          card.hidden = !(chip.dataset.filter === 'all' || card.dataset.cat === chip.dataset.filter);
        }
        const vis = visible();
        if (none) none.hidden = vis.length > 0;
        const here = current();
        show(vis.includes(here) ? here : (vis[0] || SIGN), 1, false);
      };

      if (document.startViewTransition && !calm) {
        // rapid clicks can skip a transition; that rejection is expected, not an error
        const vt = document.startViewTransition(run);
        if (vt) {
          if (vt.ready && vt.ready.catch) vt.ready.catch(() => {});
          if (vt.finished && vt.finished.catch) vt.finished.catch(() => {});
        }
      } else run();
    });
  }

  /* the existing dialog still shows the piece at full size */
  const viewer = document.getElementById('viewer');
  if (viewer) {
    const vSub = viewer.querySelector('[data-v-sub]');
    const vTitle = viewer.querySelector('[data-v-title]');
    const vDesc = viewer.querySelector('[data-v-desc]');
    const vShot = viewer.querySelector('[data-v-img]');
    const shut = () => { viewer.close(); document.body.style.overflow = ''; };

    openBtn.addEventListener('click', () => {
      const here = current();
      const card = here && here.card;
      if (!card) return;
      const img = card.querySelector('img');
      vSub.textContent = card.dataset.sub || '';
      vTitle.textContent = card.dataset.title || '';
      vDesc.textContent = card.dataset.desc || '';
      vShot.src = img.currentSrc || img.src;
      vShot.alt = img.alt;
      viewer.showModal();
      document.body.style.overflow = 'hidden';
    });

    viewer.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', shut));
    viewer.addEventListener('click', e => { if (e.target === viewer) shut(); });
    viewer.addEventListener('close', () => { document.body.style.overflow = ''; });
  }

  show(entries[0], 1, false);
}

/* ------------------------------------------------------------------ wheel */
function wheel() {
  const node = document.getElementById('wheel');
  if (!node || calm || matchMedia('(pointer: coarse)').matches) return;

  let want = 0, now = 0;
  addEventListener('scroll', () => {
    want = Math.min(scrollY * 0.045, 46);
  }, { passive: true });

  (function ease() {
    now += (want - now) * 0.09;
    node.style.setProperty('--lift', now.toFixed(2) + 'px');
    requestAnimationFrame(ease);
  })();
}

/* Paints the circle from the admin's list and gives each picture its turn.
   The markup ships three, but the admin can keep any number - so the timing
   is written here rather than fixed in the stylesheet. Each picture holds for
   seven seconds, which is what the original three-image stylesheet did. */
function wheelPaint(shots) {
  const deck = document.querySelector('#wheel .wheel__deck');
  const tagBox = document.querySelector('.wheel__tags');
  if (!deck || !shots.length) return;

  deck.innerHTML = shots.map(function (s, i) {
    return '<figure class="wheel__shot"><img src="' + liveEsc(liveMedia(s.image_url))
      + '" alt="' + liveEsc(s.alt || '') + '"' + (i ? ' loading="lazy"' : '') + '></figure>';
  }).join('');

  if (tagBox) {
    tagBox.innerHTML = shots.map(function (s) {
      return '<span class="wheel__tag">' + liveEsc(s.tag || '') + '</span>';
    }).join('');
  }

  const figs = [].slice.call(deck.querySelectorAll('.wheel__shot'));
  const caps = tagBox ? [].slice.call(tagBox.querySelectorAll('.wheel__tag')) : [];
  const n = shots.length;

  let style = document.getElementById('wheelTiming');
  if (!style) {
    style = document.createElement('style');
    style.id = 'wheelTiming';
    document.head.appendChild(style);
  }

  if (n < 2) {
    /* one picture has nothing to turn through */
    style.textContent = '';
    [figs, caps].forEach(function (list) {
      list.forEach(function (el) { el.style.animation = 'none'; el.style.opacity = '1'; });
    });
    return;
  }

  const HOLD = 7;                    // seconds each picture stays on screen
  const step = 100 / n;              // percent of the full turn each one holds
  style.textContent = '@keyframes deckN{0%{opacity:0}'
    + (step * 0.06).toFixed(3) + '%{opacity:1}'
    + step.toFixed(3) + '%{opacity:1}'
    + (step * 1.063).toFixed(3) + '%{opacity:0}'
    + '100%{opacity:0}}';

  [figs, caps].forEach(function (list) {
    list.forEach(function (el, i) {
      el.style.animation = 'deckN ' + (HOLD * n) + 's linear infinite';
      el.style.animationDelay = (i === 0 ? 0 : -(n - i) * HOLD) + 's';
    });
  });
}

/* ----------------------------------------------------------------- brief */
function brief() {
  const form = document.getElementById('briefForm');
  const root = document.getElementById('brief');
  if (!form || !root) return;

  /* printed on the board, but assembled at runtime so the raw HTML
     never carries the address for scrapers to lift */
  const INBOX = atob('dmlzaGFsbmlyYWxhNThAZ21haWwuY29t');
  const DRAFT = 'vg-brief-v2';

  const status = form.querySelector('[data-status]');
  const sendBtn = form.querySelector('[data-send]');
  const honey = form.querySelector('[name="_honey"]');
  const count = form.querySelector('[data-count]');
  const dateField = form.querySelector('#bDate');
  const board = root.querySelector('.brief__board');
  const live = root.querySelector('[data-live-status]');
  const again = root.querySelector('[data-again]');
  const steps = [...form.querySelectorAll('.brief__step')];
  const rail = [...form.querySelectorAll('.brief__rail span')];
  const backBtn = form.querySelector('[data-go="back"]');
  const nextBtn = form.querySelector('[data-go="next"]');
  const stepNow = form.querySelector('[data-step-now]');
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  let step = 1;
  const okay = form.querySelector('#bOkay');
  const consent = form.querySelector('.check');
  const cta = { needs: new Set(), budget: '', when: '' };

  const done = {
    ref: root.querySelector('[data-d-ref]'),
    title: root.querySelector('[data-d-title]'),
    body: root.querySelector('[data-d-body]'),
    needs: root.querySelector('[data-d-needs]'),
    budget: root.querySelector('[data-d-budget]'),
    when: root.querySelector('[data-d-when]'),
    from: root.querySelector('[data-d-from]'),
    stamp: root.querySelector('[data-d-stamp]')
  };

  const val = k => {
    const el = form.querySelector('[data-live="' + k + '"]');
    return el ? el.value.trim() : '';
  };
  const setStatus = (text, tone) => {
    status.className = 'brief__status' + (tone ? ' is-' + tone : '');
    status.innerHTML = text;
  };
  const bad = (key, on) => {
    const f = form.querySelector('[data-field="' + key + '"]');
    if (f) f.classList.toggle('is-bad', !!on);
  };

  function paint() {
    const msg = form.querySelector('#bMsg');
    if (count) count.textContent = String(msg ? msg.value.length : 0);
  }

  function save() {
    try {
      localStorage.setItem(DRAFT, JSON.stringify({
        needs: [...cta.needs], budget: cta.budget, when: cta.when,
        title: val('title'), message: val('message'), ref: val('ref'), date: val('date'),
        name: val('name'), email: val('email'), phone: val('phone'), biz: val('biz'),
        okay: okay.checked
      }));
    } catch (e) { /* private mode: drafting still works, it just isn't remembered */ }
  }

  function restore() {
    let d;
    try { d = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch (e) { return; }
    if (!d) return;
    cta.needs = new Set(d.needs || []);
    cta.budget = d.budget || '';
    cta.when = d.when || '';
    const put = (k, v) => {
      const el = form.querySelector('[data-live="' + k + '"]');
      if (el && v) el.value = v;
    };
    put('title', d.title); put('message', d.message); put('ref', d.ref); put('date', d.date);
    put('name', d.name); put('email', d.email); put('phone', d.phone); put('biz', d.biz);
    okay.checked = !!d.okay;
    if (d.date) { dateField.hidden = false; dateField.value = d.date; }
  }

  function syncChips() {
    const press = (sel, key, value) => {
      for (const c of form.querySelectorAll(sel)) {
        const on = c.dataset[key] === value;
        c.classList.toggle('is-on', on);
        c.setAttribute('aria-pressed', String(on));
      }
    };
    for (const c of form.querySelectorAll('[data-need]')) {
      const on = cta.needs.has(c.dataset.need);
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    }
    press('[data-budget]', 'budget', cta.budget);
    press('[data-when]', 'when', cta.when);
  }

  const shortDate = iso => new Date(iso + 'T00:00')
    .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  function makeRef() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return 'VG-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate())
      + '-' + String(Math.floor(Math.random() * 9000) + 1000);
  }

  function receipt(ref) {
    const now = new Date();
    const when = cta.when === 'A fixed date' && val('date') ? shortDate(val('date')) : (cta.when || '—');
    if (done.ref) done.ref.textContent = ref;
    if (done.title) done.title.textContent = 'Thank you, ' + (val('name').split(' ')[0] || 'friend');
    if (done.body) {
      done.body.textContent = 'Your brief is in my inbox. I read every one myself — the next thing '
        + 'you hear from me is a direction and a price. If you want to add anything, reply to the email '
        + 'with reference ' + ref + '.';
    }
    if (done.needs) done.needs.textContent = [...cta.needs].join(', ') || '—';
    if (done.budget) done.budget.textContent = cta.budget || '—';
    if (done.when) done.when.textContent = when;
    if (done.from) done.from.textContent = val('email') || '—';
    if (done.stamp) {
      done.stamp.textContent = shortDate(now.toISOString().slice(0, 10)) + ', '
        + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }
  }

  function reset(announce) {
    try { localStorage.removeItem(DRAFT); } catch (e) {}
    form.reset();
    cta.needs = new Set();
    cta.budget = cta.when = '';
    dateField.hidden = true;
    form.querySelectorAll('.is-bad').forEach(f => f.classList.remove('is-bad'));
    root.classList.remove('is-sent');
    if (board) board.setAttribute('aria-hidden', 'true');
    if (again) again.hidden = true;
    if (live) live.textContent = '';
    setStatus(announce || '');
    syncChips();
    paint();
    go(1, false);
    goTop();
  }

  /* hold every step at the height of the tallest, so the board never
     changes size and Next never slides out from under the cursor */
  function lockSteps() {
    const standing = Math.max(0, steps.findIndex(s => s.classList.contains('is-on')));
    steps.forEach(s => { s.style.minHeight = ''; });   // measure from scratch
    let tallest = 0;
    steps.forEach((s, i) => {
      steps.forEach((o, j) => o.classList.toggle('is-on', j === i));
      tallest = Math.max(tallest, s.getBoundingClientRect().height);
    });
    steps.forEach((o, j) => o.classList.toggle('is-on', j === standing));
    if (tallest) steps.forEach(s => { s.style.minHeight = Math.ceil(tallest) + 'px'; });
  }

  function goTop() {
    if (board) board.scrollIntoView({ block: 'nearest' });
  }

  /* one step at a time: the board only ever shows what fits */
  function go(n, focus) {
    step = Math.min(3, Math.max(1, n));
    steps.forEach(s => s.classList.toggle('is-on', Number(s.dataset.step) === step));
    rail.forEach((r, i) => {
      r.classList.toggle('is-on', i === step - 1);
      r.classList.toggle('is-done', i < step - 1);
    });
    if (backBtn) backBtn.hidden = step === 1;
    if (nextBtn) nextBtn.hidden = step === 3;
    if (sendBtn) sendBtn.hidden = step !== 3;
    if (stepNow) stepNow.textContent = String(step);
    if (focus !== false) {
      const first = steps[step - 1].querySelector('input, textarea, button');
      if (first) first.focus({ preventScroll: true });
      goTop();
    }
  }

  function check(at) {
    at = at || step;
    let ok = true;

    if (at === 1 && cta.needs.size === 0) {
      setStatus('Pick at least one thing you need, then carry on.', 'bad');
      ok = false;
    }

    if (at === 2) {
      const long = val('message').length >= 12;
      bad('message', !long);
      if (!long) {
        setStatus('Tell me a little more about the project — a line or two is enough.', 'bad');
        ok = false;
      }
    }

    if (at === 3) {
      const emailOk = EMAIL.test(val('email'));
      bad('name', !val('name'));
      bad('email', !emailOk);
      consent.classList.remove('is-bad');
      if (!val('name')) {
        setStatus('I need a name to reply to.', 'bad');
        ok = false;
      } else if (!emailOk) {
        setStatus('That email address looks off — check it and try again.', 'bad');
        ok = false;
      } else if (!okay.checked) {
        consent.classList.add('is-bad');
        setStatus('Tick the consent line so I know I can reply.', 'bad');
        ok = false;
      }
    }

    if (ok && at === step) setStatus('');
    return ok;
  }

  function advance(d) {
    if (d > 0 && !check(step)) return;
    go(step + d, true);
  }

  async function send(event) {
    event.preventDefault();
    for (const at of [1, 2, 3]) {
      if (!check(at)) { go(at, true); return; }
    }
    if (honey && honey.value) return;                 // bot filled the trap

    sendBtn.disabled = true;
    setStatus('Sending your brief…');
    if (live) live.textContent = 'Sending your brief…';

    const ref = makeRef();
    const payload = {
      _subject: 'New brief ' + ref + ' from ' + (val('name') || 'the website')
        + (val('title') ? ' — ' + val('title') : ''),
      reference_id: ref,
      _template: 'table',
      _captcha: 'false',
      _replyto: val('email'),
      _honey: honey ? honey.value : '',
      name: val('name'),
      email: val('email'),
      phone: val('phone'),
      business: val('biz'),
      services: [...cta.needs].join(', '),
      title: val('title'),
      budget: cta.budget,
      timeline: cta.when,
      deadline: val('date'),
      reference: val('ref'),
      message: val('message'),
      page: location.href
    };

    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 20000);
    let delivered = false;
    let note = '';

    try {
      const res = await fetch('https://formsubmit.co/ajax/' + INBOX, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
        signal: stop.signal
      });
      const data = await res.json().catch(() => ({}));
      delivered = res.ok && String(data.success) === 'true';
      if (!delivered) note = data.message || '';
    } catch (e) {
      note = '';
    } finally {
      clearTimeout(timer);
    }

    sendBtn.disabled = false;

    if (delivered) {
      receipt(ref);
      root.classList.add('is-sent');
      if (again) again.hidden = false;
      if (board) board.removeAttribute('aria-hidden');
      setStatus('');
      if (live) live.textContent = 'Sent · ' + ref + '. I will reply to ' + val('email') + '.';
      try { localStorage.removeItem(DRAFT); } catch (e) {}
      if (board) board.focus({ preventScroll: true });
      goTop();
      return;
    }

    root.classList.remove('is-sent');
    if (board) board.setAttribute('aria-hidden', 'true');
    if (again) again.hidden = true;
    const why = (note && /activat/i.test(note))
      ? 'Almost there — the inbox needs activating once. '
      : 'The form could not reach the server. ';
    setStatus(why + '<a href="' + mailto() + '">Send it by email instead</a> or '
      + '<a href="#" data-copy>copy the brief</a>.', 'bad');
    if (live) live.textContent = 'Not sent. Use the email fallback in the board.';
  }

  function mailto() {
    const subject = 'New brief from ' + (val('name') || 'the website')
      + (val('title') ? ' — ' + val('title') : '');
    return 'mailto:' + INBOX + '?subject=' + encodeURIComponent(subject)
      + '&body=' + encodeURIComponent(brief_text());
  }

  function brief_text() {
    return [
      'Services: ' + ([...cta.needs].join(', ') || '—'),
      'Project: ' + (val('title') || '—'),
      'Budget: ' + (cta.budget || '—'),
      'Needed by: ' + (cta.when === 'A fixed date' && val('date') ? val('date') : (cta.when || '—')),
      'Reference: ' + (val('ref') || '—'),
      '',
      val('message') || '—',
      '',
      'From: ' + (val('name') || '—') + ' · ' + (val('email') || '—')
        + (val('phone') ? ' · ' + val('phone') : '')
        + (val('biz') ? ' · ' + val('biz') : '')
    ].join('\n');
  }

  /* ---- wiring --------------------------------------------------------- */
  for (const chip of form.querySelectorAll('[data-need]')) {
    chip.addEventListener('click', () => {
      const need = chip.dataset.need;
      if (need === 'Not sure yet') cta.needs.clear();
      else cta.needs.delete('Not sure yet');
      cta.needs.has(need) ? cta.needs.delete(need) : cta.needs.add(need);
      syncChips();
      if (cta.needs.size && status.classList.contains('is-bad')) setStatus('');
      paint();
      save();
    });
  }

  const pickOne = (attr, key, extra) => {
    for (const chip of form.querySelectorAll('[' + attr + ']')) {
      chip.addEventListener('click', () => {
        const on = cta[key] !== chip.dataset[key];
        cta[key] = on ? chip.dataset[key] : '';
        for (const c of form.querySelectorAll('[' + attr + ']')) {
          const hit = c.dataset[key] === cta[key];
          c.classList.toggle('is-on', hit);
          c.setAttribute('aria-pressed', String(hit));
        }
        if (extra) extra();
        paint();
        save();
      });
    }
  };
  pickOne('data-budget', 'budget');
  pickOne('data-when', 'when', () => { dateField.hidden = cta.when !== 'A fixed date'; });

  form.querySelectorAll('[data-live]').forEach(el => {
    const touch = () => {
      const wrap = el.closest('.field');
      if (wrap) wrap.classList.remove('is-bad');
      if (el.id === 'bOkay') consent.classList.remove('is-bad');
      if (status.classList.contains('is-bad')) setStatus('');
      paint();
      save();
    };
    el.addEventListener('input', touch);
    el.addEventListener('change', touch);
  });

  form.addEventListener('submit', send);
  form.addEventListener('keydown', e => {
    /* Enter walks the fields inside the current step, then moves on */
    if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA') return;
    if (e.target.type === 'checkbox') return;
    e.preventDefault();
    const fields = [...steps[step - 1].querySelectorAll('input:not([type=checkbox]):not(.trap), textarea')];
    const at = fields.indexOf(e.target);
    if (at > -1 && at < fields.length - 1) fields[at + 1].focus();
    else advance(1);
  });

  if (nextBtn) nextBtn.addEventListener('click', () => advance(1));
  if (backBtn) backBtn.addEventListener('click', () => advance(-1));

  root.addEventListener('click', e => {
    const copy = e.target.closest('[data-copy]');
    if (!copy) return;
    e.preventDefault();
    copyBrief(copy);
  });

  async function copyBrief(btn) {
    const text = brief_text();
    const was = btn.textContent;
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = 'Copied ✓';
    } catch (err) {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      try { document.execCommand('copy'); btn.textContent = 'Copied ✓'; } catch (e2) { btn.textContent = 'Press ⌘C'; }
      t.remove();
    }
    setTimeout(() => { btn.textContent = was; }, 2200);
  }

  const clearBtn = root.querySelector('[data-clear]');
  if (clearBtn) clearBtn.addEventListener('click', () => reset('Draft cleared.'));
  if (again) again.addEventListener('click', () => reset(''));

  restore();
  syncChips();
  paint();
  go(1, false);
  lockSteps();

  let reflow;
  addEventListener('resize', () => {
    clearTimeout(reflow);
    reflow = setTimeout(lockSteps, 160);
  }, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(lockSteps);
}

/* ------------------------------------------------------------------- year */
function year() {
  const slot = document.getElementById('yr');
  if (slot) slot.textContent = new Date().getFullYear();
}


/* --------------------------------------------------------------------------
   live() - reads the published projects out of Supabase and rebuilds the board
   strip, the filter chips and the hero wheel. If anything fails (offline, a
   permissions hiccup, a slow network) the markup already in the page is left
   exactly as it is, so the site never depends on the database being up.
   -------------------------------------------------------------------------- */
const LIVE = {
  url: 'https://hkszxptfvqqyiebdkkvm.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhrc3p4cHRmdnFxeWllYmRra3ZtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE3MjY0MDksImV4cCI6MjEwNzMwMjQwOX0.C9bA6WZFEB6SeV0hY8DINo9A9YtjaY9mQYICwfqDDXk',
};

function liveEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function liveMedia(u) {
  if (!u) return '';
  if (/^https?:/i.test(u)) return u;          // already an absolute URL
  /* Repository images are stored as "assets/foo.jpg". Those must be resolved
     from the site root: a page inside /graphics-designer-chitwan/ would
     otherwise ask for /graphics-designer-chitwan/assets/foo.jpg and 404. */
  return u.charAt(0) === '/' ? u : '/' + u;
}

function liveCredits(p) {
  return [p.client, p.year].filter(Boolean).join(' · ');
}

async function liveFetch(path) {
  const r = await fetch(LIVE.url + '/rest/v1/' + path, {
    headers: { apikey: LIVE.key, Authorization: 'Bearer ' + LIVE.key },
  });
  if (!r.ok) throw new Error('supabase ' + r.status);
  return r.json();
}

function liveCard(p) {
  const sub = liveCredits(p);
  const dims = (p.image_width && p.image_height)
    ? ' width="' + p.image_width + '" height="' + p.image_height + '"' : '';
  const img = p.image_url
    ? '<img src="' + liveEsc(liveMedia(p.image_url)) + '" alt="' + liveEsc(p.image_alt || p.title)
      + '" loading="lazy"' + dims + '>'
    : '';
  return '\n    <article class="card" data-live="1" data-cat="' + liveEsc(p.category) + '" data-title="'
    + liveEsc(p.title) + '" data-sub="' + liveEsc(sub) + '" data-desc="'
    + liveEsc(p.description || '') + '">\n      <button type="button">\n        <span class="card__shot">'
    + img + '</span>\n        <span class="card__cap"><b>' + liveEsc(p.title) + '</b><i>'
    + liveEsc(p.caption || '') + '</i></span>\n      </button>\n    </article>';
}

async function live() {
  const rail = document.getElementById('rail');
  const stage = document.getElementById('workStage');
  if (!rail) return;

  let projects, cats, content;
  try {
    [projects, cats, content] = await Promise.all([
      liveFetch('projects?select=*&is_published=eq.true&order=sort_order.asc,created_at.asc'),
      liveFetch('categories?select=*&order=sort_order.asc').catch(() => []),
      liveFetch('site_content?select=key,value&key=in.(wheel)').catch(() => []),
    ]);
  } catch (e) {
    return;   // keep the page exactly as shipped
  }
  if (!Array.isArray(projects) || !projects.length) return;

  /* A page may be scoped to one client - the club page only shows club work.
     The markup states that scope so the reloaded strip matches the built one. */
  var only = stage && stage.getAttribute('data-only-client');
  if (only) {
    projects = projects.filter(function (p) {
      return (p.client || '').indexOf(only) !== -1 || (p.sub || '').indexOf(only) !== -1;
    });
    if (!projects.length) return;
    cats = (cats || []).filter(function (c) {
      return projects.some(function (p) { return p.category === c.key; });
    });
  }

  const label = {};
  (cats || []).forEach(function (c) { label[c.key] = c.label; });

  /* the strip */
  rail.innerHTML = projects.map(liveCard).join('\n');

  /* the filter chips, driven by the categories the admin keeps */
  const chipBox = document.querySelector('#work .chips');
  if (chipBox) {
    const list = [['all', 'Everything']].concat((cats || []).map(function (c) { return [c.key, c.label]; }));
    chipBox.innerHTML = list.map(function (kv, i) {
      return '<button class="chip' + (i ? '' : ' is-on') + '" type="button" data-filter="'
        + liveEsc(kv[0]) + '">' + liveEsc(kv[1]) + '</button>';
    }).join('');
  }

  /* the board opens on the first project, so its resting state has to match */
  if (stage) {
    const f = projects[0];
    const set = function (sel, val) { const el = stage.querySelector(sel); if (el) el.textContent = val; };
    set('[data-title]', f.title);
    set('[data-cat]', label[f.category] || f.category);
    set('[data-meta]', liveCredits(f));
    set('[data-desc]', f.description || '');
    const total = stage.querySelector('[data-total]');
    if (total) total.textContent = String(projects.length + 1).padStart(2, '0');
    if (f.image_url) {
      document.querySelectorAll('.board__shot[data-shot]').forEach(function (i) {
        i.src = liveMedia(f.image_url);
        if (f.image_alt) i.alt = f.image_alt;
      });
    }
  }

  /* the hero wheel, if the admin has curated it */
  const wheelRow = (content || []).find(function (r) { return r.key === 'wheel'; });
  const shots = wheelRow && wheelRow.value && wheelRow.value.images;
  if (Array.isArray(shots)) {
    wheelPaint(shots.filter(function (s) { return s && s.image_url; }));
  }
}

dust();
cursor();
drawer();
reveal();
wheel();
brief();
year();

/* board() binds its controls once, so it runs after the strip has been
   swapped for the live data - or straight away if that never arrives */
live().then(board, board);

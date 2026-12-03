/* Admin panel for vishalgraphics.me
   Talks to Supabase through the public anon key. Every table is protected by
   row level security, so the anon key on its own can read published projects
   and nothing else. All privileged reads and writes ride on the signed-in
   administrator's session. */

const { url, anonKey, mediaBucket, inviteFunction } = window.VG_CONFIG;
const sb = window.supabase.createClient(url, anonKey);

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

let ME = null;
let WHEEL = [];            // the three turning images: { image_url, tag, alt }
let PROJECTS = [];
let CATS = [];
let CONTENT = [];

/* ---------------------------------------------------------------- toast */
let toastTimer;
function toast(msg, kind) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast is-on' + (kind ? ' toast--' + kind : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, kind === 'bad' ? 5200 : 2800);
}

/* Puts a spinner in a button while its work runs, then puts the label back.
   The first call remembers the button's own markup, so nothing is lost. */
function busy(el, on, label) {
  if (!el) return;
  if (on) {
    if (!el.dataset.rest) el.dataset.rest = el.innerHTML;
    el.disabled = true;
    el.innerHTML = '<span class="spin"></span>';
  } else {
    el.disabled = false;
    el.innerHTML = el.dataset.rest || label || 'Save';
  }
}

/* ------------------------------------------------------------- the gate */
function showGate(which) {
  $('#gate').style.display = '';
  $('#app').classList.remove('is-on');
  $('#gateAuth').hidden = which !== 'auth';
  $('#gateBoot').hidden = which !== 'boot';
  $('#gateNoAccess').hidden = which !== 'none';
  $('#gateSetPassword').hidden = which !== 'pass';
}

function showApp() {
  $('#gate').style.display = 'none';
  $('#app').classList.add('is-on');
  $('#meEmail').textContent = ME.email || '(no email)';
  $('#meRole').textContent = ME.role + (ME.is_active ? '' : ' · access revoked');
  applyCapabilities();
}

const can = {
  projects:   () => ['owner', 'admin', 'editor'].includes(ME?.role),
  content:    () => ['owner', 'admin'].includes(ME?.role),
  wheel:      () => ['owner', 'admin'].includes(ME?.role),
  categories: () => ['owner', 'admin'].includes(ME?.role),
  admins:     () => ME?.role === 'owner',
};

function applyCapabilities() {
  $$('#nav button').forEach((b) => {
    const p = b.dataset.panel;
    b.hidden = !(p === 'help' || p === 'projects' || can[p]?.());
  });
}

/* --------------------------------------------------------------- route */
function panel(name) {
  $$('#nav button').forEach((b) => b.classList.toggle('is-on', b.dataset.panel === name));
  $$('.panel').forEach((p) => p.classList.toggle('is-on', p.dataset.panel === name));
  if (name === 'projects') loadProjects();
  if (name === 'content') loadContent();
  if (name === 'wheel') loadWheel();
  if (name === 'categories') loadCategories();
  if (name === 'admins') loadAdmins();
}

$('#nav').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-panel]');
  if (b) panel(b.dataset.panel);
});

/* ---------------------------------------------------------------- auth */

$('#authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#authSubmit');
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>';
  $('#gateNote').textContent = '';
  const { error } = await sb.auth.signInWithPassword({
    email: $('#email').value.trim(),
    password: $('#password').value,
  });
  btn.disabled = false; btn.textContent = 'Sign in';
  if (error) {
    $('#gateNote').className = 'note note--bad';
    $('#gateNote').textContent = /invalid|credentials/i.test(error.message)
      ? 'That email and password do not match. Check for typos and try again.'
      : error.message;
  }
});

$('#signOut').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });
$('#noAccessOut').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

/* first ever account becomes the owner */
$('#bootForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#bootEmail').value.trim();
  const password = $('#bootPassword').value;
  $('#bootNote').className = 'note';
  $('#bootNote').textContent = 'Creating…';
  try {
    // sign in if the account is already there, otherwise create it
    let { error: siErr } = await sb.auth.signInWithPassword({ email, password });
    if (siErr) {
      const { error: suErr } = await sb.auth.signUp({ email, password });
      if (suErr) throw suErr;
      const { error: again } = await sb.auth.signInWithPassword({ email, password });
      if (again) {
        $('#bootNote').className = 'note note--warn';
        $('#bootNote').textContent = 'Account created, but the panel could not sign in automatically. Use the sign-in form with the same details.';
        return;
      }
    }
    const { data, error: e3 } = await sb.rpc('claim_owner');
    if (e3) throw e3;
    if (data === 'already_owned') {
      $('#bootNote').className = 'note note--warn';
      $('#bootNote').textContent = 'An owner already exists. Ask them to grant you access.';
      await sb.auth.signOut();
      return;
    }
    toast('Owner account ready', 'ok');
    await start();
  } catch (err) {
    $('#bootNote').className = 'note note--bad';
    $('#bootNote').textContent = err.message || 'Could not create the owner.';
  }
});

/* invited or recovering administrators choose their own password here */
$('#spForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const a = $('#spPass').value, b = $('#spPass2').value, note = $('#spNote');
  if (a !== b) { note.className = 'note note--bad'; note.textContent = 'The two passwords do not match.'; return; }
  if (a.length < 8) { note.className = 'note note--bad'; note.textContent = 'Use at least 8 characters.'; return; }
  const btn = $('#spForm').querySelector('button[type=submit]');
  btn.disabled = true;
  const { error } = await sb.auth.updateUser({ password: a });
  btn.disabled = false;
  if (error) { note.className = 'note note--bad'; note.textContent = error.message; return; }
  history.replaceState(null, '', location.pathname);
  toast('Password saved', 'ok');
  await start();
});

const asksForPassword = () => /type=(invite|recovery)/.test(location.hash + location.search);

/* ------------------------------------------------------------ session */
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    /* The roster is closed to anonymous callers, so the database answers one
       question and nothing more: has an owner been set up yet? */
    const needed = await sb.rpc('setup_needed')
      .then((r) => r.data === true, () => false);
    showGate(needed ? 'boot' : 'auth');
    return;
  }
  if (asksForPassword()) { showGate('pass'); return; }

  /* Read our own access level through a definer function. The roster table is
     deliberately closed to every REST role including authenticated, so a direct
     select fails with "permission denied" before RLS is even consulted. */
  const { data: rows, error } = await sb.rpc('whoami');
  if (error) { toast('Could not check your access: ' + error.message, 'bad'); showGate('auth'); return; }
  const row = Array.isArray(rows) ? rows[0] : rows;

  if (!row) {
    // no roster row: either nobody has claimed it yet, or access was not granted
    const needed = await sb.rpc('setup_needed').then((r) => r.data === true, () => false);
    showGate(needed ? 'boot' : 'none');
    return;
  }
  if (!row.is_active) { showGate('none'); return; }

  ME = row;
  showApp();
  panel('projects');
}

sb.auth.onAuthStateChange((evt) => {
  if (evt === 'SIGNED_OUT') showGate('auth');
  if (evt === 'SIGNED_IN' && !ME) start();
});

/* ------------------------------------------------------------ projects */
async function loadProjects() {
  const box = $('#projectsTable');
  box.innerHTML = '<p class="empty">Loading…</p>';
  const { data, error } = await sb.from('projects')
    .select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  if (error) { box.innerHTML = '<p class="empty">' + esc(error.message) + '</p>'; return; }
  PROJECTS = data || [];
  if (!PROJECTS.length) { box.innerHTML = '<p class="empty">No projects yet. Use “Add project”.</p>'; return; }

  box.innerHTML = '<table><thead><tr><th></th><th>Title</th><th>Category</th><th>Status</th><th>Order</th><th></th></tr></thead><tbody>'
    + PROJECTS.map((p) => `<tr>
        <td class="thumb">${p.image_url ? `<img src="${esc(resolveMedia(p.image_url))}" alt="">` : ''}</td>
        <td><b>${esc(p.title)}</b><br><span class="note">${esc(p.caption || '')}</span></td>
        <td><span class="tag">${esc(p.category)}</span></td>
        <td><span class="tag ${p.is_published ? 'tag--on' : 'tag--off'}">${p.is_published ? 'Published' : 'Draft'}</span></td>
        <td>${p.sort_order}</td>
        <td><button class="btn btn--sm" data-edit="${esc(p.id)}" type="button">Edit</button></td>
      </tr>`).join('')
    + '</tbody></table>';
  $$('#projectsTable [data-edit]').forEach((b) => b.addEventListener('click', () => openProject(b.dataset.edit)));
}

function resolveMedia(u) {
  if (!u) return '';
  if (/^https?:/i.test(u)) return u;
  /* from the site root, so the panel works whether it is opened as /admin
     or /admin/ - a relative path resolved differently at each */
  return u.startsWith('assets/') ? '/' + u : u;
}

function fillCategorySelect(sel) {
  sel.innerHTML = CATS.map((c) => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('');
}

$('#newProject').addEventListener('click', () => openProject(null));

async function openProject(id) {
  await ensureCats();
  fillCategorySelect($('#pCategory'));
  const p = id ? PROJECTS.find((x) => x.id === id) : null;
  $('#drawerTitle').textContent = p ? 'Edit project' : 'New project';
  $('#pId').value = p ? p.id : '';
  $('#pTitle').value = p?.title || '';
  $('#pCategory').value = p?.category || (CATS[1]?.key || CATS[0]?.key || '');
  $('#pYear').value = p?.year || '';
  $('#pClient').value = p?.client || '';
  $('#pCaption').value = p?.caption || '';
  $('#pDesc').value = p?.description || '';
  $('#pAlt').value = p?.image_alt || '';
  $('#pOrder').value = p ? p.sort_order : PROJECTS.length;
  $('#pPublished').value = String(p ? p.is_published : true);
  $('#pImage').value = '';
  $('#pImageNote').textContent = p?.image_url ? ('Current: ' + p.image_url) : 'No image yet.';
  $('#pNote').textContent = '';
  $('#pDelete').hidden = !p;
  $('#drawer').classList.add('is-on');
}

$('#drawerClose').addEventListener('click', () => $('#drawer').classList.remove('is-on'));
$('#drawer').addEventListener('click', (e) => { if (e.target.id === 'drawer') $('#drawer').classList.remove('is-on'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#drawer').classList.remove('is-on'); });

async function uploadImage(file) {
  const clean = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '');
  const path = 'projects/' + Date.now() + '-' + clean;
  const { error } = await sb.storage.from(mediaBucket).upload(path, file, { upsert: false, cacheControl: '31536000' });
  if (error) throw error;
  const { data } = sb.storage.from(mediaBucket).getPublicUrl(path);
  return data.publicUrl;
}

/* dimensions of the uploaded file, so the site reserves the right space */
function imageSize(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => { resolve({ w: img.naturalWidth, h: img.naturalHeight }); URL.revokeObjectURL(url); };
    img.onerror = () => resolve({ w: null, h: null });
    img.src = url;
  });
}

$('#projectForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#pSave');
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>';
  $('#pNote').className = 'note';
  $('#pNote').textContent = 'Saving…';
  try {
    if (!can.projects()) throw new Error('Your role cannot change projects.');
    const id = $('#pId').value;
    const row = {
      title: $('#pTitle').value.trim(),
      category: $('#pCategory').value,
      year: $('#pYear').value.trim() || null,
      client: $('#pClient').value.trim() || null,
      caption: $('#pCaption').value.trim() || null,
      description: $('#pDesc').value.trim() || null,
      image_alt: $('#pAlt').value.trim() || null,
      sort_order: parseInt($('#pOrder').value, 10) || 0,
      is_published: $('#pPublished').value === 'true',
    };
    const file = $('#pImage').files[0];
    if (file) {
      if (file.size > 8 * 1024 * 1024) throw new Error('Image is larger than 8 MB.');
      row.image_url = await uploadImage(file);
      const { w, h } = await imageSize(file);
      row.image_width = w; row.image_height = h;
    }
    if (!row.title) throw new Error('A title is required.');
    const q = id ? sb.from('projects').update(row).eq('id', id) : sb.from('projects').insert(row);
    const { error } = await q;
    if (error) throw error;
    toast(id ? 'Project updated' : 'Project added', 'ok');
    $('#drawer').classList.remove('is-on');
    loadProjects();
  } catch (err) {
    $('#pNote').className = 'note note--bad';
    $('#pNote').textContent = err.message || 'Could not save.';
  } finally {
    btn.disabled = false; btn.textContent = 'Save project';
  }
});

$('#pDelete').addEventListener('click', async () => {
  const id = $('#pId').value;
  const p = PROJECTS.find((x) => x.id === id);
  if (!id || !confirm('Delete “' + (p?.title || 'this project') + '”? This cannot be undone.')) return;
  const { error } = await sb.from('projects').delete().eq('id', id);
  if (error) { toast(error.message, 'bad'); return; }
  toast('Project deleted', 'ok');
  $('#drawer').classList.remove('is-on');
  loadProjects();
});

/* ----------------------------------------------------------- categories */
async function ensureCats() {
  if (CATS.length) return CATS;
  const { data } = await sb.from('categories').select('*').order('sort_order');
  CATS = data || [];
  return CATS;
}

async function loadCategories() {
  const box = $('#catsTable');
  box.innerHTML = '<p class="empty">Loading…</p>';
  await ensureCats();
  if (!CATS.length) { box.innerHTML = '<p class="empty">No categories yet.</p>'; return; }
  box.innerHTML = '<table><thead><tr><th>Key</th><th>Label</th><th>Order</th><th></th></tr></thead><tbody>'
    + CATS.map((c) => `<tr>
        <td><code>${esc(c.key)}</code></td>
        <td><input data-cat-label="${esc(c.key)}" value="${esc(c.label)}" style="max-width:220px;font:inherit;background:var(--shell);border:1px solid var(--hair);border-radius:8px;padding:.35rem .5rem;color:inherit"></td>
        <td><input data-cat-order="${esc(c.key)}" type="number" value="${c.sort_order}" style="max-width:90px;font:inherit;background:var(--shell);border:1px solid var(--hair);border-radius:8px;padding:.35rem .5rem;color:inherit"></td>
        <td><button class="btn btn--sm" data-cat-save="${esc(c.key)}" type="button">Save</button>
            <button class="btn btn--sm btn--danger" data-cat-del="${esc(c.key)}" type="button">Delete</button></td>
      </tr>`).join('') + '</tbody></table>'
    + '<p class="note" style="margin-top:.9rem">Deleting a category does not move its projects — reassign them first.</p>';

  $$('#catsTable [data-cat-save]').forEach((b) => b.addEventListener('click', async () => {
    const k = b.dataset.catSave;
    const label = $(`[data-cat-label="${CSS.escape(k)}"]`).value.trim();
    const order = parseInt($(`[data-cat-order="${CSS.escape(k)}"]`).value, 10) || 0;
    const { error } = await sb.from('categories').update({ label, sort_order: order }).eq('key', k);
    if (error) return toast(error.message, 'bad');
    CATS = []; await ensureCats(); toast('Category saved', 'ok'); loadCategories();
  }));
  $$('#catsTable [data-cat-del]').forEach((b) => b.addEventListener('click', async () => {
    const k = b.dataset.catDel;
    if (!confirm('Delete the category “' + k + '”?')) return;
    const { error } = await sb.from('categories').delete().eq('key', k);
    if (error) return toast(error.message, 'bad');
    CATS = []; toast('Category deleted', 'ok'); loadCategories();
  }));
}

$('#newCategory').addEventListener('click', async () => {
  const key = (prompt('Category key (lowercase, no spaces — e.g. “packaging”)') || '').trim().toLowerCase();
  if (!key) return;
  if (!/^[a-z0-9_-]+$/.test(key)) return toast('Use lowercase letters, numbers, - or _ only.', 'bad');
  const label = (prompt('Label shown on the site (e.g. “Packaging”)') || '').trim();
  if (!label) return;
  const { error } = await sb.from('categories').insert({ key, label, sort_order: CATS.length });
  if (error) return toast(error.message, 'bad');
  CATS = []; toast('Category added', 'ok'); loadCategories();
});

/* -------------------------------------------------------------- content */
async function loadContent() {
  const box = $('#contentList');
  box.innerHTML = '<p class="empty">Loading…</p>';
  const { data, error } = await sb.from('site_content').select('*').order('key');
  if (error) { box.innerHTML = '<p class="empty">' + esc(error.message) + '</p>'; return; }
  CONTENT = data || [];
  renderContent();
}

/* Friendly editors. Nothing here is JSON: every value is a labelled box, and
   lists get Move up / Move down / Remove buttons so nobody has to type syntax. */
const FRIENDLY = {
  seo: { title: 'Page title for Google', fields: { title: 'Title', description: 'Description' } },
  hero: { title: 'The big headline at the top', fields: { eyebrow: 'Small line above the headline', h1: 'Headline', lede: 'Paragraph under the headline' } },
  work: { title: 'Projects section heading', fields: { eyebrow: 'Small line above', title: 'Heading' } },
  contact_details: { title: 'Phone, email and address', fields: { phone: 'Phone', address: 'Address' } },
};

function contentHeading(key) {
  if (FRIENDLY[key]) return FRIENDLY[key].title;
  if (key === 'services') return 'Services';
  if (key === 'faq') return 'Questions & answers';
  return key;
}

function renderContent() {
  const box = $('#contentList');
  box.innerHTML = CONTENT.map(function (row) {
    const v = row.value || {};
    let inner = '';

    if (FRIENDLY[row.key]) {
      inner = Object.keys(FRIENDLY[row.key].fields).map(function (k) {
        const val = v[k] == null ? '' : String(v[k]);
        const label = '<label>' + esc(FRIENDLY[row.key].fields[k]) + '</label>';
        return '<div class="field">' + label + (val.length > 90
          ? '<textarea data-f="' + esc(row.key) + '::' + esc(k) + '">' + esc(val) + '</textarea>'
          : '<input data-f="' + esc(row.key) + '::' + esc(k) + '" value="' + esc(val) + '">') + '</div>';
      }).join('');
    } else if (row.key === 'services') {
      inner = '<p class="note">' + (v.items || []).length + ' services. Each one is a numbered line on the site.</p>'
        + (v.items || []).map(function (it, i) {
          return '<div class="item">'
            + '<div class="item__head"><span class="item__n">Service ' + esc(it.n || i + 1) + '</span>'
            + '<span class="row">'
            + '<button class="btn btn--sm btn--soft" data-up="services:' + i + '" type="button">Move up</button>'
            + '<button class="btn btn--sm btn--soft" data-down="services:' + i + '" type="button">Move down</button>'
            + '<button class="btn btn--sm btn--danger" data-rm="services:' + i + '" type="button">Remove</button>'
            + '</span></div>'
            + '<div class="grid2">'
            + '<div class="field"><label>Short name</label><input data-l="services:' + i + ':title" value="' + esc(it.title || '') + '"></div>'
            + '<div class="field"><label>Number shown</label><input data-l="services:' + i + ':n" value="' + esc(it.n || '') + '" style="max-width:110px"></div>'
            + '</div>'
            + '<div class="field"><label>Description</label><textarea data-l="services:' + i + ':desc">' + esc(it.desc || '') + '</textarea></div>'
            + '</div>';
        }).join('')
        + '<button class="btn btn--soft" data-add="services" type="button">Add a service</button>';
    } else if (row.key === 'faq') {
      inner = '<p class="note">' + (v.items || []).length + ' questions.</p>'
        + (v.items || []).map(function (it, i) {
          return '<div class="item">'
            + '<div class="item__head"><span class="item__n">Question ' + (i + 1) + '</span>'
            + '<span class="row">'
            + '<button class="btn btn--sm btn--soft" data-up="faq:' + i + '" type="button">Move up</button>'
            + '<button class="btn btn--sm btn--soft" data-down="faq:' + i + '" type="button">Move down</button>'
            + '<button class="btn btn--sm btn--danger" data-rm="faq:' + i + '" type="button">Remove</button>'
            + '</span></div>'
            + '<div class="field"><label>Question</label><input data-l="faq:' + i + ':q" value="' + esc(it.q || '') + '"></div>'
            + '<div class="field"><label>Answer</label><textarea data-l="faq:' + i + ':a">' + esc(it.a || '') + '</textarea></div>'
            + '</div>';
        }).join('')
        + '<button class="btn btn--soft" data-add="faq" type="button">Add a question</button>';
    } else {
      inner = Object.keys(v).filter(function (k) { return typeof v[k] === 'string'; })
        .map(function (k) {
          return '<div class="field"><label>' + esc(k.replace(/_/g, ' ')) + '</label>'
            + '<input data-f="' + esc(row.key) + '::' + esc(k) + '" value="' + esc(v[k]) + '"></div>';
        }).join('');
    }

    return '<div class="card" style="margin-top:1rem">'
      + '<h2>' + esc(contentHeading(row.key)) + '</h2>'
      + (row.updated_at ? '<p class="sub">Last changed ' + new Date(row.updated_at).toLocaleString() + '</p>' : '')
      + inner
      + '<div class="row" style="margin-top:.9rem"><button class="btn btn--fill" data-save="' + esc(row.key) + '" type="button">Save</button></div>'
      + '<p class="note" data-note="' + esc(row.key) + '" style="margin-top:.7rem"></p>'
      + '</div>';
  }).join('');

  wireContent();
}

/* read current values out of the boxes, so a list can be reordered safely */
function collectContent(key) {
  const row = CONTENT.filter(function (r) { return r.key === key; })[0];
  const v = JSON.parse(JSON.stringify(row.value || {}));
  if (Array.isArray(v.items)) {
    v.items.forEach(function (it, i) {
      $$('[data-l^="' + key + ':' + i + ':"]').forEach(function (el) {
        it[el.dataset.l.split(':')[2]] = el.value;
      });
    });
  } else {
    $$('[data-f^="' + CSS.escape(key) + '::"]').forEach(function (el) {
      v[el.dataset.f.split('::')[1]] = el.value;
    });
  }
  return v;
}

function wireContent() {
  $$('#contentList [data-save]').forEach(function (b) {
    b.addEventListener('click', async function () {
      const key = b.dataset.save;
      const note = $('[data-note="' + CSS.escape(key) + '"]');
      busy(b, true);
      note.className = 'note'; note.textContent = 'Saving…';
      const { error } = await sb.from('site_content').update({ value: collectContent(key) }).eq('key', key);
      busy(b, false, 'Save');
      if (error) { note.className = 'note note--bad'; note.textContent = error.message; return; }
      note.className = 'note note--ok'; note.textContent = 'Saved — the website shows this now.';
      toast('Saved', 'ok');
      loadContent();
    });
  });
  [['data-rm', 'remove'], ['data-up', 'up'], ['data-down', 'down'], ['data-add', 'add']].forEach(function (pair) {
    $$('#contentList [' + pair[0] + ']').forEach(function (b) {
      b.addEventListener('click', function () {
        mutateContent(b.dataset[pair[0].replace('data-', '')] + (pair[1] === 'add' ? ':0' : ''), pair[1]);
      });
    });
  });
}

async function mutateContent(spec, action) {
  const parts = spec.split(':');
  const key = parts[0];
  const v = collectContent(key);
  const items = v.items || [];
  const i = parseInt(parts[1], 10) || 0;
  if (action === 'remove') items.splice(i, 1);
  if (action === 'up' && i > 0) { const t = items[i - 1]; items[i - 1] = items[i]; items[i] = t; }
  if (action === 'down' && i < items.length - 1) { const t = items[i + 1]; items[i + 1] = items[i]; items[i] = t; }
  if (action === 'add') items.push(key === 'faq' ? { q: '', a: '' } : { n: String(items.length + 1), title: '', desc: '' });
  v.items = items;
  const { error } = await sb.from('site_content').update({ value: v }).eq('key', key);
  if (error) return toast(error.message, 'bad');
  loadContent();
}

/* ----------------------------------------------------------- hero wheel */
/* The pictures that turn inside the circle at the top of the homepage.
   Edited exactly like projects: a list, and a panel for each entry. There is
   no limit on how many there are, and each one is either a picture already
   used by one of the studio's projects or a fresh upload. */
async function ensureProjects() {
  if (PROJECTS.length) return;
  const { data } = await sb.from('projects')
    .select('id,title,caption,category,image_url,image_alt')
    .order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  PROJECTS = data || [];
}

/* 1st, 2nd, 3rd, 4th … */
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function fillProjectPicker(sel) {
  const usable = PROJECTS.filter((p) => p.image_url);
  sel.innerHTML = '<option value="">— choose one of your projects —</option>'
    + usable.map((p) => `<option value="${esc(p.id)}">${esc(p.title)} · ${esc(p.category)}</option>`).join('');
  sel.value = '';
}

function saveWheelImages(images) {
  return sb.from('site_content').update({ value: { images } }).eq('key', 'wheel');
}

async function loadWheel() {
  const box = $('#wheelTable');
  if (!box) return;
  box.innerHTML = '<p class="empty">Loading…</p>';
  const { data, error } = await sb.from('site_content').select('*').eq('key', 'wheel').maybeSingle();
  if (error) { box.innerHTML = '<p class="empty">' + esc(error.message) + '</p>'; return; }
  WHEEL = ((data && data.value && data.value.images) || []).filter((s) => s && s.image_url);

  if (!WHEEL.length) {
    box.innerHTML = '<p class="empty">No pictures yet. Use “Add an image”.</p>';
    return;
  }

  box.innerHTML = '<table><thead><tr><th></th><th>Shown as</th><th>Turns</th><th></th></tr></thead><tbody>'
    + WHEEL.map((s, i) => `<tr>
        <td class="thumb"><img src="${esc(resolveMedia(s.image_url))}" alt=""></td>
        <td><b>${esc(s.tag || 'No label yet')}</b>${s.alt ? '<br><span class="note">' + esc(s.alt) + '</span>' : ''}</td>
        <td>${ordinal(i + 1)}</td>
        <td style="white-space:nowrap">
          <button class="btn btn--sm btn--soft" data-wedit="${i}" type="button">Edit</button>
          <button class="btn btn--sm btn--danger" data-wdel="${i}" type="button">Remove</button>
        </td>
      </tr>`).join('') + '</tbody></table>'
    + '<p class="note" style="margin-top:.9rem">They turn in this order inside the circle, one every seven seconds. Only the first is on screen when someone arrives.</p>';

  $$('#wheelTable [data-wedit]').forEach((b) =>
    b.addEventListener('click', () => openWheel(parseInt(b.dataset.wedit, 10))));
  $$('#wheelTable [data-wdel]').forEach((b) =>
    b.addEventListener('click', async () => {
      const i = parseInt(b.dataset.wdel, 10);
      if (!confirm('Remove picture ' + (i + 1) + ' from the wheel?')) return;
      const { error } = await saveWheelImages(WHEEL.filter((_, k) => k !== i));
      if (error) return toast(error.message, 'bad');
      toast('Picture removed', 'ok');
      loadWheel();
    }));
}

let wheelUpload = null;   // a freshly uploaded file, if one was chosen
let wheelPick = null;     // the picture taken from an existing project

async function openWheel(i) {
  const isNew = !(i >= 0);
  const s = isNew ? {} : (WHEEL[i] || {});
  $('#wIndex').value = isNew ? -1 : i;
  $('#wheelDrawerTitle').textContent = isNew ? 'Add an image' : 'Picture ' + (i + 1);
  $('#wCurrent').src = s.image_url ? resolveMedia(s.image_url) : '';
  $('#wCurrent').style.display = s.image_url ? '' : 'none';
  $('#wFile').value = '';
  $('#wTag').value = s.tag || '';
  $('#wAlt').value = s.alt || '';
  $('#wNote').textContent = '';
  $('#wRemove').hidden = isNew;
  wheelUpload = null;
  wheelPick = s.image_url || null;
  await ensureProjects();
  fillProjectPicker($('#wPick'));
  $('#wheelDrawer').classList.add('is-on');
}

$('#newWheel').addEventListener('click', () => openWheel(-1));

$('#wheelDrawerClose').addEventListener('click', () => $('#wheelDrawer').classList.remove('is-on'));
$('#wheelDrawer').addEventListener('click', (e) => { if (e.target.id === 'wheelDrawer') $('#wheelDrawer').classList.remove('is-on'); });

/* taking the picture from a project the studio already has */
$('#wPick').addEventListener('change', () => {
  const p = PROJECTS.find((x) => x.id === $('#wPick').value);
  if (!p || !p.image_url) return;
  wheelPick = p.image_url;
  wheelUpload = null;
  $('#wFile').value = '';
  const cur = $('#wCurrent');
  cur.src = resolveMedia(p.image_url); cur.style.display = '';
  if (!$('#wAlt').value.trim()) $('#wAlt').value = p.image_alt || p.title || '';
  if (!$('#wTag').value.trim()) $('#wTag').value = p.caption || '';
  toast('Using “' + p.title + '” — now press Save image', 'ok');
});

$('#wFile').addEventListener('change', async () => {
  const file = $('#wFile').files[0];
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) return toast('That picture is larger than 8 MB.', 'bad');
  const clean = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-');
  const path = 'wheel/' + Date.now() + '-' + clean;
  const { error } = await sb.storage.from(mediaBucket).upload(path, file, { cacheControl: '31536000' });
  if (error) return toast('Upload failed: ' + error.message, 'bad');
  wheelUpload = sb.storage.from(mediaBucket).getPublicUrl(path).data.publicUrl;
  wheelPick = null;
  $('#wPick').value = '';
  const cur = $('#wCurrent');
  cur.src = wheelUpload; cur.style.display = '';
  toast('Picture uploaded — now press Save image', 'ok');
});

$('#wRemove').addEventListener('click', async () => {
  const i = parseInt($('#wIndex').value, 10);
  if (!(i >= 0)) return;
  if (!confirm('Remove picture ' + (i + 1) + ' from the wheel?')) return;
  const { error } = await saveWheelImages(WHEEL.filter((_, k) => k !== i));
  if (error) return toast(error.message, 'bad');
  toast('Picture removed', 'ok');
  $('#wheelDrawer').classList.remove('is-on');
  loadWheel();
});

$('#wheelForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const i = parseInt($('#wIndex').value, 10);
  const btn = $('#wSave'); busy(btn, true);
  const note = $('#wNote'); note.className = 'note'; note.textContent = 'Saving…';
  try {
    if (!can.wheel()) throw new Error('Your role cannot change the homepage wheel.');
    const entry = {
      image_url: wheelUpload || wheelPick || (i >= 0 ? (WHEEL[i] || {}).image_url : '') || '',
      tag: $('#wTag').value.trim(),
      alt: $('#wAlt').value.trim(),
    };
    if (!entry.image_url) throw new Error('Choose one of your projects or upload a picture first.');
    if (i >= 0) WHEEL[i] = entry; else WHEEL.push(entry);
    const { error } = await saveWheelImages(WHEEL.filter((s) => s && s.image_url));
    if (error) throw error;
    note.className = 'note note--ok'; note.textContent = 'Saved.';
    toast('Wheel picture saved', 'ok');
    $('#wheelDrawer').classList.remove('is-on');
    loadWheel();
  } catch (err) {
    note.className = 'note note--bad';
    note.textContent = err.message || 'Could not save.';
  } finally {
    busy(btn, false, 'Save image');
  }
});

/* --------------------------------------------------------------- admins */
async function loadAdmins() {
  const box = $('#adminsTable');
  if (!can.admins()) { box.innerHTML = '<p class="empty">Only an owner can see the roster.</p>'; return; }
  box.innerHTML = '<p class="empty">Loading…</p>';
  const { data, error } = await sb.rpc('admin_list');
  if (error) { box.innerHTML = '<p class="empty">' + esc(error.message) + '</p>'; return; }
  const rows = data || [];
  if (!rows.length) { box.innerHTML = '<p class="empty">No admins yet.</p>'; return; }
  box.innerHTML = '<table><thead><tr><th>Email</th><th>Role</th><th>Access</th><th></th></tr></thead><tbody>'
    + rows.map((a) => `<tr>
        <td><b>${esc(a.email)}</b>${a.note ? '<br><span class="note">' + esc(a.note) + '</span>' : ''}</td>
        <td><span class="tag ${a.role === 'owner' ? 'tag--owner' : ''}">${esc(a.role)}</span></td>
        <td><span class="tag ${a.is_active ? 'tag--on' : 'tag--off'}">${a.is_active ? 'Active' : 'Revoked'}</span></td>
        <td class="row">
          <select data-role-for="${esc(a.user_id)}" style="font:inherit;background:var(--shell);border:1px solid var(--hair);border-radius:8px;padding:.3rem .4rem;color:inherit">
            ${['editor', 'admin', 'owner'].map((r) => `<option value="${r}"${r === a.role ? ' selected' : ''}>${r}</option>`).join('')}
          </select>
          <button class="btn btn--sm" data-role-save="${esc(a.user_id)}" type="button">Set</button>
          <button class="btn btn--sm" data-active="${esc(a.user_id)}" data-next="${a.is_active ? 'false' : 'true'}" type="button">${a.is_active ? 'Revoke' : 'Restore'}</button>
          <button class="btn btn--sm btn--danger" data-remove="${esc(a.user_id)}" type="button">Remove</button>
        </td>
      </tr>`).join('') + '</tbody></table>';

  $$('#adminsTable [data-role-save]').forEach((b) => b.addEventListener('click', async () => {
    const target = b.dataset.roleSave;
    const role = $(`[data-role-for="${CSS.escape(target)}"]`).value;
    const { error } = await sb.rpc('admin_set_role', { target, new_role: role });
    if (error) return toast(error.message, 'bad');
    toast('Role updated', 'ok'); loadAdmins();
  }));
  $$('#adminsTable [data-active]').forEach((b) => b.addEventListener('click', async () => {
    const target = b.dataset.active;
    const active = b.dataset.next === 'true';
    const { error } = await sb.rpc('admin_set_active', { target, active });
    if (error) return toast(error.message, 'bad');
    toast(active ? 'Access restored' : 'Access revoked', 'ok'); loadAdmins();
  }));
  $$('#adminsTable [data-remove]').forEach((b) => b.addEventListener('click', async () => {
    const target = b.dataset.remove;
    if (!confirm('Remove this admin? Their login still exists but they lose all panel access.')) return;
    const { error } = await sb.rpc('admin_remove', { target });
    if (error) return toast(error.message, 'bad');
    toast('Admin removed', 'ok'); loadAdmins();
  }));
}

$('#inviteBtn').addEventListener('click', async () => {
  const email = $('#inviteEmail').value.trim();
  const role = $('#inviteRole').value;
  const btn = $('#inviteBtn'), note = $('#inviteNote');
  if (!email) { note.className = 'note note--bad'; note.textContent = 'Enter their email address.'; return; }
  busy(btn, true);
  note.className = 'note'; note.textContent = 'Sending…';
  const { data, error } = await sb.functions.invoke(inviteFunction, {
    body: { email, role, redirectTo: location.origin + '/admin/' },
  });
  busy(btn, false, 'Send invitation');
  if (error) { note.className = 'note note--bad'; note.textContent = error.message; return; }
  if (data && data.error) { note.className = 'note note--bad'; note.textContent = data.error; return; }
  note.className = 'note note--ok';
  note.textContent = (data && data.already_member)
    ? email + ' already has an account. They sign in with their existing password.'
    : 'Invitation sent to ' + email + '. They set their own password from the email.';
  $('#inviteEmail').value = '';
  loadAdmins();
});

/* ----------------------------------------------------------------- boot */
start();

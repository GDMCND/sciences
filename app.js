// =========================================================
// CONFIGURATION SUPABASE — À COMPLÉTER AVEC VOS CLÉS
// =========================================================
const SUPABASE_URL = "https://qwdlqwibkqbqcbufqjsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF3ZGxxd2lia3FicWNidWZxanNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNTEzMTEsImV4cCI6MjExMjkyNzMxMX0.JYiliwd2yr2wGVu7oHWCDvy5URGVCszxXVL39w2_6PU";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// État global
let currentUser = null;
let userProfile = null;
let authMode = 'login';
let currentAnnee = '1';
let allExpanded = false;

let chapitresData = [];
let activitesData = [];
let mesResultats = {};
let allSuiviData = [];
let activeLabActiviteId = null;

const RUBRIQUES = [
  "Vidéos théoriques",
  "Applications",
  "Dépassement",
  "Synthèses",
  "Laboratoires"
];

const DOMAIN_COLORS = {
  "BIOLOGIE": "#528985",
  "PHYSIQUE": "#3B82F6",
  "CHIMIE": "#D97706"
};

// =========================================================
// INITIALISATION & AUTHENTIFICATION
// =========================================================
window.addEventListener('DOMContentLoaded', async () => {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) {
    await initAuthenticatedUser(session.user);
  }

  // Écoute des résultats envoyés par les animations HTML (postMessage)
  window.addEventListener('message', async (event) => {
    if (event.data && event.data.type === 'LAB_RESULT' && activeLabActiviteId && currentUser) {
      await saveStudentProgress(
        activeLabActiviteId,
        event.data.score ?? 100,
        event.data.completed ?? true,
        event.data.details || ''
      );
    }
  });
});

function switchAuthTab(mode) {
  authMode = mode;
  document.getElementById('tab-login').classList.toggle('active', mode === 'login');
  document.getElementById('tab-register').classList.toggle('active', mode === 'register');
  document.getElementById('register-fields').style.display = mode === 'register' ? 'block' : 'none';
  document.getElementById('auth-submit-btn').innerText = mode === 'login' ? 'Se connecter' : 'Créer mon compte scolaire';
  document.getElementById('auth-error-msg').style.display = 'none';
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('auth-email').value.trim().toLowerCase();
  const password = document.getElementById('auth-password').value;
  const errEl = document.getElementById('auth-error-msg');
  errEl.style.display = 'none';

  if (authMode === 'register') {
    const fullName = document.getElementById('auth-fullname').value.trim();
    const classe = document.getElementById('auth-classe').value;
    if (!fullName) {
      errEl.innerText = "Veuillez indiquer votre prénom et votre nom.";
      errEl.style.display = 'block';
      return;
    }

    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) {
      errEl.innerText = error.message;
      errEl.style.display = 'block';
      return;
    }

    if (data.user) {
      await supabaseClient.from('profiles').upsert({
        id: data.user.id,
        email: email,
        full_name: fullName,
        classe: classe,
        role: 'eleve'
      });
      await initAuthenticatedUser(data.user);
    }
  } else {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      errEl.innerText = "Identifiants incorrects ou compte non encore créé.";
      errEl.style.display = 'block';
      return;
    }
    await initAuthenticatedUser(data.user);
  }
}

async function initAuthenticatedUser(user) {
  currentUser = user;
  let { data: profile } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (!profile) {
    const newProf = {
      id: user.id,
      email: user.email,
      full_name: user.email.split('@')[0],
      classe: '1A',
      role: 'eleve'
    };
    await supabaseClient.from('profiles').insert(newProf);
    profile = newProf;
  }

  userProfile = profile;
  const isProf = userProfile.role === 'prof';

  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'block';
  document.getElementById('user-badge').style.display = 'inline-flex';
  document.getElementById('user-display-name').innerText = `${userProfile.full_name} (${userProfile.classe || ''})`;
  document.getElementById('user-role-tag').innerText = isProf ? 'Professeur' : 'Élève';

  document.querySelectorAll('.prof-only').forEach(el => {
    el.style.display = isProf ? 'inline-flex' : 'none';
  });

  await loadAllData();
}

async function logoutUser() {
  await supabaseClient.auth.signOut();
  location.reload();
}

// =========================================================
// CHARGEMENT DES DONNÉES
// =========================================================
async function loadAllData() {
  const [chapRes, actRes, resRes] = await Promise.all([
    supabaseClient.from('chapitres').select('*').order('ordre', { ascending: true }),
    supabaseClient.from('activites').select('*').order('ordre', { ascending: true }),
    supabaseClient.from('resultats').select('*').eq('eleve_id', currentUser.id)
  ]);

  chapitresData = chapRes.data || [];
  activitesData = actRes.data || [];

  mesResultats = {};
  (resRes.data || []).forEach(r => {
    mesResultats[r.activite_id] = r;
  });

  renderChapitres();
}

// =========================================================
// NAVIGATION & RENDU DES CHAPITRES
// =========================================================
function nav(viewId) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.getElementById(viewId).classList.add('active');
}

function switchYear(annee) {
  currentAnnee = annee;
  document.querySelectorAll('.nav-year-tab').forEach(t => t.classList.remove('active'));
  document.getElementById(`tab-year-${annee}`).classList.add('active');
  nav('view-activites');
  renderChapitres();
}

function toggleAllAccordions() {
  allExpanded = !allExpanded;
  document.getElementById('btn-toggle-all').innerText = allExpanded ? 'Tout replier' : 'Tout déplier';
  renderChapitres();
}

function renderChapitres() {
  const container = document.getElementById('main-content-container');
  const query = document.getElementById('search-input').value.trim().toLowerCase();
  const isProf = userProfile && userProfile.role === 'prof';

  const chapitresAnnee = chapitresData.filter(c => c.annee === currentAnnee);
  document.getElementById('sub-header-info').innerText = `${chapitresAnnee.length} chapitre(s) en ${currentAnnee}ère/ème année`;

  if (chapitresAnnee.length === 0) {
    container.innerHTML = `<p style="text-align:center; color:var(--text-muted); padding:30px;">Aucun chapitre disponible pour cette année pour le moment.</p>`;
    return;
  }

  container.innerHTML = chapitresAnnee.map(chap => {
    const actsChap = activitesData.filter(a => a.chapitre_id === chap.id);
    const filteredActs = query
      ? actsChap.filter(a => a.titre.toLowerCase().includes(query) || (a.description || '').toLowerCase().includes(query) || chap.titre.toLowerCase().includes(query))
      : actsChap;

    if (query && filteredActs.length === 0 && !chap.titre.toLowerCase().includes(query)) return '';

    const rubriquesHtml = RUBRIQUES.map(rub => {
      const items = filteredActs.filter(a => a.rubrique === rub);
      if (items.length === 0 && !isProf) return '';

      const cardsHtml = items.map(act => {
        const res = mesResultats[act.id];
        let statusHtml = '';
        if (res) {
          statusHtml = res.completed
            ? `<span class="status-pill status-done">✓ Terminé — Score : ${res.score}%</span>`
            : `<span class="status-pill status-progress">En cours (${res.score}%)</span>`;
        }

        const openBtn = act.type_ressource === 'lab_html'
          ? `<button class="btn-round btn-add btn-sm" onclick="openLabModal('${act.id}', '${escapeAttr(act.titre)}', '${escapeAttr(act.url_ressource)}')">▶ Lancer le laboratoire</button>`
          : `<a href="${act.url_ressource}" target="_blank" onclick="recordLinkVisit('${act.id}')" class="btn-round btn-secondary btn-sm">Ouvrir la ressource ↗</a>`;

        const profBtns = isProf ? `
          <button class="btn-action-icon" title="Modifier" onclick="openFormActivite('${chap.id}', '${act.id}')">✏️</button>
          <button class="btn-action-icon" title="Supprimer" onclick="deleteActivite('${act.id}')">🗑️</button>
        ` : '';

        return `
          <div class="act-card">
            <div style="flex:1; min-width:220px;">
              <h4>${act.titre}</h4>
              ${act.description ? `<p class="act-desc-text">${act.description}</p>` : ''}
              ${statusHtml}
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              ${openBtn}
              ${profBtns}
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="category-group ${allExpanded || query ? 'open' : ''}">
          <div class="category-group-header" onclick="this.parentElement.classList.toggle('open')">
            <span style="font-weight:600; color:#334155;">${rub}</span>
            <span class="badge-count">${items.length}</span>
          </div>
          <div class="category-group-body">
            ${cardsHtml || '<p style="font-size:0.85em; color:var(--text-muted); margin:0;">Aucune ressource dans cette rubrique.</p>'}
          </div>
        </div>
      `;
    }).join('');

    const profChapActions = isProf ? `
      <div style="display:flex; gap:6px;" onclick="event.stopPropagation()">
        <button class="btn-round btn-add btn-sm" onclick="openFormActivite('${chap.id}')">+ Ressource</button>
        <button class="btn-action-icon" title="Modifier le chapitre" onclick="openFormMatiere('${chap.id}')">✏️</button>
        <button class="btn-action-icon" title="Supprimer le chapitre" onclick="deleteChapitre('${chap.id}')">🗑️</button>
      </div>
    ` : '';

    return `
      <div class="matiere-block ${allExpanded || query ? '' : 'collapsed'}">
        <div class="matiere-header" onclick="this.parentElement.classList.toggle('collapsed')">
          <div class="matiere-title-container">
            <span class="matiere-chevron">▼</span>
            <span class="category-badge" style="background:${chap.couleur}22; color:${chap.couleur};">${chap.domaine}</span>
            <h2>${chap.titre}</h2>
          </div>
          ${profChapActions}
        </div>
        <div class="categories-list">
          ${chap.description ? `<p style="font-size:0.9em; color:var(--text-muted); margin-top:4px;">${chap.description}</p>` : ''}
          ${rubriquesHtml}
        </div>
      </div>
    `;
  }).join('');
}

// =========================================================
// LECTEUR DE LABORATOIRES & ENREGISTREMENT DES RÉSULTATS
// =========================================================
function openLabModal(activiteId, titre, url) {
  activeLabActiviteId = activiteId;
  document.getElementById('lab-modal-title').innerText = titre;
  document.getElementById('lab-modal-frame').src = url;
  document.getElementById('lab-modal').style.display = 'flex';
  recordLinkVisit(activiteId, false);
}

function closeLabModal() {
  document.getElementById('lab-modal-frame').src = 'about:blank';
  document.getElementById('lab-modal').style.display = 'none';
  activeLabActiviteId = null;
  renderChapitres();
}

async function markCurrentLabDone() {
  if (!activeLabActiviteId) return;
  await saveStudentProgress(activeLabActiviteId, 100, true, 'Validé manuellement par l’élève');
  document.getElementById('lab-save-indicator').innerText = '✓ Activité enregistrée comme terminée !';
}

async function recordLinkVisit(activiteId, markDone = true) {
  if (!currentUser || userProfile.role === 'prof') return;
  const existing = mesResultats[activiteId];
  if (existing && existing.completed) return;
  await saveStudentProgress(activiteId, markDone ? 100 : 0, markDone, 'Ressource consultée');
}

async function saveStudentProgress(activiteId, score, completed, details) {
  if (!currentUser) return;
  const existing = mesResultats[activiteId];
  const tentatives = existing ? (existing.tentatives + 1) : 1;
  const bestScore = existing ? Math.max(existing.score, score) : score;
  const isCompleted = existing ? (existing.completed || completed) : completed;

  const payload = {
    eleve_id: currentUser.id,
    activite_id: activiteId,
    score: bestScore,
    completed: isCompleted,
    tentatives: tentatives,
    details: details,
    updated_at: new Date().toISOString()
  };

  const { data } = await supabaseClient
    .from('resultats')
    .upsert(payload, { onConflict: 'eleve_id,activite_id' })
    .select()
    .single();

  if (data) {
    mesResultats[activiteId] = data;
    const ind = document.getElementById('lab-save-indicator');
    if (ind) ind.innerText = `✓ Score enregistré (${bestScore}%)`;
  }
}

// =========================================================
// GESTION PROF : CHAPITRES & ACTIVITÉS
// =========================================================
function updateDomainColor() {
  const domain = document.getElementById('mat-domain').value;
  document.getElementById('mat-color').value = DOMAIN_COLORS[domain] || '#528985';
}

function openFormMatiere(chapitreId = null) {
  document.getElementById('edit-chapitre-id').value = chapitreId || '';
  if (chapitreId) {
    const chap = chapitresData.find(c => c.id === chapitreId);
    document.getElementById('form-mat-title').innerText = 'Modifier le chapitre';
    document.getElementById('mat-domain').value = chap.domaine;
    document.getElementById('mat-title').value = chap.titre;
    document.getElementById('mat-color').value = chap.couleur;
    document.getElementById('mat-desc').value = chap.description || '';
  } else {
    document.getElementById('form-mat-title').innerText = 'Nouveau chapitre';
    document.getElementById('mat-domain').value = 'BIOLOGIE';
    document.getElementById('mat-title').value = '';
    document.getElementById('mat-color').value = '#528985';
    document.getElementById('mat-desc').value = '';
  }
  nav('view-form-matiere');
}

async function saveChapitre(e) {
  e.preventDefault();
  const id = document.getElementById('edit-chapitre-id').value;
  const payload = {
    annee: currentAnnee,
    domaine: document.getElementById('mat-domain').value,
    titre: document.getElementById('mat-title').value.trim(),
    couleur: document.getElementById('mat-color').value,
    description: document.getElementById('mat-desc').value.trim()
  };

  if (id) {
    await supabaseClient.from('chapitres').update(payload).eq('id', id);
  } else {
    await supabaseClient.from('chapitres').insert(payload);
  }
  await loadAllData();
  nav('view-activites');
}

async function deleteChapitre(id) {
  if (!confirm('Supprimer ce chapitre et toutes ses ressources ?')) return;
  await supabaseClient.from('chapitres').delete().eq('id', id);
  await loadAllData();
}

function updateUrlPlaceholder() {
  const type = document.getElementById('act-type').value;
  const label = document.getElementById('act-url-label');
  const input = document.getElementById('act-url');
  if (type === 'lab_html') {
    label.innerText = 'Chemin du fichier HTML sur GitHub (ex: labs/masse-volumique.html)';
    input.placeholder = 'labs/masse-volumique.html';
  } else if (type === 'video') {
    label.innerText = 'Lien de la vidéo YouTube';
    input.placeholder = 'https://www.youtube.com/watch?v=...';
  } else {
    label.innerText = 'Lien Web / Google Drive / PDF';
    input.placeholder = 'https://...';
  }
}

function openFormActivite(chapitreId, activiteId = null) {
  document.getElementById('act-chapitre-id').value = chapitreId;
  document.getElementById('edit-act-id').value = activiteId || '';

  if (activiteId) {
    const act = activitesData.find(a => a.id === activiteId);
    document.getElementById('form-act-title').innerText = 'Modifier la ressource';
    document.getElementById('act-title').value = act.titre;
    document.getElementById('act-rubrique').value = act.rubrique;
    document.getElementById('act-type').value = act.type_ressource;
    document.getElementById('act-url').value = act.url_ressource;
    document.getElementById('act-desc').value = act.description || '';
  } else {
    document.getElementById('form-act-title').innerText = 'Ajouter une ressource';
    document.getElementById('act-title').value = '';
    document.getElementById('act-rubrique').value = 'Laboratoires';
    document.getElementById('act-type').value = 'lab_html';
    document.getElementById('act-url').value = '';
    document.getElementById('act-desc').value = '';
  }
  updateUrlPlaceholder();
  nav('view-form-activite');
}

async function saveActivite(e) {
  e.preventDefault();
  const id = document.getElementById('edit-act-id').value;
  const payload = {
    chapitre_id: document.getElementById('act-chapitre-id').value,
    titre: document.getElementById('act-title').value.trim(),
    rubrique: document.getElementById('act-rubrique').value,
    type_ressource: document.getElementById('act-type').value,
    url_ressource: document.getElementById('act-url').value.trim(),
    description: document.getElementById('act-desc').value.trim()
  };

  if (id) {
    await supabaseClient.from('activites').update(payload).eq('id', id);
  } else {
    await supabaseClient.from('activites').insert(payload);
  }
  await loadAllData();
  nav('view-activites');
}

async function deleteActivite(id) {
  if (!confirm('Supprimer cette ressource ?')) return;
  await supabaseClient.from('activites').delete().eq('id', id);
  await loadAllData();
}

// =========================================================
// TABLEAU DE SUIVI DES ÉLÈVES (PROF)
// =========================================================
async function openSuiviView() {
  document.querySelectorAll('.nav-year-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-suivi').classList.add('active');
  nav('view-suivi');

  const { data } = await supabaseClient
    .from('resultats')
    .select(`
      score, completed, tentatives, updated_at,
      profiles ( full_name, email, classe ),
      activites ( titre )
    `)
    .order('updated_at', { ascending: false });

  allSuiviData = data || [];
  renderSuiviTable();
}

function renderSuiviTable() {
  const classeFilter = document.getElementById('filter-classe').value;
  const tbody = document.getElementById('suivi-table-body');

  const filtered = classeFilter === 'ALL'
    ? allSuiviData
    : allSuiviData.filter(r => r.profiles && r.profiles.classe === classeFilter);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:24px;">Aucun résultat enregistré pour cette sélection.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(r => {
    const p = r.profiles || {};
    const a = r.activites || {};
    const dateStr = new Date(r.updated_at).toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `
      <tr>
        <td><strong>${p.full_name || 'Inconnu'}</strong></td>
        <td>${p.classe || '-'}</td>
        <td>${p.email || '-'}</td>
        <td>${a.titre || '-'}</td>
        <td>${r.completed ? '<span class="status-pill status-done">Terminé</span>' : '<span class="status-pill status-progress">En cours</span>'}</td>
        <td><strong>${r.score}%</strong></td>
        <td>${r.tentatives}</td>
        <td>${dateStr}</td>
      </tr>
    `;
  }).join('');
}

function exportSuiviCSV() {
  const rows = [["Eleve", "Classe", "Email", "Activite", "Statut", "Score", "Tentatives", "Date"]];
  allSuiviData.forEach(r => {
    const p = r.profiles || {};
    const a = r.activites || {};
    rows.push([
      `"${p.full_name || ''}"`,
      `"${p.classe || ''}"`,
      `"${p.email || ''}"`,
      `"${a.titre || ''}"`,
      r.completed ? "Termine" : "En cours",
      r.score,
      r.tentatives,
      `"${new Date(r.updated_at).toLocaleString('fr-BE')}"`
    ]);
  });

  const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + rows.map(e => e.join(";")).join("\n");
  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csvContent));
  link.setAttribute("download", `suivi_sciences_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function escapeAttr(str) {
  return String(str || '').replace(/'/g, "\\'");
}

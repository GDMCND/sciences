const SUPABASE_URL = "https://qwdlqwibkqbqcbufqjsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF3ZGxxd2lia3FicWNidWZxanNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNTEzMTEsImV4cCI6MjExMjkyNzMxMX0.JYiliwd2yr2wGVu7oHWCDvy5URGVCszxXVL39w2_6PU";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let userProfile = null;
let authMode = 'login';
let currentAnnee = '1';
let allExpanded = false;
let chapitresData = [];
let activitesData = [];
let progressionData = [];
let suiviRowsData = [];
let currentLabActiviteId = null;

// --- AUTHENTIFICATION ---
function switchAuthTab(mode) {
  authMode = mode;
  document.getElementById('tab-login').classList.toggle('active', mode === 'login');
  document.getElementById('tab-register').classList.toggle('active', mode === 'register');
  document.getElementById('register-fields').style.display = mode === 'register' ? 'block' : 'none';
  document.getElementById('auth-submit-btn').textContent = mode === 'login' ? 'Se connecter' : 'Créer mon compte scolaire';
  const errEl = document.getElementById('auth-error-msg');
  errEl.style.display = 'none';
  errEl.textContent = '';
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errEl = document.getElementById('auth-error-msg');
  errEl.style.display = 'none';

  if (authMode === 'register') {
    const fullName = document.getElementById('auth-fullname').value.trim();
    const classe = document.getElementById('auth-classe').value;
    if (!fullName) {
      errEl.textContent = "Veuillez indiquer votre prénom et votre nom.";
      errEl.style.display = 'block';
      return;
    }
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, classe } }
    });
    if (error) {
      errEl.textContent = error.message;
      errEl.style.display = 'block';
      return;
    }
    if (data.user) {
      await supabaseClient.from('profiles').upsert({
        id: data.user.id,
        email,
        full_name: fullName,
        classe,
        role: 'eleve'
      });
      location.reload();
    }
  } else {
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      errEl.textContent = "Identifiants incorrects ou compte non confirmé.";
      errEl.style.display = 'block';
      return;
    }
    location.reload();
  }
}

async function logoutUser() {
  await supabaseClient.auth.signOut();
  location.reload();
}

// --- INITIALISATION ---
async function initApp() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) {
    document.getElementById('auth-screen').style.display = 'block';
    document.getElementById('app-screen').style.display = 'none';
    return;
  }

  currentUser = session.user;
  const { data: profile } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('id', currentUser.id)
    .single();

  userProfile = profile || { full_name: currentUser.email, classe: '', role: 'eleve' };
  const isProf = userProfile.role === 'prof';

  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'block';

  const badge = document.getElementById('user-badge');
  badge.style.display = 'flex';
  document.getElementById('user-display-name').textContent = `${userProfile.full_name} (${userProfile.classe || ''})`;
  const roleTag = document.getElementById('user-role-tag');
  roleTag.textContent = isProf ? 'PROFESSEUR' : 'ÉLÈVE';
  roleTag.className = `role-tag ${isProf ? 'prof' : 'eleve'}`;

  document.querySelectorAll('.prof-only').forEach(el => {
    el.style.display = isProf ? 'inline-flex' : 'none';
  });

  await loadAllData();
}

async function loadAllData() {
  const [chapRes, actRes, progRes] = await Promise.all([
    supabaseClient.from('chapitres').select('*').order('created_at', { ascending: true }),
    supabaseClient.from('activites').select('*').order('created_at', { ascending: true }),
    supabaseClient.from('progression').select('*').eq('user_id', currentUser.id)
  ]);

  chapitresData = chapRes.data || [];
  activitesData = actRes.data || [];
  progressionData = progRes.data || [];
  renderChapitres();
}

// --- NAVIGATION ---
function nav(viewId) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.getElementById(viewId).classList.add('active');
}

function switchYear(annee) {
  currentAnnee = annee;
  document.querySelectorAll('.nav-year-tab').forEach(t => t.classList.remove('active'));
  const tab = document.getElementById(`tab-year-${annee}`);
  if (tab) tab.classList.add('active');
  nav('view-activites');
  renderChapitres();
}

function toggleAllAccordions() {
  allExpanded = !allExpanded;
  document.getElementById('btn-toggle-all').textContent = allExpanded ? 'Tout replier' : 'Tout déplier';
  document.querySelectorAll('.accordion-body').forEach(b => {
    b.style.display = allExpanded ? 'block' : 'none';
  });
}

// --- AFFICHAGE CHAPITRES & ACTIVITÉS ---
function renderChapitres() {
  const container = document.getElementById('main-content-container');
  const query = (document.getElementById('search-input')?.value || '').toLowerCase().trim();
  const isProf = userProfile?.role === 'prof';

  const yearChapitres = chapitresData.filter(c => String(c.annee) === String(currentAnnee));
  document.getElementById('sub-header-info').textContent = `${yearChapitres.length} chapitre(s) en ${currentAnnee}ère/ème année`;

  if (yearChapitres.length === 0) {
    container.innerHTML = `<p style="text-align:center; color:#64748B; padding:30px;">Aucun chapitre disponible pour cette année.</p>`;
    return;
  }

  const rubriquesOrdre = ['Vidéos théoriques', 'Applications', 'Dépassement', 'Synthèses', 'Laboratoires'];

  container.innerHTML = yearChapitres.map(chap => {
    let acts = activitesData.filter(a => a.chapitre_id === chap.id);
    if (query) {
      const chapMatch = chap.titre.toLowerCase().includes(query) || (chap.domaine || '').toLowerCase().includes(query);
      if (!chapMatch) {
        acts = acts.filter(a => a.titre.toLowerCase().includes(query) || (a.description || '').toLowerCase().includes(query));
        if (acts.length === 0) return '';
      }
    }

    const rubriquesHtml = rubriquesOrdre.map(rub => {
      const rubActs = acts.filter(a => a.rubrique === rub);
      if (rubActs.length === 0) return '';
      const itemsHtml = rubActs.map(act => {
        const prog = progressionData.find(p => p.activite_id === act.id);
        const doneBadge = prog?.statut === 'termine'
          ? `<span style="background:#DCFCE7; color:#166534; padding:2px 8px; border-radius:12px; font-size:0.8em; font-weight:600;">✓ Terminé${prog.score != null ? ` (${prog.score}%)` : ''}</span>`
          : '';
        const profBtns = isProf
          ? `<button class="btn-round btn-back btn-sm" onclick="editActivite('${act.id}')">✎</button>
             <button class="btn-round btn-danger btn-sm" onclick="deleteActivite('${act.id}')">🗑</button>`
          : '';
        return `
          <div class="activity-item" style="display:flex; justify-content:space-between; align-items:center; padding:10px 14px; border:1px solid #E2E8F0; border-radius:10px; margin-bottom:8px; background:#fff;">
            <div>
              <strong>${act.titre}</strong> ${doneBadge}
              ${act.description ? `<div style="font-size:0.88em; color:#64748B;">${act.description}</div>` : ''}
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <button class="btn-round btn-add btn-sm" onclick="openActivite('${act.id}')">Ouvrir</button>
              ${profBtns}
            </div>
          </div>`;
      }).join('');

      return `<h4 style="margin:14px 0 8px; color:#334155;">${rub}</h4>${itemsHtml}`;
    }).join('');

    const profChapBtns = isProf
      ? `<button class="btn-round btn-add btn-sm" onclick="openFormActivite('${chap.id}')">+ Ressource</button>
         <button class="btn-round btn-back btn-sm" onclick="editChapitre('${chap.id}')">✎</button>
         <button class="btn-round btn-danger btn-sm" onclick="deleteChapitre('${chap.id}')">🗑</button>`
      : '';

    return `
      <div class="chapitre-card" style="background:#fff; border-radius:14px; box-shadow:0 2px 8px rgba(0,0,0,0.05); margin-bottom:16px; overflow:hidden; border:1px solid #E2E8F0;">
        <div style="display:flex; justify-content:space-between; align-items:center; padding:14px 18px; cursor:pointer; background:#F8FAFC;" onclick="toggleAccordion('${chap.id}')">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="background:${chap.couleur || '#528985'}; color:#fff; padding:4px 10px; border-radius:8px; font-size:0.78em; font-weight:700;">${chap.domaine || 'SCIENCES'}</span>
            <div>
              <strong style="font-size:1.05em;">${chap.titre}</strong>
              ${chap.description ? `<div style="font-size:0.85em; color:#64748B;">${chap.description}</div>` : ''}
            </div>
          </div>
          <div style="display:flex; gap:6px;" onclick="event.stopPropagation()">
            ${profChapBtns}
          </div>
        </div>
        <div id="acc-${chap.id}" class="accordion-body" style="display:${allExpanded || query ? 'block' : 'none'}; padding:16px 18px; border-top:1px solid #E2E8F0;">
          ${rubriquesHtml || '<p style="color:#94A3B8; margin:0;">Aucune ressource dans ce chapitre.</p>'}
        </div>
      </div>`;
  }).join('');
}

function toggleAccordion(chapId) {
  const el = document.getElementById(`acc-${chapId}`);
  if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

// --- OUVERTURE RESSOURCES & LABOS ---
async function openActivite(actId) {
  const act = activitesData.find(a => a.id === actId);
  if (!act) return;

  await recordProgression(actId, 'en_cours', null);

  if (act.type === 'lab_html') {
    currentLabActiviteId = act.id;
    document.getElementById('lab-modal-title').textContent = act.titre;
    document.getElementById('lab-modal-frame').src = act.url;
    document.getElementById('lab-modal').style.display = 'flex';
  } else {
    window.open(act.url, '_blank');
  }
}

function closeLabModal() {
  document.getElementById('lab-modal').style.display = 'none';
  document.getElementById('lab-modal-frame').src = '';
  currentLabActiviteId = null;
}

async function markCurrentLabDone() {
  if (!currentLabActiviteId) return;
  await recordProgression(currentLabActiviteId, 'termine', 100);
  closeLabModal();
  await loadAllData();
}

async function recordProgression(activiteId, statut, score) {
  const existing = progressionData.find(p => p.activite_id === activiteId);
  const essais = (existing?.essais || 0) + 1;
  const payload = {
    user_id: currentUser.id,
    activite_id: activiteId,
    statut: existing?.statut === 'termine' ? 'termine' : statut,
    score: score !== null ? score : (existing?.score ?? null),
    essais,
    updated_at: new Date().toISOString()
  };

  if (existing) {
    await supabaseClient.from('progression').update(payload).eq('id', existing.id);
  } else {
    await supabaseClient.from('progression').insert(payload);
  }
}

// --- GESTION CHAPITRES (PROF) ---
function updateDomainColor() {
  const domain = document.getElementById('mat-domain').value;
  const colors = { BIOLOGIE: '#528985', PHYSIQUE: '#3B82F6', CHIMIE: '#8B5CF6' };
  document.getElementById('mat-color').value = colors[domain] || '#528985';
}

function openFormMatiere() {
  document.getElementById('edit-chapitre-id').value = '';
  document.getElementById('form-mat-title').textContent = 'Nouveau Chapitre';
  document.getElementById('mat-title').value = '';
  document.getElementById('mat-desc').value = '';
  updateDomainColor();
  nav('view-form-matiere');
}

function editChapitre(id) {
  const chap = chapitresData.find(c => c.id === id);
  if (!chap) return;
  document.getElementById('edit-chapitre-id').value = chap.id;
  document.getElementById('form-mat-title').textContent = 'Modifier le Chapitre';
  document.getElementById('mat-domain').value = chap.domaine || 'BIOLOGIE';
  document.getElementById('mat-title').value = chap.titre;
  document.getElementById('mat-color').value = chap.couleur || '#528985';
  document.getElementById('mat-desc').value = chap.description || '';
  nav('view-form-matiere');
}

async function saveChapitre(event) {
  event.preventDefault();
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
  nav('view-activites');
  await loadAllData();
}

async function deleteChapitre(id) {
  if (!confirm("Supprimer ce chapitre et toutes ses activités ?")) return;
  await supabaseClient.from('chapitres').delete().eq('id', id);
  await loadAllData();
}

// --- GESTION ACTIVITÉS (PROF) ---
function updateUrlPlaceholder() {
  const type = document.getElementById('act-type').value;
  const label = document.getElementById('act-url-label');
  const input = document.getElementById('act-url');
  if (type === 'lab_html') {
    label.textContent = "Chemin du fichier HTML (ex: labs/mon-labo.html)";
    input.placeholder = "labs/masse-volumique.html";
  } else if (type === 'video') {
    label.textContent = "Lien de la vidéo YouTube";
    input.placeholder = "https://www.youtube.com/watch?v=...";
  } else {
    label.textContent = "Lien Web / Document Drive / PDF";
    input.placeholder = "https://...";
  }
}

function openFormActivite(chapitreId) {
  document.getElementById('edit-act-id').value = '';
  document.getElementById('act-chapitre-id').value = chapitreId;
  document.getElementById('form-act-title').textContent = 'Ajouter une ressource';
  document.getElementById('act-title').value = '';
  document.getElementById('act-url').value = '';
  document.getElementById('act-desc').value = '';
  updateUrlPlaceholder();
  nav('view-form-activite');
}

function editActivite(id) {
  const act = activitesData.find(a => a.id === id);
  if (!act) return;
  document.getElementById('edit-act-id').value = act.id;
  document.getElementById('act-chapitre-id').value = act.chapitre_id;
  document.getElementById('form-act-title').textContent = 'Modifier la ressource';
  document.getElementById('act-title').value = act.titre;
  document.getElementById('act-rubrique').value = act.rubrique;
  document.getElementById('act-type').value = act.type;
  document.getElementById('act-url').value = act.url;
  document.getElementById('act-desc').value = act.description || '';
  updateUrlPlaceholder();
  nav('view-form-activite');
}

async function saveActivite(event) {
  event.preventDefault();
  const id = document.getElementById('edit-act-id').value;
  const payload = {
    chapitre_id: document.getElementById('act-chapitre-id').value,
    titre: document.getElementById('act-title').value.trim(),
    rubrique: document.getElementById('act-rubrique').value,
    type: document.getElementById('act-type').value,
    url: document.getElementById('act-url').value.trim(),
    description: document.getElementById('act-desc').value.trim()
  };
  if (id) {
    await supabaseClient.from('activites').update(payload).eq('id', id);
  } else {
    await supabaseClient.from('activites').insert(payload);
  }
  nav('view-activites');
  await loadAllData();
}

async function deleteActivite(id) {
  if (!confirm("Supprimer cette ressource ?")) return;
  await supabaseClient.from('activites').delete().eq('id', id);
  await loadAllData();
}

// --- SUIVI ÉLÈVES (PROF) ---
async function openSuiviView() {
  document.querySelectorAll('.nav-year-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('tab-suivi').classList.add('active');
  nav('view-suivi');

  const [profilesRes, progRes] = await Promise.all([
    supabaseClient.from('profiles').select('*').eq('role', 'eleve'),
    supabaseClient.from('progression').select('*')
  ]);

  const eleves = profilesRes.data || [];
  const progs = progRes.data || [];
  suiviRowsData = [];

  progs.forEach(p => {
    const eleve = eleves.find(e => e.id === p.user_id);
    const act = activitesData.find(a => a.id === p.activite_id);
    if (eleve && act) {
      suiviRowsData.push({
        nom: eleve.full_name || '',
        classe: eleve.classe || '',
        email: eleve.email || '',
        activite: act.titre,
        statut: p.statut === 'termine' ? 'Terminé' : 'En cours',
        score: p.score != null ? `${p.score}%` : '-',
        essais: p.essais || 1,
        date: p.updated_at ? new Date(p.updated_at).toLocaleDateString('fr-BE') : '-'
      });
    }
  });

  renderSuiviTable();
}

function renderSuiviTable() {
  const filterClasse = document.getElementById('filter-classe').value;
  const rows = filterClasse === 'ALL' ? suiviRowsData : suiviRowsData.filter(r => r.classe === filterClasse);
  const tbody = document.getElementById('suivi-table-body');

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:#64748B;">Aucune activité enregistrée pour cette sélection.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows.map(r => `
    <tr>
      <td>${r.nom}</td>
      <td>${r.classe}</td>
      <td>${r.email}</td>
      <td>${r.activite}</td>
      <td>${r.statut}</td>
      <td>${r.score}</td>
      <td>${r.essais}</td>
      <td>${r.date}</td>
    </tr>
  `).join('');
}

function exportSuiviCSV() {
  const headers = ['Élève', 'Classe', 'E-mail', 'Activité', 'Statut', 'Score', 'Essais', 'Dernière activité'];
  const lines = [headers.join(';')];
  suiviRowsData.forEach(r => {
    lines.push([r.nom, r.classe, r.email, r.activite, r.statut, r.score, r.essais, r.date].join(';'));
  });
  const blob = new Blob(["﻿" + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `suivi_sciences_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
}

document.addEventListener('DOMContentLoaded', initApp);

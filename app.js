const SUPABASE_URL = "https://qwdlqwibkqbqcbufqjsl.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF3ZGxxd2lia3FicWNidWZxanNsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNTEzMTEsImV4cCI6MjExMjkyNzMxMX0.JYiliwd2yr2wGVu7oHWCDvy5URGVCszxXVL39w2_6PU";
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let userProfile = null;
let authMode = 'login';

function switchAuthTab(mode) {
  authMode = mode;
  document.getElementById('tab-login').classList.toggle('active', mode === 'login');
  document.getElementById('tab-signup').classList.toggle('active', mode === 'signup');
  const signupFields = document.getElementById('signup-fields');
  if (signupFields) signupFields.style.display = mode === 'signup' ? 'block' : 'none';
  const submitBtn = document.getElementById('auth-submit-btn');
  if (submitBtn) submitBtn.textContent = mode === 'login' ? 'Se connecter' : 'Créer mon compte scolaire';
}

async function handleAuthSubmit(event) {
  if (event) event.preventDefault();
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const errorEl = document.getElementById('auth-error');
  if (errorEl) errorEl.textContent = '';

  if (authMode === 'signup') {
    const fullName = document.getElementById('auth-fullname')?.value.trim() || '';
    const classe = document.getElementById('auth-classe')?.value || '1A';
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, classe } }
    });
    if (error) {
      if (errorEl) errorEl.textContent = error.message;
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
      if (errorEl) errorEl.textContent = "Identifiants incorrects ou compte non confirmé.";
      return;
    }
    location.reload();
  }
}

async function handleLogout() {
  await supabaseClient.auth.signOut();
  location.reload();
}

async function initApp() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  const authScreen = document.getElementById('auth-screen');
  const appScreen = document.getElementById('app-screen');

  if (!session) {
    if (authScreen) authScreen.style.display = 'flex';
    if (appScreen) appScreen.style.display = 'none';
    return;
  }

  currentUser = session.user;
  const { data: profile } = await supabaseClient
    .from('profiles')
    .select('*')
    .eq('id', currentUser.id)
    .single();

  userProfile = profile || { full_name: currentUser.email, classe: '', role: 'eleve' };

  if (authScreen) authScreen.style.display = 'none';
  if (appScreen) appScreen.style.display = 'block';

  const userInfoEl = document.getElementById('user-info');
  if (userInfoEl) userInfoEl.textContent = `${userProfile.full_name} (${userProfile.classe})`;

  const roleBadge = document.getElementById('role-badge');
  if (roleBadge) {
    roleBadge.textContent = userProfile.role === 'prof' ? 'PROFESSEUR' : 'ÉLÈVE';
    roleBadge.className = `badge ${userProfile.role === 'prof' ? 'badge-prof' : 'badge-eleve'}`;
  }

  document.querySelectorAll('.prof-only').forEach(el => {
    el.style.display = userProfile.role === 'prof' ? 'inline-flex' : 'none';
  });
}

document.addEventListener('DOMContentLoaded', initApp);

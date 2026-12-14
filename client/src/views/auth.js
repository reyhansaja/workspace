// Sesi ERP: login, logout, status pengguna, dan sinkronisasi manual.

import { $ } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { clearSession, login, session, setUnauthorizedHandler, verifySession } from '../core/api.js';
import { closeDialog, openDialog, toast } from '../ui/shell.js';
import { syncWorkspace } from '../core/sync.js';
import { state } from '../core/store.js';

export function initAuth() {
  $('loginForm').addEventListener('submit', onLogin);
  $('logoutBtn').addEventListener('click', onLogout);
  $('loginBtnTrigger').addEventListener('click', openLogin);
  $('loginLaterBtn').addEventListener('click', () => closeDialog('loginDialog'));
  $('forgotPasswordBtn').addEventListener('click', () => $('forgotPasswordHelp').classList.toggle('hidden'));
  $('syncBtn').addEventListener('click', onSync);

  setUnauthorizedHandler(() => {
    updateUserUI();
    openLogin();
  });
}

export function openLogin() {
  $('loginError').classList.add('hidden');
  openDialog('loginDialog');
}

export function updateUserUI() {
  const user = session.user;
  $('sideUserName').textContent = user ? user.name || user.username : t('user.guest');
  $('sideUserRole').textContent = user ? user.role || 'User' : t('user.roleNone');
  $('sideDbStatus').textContent = user ? t('db.connected') : t('db.local');
  $('loginBtnTrigger').classList.toggle('hidden', !!user);
  $('logoutBtn').classList.toggle('hidden', !user);

  const avatar = $('userAvatar');
  if (!avatar) return;
  avatar.textContent = user ? (user.name || user.username || 'IM').slice(0, 2).toUpperCase() : 'IM';
  avatar.title = user ? user.name || user.username : 'Infimech Harmoni Teknologi';
}

async function onLogin(event) {
  event.preventDefault();

  const username = $('loginUsername').value.trim();
  const password = $('loginPassword').value;
  const error = $('loginError');
  const button = $('loginSubmitBtn');

  error.classList.add('hidden');
  button.disabled = true;
  button.textContent = t('login.checking');

  try {
    await login(username, password);
    updateUserUI();
    closeDialog('loginDialog');
    toast(t('login.welcome', { name: session.user?.name || username }));
    await syncWorkspace({ confirmReplace: state.demo });
  } catch (failure) {
    error.textContent = failure.message;
    error.classList.remove('hidden');
  } finally {
    button.disabled = false;
    button.textContent = t('login.submit');
  }
}

function onLogout() {
  if (!window.confirm(t('login.confirmOut'))) return;
  clearSession();
  updateUserUI();
  toast(t('login.out'));
  openLogin();
}

async function onSync() {
  if (!session.token) {
    openLogin();
    return;
  }
  try {
    await syncWorkspace();
  } catch (error) {
    toast(t('login.syncFail', { msg: error.message }));
  }
}

/** Dipanggil saat aplikasi dibuka: pulihkan sesi yang masih berlaku. */
export async function restoreSession() {
  if (!session.token) {
    openLogin();
    return;
  }

  updateUserUI();
  try {
    await verifySession();
    updateUserUI();
    await syncWorkspace({ confirmReplace: false });
  } catch {
    clearSession();
    updateUserUI();
    openLogin();
  }
}

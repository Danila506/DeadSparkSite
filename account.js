import { authConfig as configured } from './auth-config.js';
import { isAuthConfigured, createAccountService, authErrorMessage, resolveAuthConfig, chooseAuthConfig } from './auth-service.mjs?v=20261206';
import { initializeGameLogin } from './browser-login.mjs';

// Settled in initialize(): the mirror may switch from the proxy to the direct API.
let authConfig = resolveAuthConfig(configured, location.origin);

const dialog = document.querySelector('#account-dialog');
const form = document.querySelector('#account-form');
const title = document.querySelector('#account-title');
const subtitle = document.querySelector('#account-subtitle');
const status = document.querySelector('#account-status');
const submit = document.querySelector('#account-submit');
const profile = document.querySelector('#account-profile');
const accountButton = document.querySelector('#account-button');
const email = form.elements.email;
const password = form.elements.password;
const confirmPassword = form.elements.confirm_password;
const displayName = form.elements.display_name;
const consent = form.elements.personal_data_consent;
const nameForm = document.querySelector('#name-form');
const nameInput = document.querySelector('#name-input');
const modeCopy = {
  signin: ['Вход в аккаунт', 'Используй тот же email, что и в игре.', 'Войти'],
  signup: ['Создать аккаунт', 'Подтверди email, чтобы использовать аккаунт в игре.', 'Зарегистрироваться'],
  recover: ['Восстановить доступ', 'Пришлём ссылку для смены пароля на email аккаунта.', 'Отправить письмо'],
  password: ['Новый пароль', 'Задай пароль для сайта и игры.', 'Сохранить пароль'],
};
let shownName = null;
let mode = 'signin';
let user = null;
let service = null;
let busy = false;
let recoverySession = false;
let subscription;

function message(text, isError = false) {
  status.textContent = text;
  status.classList.toggle('error', isError);
}
function showMode(next) {
  mode = next;
  form.reset();
  message('');
  const signup = next === 'signup';
  const recovery = next === 'recover';
  const update = next === 'password';
  const [heading, description, action] = modeCopy[next];
  title.textContent = heading;
  subtitle.textContent = description;
  dialog.dataset.accountMode = next;
  document.querySelector('#name-field').hidden = !signup;
  document.querySelector('#email-field').hidden = update;
  document.querySelector('#password-field').hidden = recovery;
  document.querySelector('#confirm-field').hidden = !(signup || update);
  document.querySelector('#consent-field').hidden = !signup;
  document.querySelector('#password-hint').hidden = !(signup || update);
  email.disabled = update;
  password.disabled = recovery;
  confirmPassword.disabled = !(signup || update);
  displayName.disabled = !signup;
  consent.disabled = !signup;
  password.minLength = signup || update ? 12 : 1;
  password.autocomplete = signup || update ? 'new-password' : 'current-password';
  submit.textContent = action;
  document.querySelectorAll('[data-auth-mode]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.authMode === next));
  });
  render();
  if (!isAuthConfigured(authConfig)) message('Регистрация ещё не открыта. Подключение сервиса аккаунтов готовится.');
}
function render() {
  const showProfile = !!user && mode !== 'password';
  form.hidden = showProfile;
  profile.hidden = !showProfile;
  document.querySelector('#account-tabs').hidden = showProfile || mode === 'password' || mode === 'recover';
  document.querySelector('#account-recover').hidden = showProfile || mode !== 'signin';
  document.querySelector('#account-back').hidden = showProfile || mode !== 'recover';
  accountButton.textContent = user ? 'Аккаунт' : 'Войти';
  if (showProfile) {
    title.textContent = 'Мой аккаунт';
    subtitle.textContent = 'Управляй никнеймом и данными аккаунта.';
    const name = user.user_metadata?.display_name || '';
    document.querySelector('#account-name').textContent = name || 'Выживший';
    // Refill the field only when the stored name changes, never over the player's typing.
    if (shownName !== name) { nameInput.value = name; shownName = name; }
    document.querySelector('#account-email').textContent = user.email || '';
    document.querySelector('#account-id').textContent = user.id;
    document.querySelector('#account-confirmed').textContent = user.email_confirmed_at ? 'Email подтверждён' : 'Email ожидает подтверждения';
  }
  submit.disabled = busy || !service;
  dialog.setAttribute('aria-busy', String(busy));
  document.querySelectorAll('[data-auth-mode], #account-logout, #account-recover, #account-back, #name-submit').forEach(button => button.disabled = busy);
}
accountButton.addEventListener('click', () => {
  if (!recoverySession) showMode('signin');
  dialog.showModal();
  if (!service) message('Регистрация ещё не открыта. Подключение сервиса аккаунтов готовится.');
});
document.querySelectorAll('[data-auth-mode]').forEach(button => button.addEventListener('click', () => showMode(button.dataset.authMode)));
document.querySelector('#account-recover').addEventListener('click', () => { showMode('recover'); email.focus(); });
document.querySelector('#account-back').addEventListener('click', () => { showMode('signin'); email.focus(); });
document.querySelector('#account-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
dialog.addEventListener('close', () => form.reset());
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !service) return;
  if ((mode === 'signup' || mode === 'password') && password.value !== confirmPassword.value) {
    message('Пароли не совпадают.', true); confirmPassword.focus(); return;
  }
  if (mode === 'password' && !recoverySession) { message('Открой ссылку восстановления из письма.', true); return; }
  busy = true; render(); message('Подожди, связываемся с сервисом…');
  try {
    if (mode === 'signin') {
      user = await service.signIn(email.value, password.value);
      message('Вход выполнен. Для входа в игру нажми в её меню «Войти через сайт».');
    } else if (mode === 'signup') {
      const result = await service.signUp(email.value, password.value, displayName.value, consent.checked);
      if (result.confirmationRequired) {
        showMode('signin');
        message('Если регистрация доступна для этого адреса, придёт письмо. Подтверди email и затем войди.');
      } else { user = result.user; message('Аккаунт создан.'); }
    } else if (mode === 'recover') {
      await service.recover(email.value);
      message('Если аккаунт с таким email существует, придёт письмо со ссылкой восстановления.');
    } else {
      await service.updatePassword(password.value);
      recoverySession = false; showMode('signin');
      message('Пароль обновлён. Используй новый пароль на сайте и в игре.');
    }
    password.value = ''; confirmPassword.value = '';
  } catch (error) { message(authErrorMessage(error), true); }
  finally { busy = false; render(); }
});
nameForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!service || busy || !user) return;
  busy = true; render(); message('Сохраняем ник…');
  try {
    user = await service.updateDisplayName(nameInput.value);
    shownName = null;
    message('Ник сохранён. В уже открытой игре он обновится после повторного входа.');
  } catch (error) { message(authErrorMessage(error), true); nameInput.focus(); }
  finally { busy = false; render(); }
});
document.querySelector('#account-logout').addEventListener('click', async () => {
  if (!service || busy) return;
  busy = true; render();
  try { await service.signOut(); user = null; recoverySession = false; showMode('signin'); message('Ты вышел из аккаунта на этом устройстве.'); }
  catch (error) { message(authErrorMessage(error), true); }
  finally { busy = false; render(); }
});

async function initialize() {
  showMode('signin');
  if (!isAuthConfigured(authConfig)) return;
  try {
    const [{ createClient }, chosen] = await Promise.all([import('./vendor/supabase.js'), chooseAuthConfig(configured, location.origin)]);
    authConfig = chosen;
    const client = createClient(authConfig.supabaseUrl, authConfig.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: 'dead-spark-account-v1' },
    });
    const callback = new URL('index.html', location.href);
    callback.search = ''; callback.hash = '';
    service = createAccountService(client, callback.href);
    // Do not await SDK auth calls inside this callback (SDK holds a session lock).
    subscription = service.onChange((event, session) => {
      user = session?.user || null;
      if (event === 'PASSWORD_RECOVERY') {
        recoverySession = true; showMode('password');
        if (!dialog.open) dialog.showModal();
      }
      if (event === 'SIGNED_OUT') { recoverySession = false; showMode('signin'); }
      render();
    });
    // A cached user is informational only; verify the initial identity with Auth.
    try { user = await service.currentUser(); } catch { user = null; }
    render();
    initializeGameLogin(client);
    const params = new URLSearchParams(location.search);
    if (params.has('error') || params.has('error_description')) {
      showMode('recover'); dialog.showModal();
      message('Ссылка недействительна или истекла. Запроси новое письмо.', true);
      history.replaceState(null, '', location.pathname);
    }
  } catch { service = null; render(); message('Сервис аккаунтов недоступен. Попробуй позже.', true); }
}
initialize();

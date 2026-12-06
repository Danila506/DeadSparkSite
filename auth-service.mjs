// supabase.co (and Render) are unreachable from Russia, so the copy of the site
// served from the game API host talks to Supabase Auth through its nginx proxy.
export function resolveAuthConfig(config, origin) {
  const proxied = config.proxiedSupabaseUrl;
  try {
    if (proxied && new URL(proxied).origin === origin) return { ...config, supabaseUrl: proxied };
  } catch { /* fall back to the direct URL */ }
  return config;
}

// Our proxy runs on a Russian VPS, which is unreachable from some other countries
// (Ukraine). The mirror therefore tries the direct API first and keeps the proxy as
// the fallback; the answer is remembered for a day so Russia does not wait every visit.
export const ENDPOINT_CACHE_KEY = 'dead-spark-auth-endpoint-v1';
const ENDPOINT_CACHE_MS = 24 * 60 * 60 * 1000;
export async function chooseAuthConfig(config, origin, { fetchImpl = globalThis.fetch, storage = globalThis.localStorage, timeoutMs = 4000, now = Date.now } = {}) {
  const resolved = resolveAuthConfig(config, origin);
  if (resolved.supabaseUrl === config.supabaseUrl) return resolved;
  const direct = { ...config, supabaseUrl: config.supabaseUrl };
  try {
    const cached = JSON.parse(storage?.getItem(ENDPOINT_CACHE_KEY) || 'null');
    if (cached && now() - cached.at < ENDPOINT_CACHE_MS && [direct.supabaseUrl, resolved.supabaseUrl].includes(cached.url))
      return { ...config, supabaseUrl: cached.url };
  } catch { /* storage unavailable: probe */ }
  let chosen = resolved;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${config.supabaseUrl.replace(/\/$/, '')}/auth/v1/health`, {
        headers: { apikey: config.publishableKey }, signal: controller.signal, cache: 'no-store',
      });
      if (response.ok) chosen = direct;
    } finally { clearTimeout(timer); }
  } catch { /* unreachable: keep the proxy */ }
  try { storage?.setItem(ENDPOINT_CACHE_KEY, JSON.stringify({ url: chosen.supabaseUrl, at: now() })); } catch { /* ignore */ }
  return chosen;
}

export function isAuthConfigured(config) {
  try {
    const url = new URL(config.supabaseUrl);
    const key = config.publishableKey;
    // Legacy anon JWT keys are supported, but never accept a service-role JWT.
    let legacyAnon = false;
    if (typeof key === 'string' && key.startsWith('eyJ')) {
      const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      legacyAnon = payload.role === 'anon';
    }
    return url.protocol === 'https:' && !url.username && !url.password &&
      /^(\/[A-Za-z0-9_-]+)*\/?$/.test(url.pathname) && !url.search && !url.hash &&
      typeof key === 'string' && (key.startsWith('sb_publishable_') || legacyAnon);
  } catch { return false; }
}

// A nickname is shown in the game and on the site: one line, 2 to 32 characters.
export function normalizeDisplayName(value) {
  const name = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  if ([...name].length < 2 || [...name].length > 32) throw new Error('invalid_display_name');
  return name;
}

// Update together with the published text in personal-data-consent.html.
const PERSONAL_DATA_CONSENT_VERSION = '2026-12-06';

export function createAccountService(client, redirectTo) {
  const auth = client.auth;
  function checked(result) {
    if (result.error) throw result.error;
    return result.data;
  }
  return {
    onChange(listener) {
      return auth.onAuthStateChange(listener).data.subscription;
    },
    async currentUser() {
      const data = checked(await auth.getUser());
      return data.user;
    },
    async signIn(email, password) {
      const data = checked(await auth.signInWithPassword({ email: email.trim(), password }));
      if (!data.session || !data.user) throw new Error('invalid_session');
      return data.user;
    },
    async signUp(email, password, displayName, consentAccepted) {
      if (consentAccepted !== true) throw new Error('personal_data_consent_required');
      const data = checked(await auth.signUp({
        email: email.trim(), password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            display_name: normalizeDisplayName(displayName),
            personal_data_consent: {
              version: PERSONAL_DATA_CONSENT_VERSION,
              accepted_at: new Date().toISOString(),
            },
          },
        },
      }));
      return { user: data.user, confirmationRequired: !data.session };
    },
    async recover(email) {
      checked(await auth.resetPasswordForEmail(email.trim(), { redirectTo }));
    },
    async updatePassword(password) {
      // The SDK supplies the authenticated recovery session, never a user ID from the form.
      checked(await auth.updateUser({ password }));
    },
    async updateDisplayName(displayName) {
      // Only the signed-in user's own metadata changes; the SDK supplies the session.
      const data = checked(await auth.updateUser({ data: { display_name: normalizeDisplayName(displayName) } }));
      if (!data.user) throw new Error('invalid_session');
      return data.user;
    },
    async signOut() { checked(await auth.signOut({ scope: 'local' })); },
  };
}

export function authErrorMessage(error) {
  const code = error?.code || error?.message;
  const messages = {
    invalid_credentials: 'Неверный email или пароль.',
    email_not_confirmed: 'Подтверди email по ссылке из письма, затем войди.',
    weak_password: 'Пароль слишком простой. Используй не менее 12 символов.',
    over_email_send_rate_limit: 'Лимит отправки писем. Попробуй позже.',
    over_request_rate_limit: 'Слишком много попыток. Попробуй позже.',
    signup_disabled: 'Регистрация временно отключена.',
    personal_data_consent_required: 'Подтверди согласие на обработку персональных данных.',
    same_password: 'Новый пароль должен отличаться от прежнего.',
    invalid_session: 'Не удалось подтвердить вход. Попробуй ещё раз.',
    invalid_display_name: 'Ник должен быть от 2 до 32 символов.',
    session_not_found: 'Сессия истекла. Запроси новую ссылку восстановления.',
  };
  return messages[code] || 'Не удалось выполнить запрос. Проверь соединение и попробуй ещё раз.';
}

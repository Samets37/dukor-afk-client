const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function safeProfile(profile) {
  const clean = { ...profile };
  delete clean.proxy;
  delete clean.authme;
  delete clean.hasProxyPassword;
  delete clean.hasAuthMePassword;
  return {
    ...clean,
    proxy: profile.proxy ? {
      enabled: Boolean(profile.proxy.enabled),
      host: String(profile.proxy.host ?? ''),
      port: Number(profile.proxy.port) || 1080,
      type: Number(profile.proxy.type) || 5,
      username: String(profile.proxy.username ?? '')
    } : { enabled: false },
    authme: profile.authme ? {
      enabled: Boolean(profile.authme.enabled),
      mode: profile.authme.mode === 'register' ? 'register' : 'login',
      delayMs: Number(profile.authme.delayMs) || 2500
    } : { enabled: false, mode: 'login', delayMs: 2500 }
  };
}

class ProfileStore {
  constructor({ directory, secureStore }) {
    this.directory = directory;
    this.file = path.join(directory, 'profiles.json');
    this.settingsFile = path.join(directory, 'settings.json');
    this.secureStore = secureStore;
    this.profiles = [];
    this.settings = { backgroundPath: null, backgroundOverlay: 0.72, connectGapMs: 1400, accentColor: '#ff6a00', queueWaitMinutes: 120 };
  }

  async init() {
    await fs.mkdir(this.directory, { recursive: true });
    try { this.profiles = JSON.parse(await fs.readFile(this.file, 'utf8')); } catch { this.profiles = []; }
    try { this.settings = { ...this.settings, ...JSON.parse(await fs.readFile(this.settingsFile, 'utf8')) }; } catch { /* first start */ }
  }

  list() {
    return this.profiles.map(p => ({
      ...p,
      hasProxyPassword: Boolean(this.secureStore.get('proxy:' + p.id)),
      hasAuthMePassword: Boolean(this.secureStore.get('authme:' + p.id))
    }));
  }

  async save(input) {
    const now = new Date().toISOString();
    const existing = this.profiles.find(p => p.id === input.id);
    const id = existing?.id ?? randomUUID();
    const incoming = { ...input, id, createdAt: existing?.createdAt ?? now, updatedAt: now };

    // Empty password fields mean "keep the existing encrypted secret".
    if (typeof input.proxy?.password === 'string' && input.proxy.password.length > 0) {
      await this.secureStore.set('proxy:' + id, input.proxy.password);
    } else if (input.clearProxyPassword === true || (!existing && !input.proxy?.password)) {
      await this.secureStore.remove('proxy:' + id);
    }
    if (typeof input.authme?.password === 'string' && input.authme.password.length > 0) {
      await this.secureStore.set('authme:' + id, input.authme.password);
    } else if (input.clearAuthMePassword === true || (!existing && !input.authme?.password)) {
      await this.secureStore.remove('authme:' + id);
    }

    const safe = safeProfile(incoming);
    const index = this.profiles.findIndex(p => p.id === id);
    if (index >= 0) this.profiles[index] = safe;
    else this.profiles.push(safe);
    await this.flushProfiles();
    return this.list().find(p => p.id === id);
  }

  getRuntimeProfile(id) {
    const profile = this.profiles.find(p => p.id === id);
    if (!profile) return null;
    return {
      ...profile,
      proxy: { ...profile.proxy, password: this.secureStore.get('proxy:' + id) },
      authme: { ...profile.authme, password: this.secureStore.get('authme:' + id) }
    };
  }

  async remove(id) {
    this.profiles = this.profiles.filter(p => p.id !== id);
    await this.secureStore.remove('proxy:' + id);
    await this.secureStore.remove('authme:' + id);
    await this.flushProfiles();
  }

  async saveSettings(settings) {
    this.settings = { ...this.settings, ...settings };
    await fs.writeFile(this.settingsFile, JSON.stringify(this.settings, null, 2));
    return this.settings;
  }

  async flushProfiles() {
    await fs.writeFile(this.file, JSON.stringify(this.profiles, null, 2));
  }
}

module.exports = { ProfileStore, safeProfile };

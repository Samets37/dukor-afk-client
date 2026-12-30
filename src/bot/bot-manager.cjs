const EventEmitter = require('node:events');
const path = require('node:path');
const { BotInstance } = require('./bot-instance.cjs');
const { runScript } = require('../core/script-runner.cjs');

class BotManager extends EventEmitter {
  constructor({ profileStore, appDataPath }) {
    super();
    this.profileStore = profileStore;
    this.appDataPath = appDataPath;
    this.bots = new Map();
    this.scripts = new Map();
  }

  publish(event) {
    this.emit('event', event);
  }

  listStates() {
    return [...this.bots.values()].map(instance => instance.snapshot());
  }

  get(id) {
    return this.bots.get(id) ?? null;
  }

  async connect(id) {
    const existing = this.bots.get(id);
    if (existing && ['online', 'connecting', 'logging-in', 'reconnecting'].includes(existing.status)) return existing.snapshot();
    const profile = this.profileStore.getRuntimeProfile(id);
    if (!profile) throw new Error('Hesap bulunamadı.');
    const instance = existing ?? new BotInstance(profile, { appDataPath: this.appDataPath, getSettings: () => this.profileStore.settings });
    if (!existing) {
      this.bots.set(id, instance);
      instance.on('event', event => this.publish(event));
    } else {
      instance.profile = profile;
    }
    await instance.connect();
    return instance.snapshot();
  }

  async disconnect(id) {
    const instance = this.bots.get(id);
    if (!instance) return;
    this.stopScript(id);
    await instance.disconnect();
    return instance.snapshot();
  }

  async connectAll(ids = null, gapMs = 1400) {
    const list = ids?.length ? ids : this.profileStore.list().map(p => p.id);
    const results = [];
    for (const id of list) {
      try { results.push(await this.connect(id)); }
      catch (error) { this.publish({ type: 'log', id, level: 'error', message: error.message, at: new Date().toISOString() }); }
      await new Promise(resolve => setTimeout(resolve, Math.max(250, Number(gapMs) || 1400)));
    }
    return results;
  }

  async disconnectAll(ids = null) {
    const list = ids?.length ? ids : [...this.bots.keys()];
    for (const id of list) await this.disconnect(id);
  }

  send(id, message) {
    const instance = this.requireOnline(id);
    instance.sendChat(message);
    this.publish({ type: 'log', id, level: 'self', message: `[YOU] ${message}`, at: new Date().toISOString() });
  }

  sendAll(message, ids = null) {
    const list = ids?.length ? ids : [...this.bots.keys()];
    const sent = [];
    for (const id of list) {
      try { this.send(id, message); sent.push(id); } catch { /* skip offline accounts */ }
    }
    return sent;
  }

  action(id, name, value) {
    return this.requireOnline(id).action(name, value);
  }

  inventory(id) {
    const instance = this.bots.get(id);
    return instance?.getInventory() ?? [];
  }

  submitServerDialog(id, actionIndex, values) {
    const instance = this.bots.get(id);
    if (!instance) throw new Error('Hesap bulunamadı.');
    return instance.submitServerDialog(actionIndex, values);
  }

  async runScript(id, source) {
    const instance = this.requireOnline(id);
    this.stopScript(id);
    const controller = new AbortController();
    this.scripts.set(id, controller);
    try {
      const count = await runScript(source, {
        chat: async text => instance.sendChat(text),
        jump: async () => instance.action('jump'),
        sneak: async enabled => instance.action('sneak', enabled),
        look: async (yaw, pitch) => instance.action('look', { yaw, pitch }),
        move: async direction => instance.action('move', direction)
      }, controller.signal, item => this.publish({
        type: 'log', id, level: 'script',
        message: `Script > ${item.command} ${item.args?.join(' ') ?? ''}`.trim(),
        at: new Date().toISOString()
      }));
      return { count };
    } finally {
      if (this.scripts.get(id) === controller) this.scripts.delete(id);
      try { instance.action('move', 'stop'); instance.action('sneak', false); } catch { /* bot may have disconnected */ }
    }
  }

  stopScript(id) {
    this.scripts.get(id)?.abort();
    this.scripts.delete(id);
  }

  requireOnline(id) {
    const instance = this.bots.get(id);
    if (!instance || instance.status !== 'online') throw new Error('Hesap çevrimiçi değil.');
    return instance;
  }

  async shutdown() {
    for (const id of this.scripts.keys()) this.stopScript(id);
    await Promise.all([...this.bots.values()].map(bot => bot.disconnect()));
    this.bots.clear();
  }
}

module.exports = { BotManager };

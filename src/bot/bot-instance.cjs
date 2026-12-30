const EventEmitter = require('node:events');
const path = require('node:path');
const mineflayerUpstream = require('mineflayer');
function engineForVersion(version) {
  const match = typeof version === 'string' ? version.match(/^26\.(\d+)/) : null;
  if (match && Number(match[1]) >= 2) return require('@wp2508/mineflayer');
  return mineflayerUpstream;
}
const { createSocksConnector } = require('./proxy-connector.cjs');
const { normalizeVersion } = require('../core/version-catalog.cjs');
const { simplifyChatMessage } = require('../core/chat-format.cjs');

function describeKickReason(reason) {
  if (reason == null) return 'Sunucu kick nedeni göndermedi.';
  if (typeof reason === 'string') return simplifyChatMessage(reason);

  // Modern protocol kick packets may expose a structured chat component,
  // not a primitive string. Never coerce it to "[object Object]".
  const readable = [];
  const visit = value => {
    if (typeof value === 'string') {
      if (value.trim()) readable.push(simplifyChatMessage(value));
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== 'object') return;
    if (typeof value.text === 'string') visit(value.text);
    if (typeof value.translate === 'string') visit(value.translate);
    if (typeof value.keybind === 'string') visit(value.keybind);
    if (typeof value.selector === 'string') visit(value.selector);
    if (typeof value.score?.value === 'string') visit(value.score.value);
    if (Array.isArray(value.with)) visit(value.with);
    if (Array.isArray(value.extra)) visit(value.extra);
  };
  visit(reason);

  let raw;
  try { raw = JSON.stringify(reason); } catch { raw = String(reason); }
  const text = [...new Set(readable)].join(' ').trim();
  if (text) return raw && raw !== '{}' ? text + ' | raw=' + raw : text;
  return 'Yapılandırılmış kick nedeni: ' + (raw || '[serialize edilemedi]');
}

class BotInstance extends EventEmitter {
  constructor(profile, { appDataPath }) {
    super();
    this.profile = profile;
    this.appDataPath = appDataPath;
    this.bot = null;
    this.status = 'offline';
    this.manualDisconnect = false;
    this.retryCount = 0;
    this.reconnectTimer = null;
    this.antiAfkTimer = null;
    this.stableTimer = null;
    this.startedAt = null;
    this.lastError = '';
    this._connecting = false;
    this._spawned = false;
    this._serverKickedBeforeSpawn = false;
  }

  snapshot() {
    const bot = this.bot;
    return {
      id: this.profile.id,
      username: this.profile.username,
      status: this.status,
      host: this.profile.host,
      port: this.profile.port,
      version: bot?.version ?? this.profile.version ?? 'auto',
      ping: bot?.player?.ping ?? null,
      health: Number.isFinite(bot?.health) ? bot.health : null,
      food: Number.isFinite(bot?.food) ? bot.food : null,
      position: bot?.entity?.position ? {
        x: Number(bot.entity.position.x.toFixed(2)),
        y: Number(bot.entity.position.y.toFixed(2)),
        z: Number(bot.entity.position.z.toFixed(2))
      } : null,
      uptimeMs: this.startedAt ? Date.now() - this.startedAt : 0,
      reconnectCount: this.retryCount,
      lastError: this.lastError
    };
  }

  log(message, level = 'info') {
    this.emit('event', { type: 'log', id: this.profile.id, level, message: String(message), at: new Date().toISOString() });
  }

  setStatus(status) {
    this.status = status;
    this.emit('event', { type: 'status', id: this.profile.id, state: this.snapshot() });
  }

  async connect() {
    this._spawned = false;
    this._serverKickedBeforeSpawn = false;
    this.manualDisconnect = false;
    if (this._connecting || this.status === 'online') return;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this._connecting = true;
    this.setStatus('connecting');
    this.lastError = '';

    let version;
    try { version = normalizeVersion(this.profile.version); }
    catch (error) {
      this._connecting = false;
      this.lastError = error.message;
      this.log(error.message, 'error');
      this.setStatus('error');
      return;
    }

    const options = {
      host: this.profile.host,
      port: Number(this.profile.port) || 25565,
      username: this.profile.username,
      auth: this.profile.authType === 'microsoft' ? 'microsoft' : 'offline',
      version,
      hideErrors: false,
      keepAlive: true,
      checkTimeoutInterval: 300000, // Longer grace period for legitimate server queues/loading screens.
      profilesFolder: path.join(this.appDataPath, 'msa-cache'),
      onMsaCode: data => this.emit('event', {
        type: 'msa-code',
        id: this.profile.id,
        verificationUri: data.verification_uri,
        userCode: data.user_code,
        expiresIn: data.expires_in
      })
    };

    if (this.profile.proxy?.enabled) {
      options.connect = createSocksConnector(this.profile.proxy, {
        host: this.profile.host,
        port: Number(this.profile.port) || 25565
      });
    }

    try {
      this.log('Connecting to ' + this.profile.host + ':' + this.profile.port + ' • ' + (version || 'auto-detect') + ' • ' + options.auth);
      const mineflayerEngine = engineForVersion(version);
      this.bot = mineflayerEngine.createBot(options);
      this.attachEvents(this.bot);
    } catch (error) {
      this._connecting = false;
      this.lastError = this.friendlyError(error);
      this.log(this.lastError, 'error');
      this.setStatus('error');
      this.scheduleReconnect();
    }
  }

  attachEvents(bot) {
    bot.once('login', () => {
      this._connecting = false;
      this.setStatus('logging-in');
      this.log('Minecraft login handshake accepted. Waiting for world spawn.');
    });

    bot.once('spawn', () => {
      this._connecting = false;
      this._spawned = true;
      this._serverKickedBeforeSpawn = false;
      this.startedAt = Date.now();
      this.setStatus('online');
      this.log('Connected as ' + bot.username + ' on ' + (bot.version || 'unknown version') + '.');
      if (this.stableTimer) clearTimeout(this.stableTimer);
      this.stableTimer = setTimeout(() => { this.retryCount = 0; this.stableTimer = null; }, 120000);
      this.startAuthMeAndHome(bot);
      this.startAntiAfk();
      this.emit('event', { type: 'inventory', id: this.profile.id, items: this.getInventory() });
      this.emit('event', { type: 'state', id: this.profile.id, state: this.snapshot() });
    });

    bot.on('messagestr', message => {
      this.emit('event', { type: 'chat', id: this.profile.id, message: simplifyChatMessage(message), at: new Date().toISOString() });
    });

    bot.on('title', (title, type) => {
      const text = simplifyChatMessage(title);
      if (text) this.log('Server title (' + (type || 'title') + '): ' + text);
    });

    bot.on('kicked', (reason, loggedIn) => {
      if (!this._spawned) this._serverKickedBeforeSpawn = true;
      const message = describeKickReason(reason);
      const phase = loggedIn ? 'login sonrası' : 'login aşamasında';
      this.lastError = message;
      this.log('Kicked (' + phase + '): ' + message, 'warning');
    });

    bot.on('error', error => {
      this.lastError = this.friendlyError(error);
      this.log(this.lastError, 'error');
    });

    bot.on('health', () => this.emit('event', { type: 'state', id: this.profile.id, state: this.snapshot() }));
    bot.on('updateSlot', () => this.emit('event', { type: 'inventory', id: this.profile.id, items: this.getInventory() }));
    bot.on('windowUpdate', () => this.emit('event', { type: 'inventory', id: this.profile.id, items: this.getInventory() }));

    bot.once('end', reason => {
      const avoidQueueReset = this._serverKickedBeforeSpawn && !this._spawned;
      this._serverKickedBeforeSpawn = false;
      this._connecting = false;
      this.stopTimers();
      if (this.stableTimer) clearTimeout(this.stableTimer);
      this.stableTimer = null;
      this.log('Disconnected' + (reason ? ': ' + simplifyChatMessage(reason) : '.'), 'warning');
      this.bot = null;
      this.startedAt = null;
      this.setStatus('offline');
      if (avoidQueueReset) {
        this.log('Automatic reconnect paused after a server kick before world spawn. This avoids repeatedly restarting the server queue; reconnect manually after checking the kick reason.', 'warning');
      } else {
        this.scheduleReconnect();
      }
    });
  }

  friendlyError(error) {
    const message = String(error?.message ?? error ?? 'Bilinmeyen bağlantı hatası');
    if (/unsupported protocol version|version.*not supported|no data for version/i.test(message)) {
      return 'Bu Minecraft protokolü mevcut Mineflayer sürümünde desteklenmiyor. Mineflayer 4.39.1 resmi sürüm listesini kontrol edin. Ayrıntı: ' + message;
    }
    if (/ECONNREFUSED/i.test(message)) return 'Sunucu bağlantıyı reddetti. IP, port ve sunucu durumunu kontrol edin.';
    if (/ENOTFOUND|EAI_AGAIN/i.test(message)) return 'Sunucu adresi bulunamadı. IP / alan adını kontrol edin.';
    if (/timed out|timeout/i.test(message)) return 'Bağlantı zaman aşımına uğradı. Sunucuya ve proxy ayarlarına bakın.';
    if (/Invalid credentials|Does this account own Minecraft/i.test(message)) return 'Microsoft hesabının Minecraft Java Edition lisansına sahip olduğunu ve doğru hesapla giriş yaptığınızı kontrol edin.';
    return message;
  }

  scheduleReconnect() {
    const reconnect = this.profile.reconnect ?? {};
    if (this.manualDisconnect || !reconnect.enabled || this.reconnectTimer) return;
    const max = Math.max(0, Number(reconnect.maxAttempts) || 0);
    if (max > 0 && this.retryCount >= max) {
      this.log('Reconnect limit reached (' + max + ').', 'warning');
      this.setStatus('offline');
      return;
    }
    const delayMs = Math.max(1000, Number(reconnect.delayMs) || 5000);
    this.retryCount += 1;
    this.setStatus('reconnecting');
    this.log('Reconnect ' + this.retryCount + (max ? '/' + max : '') + ' in ' + Math.round(delayMs / 1000) + 's.');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  async disconnect() {
    this.manualDisconnect = true;
    this.stopTimers();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.stableTimer) clearTimeout(this.stableTimer);
    this.stableTimer = null;
    const bot = this.bot;
    this.bot = null;
    this._connecting = false;
    if (bot) {
      try { bot.quit('Dukor disconnect'); } catch { try { bot.end(); } catch { /* already ended */ } }
    }
    this.startedAt = null;
    this.setStatus('offline');
  }

  stopTimers() {
    if (this.antiAfkTimer) clearInterval(this.antiAfkTimer);
    this.antiAfkTimer = null;
    if (this.bot) {
      try { this.bot.setControlState('jump', false); this.bot.setControlState('sneak', false); } catch { /* socket ended */ }
    }
  }

  startAuthMeAndHome(botAtSpawn) {
    const authme = this.profile.authme ?? {};
    let authDelay = 0;
    if (authme.enabled && authme.password) {
      authDelay = Math.max(500, Number(authme.delayMs) || 2500);
      setTimeout(() => {
        if (this.bot !== botAtSpawn || this.status !== 'online') return;
        const password = String(authme.password);
        const command = authme.mode === 'register' ? '/register ' + password + ' ' + password : '/login ' + password;
        try { botAtSpawn.chat(command); this.log('AuthMe ' + authme.mode + ' command sent.'); }
        catch (error) { this.log('AuthMe command failed: ' + error.message, 'error'); }
      }, authDelay);
    }
    if (this.profile.autoHome) {
      setTimeout(() => {
        if (this.bot !== botAtSpawn || this.status !== 'online') return;
        try { botAtSpawn.chat('/home'); this.log('Auto /home command sent.'); }
        catch (error) { this.log('Auto /home failed: ' + error.message, 'error'); }
      }, authDelay + 2200);
    }
  }

  startAntiAfk() {
    const options = this.profile.antiAfk ?? {};
    if (!options.enabled) return;
    const intervalMs = Math.max(15000, Number(options.intervalMs) || 60000);
    this.antiAfkTimer = setInterval(() => {
      const activeBot = this.bot;
      if (!activeBot || this.status !== 'online') return;
      try {
        if (options.jump !== false) {
          activeBot.setControlState('jump', true);
          setTimeout(() => { try { activeBot.setControlState('jump', false); } catch { /* ended */ } }, 350);
        }
        if (options.sneak) {
          activeBot.setControlState('sneak', true);
          setTimeout(() => { try { activeBot.setControlState('sneak', false); } catch { /* ended */ } }, 450);
        }
        if (options.look !== false && activeBot.entity) {
          const yaw = activeBot.entity.yaw + (Math.random() - 0.5) * 0.18;
          const pitch = Math.max(-0.25, Math.min(0.25, activeBot.entity.pitch + (Math.random() - 0.5) * 0.08));
          activeBot.look(yaw, pitch, true);
        }
        this.log('Anti-AFK movement cycle executed.');
      } catch (error) {
        this.log('Anti-AFK: ' + error.message, 'warning');
      }
    }, intervalMs);
  }

  getInventory() {
    const slots = this.bot?.inventory?.slots ?? [];
    return slots.map((item, slot) => item ? ({
      slot, name: item.name ?? 'item-' + (item.type ?? 'unknown'),
      displayName: item.displayName ?? item.name ?? 'Item',
      count: item.count ?? 1, type: item.type ?? null, metadata: item.metadata ?? 0
    }) : ({ slot, name: '', displayName: 'Empty', count: 0, type: null, metadata: null }));
  }

  sendChat(message) {
    if (!this.bot || this.status !== 'online') throw new Error('Hesap çevrimiçi değil.');
    const text = String(message ?? '').trim();
    if (!text) return;
    if (text.length > 256) throw new Error('Mesaj 256 karakterden uzun olamaz.');
    this.bot.chat(text);
  }

  action(name, value) {
    if (!this.bot || this.status !== 'online') throw new Error('Hesap çevrimiçi değil.');
    if (name === 'jump') {
      const activeBot = this.bot;
      activeBot.setControlState('jump', true);
      setTimeout(() => { try { activeBot.setControlState('jump', false); } catch { /* ended */ } }, 300);
    } else if (name === 'sneak') {
      this.bot.setControlState('sneak', Boolean(value));
    } else if (name === 'move') {
      const valid = ['forward', 'back', 'left', 'right', 'sprint', 'stop'];
      if (!valid.includes(value)) throw new Error('Geçersiz hareket.');
      for (const key of ['forward', 'back', 'left', 'right', 'sprint']) this.bot.setControlState(key, value === key);
    } else if (name === 'look') {
      const yaw = Number(value?.yaw), pitch = Number(value?.pitch);
      if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) throw new Error('Bakış açısı geçersiz.');
      this.bot.look(yaw, Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch)), true);
    } else {
      throw new Error('Bilinmeyen bot eylemi.');
    }
  }
}

module.exports = { BotInstance, describeKickReason };

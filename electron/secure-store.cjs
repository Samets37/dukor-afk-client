const fs = require('node:fs/promises');
const path = require('node:path');

class SecureStore {
  constructor({ directory, safeStorage }) {
    this.directory = directory;
    this.file = path.join(directory, 'secure-secrets.json');
    this.safeStorage = safeStorage;
    this.cache = {};
  }

  async init() {
    await fs.mkdir(this.directory, { recursive: true });
    try {
      this.cache = JSON.parse(await fs.readFile(this.file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') this.cache = {};
    }
  }

  async set(key, value) {
    if (value == null || value === '') return this.remove(key);
    if (!this.safeStorage?.isEncryptionAvailable()) {
      throw new Error('İşletim sistemi şifrelemesi kullanılamıyor. Hassas bilgiler kaydedilmedi.');
    }
    this.cache[key] = this.safeStorage.encryptString(String(value)).toString('base64');
    await this.flush();
  }

  get(key) {
    const encrypted = this.cache[key];
    if (!encrypted) return '';
    if (!this.safeStorage?.isEncryptionAvailable()) return '';
    try {
      return this.safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
    } catch {
      return '';
    }
  }

  async remove(key) {
    delete this.cache[key];
    await this.flush();
  }

  async flush() {
    await fs.mkdir(this.directory, { recursive: true });
    const temp = this.file + '.tmp';
    await fs.writeFile(temp, JSON.stringify(this.cache, null, 2), { mode: 0o600 });
    await fs.rename(temp, this.file);
  }
}

module.exports = { SecureStore };

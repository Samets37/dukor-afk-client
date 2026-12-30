const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Tray, Menu, nativeImage } = require('electron');

const { autoUpdater } = require('electron-updater');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ProfileStore } = require('./profile-store.cjs');
const { SecureStore } = require('./secure-store.cjs');
const { BotManager } = require('../src/bot/bot-manager.cjs');

app.setAppUserModelId('com.dukor.afkclient');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let profileStore = null;
let secureStore = null;
let botManager = null;
let startupPhase = 'checking';
let startupRendererReady = false;
let pendingStartupEvent = null;
let startupUpdateInfo = null;
let updateDownloadStarted = false;
let updateInstallStarting = false;

function sendToRenderer(event) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('dukor:event', event);
}

function sendStartupEvent(event) {
  if (!mainWindow || mainWindow.isDestroyed()) { pendingStartupEvent = event; return; }
  if (startupRendererReady) sendToRenderer(event);
  else pendingStartupEvent = event;
}

function continueNormalStartup() {
  if (startupPhase !== 'checking') return;
  startupPhase = 'ready';
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setMinimumSize(1120, 720);
    mainWindow.setResizable(true);
    mainWindow.setSize(1440, 900);
    mainWindow.center();
  }
  sendStartupEvent({ type: 'startup-ready' });
}

function showStartupUpdate(info) {
  if (startupPhase !== 'checking') return;
  startupPhase = 'update';
  startupUpdateInfo = info || {};
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setMinimumSize(560, 390);
    mainWindow.setResizable(false);
    mainWindow.setSize(620, 430);
    mainWindow.center();
  }
  sendStartupEvent({ type: 'startup-update', version: startupUpdateInfo.version || 'Yeni sürüm' });
}

function requireString(value, label, max = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label} geçersiz.`);
  return value.trim();
}

function assertProfileInput(profile) {
  if (!profile || typeof profile !== 'object') throw new Error('Hesap bilgileri eksik.');
  requireString(profile.username, 'Kullanıcı adı', 64);
  requireString(profile.host, 'Sunucu adresi', 253);
  const port = Number(profile.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Port 1–65535 arasında olmalı.');
  if (!['offline', 'microsoft'].includes(profile.authType)) throw new Error('Kimlik doğrulama türü geçersiz.');
  if (profile.proxy?.enabled) {
    requireString(profile.proxy.host, 'Proxy adresi', 253);
    const proxyPort = Number(profile.proxy.port);
    if (!Number.isInteger(proxyPort) || proxyPort < 1 || proxyPort > 65535) throw new Error('Proxy portu geçersiz.');
  }
}

function showDukorWindow() {
  if (!mainWindow) { createWindow(); }
  if (mainWindow) {
    try { mainWindow.setSkipTaskbar(false); } catch {}
    mainWindow.show();
    mainWindow.focus();
  }
}


function setupDukorAutoUpdater() {
  if (!app.isPackaged) { continueNormalStartup(); return; }
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('download-progress', progress => sendStartupEvent({
    type: 'update-progress',
    percent: Number(progress?.percent) || 0,
    transferred: Number(progress?.transferred) || 0,
    total: Number(progress?.total) || 0
  }));

  autoUpdater.on('update-downloaded', info => {
    updateDownloadStarted = false;
    sendStartupEvent({ type: 'update-downloaded', version: info?.version || startupUpdateInfo?.version || '' });
    setTimeout(async () => {
      try {
        if (botManager) await botManager.shutdown();
        updateInstallStarting = true;
        isQuitting = true;
        try { tray?.destroy(); } catch {}
        tray = null;
        autoUpdater.quitAndInstall(true, true);
      } catch (error) {
        updateInstallStarting = false;
        isQuitting = false;
        try { createDukorTray(); } catch {}
        sendStartupEvent({ type: 'update-error', message: error?.message || 'Güncelleme kurulumu başlatılamadı.' });
      }
    }, 850);
  });

  autoUpdater.on('error', error => {
    const message = error?.message || 'Bilinmeyen güncelleme hatası.';
    console.warn('[DUKOR] Update operation failed:', message);
    if (startupPhase === 'checking') continueNormalStartup();
    else if (startupPhase === 'update') {
      updateDownloadStarted = false;
      sendStartupEvent({ type: 'update-error', message });
    }
  });

  autoUpdater.checkForUpdates().then(result => {
    if (result?.isUpdateAvailable) showStartupUpdate(result.updateInfo);
    else continueNormalStartup();
  }).catch(error => {
    console.warn('[DUKOR] Update check failed:', error?.message || 'Unknown error');
    continueNormalStartup();
  });
}
function createDukorTray() {
  if (tray) return;
  const iconPath = path.join(__dirname, '..', 'assets', 'dukor-logo.ico');
  let icon = nativeImage.createFromPath(iconPath);
  if (icon.isEmpty()) {
    // Fallback to the repository's vector mark if an ICO is unavailable.
    icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'dukor-logo.svg'));
  }
  if (!icon.isEmpty()) icon = icon.resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('DUKOR AFK Client');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Dukor'u Aç", click: showDukorWindow },
    { type: 'separator' },
    { label: 'Tamamen Kapat', click: () => app.quit() }
  ]));
  tray.on('click', showDukorWindow);
  tray.on('double-click', showDukorWindow);
}

function createWindow() {
  startupRendererReady = false;
  mainWindow = new BrowserWindow({
    width: 620,
    height: 430,
    minWidth: 560,
    minHeight: 390,
    resizable: false,
    frame: false,
    show: false,
    backgroundColor: '#111113',
    icon: path.join(__dirname, '..', 'assets', 'dukor-logo.ico'),
    title: 'Dukor',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.once('did-finish-load', () => {
    startupRendererReady = true;
    if (pendingStartupEvent) {
      const event = pendingStartupEvent;
      pendingStartupEvent = null;
      sendToRenderer(event);
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.on('close', event => {
    if (isQuitting || updateInstallStarting) return;
    if (startupPhase !== 'ready') {
      event.preventDefault();
      app.quit();
      return;
    }
    event.preventDefault();
    mainWindow.hide();
    try { mainWindow.setSkipTaskbar(true); } catch {}
  });
  mainWindow.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
}

function registerIpc() {
  ipcMain.handle('window:minimize', () => mainWindow?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.handle('window:close', () => mainWindow?.close());
  ipcMain.handle('updater:close', () => { app.quit(); return true; });
  ipcMain.handle('updater:download', async () => {
    if (startupPhase !== 'update' || !startupUpdateInfo) throw new Error('Şu anda indirilecek bir Dukor güncellemesi bulunmuyor.');
    if (updateDownloadStarted) return true;
    updateDownloadStarted = true;
    try { await autoUpdater.downloadUpdate(); return true; }
    catch (error) {
      updateDownloadStarted = false;
      sendStartupEvent({ type: 'update-error', message: error?.message || 'Güncelleme indirilemedi.' });
      return false;
    }
  });

  ipcMain.handle('app:get-state', async () => {
    let backgroundData = null;
    if (profileStore.settings.backgroundPath) {
      try {
        const bytes = await fs.readFile(profileStore.settings.backgroundPath);
        const ext = path.extname(profileStore.settings.backgroundPath).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
        backgroundData = `data:${mime};base64,${bytes.toString('base64')}`;
      } catch { /* removed image */ }
    }
    return {
      profiles: profileStore.list(),
      bots: botManager.listStates(),
      settings: { ...profileStore.settings, backgroundData },
      secureStorageAvailable: safeStorage.isEncryptionAvailable(),
      appVersion: app.getVersion()
    };
  });

  ipcMain.handle('profiles:save', async (_event, profile) => {
    assertProfileInput(profile);
    return profileStore.save(profile);
  });
  ipcMain.handle('profiles:delete', async (_event, id) => {
    requireString(id, 'Hesap kimliği', 80);
    await botManager.disconnect(id);
    await profileStore.remove(id);
    return true;
  });

  ipcMain.handle('bots:connect', async (_event, id) => {
    requireString(id, 'Hesap kimliği', 80);
    return botManager.connect(id);
  });
  ipcMain.handle('bots:disconnect', async (_event, id) => {
    requireString(id, 'Hesap kimliği', 80);
    return botManager.disconnect(id);
  });
  ipcMain.handle('bots:connect-all', async (_event, ids) => {
    const gap = Math.max(250, Math.min(15000, Number(profileStore.settings.connectGapMs) || 1400));
    return botManager.connectAll(Array.isArray(ids) ? ids.slice(0, 50) : null, gap);
  });
  ipcMain.handle('bots:disconnect-all', async (_event, ids) => {
    return botManager.disconnectAll(Array.isArray(ids) ? ids.slice(0, 50) : null);
  });
  ipcMain.handle('bots:send', async (_event, id, message) => {
    requireString(id, 'Hesap kimliği', 80);
    requireString(message, 'Mesaj', 256);
    botManager.send(id, message);
    return true;
  });
  ipcMain.handle('bots:send-all', async (_event, message, ids) => {
    requireString(message, 'Mesaj', 256);
    return botManager.sendAll(message, Array.isArray(ids) ? ids.slice(0, 50) : null);
  });
  ipcMain.handle('bots:action', async (_event, id, name, value) => {
    requireString(id, 'Hesap kimliği', 80);
    if (!['jump', 'sneak', 'move', 'look'].includes(name)) throw new Error('Eylem izinli değil.');
    botManager.action(id, name, value);
    return true;
  });
  ipcMain.handle('bots:inventory', (_event, id) => botManager.inventory(requireString(id, 'Hesap kimliği', 80)));
  ipcMain.handle('bots:dialog-submit', (_event, id, actionIndex, values) => {
    requireString(id, 'Hesap kimliği', 80);
    if (!Number.isInteger(actionIndex) || actionIndex < 0 || actionIndex > 64) throw new Error('Doğrulama düğmesi geçersiz.');
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Doğrulama alanları geçersiz.');
    const entries = Object.entries(values);
    if (entries.length > 32) throw new Error('Doğrulama alanı sayısı sınırı aşıldı.');
    for (const [key,value] of entries) {
      if (!/^[A-Za-z0-9_]{1,64}$/.test(key)) throw new Error('Doğrulama alanı anahtarı geçersiz.');
      if (typeof value === 'string' && value.length > 2048) throw new Error('Doğrulama alanı çok uzun.');
      if (!['string','boolean','number'].includes(typeof value) || (typeof value==='number'&&!Number.isFinite(value))) throw new Error('Doğrulama alanı türü geçersiz.');
    }
    return botManager.submitServerDialog(id, actionIndex, values);
  });
  ipcMain.handle('bots:run-script', async (_event, id, source) => {
    requireString(id, 'Hesap kimliği', 80);
    if (typeof source !== 'string' || source.length > 12000) throw new Error('Script çok uzun.');
    return botManager.runScript(id, source);
  });
  ipcMain.handle('bots:stop-script', (_event, id) => {
    requireString(id, 'Hesap kimliği', 80);
    botManager.stopScript(id);
    return true;
  });

  ipcMain.handle('settings:save', async (_event, settings) => {
    if (!settings || typeof settings !== 'object') throw new Error('Ayarlar geçersiz.');
    const clean = {};
    if (settings.backgroundOverlay !== undefined) clean.backgroundOverlay = Math.max(0, Math.min(0.95, Number(settings.backgroundOverlay)));
    if (settings.connectGapMs !== undefined) clean.connectGapMs = Math.max(250, Math.min(15000, Number(settings.connectGapMs)));
    if (settings.queueWaitMinutes !== undefined) {
      const minutes = Number(settings.queueWaitMinutes);
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) throw new Error('Kuyruk bekleme süresi 0–1440 dakika arasında olmalı.');
      clean.queueWaitMinutes = minutes;
    }
    if (settings.accentColor !== undefined) {
      const color = String(settings.accentColor);
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Tema rengi geçersiz.');
      clean.accentColor = color.toLowerCase();
    }
    return profileStore.saveSettings(clean);
  });

  ipcMain.handle('settings:choose-background', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Dukor arka plan resmi seç',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }]
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const selected = result.filePaths[0];
    const stat = await fs.stat(selected);
    if (stat.size > 12 * 1024 * 1024) throw new Error('Arka plan resmi 12 MB sınırını aşamaz.');
    const folder = path.join(app.getPath('userData'), 'backgrounds');
    await fs.mkdir(folder, { recursive: true });
    const destination = path.join(folder, `background${path.extname(selected).toLowerCase()}`);
    await fs.copyFile(selected, destination);
    await profileStore.saveSettings({ backgroundPath: destination });
    const bytes = await fs.readFile(destination);
    const ext = path.extname(destination).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
    return { path: destination, dataUrl: `data:${mime};base64,${bytes.toString('base64')}` };
  });
  ipcMain.handle('settings:clear-background', async () => {
    await profileStore.saveSettings({ backgroundPath: null });
    return true;
  });

  ipcMain.handle('auth:open-verification', async (_event, url) => {
    const parsed = new URL(String(url));
    const allowed = ['microsoft.com', 'www.microsoft.com', 'aka.ms', 'login.live.com'];
    if (parsed.protocol !== 'https:' || !allowed.includes(parsed.hostname)) throw new Error('Yalnızca Microsoft doğrulama bağlantıları açılabilir.');
    await shell.openExternal(parsed.toString());
    return true;
  });
}

app.whenReady().then(async () => {
  const appDataPath = app.getPath('userData');
  secureStore = new SecureStore({ directory: appDataPath, safeStorage });
  await secureStore.init();
  profileStore = new ProfileStore({ directory: appDataPath, secureStore });
  await profileStore.init();
  botManager = new BotManager({ profileStore, appDataPath });
  botManager.on('event', sendToRenderer);
  registerIpc();
  await createDukorTray();
  createWindow();
  setupDukorAutoUpdater();

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createWindow();
  });
}).catch(error => {
  dialog.showErrorBox('Dukor başlatılamadı', error.stack || error.message);
  app.quit();
});

app.on('before-quit', event => {
  if (isQuitting || !botManager) return;
  event.preventDefault();
  isQuitting = true;
  try { tray?.destroy(); } catch {}
  tray = null;
  botManager.shutdown().finally(() => app.quit());
});

app.on('window-all-closed', () => {
  // Keep the client alive in the Windows notification area when its window closes.
});

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('dukor', Object.freeze({
  minimize: () => invoke('window:minimize'),
  maximize: () => invoke('window:maximize'),
  close: () => invoke('window:close'),
  closeUpdate: () => invoke('updater:close'),
  downloadUpdate: () => invoke('updater:download'),
  getState: () => invoke('app:get-state'),

  saveProfile: profile => invoke('profiles:save', profile),
  deleteProfile: id => invoke('profiles:delete', id),

  connect: id => invoke('bots:connect', id),
  disconnect: id => invoke('bots:disconnect', id),
  connectAll: ids => invoke('bots:connect-all', ids),
  disconnectAll: ids => invoke('bots:disconnect-all', ids),
  send: (id, message) => invoke('bots:send', id, message),
  sendAll: (message, ids) => invoke('bots:send-all', message, ids),
  action: (id, name, value) => invoke('bots:action', id, name, value),
  inventory: id => invoke('bots:inventory', id),
  submitDialog: (id, actionIndex, values) => invoke('bots:dialog-submit', id, actionIndex, values),
  runScript: (id, source) => invoke('bots:run-script', id, source),
  stopScript: id => invoke('bots:stop-script', id),

  saveSettings: settings => invoke('settings:save', settings),
  chooseBackground: () => invoke('settings:choose-background'),
  clearBackground: () => invoke('settings:clear-background'),
  openVerification: url => invoke('auth:open-verification', url),

  onEvent: callback => {
    if (typeof callback !== 'function') throw new TypeError('Callback required');
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('dukor:event', listener);
    return () => ipcRenderer.removeListener('dukor:event', listener);
  }
}));

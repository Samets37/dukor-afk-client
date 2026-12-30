const { SocksClient } = require('socks');

function createSocksConnector(proxy, destination) {
  const proxyHost = String(proxy?.host ?? '').trim();
  const proxyPort = Number(proxy?.port);
  const type = Number(proxy?.type) === 4 ? 4 : 5;
  if (!proxyHost || !Number.isInteger(proxyPort) || proxyPort < 1 || proxyPort > 65535) {
    throw new Error('Proxy adresi veya portu geçersiz.');
  }

  return (client) => {
    SocksClient.createConnection({
      command: 'connect',
      timeout: 15000,
      set_tcp_nodelay: true,
      proxy: {
        host: proxyHost,
        port: proxyPort,
        type,
        ...(proxy.username ? { userId: String(proxy.username) } : {}),
        ...(proxy.password ? { password: String(proxy.password) } : {})
      },
      destination: {
        host: String(destination.host),
        port: Number(destination.port)
      }
    }).then(({ socket }) => {
      client.setSocket(socket);
      client.emit('connect');
    }).catch(error => {
      client.emit('error', new Error(`SOCKS proxy: ${error.message}`));
    });
  };
}

module.exports = { createSocksConnector };

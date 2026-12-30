const COMMON_VERSIONS = Object.freeze([
  'auto','1.8.9','1.12.2','1.16.5','1.18.2','1.20.1','1.20.4','1.21.1','1.21.4','1.21.6','1.21.11',
  '26.1','26.2','26.3','26.4','26.4.1'
]);

function normalizeVersion(value) {
  const version = String(value ?? 'auto').trim();
  if (!version || version.toLowerCase() === 'auto' || version.toLowerCase() === 'automatic') return false;
  if (!/^(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?$/.test(version)) {
    throw new Error('Sürüm biçimi geçersiz. Örnek: 1.20.4 veya 26.1.');
  }
  return version;
}

function engineForVersion(version) {
  const match = typeof version === 'string' ? version.match(/^26\.(\d+)/) : null;
  return match && Number(match[1]) >= 2 ? 'experimental-26x' : 'upstream';
}

function getVersionLabel(version) {
  if (version === false) return 'Otomatik algılama';
  if (engineForVersion(version) === 'experimental-26x') return version + ' • deneysel 26.x motoru';
  return version;
}

module.exports = { COMMON_VERSIONS, normalizeVersion, engineForVersion, getVersionLabel };

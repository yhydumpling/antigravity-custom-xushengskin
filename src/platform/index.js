const win32 = require('./win32');
const darwin = require('./darwin');

function getPlatformAdapter() {
  if (process.platform === 'darwin') return darwin;
  return win32;
}

module.exports = getPlatformAdapter();

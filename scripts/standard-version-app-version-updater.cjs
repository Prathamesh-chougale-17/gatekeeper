const VERSION_PATTERN = /export const APP_VERSION = '([^']+)';/;

function readVersion(contents) {
  const match = contents.match(VERSION_PATTERN);
  return match ? match[1] : undefined;
}

function writeVersion(contents, version) {
  return contents.replace(
    VERSION_PATTERN,
    `export const APP_VERSION = '${version}';`,
  );
}

module.exports = {
  readVersion,
  writeVersion,
};

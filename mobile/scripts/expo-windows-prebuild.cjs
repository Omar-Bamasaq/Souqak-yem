// Expo SDK 58 passes an absolute Windows glob to tinyglobby during package
// refactoring. Bound that search to the generated source directory.
const { existsSync } = require('node:fs');
const globs = require('tinyglobby');
const globSync = globs.globSync;

globs.globSync = (patterns, options) => {
  if (typeof patterns === 'string') {
    const absolute = patterns.replaceAll('\\', '/');
    const match = /^([a-z]:\/.*\/android\/app\/src\/[^/]+\/java)\/(\*\*\/.*)$/i.exec(absolute);
    if (match) {
      const [, cwd, pattern] = match;
      return existsSync(cwd) ? globSync(pattern, { ...options, cwd, absolute: true }) : [];
    }
  }
  return globSync(patterns, options);
};

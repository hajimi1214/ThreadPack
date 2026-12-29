function parsePackageVersion(version) {
  if (typeof version !== 'string') throw new Error('Invalid package version.');
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(version);
  if (!match) throw new Error('Invalid package version.');
  const core = match.slice(1, 4).map(component => {
    if (component.length > 1 && component.startsWith('0')) throw new Error('Invalid package version.');
    return BigInt(component);
  });
  const prerelease = match[4] === undefined ? null : match[4].split('.');
  if (prerelease?.some(identifier => !identifier || !/^[0-9A-Za-z-]+$/.test(identifier)
    || /^\d+$/.test(identifier) && identifier.length > 1 && identifier.startsWith('0'))) {
    throw new Error('Invalid package version.');
  }
  return { core, prerelease };
}

function comparePackageVersions(leftVersion, rightVersion) {
  const left = parsePackageVersion(leftVersion);
  const right = parsePackageVersion(rightVersion);
  for (let index = 0; index < left.core.length; index += 1) {
    if (left.core[index] !== right.core[index]) return left.core[index] > right.core[index] ? 1 : -1;
  }
  if (left.prerelease === null || right.prerelease === null) {
    if (left.prerelease === right.prerelease) return 0;
    return left.prerelease === null ? 1 : -1;
  }
  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index += 1) {
    const leftIdentifier = left.prerelease[index];
    const rightIdentifier = right.prerelease[index];
    if (leftIdentifier === undefined || rightIdentifier === undefined) {
      if (leftIdentifier === rightIdentifier) return 0;
      return leftIdentifier === undefined ? -1 : 1;
    }
    const leftNumeric = /^\d+$/.test(leftIdentifier);
    const rightNumeric = /^\d+$/.test(rightIdentifier);
    if (leftNumeric && rightNumeric) {
      const leftNumber = BigInt(leftIdentifier);
      const rightNumber = BigInt(rightIdentifier);
      if (leftNumber !== rightNumber) return leftNumber > rightNumber ? 1 : -1;
    } else if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    else if (leftIdentifier !== rightIdentifier) return leftIdentifier > rightIdentifier ? 1 : -1;
  }
  return 0;
}

module.exports = { comparePackageVersions };

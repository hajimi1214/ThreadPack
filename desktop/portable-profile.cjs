const path = require('node:path');
const { spawnSync } = require('node:child_process');

function protectPortableProfileDirectory(directoryPath, { platform = process.platform, env = process.env } = {}) {
  if (platform !== 'win32' || !path.isAbsolute(directoryPath)) {
    throw new Error('The single-file portable data directory cannot be secured.');
  }
  const systemRoot = typeof env.SystemRoot === 'string' && path.isAbsolute(env.SystemRoot) ? env.SystemRoot : 'C:\Windows';
  const powershellPath = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const command = [
    "$ErrorActionPreference='Stop'",
    '$target = [System.IO.Path]::GetFullPath($env:THREADPACK_PORTABLE_DATA_PATH).TrimEnd([char]92, [char]47)',
    "$root=[System.IO.Path]::GetPathRoot($target)",
    "if (-not $root -or $target -eq $root.TrimEnd([char]92, [char]47)) { throw 'unsafe-root' }",
    '$currentSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
    "$systemSid = 'S-1-5-18'",
    "$administratorsSid = 'S-1-5-32-544'",
    '$allowedSids = @($currentSid, $systemSid, $administratorsSid)',
    '$created = -not [System.IO.Directory]::Exists($target)',
    '$parentDirectory = [System.IO.Path]::GetDirectoryName($target)',
    '$parentInfo = Get-Item -LiteralPath $parentDirectory -Force -ErrorAction SilentlyContinue',
    "if (-not $parentInfo -or -not $parentInfo.PSIsContainer -or ($parentInfo.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'unsafe-parent' }",
    "$cursor = if ($created) { [System.IO.Path]::GetDirectoryName($target) } else { $target }",
    'while ($cursor) {',
    '  if ([System.IO.Directory]::Exists($cursor)) {',
    '    $item = Get-Item -LiteralPath $cursor -Force',
    "    if (-not $item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'unsafe-ancestor' }",
    '  }',
    '  if ($cursor -eq $root) { break }',
    '  $parent = [System.IO.Path]::GetDirectoryName($cursor.TrimEnd([char]92))',
    "  if (-not $parent -or $parent -eq $cursor) { throw 'unsafe-ancestor' }",
    '  if ($cursor -eq $parentDirectory) {',
    '    $parentAcl = Get-Acl -LiteralPath $cursor',
    '    $writeMask = [int]([System.Security.AccessControl.FileSystemRights]::WriteData -bor [System.Security.AccessControl.FileSystemRights]::AppendData -bor [System.Security.AccessControl.FileSystemRights]::WriteAttributes -bor [System.Security.AccessControl.FileSystemRights]::WriteExtendedAttributes -bor [System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles -bor [System.Security.AccessControl.FileSystemRights]::Delete -bor [System.Security.AccessControl.FileSystemRights]::ChangePermissions -bor [System.Security.AccessControl.FileSystemRights]::TakeOwnership)',
    '    foreach ($parentRule in $parentAcl.Access) {',
    '      $parentSid = $parentRule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value',
    '      if ($parentRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $parentSid -notin $allowedSids -and (([int]$parentRule.FileSystemRights -band $writeMask) -ne 0)) { throw \'writable-ancestor\' }',
    '    }',
    '  }',
    '  $cursor = $parent',
    '}',
    'if ($created) { [System.IO.Directory]::CreateDirectory($target) | Out-Null }',
    '$item = Get-Item -LiteralPath $target -Force',
    "if (-not $item.PSIsContainer -or ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'unsafe-target' }",
    '$acl = Get-Acl -LiteralPath $target',
    '$ownerSid = $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value',
    "if ($ownerSid -ne $currentSid) { throw 'unexpected-owner' }",
    '$insecure = -not $acl.AreAccessRulesProtected',
    '$rightsBySid = @{}',
    'foreach ($rule in $acl.Access) {',
    '  $sidValue = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value',
    '  if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -or $rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sidValue -notin $allowedSids) { $insecure = $true }',
    '  if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) { $rightsBySid[$sidValue] = [int]$rightsBySid[$sidValue] -bor [int]$rule.FileSystemRights }',
    '}',
    '$fullControl = [int][System.Security.AccessControl.FileSystemRights]::FullControl',
    'foreach ($sidValue in $allowedSids) { if ((([int]$rightsBySid[$sidValue]) -band $fullControl) -ne $fullControl) { $insecure = $true } }',
    "if ($insecure -and -not $created -and @(Get-ChildItem -LiteralPath $target -Force).Count -gt 0) { throw 'insecure-nonempty-data' }",
    'if ($insecure) {',
    '  $acl.SetAccessRuleProtection($true, $false)',
    '  foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }',
    '  foreach ($sidValue in $allowedSids) {',
    '    $sid = [System.Security.Principal.SecurityIdentifier]::new($sidValue)',
    '    $inheritance = [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [System.Security.AccessControl.InheritanceFlags]::ObjectInherit',
    '    $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, [System.Security.AccessControl.FileSystemRights]::FullControl, $inheritance, [System.Security.AccessControl.PropagationFlags]::None, [System.Security.AccessControl.AccessControlType]::Allow)',
    '    [void]$acl.AddAccessRule($rule)',
    '  }',
    '  Set-Acl -LiteralPath $target -AclObject $acl',
    '}',
    '$verified = Get-Acl -LiteralPath $target',
    "if (-not $verified.AreAccessRulesProtected -or $verified.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $currentSid) { throw 'acl-verification-failed' }",
    '$verifiedRights = @{}',
    'foreach ($rule in $verified.Access) {',
    '  $sidValue = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value',
    "  if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -or $rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $sidValue -notin $allowedSids) { throw 'unexpected-grant' }",
    '  if ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) { $verifiedRights[$sidValue] = [int]$verifiedRights[$sidValue] -bor [int]$rule.FileSystemRights }',
    '}',
    "foreach ($sidValue in $allowedSids) { if ((([int]$verifiedRights[$sidValue]) -band $fullControl) -ne $fullControl) { throw 'missing-grant' } }",
    '$pendingDirectories = [System.Collections.Generic.Stack[string]]::new()',
    '$pendingDirectories.Push($target)',
    '$portableCapabilityRoots = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)',
    "$portableCapabilityDirectoryNames = @('Cache', 'Network', 'Shared Dictionary')",
    'while ($pendingDirectories.Count -gt 0) {',
    '  $directory = $pendingDirectories.Pop()',
    '  foreach ($child in Get-ChildItem -LiteralPath $directory -Force) {',
    "    if (($child.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'profile-reparse-point' }",
    '    $childAcl = Get-Acl -LiteralPath $child.FullName',
    '    $childRights = @{}',
    '    foreach ($childRule in $childAcl.Access) {',
    '      $childSid = $childRule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value',
    "      $isPortableCapabilitySid = $childSid -match '^S-1-15-3-1024-(?:[0-9]+-){7}[0-9]+$'",
    '      $isDirectPortableCapabilityGrant = $child.PSIsContainer -and $directory -eq $target -and $child.Name -in $portableCapabilityDirectoryNames',
    '      $isInheritedPortableCapabilityGrant = $childRule.IsInherited -and @($portableCapabilityRoots | Where-Object { $child.FullName.Equals($_, [System.StringComparison]::OrdinalIgnoreCase) -or $child.FullName.StartsWith($_ + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase) }).Count -gt 0',
    '      $childMask = [int]$childRule.FileSystemRights',
    '      $isScopedPortableCapabilityGrant = $isPortableCapabilitySid -and ($isDirectPortableCapabilityGrant -or $isInheritedPortableCapabilityGrant) -and $childRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $childMask -in @(-536805376, 1245631)',
    "      if ($childRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -or $childRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow -and $childSid -notin $allowedSids -and -not $isScopedPortableCapabilityGrant) { throw 'profile-unexpected-grant' }",
    '      if ($childRule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow) { $childRights[$childSid] = [int]$childRights[$childSid] -bor [int]$childRule.FileSystemRights }',
    '      if ($isScopedPortableCapabilityGrant -and $isDirectPortableCapabilityGrant) { [void]$portableCapabilityRoots.Add($child.FullName) }',
    '    }',
    '    foreach ($sidValue in $allowedSids) { if ((([int]$childRights[$sidValue]) -band $fullControl) -ne $fullControl) { throw \'profile-missing-grant\' } }',
    '    if ($child.PSIsContainer) { $pendingDirectories.Push($child.FullName) }',
    '  }',
    '}',
    "[Console]::Out.WriteLine('SECURED')",
  ].join('; ');
  const result = spawnSync(powershellPath, ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-OutputFormat', 'Text',
    '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
    encoding: 'utf8', timeout: 20_000, maxBuffer: 64 * 1024, windowsHide: true,
    env: { SystemRoot: env.SystemRoot || systemRoot, PATH: env.PATH || '', THREADPACK_PORTABLE_DATA_PATH: directoryPath },
  });
  if (result.error || result.status !== 0 || result.stdout?.trim() !== 'SECURED') {
    throw new Error('The single-file portable data directory permissions could not be secured.');
  }
  return directoryPath;
}

function resolvePortableProfilePath({ isPackaged, env = process.env, args = process.argv, executablePath = process.execPath }) {
  const portableExecutableFile = typeof env.PORTABLE_EXECUTABLE_FILE === 'string' && env.PORTABLE_EXECUTABLE_FILE.trim()
    ? env.PORTABLE_EXECUTABLE_FILE : '';
  if (portableExecutableFile) {
    if (!isPackaged) throw new Error('The single-file portable profile is available only in packaged builds.');
    const portableExecutableDirectory = typeof env.PORTABLE_EXECUTABLE_DIR === 'string'
      ? env.PORTABLE_EXECUTABLE_DIR : '';
    if (!path.isAbsolute(portableExecutableFile) || !path.isAbsolute(portableExecutableDirectory)) {
      throw new Error('The single-file portable executable paths must be absolute.');
    }
    const resolvedFile = path.resolve(portableExecutableFile);
    const resolvedDirectory = path.resolve(portableExecutableDirectory);
    if (path.relative(path.dirname(resolvedFile), resolvedDirectory) !== '') {
      throw new Error('The single-file portable executable directory does not match its path.');
    }
    return protectPortableProfileDirectory(path.join(resolvedDirectory, 'data'), { env });
  }

  const explicitlyRequested = env.THREADPACK_PORTABLE_PROFILE === '1' || args.includes('--threadpack-portable-profile');
  if (!explicitlyRequested) return null;
  if (!isPackaged) throw new Error('The portable profile is available only in packaged builds.');
  return path.join(path.dirname(executablePath), 'data');
}

module.exports = { protectPortableProfileDirectory, resolvePortableProfilePath };

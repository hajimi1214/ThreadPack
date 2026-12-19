# Windows portable directory

Build the Web/CLI artifacts first, then prepare a portable directory and ZIP outside the checkout:

```powershell
npm run build
npm run package:portable -- --out D:\ThreadPack-portable-v1.7.1 --node D:\runtimes\node.exe --zip D:\ThreadPack-portable-v1.7.1.zip
```

The `--node` input is explicit and must run on the packaging host and satisfy Node.js `>=20.19.0`, so the package does not silently depend on the builder's PATH or ship an incompatible runtime. The script validates every build input before changing an existing output, builds in a sibling staging directory, writes the offline HTML application, `ThreadPack-Open.cmd` browser launcher, `Launch-ThreadPack-Desktop.cmd` app-mode launcher, standalone CLI bundle, `threadpack.cmd` CLI launcher, selected `node.exe`, README/license notices, `PORTABLE-MANIFEST.json`, and `SHA256SUMS.txt`, then replaces outputs. `--zip` uses Windows PowerShell `Compress-Archive` on the staged directory. Existing outputs are preserved unless `--force` is explicit; failed staging leaves the prior output intact.

The manifest records every packaged file's byte count and SHA-256 digest; the checksum file also covers the manifest and launchers. Double-click `Launch-ThreadPack-Desktop.cmd` for the offline Web app. It prefers Edge, Chrome, Brave, Vivaldi or Chromium in app mode and can use Firefox with a separate protected profile; if none is detected it asks Windows to open the HTML in the default browser. `ThreadPack-Open.cmd` delegates to this same launcher, so supported Chromium paths and Firefox isolate browser data to the package's sibling `.data` directory (or the install marker's configured data directory). The default-browser fallback cannot guarantee an isolated profile; install Edge, Chrome, Brave, Vivaldi, Chromium or Firefox to keep the app's browser data in the protected location. Firefox does not provide the Chromium File System Access API used by live file sharing; local project storage and ordinary backup import/export remain available. Invoke `threadpack.cmd` with CLI arguments for command-line tasks. The included per-user install flow is described below; this is not an MSI/MSIX or a signed release, and owner authorization is required before distribution.

The package also includes the per-user PowerShell flow at the ZIP root: `Install-ThreadPack.cmd` / `Install-ThreadPack.ps1` and `Uninstall-ThreadPack.cmd` / `Uninstall-ThreadPack.ps1`. Run the installer with an explicit D-drive destination when C: is space constrained, for example:

```powershell
.\Install-ThreadPack.cmd -InstallDirectory D:\ThreadPack\Installed -NoShortcuts
```

The installer validates the portable manifest and SHA-256 list, stages a replacement, and refuses to overwrite unknown files. The uninstaller validates the install marker and package files and refuses to delete an install that contains user-added content. The CMD uninstaller returns after scheduling cleanup outside the install directory, so the directory disappears shortly after the command exits. This is a per-user PowerShell installer candidate, not an MSI/MSIX or signed desktop release.

## Nonstandard Chromium installation

If Edge, Chrome, Brave, Vivaldi or Chromium is installed outside the standard Windows locations, pass its executable to the desktop launcher to keep the app in its protected profile instead of using the unisolated system default browser:

```powershell
.\Launch-ThreadPack-Desktop.cmd -ChromiumPath 'D:\Apps\Browser\chrome.exe' -DataDirectory 'D:\ThreadPackData'
```

The launcher requires an existing regular executable and rejects symbolic links. Firefox is detected separately and uses its own protected profile.

## Authenticated MCP client bootstrap

From the installed or extracted portable directory, run Setup-ThreadPack-McpClient.cmd once to issue a project-scoped client credential and print a token-free JSON configuration snippet. Supply the exact local project backup and project ID; optional inbox and connection-log paths are passed explicitly. By default the client is read-only. Candidate-update and task-coordination permissions require explicit switches. For Codex, select TOML output. The default credential directory is `%USERPROFILE%\.threadpack-mcp\portable`; an existing client ID is not overwritten, so revoke it before re-issuing or choose another ID.

The setup flow asks the existing registry CLI to issue the credential, stores the credential payload encrypted for the current Windows user with DPAPI, and prints configuration that launches Run-ThreadPack-Mcp.ps1. It creates and protects its dedicated subdirectories without rewriting existing parent or credentials-directory ACLs; the registry ancestor policy remains enabled and may refuse an unsafe custom path. The payload binds the exact backup and registry paths used at setup, so the launcher rejects configuration drift to another project snapshot or credential registry. At runtime the launcher validates the credential’s client/project/environment/data-path binding, injects the token only into the child MCP process environment, and inherits the client’s standard handles for bidirectional JSON-RPC. The token is not embedded in client configuration, command arguments, launcher source, or normal output. The local credential directory is protected to the current user, SYSTEM and Administrators; do not copy its DPAPI file to another Windows user or device. This is at-rest protection, not protection from malicious code running as the same user. Uninstall removes the application directory but intentionally preserves separately stored MCP client credentials and registry records; revoke clients with threadpack.cmd mcp-client revoke --registry <registry> --id <client-id> before removing them if those credentials are no longer wanted.

Example for a read-only WorkBuddy client (replace paths and project ID with local values):

```powershell
.\Setup-ThreadPack-McpClient.cmd -ProjectId my-project -BackupPath D:\ThreadPack\my-project.jsonl -ClientId workbuddy
```

Paste the emitted snippet into the selected client configuration and restart it. This local bootstrap does not authenticate the external AI account or restrict other built-in filesystem tools; real WorkBuddy/Codex launch and task continuation still require end-user validation.

## Local launcher continuation probe

After setup, `threadpack mcp-client probe` starts the protected launcher, performs a read-only MCP `initialize` and `threadpack_project_context` call, then emits a bounded JSON receipt containing only project ID, snapshot version and authentication-boundary booleans. It never prints the token, launcher command, credential path or project content. Use `--previous-source-version <sha256> --require-source-change` after accepting a candidate to prove that a fresh shared snapshot was read; add `--expected-confirmed-fact-id <id>` to require that a selected fact is confirmed. The probe is a local ThreadPack handoff check, not proof that WorkBuddy/Codex loaded the configuration or authenticated its external account.

```powershell
.\threadpack.cmd mcp-client probe --launcher C:\Users\me\.threadpack-mcp\portable\credentials\Run-workbuddy-ThreadPack-Mcp.ps1 --credential C:\Users\me\.threadpack-mcp\portable\credentials\workbuddy.dpapi --registry C:\Users\me\.threadpack-mcp\portable\clients.json --backup D:\ThreadPack\project.jsonl --project-id my-project --id workbuddy --client-token-env THREADPACK_CLIENT_TOKEN
```

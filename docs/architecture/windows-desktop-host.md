# Windows desktop host decision

Status: candidate implementation in progress, 2026-12-09. This decision does not complete Stage 8 or real-client acceptance.

Use an optional Electron host to reuse the React application and, in a later increment, the existing Node registry core. Native Messaging would additionally require a browser extension, browser-specific registration and a native confirmation implementation. The PWA and CLI remain supported separately.

The initial host exposes only a capability query. Registry management must remain unavailable until native confirmation, exact-project binding, stale-intent rejection and secure secret delivery are implemented. Renderer content must never receive a general IPC, shell, filesystem or credential API. The host must reject unexpected IPC senders, navigation and new windows; use a sandboxed renderer with context isolation and no Node integration; and serve only bundled application resources.

Desktop storage is separate from browser/PWA storage. Do not silently scan or migrate browser profiles. Existing project backup/restore is the explicit transfer route; its desktop workflow requires validation before any migration claim.

This first increment is a source-run Windows candidate, not a signed installer. Signing, installer/update/uninstall behavior and Linux/macOS validation remain outstanding. Native credential confirmation and delivery are not supplied by merely embedding the web app. WorkBuddy authorization and real-client review blockers remain in force.

Sources: [Electron security](https://www.electronjs.org/docs/latest/tutorial/security), [Electron IPC](https://www.electronjs.org/docs/latest/tutorial/ipc), [Chrome Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). Electron 45.6.1 was resolved from npm on 2026-12-09. Context7 documentation lookup was unavailable because its monthly quota was exhausted; official documentation was fetched directly.

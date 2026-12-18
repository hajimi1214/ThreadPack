# Windows portable directory

Build the Web/CLI artifacts first, then prepare a portable directory and ZIP outside the checkout:

```powershell
npm run build
npm run package:portable -- --out D:\ThreadPack-portable-v1.7.1 --node D:\runtimes\node.exe --zip D:\ThreadPack-portable-v1.7.1.zip
```

The `--node` input is explicit and must run on the packaging host and satisfy Node.js `>=20.19.0`, so the package does not silently depend on the builder's PATH or ship an incompatible runtime. The script validates every build input before changing an existing output, builds in a sibling staging directory, writes the offline HTML application, `ThreadPack-Open.cmd` one-click browser launcher, standalone CLI bundle, `threadpack.cmd` CLI launcher, selected `node.exe`, README/license notices, `PORTABLE-MANIFEST.json`, and `SHA256SUMS.txt`, then replaces outputs. `--zip` uses Windows PowerShell `Compress-Archive` on the staged directory. Existing outputs are preserved unless `--force` is explicit; failed staging leaves the prior output intact.

The manifest records every packaged file's byte count and SHA-256 digest; the checksum file also covers the manifest and both launchers. Double-click `ThreadPack-Open.cmd` to open the versioned offline Web application; invoke `threadpack.cmd` with CLI arguments for command-line tasks. This is a portable directory/archive, not an installer or a signed release, and requires owner authorization before distribution.

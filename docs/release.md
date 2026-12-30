# First-Release Runbook

QuotaBar's first published GitHub Release is `v0.2.0`.

This runbook prepares future release artifacts, but it does not authorize
publishing. Create a public release only after a human approves the tag,
artifacts, release notes, and signing/notarization decision.

## Release Gates

Before tagging:

- Working tree is clean and based on `origin/main`.
- `npm run release:check` confirms the version matches in `package.json`,
  `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and
  `src-tauri/tauri.conf.json`.
- `CHANGELOG.md` has release notes outside `Unreleased`.
- README install, limitations, and troubleshooting sections match current
  behavior.
- Demo proof has been refreshed or explicitly accepted as current.
- No provider tokens, cookies, session files, or local auth material are present
  in the repository or release artifacts.
- CI is green on `main`.

## Changelog Maintenance

- Add a short, user-visible note to `CHANGELOG.md` under `Unreleased` with each
  behavior change. Describe the result, rather than copying commit messages.
- Before a release, move only the changes included in its tag into a
  `## X.Y.Z - YYYY-MM-DD` section. Keep pending changes under `Unreleased`.
- Use the same version section for GitHub Release notes, adding download,
  signing, verification, and known-limitations details as needed.
- Check the previous public tag when assigning historical changes to a version.
  A tagged but unpublished candidate is not a public release.
- Use a patch version for fixes, a minor version for new functionality, and a
  major version for breaking changes once the project reaches 1.0.

## Local Verification

Run from a clean checkout:

```bash
npm ci
npm run release:check
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --bundles app
```

Refresh the README demo screenshots only when the UI has changed:

```bash
npm run demo:screenshots
```

This captures a production build of the React UI with the illustrative mock
backend in `scripts/demo/mock_backend.mjs`. Keep every value invented; never
use provider credentials, sessions, account identifiers or real local records.
See `docs/demo-proof.md` for scope.

## Artifact Workflow

Use the `release-artifacts` workflow to produce downloadable bundles for
inspection:

```bash
gh workflow run release-artifacts.yml
```

The workflow uploads GitHub Actions artifacts only. It does not create tags,
publish GitHub Releases, or attach files to a public release.

Pushing a `v*` tag always builds macOS artifacts with Developer ID signing and
notarization. `workflow_dispatch` defaults to the same `developer-id` mode.
Pull requests stay `unsigned` so inspection builds do not require Apple
secrets. Unsigned artifacts must not be presented as a trusted public macOS
build. To force an unsigned inspection bundle from Actions:

```bash
gh workflow run release-artifacts.yml -f macos_signing=unsigned
```

The `developer-id` mode fails before building when any required secret is
missing. It imports the certificate into an ephemeral runner keychain, asks
Tauri to sign and notarize the app, verifies the resulting app with `codesign`,
Gatekeeper, and `stapler`, then removes the temporary certificate and key.

Tauri does not check whether stapling the app succeeded, so
`scripts/build_notarized_macos_dmg.sh` checks the app inside the DMG. When the
ticket is missing, it logs a workflow warning, retries the staple for up to ten
attempts on a writable copy of the DMG, then recompresses and re-signs it. It
does not bundle or notarize the app again, and each attempt logs the `stapler`
output, such as CloudKit error 68.

`stapler validate` also queries CloudKit and can fail on a valid ticket, so the
workflow retries it for up to ten attempts before failing the build.

Required GitHub Actions secrets:

- `APPLE_CERTIFICATE`: base64-encoded Developer ID Application `.p12` from your own Apple Developer team
- `APPLE_CERTIFICATE_PASSWORD`: password used when exporting the `.p12`
- `APPLE_SIGNING_IDENTITY`: `Developer ID Application: Your Name (TEAMID)`
- `APPLE_API_ISSUER`: App Store Connect API issuer ID
- `APPLE_API_KEY`: App Store Connect API key ID
- `APPLE_API_KEY_CONTENT`: base64-encoded App Store Connect `.p8` private key

Expected artifact contents:

- macOS Apple Silicon: `src-tauri/target/release/bundle/dmg/*_aarch64.dmg`
- macOS Intel: `src-tauri/target/release/bundle/dmg/*_x64.dmg`
- Windows: `src-tauri/target/release/bundle/msi/*.msi`
- Windows: `src-tauri/target/release/bundle/nsis/*.exe`
- Linux x64: `src-tauri/target/release/bundle/appimage/*.AppImage`

Every uploaded workflow artifact also contains a `SHA256SUMS` text file. Verify
downloaded macOS or Linux files from the directory containing the bundle:

```bash
shasum -a 256 -c SHA256SUMS.txt
```

On Linux, `sha256sum -c SHA256SUMS.txt` is also supported. On Windows, extract
`quotabar-windows-installers` and run these commands beside `SHA256SUMS-windows.txt`.
Compare each hash with the manifest entry for the same filename:

```powershell
Get-FileHash -Algorithm SHA256 .\nsis\*.exe
Get-FileHash -Algorithm SHA256 .\msi\*.msi
```

If you downloaded individual release files into one folder, omit the `nsis\` and
`msi\` prefixes.

For a local macOS smoke test, build the app bundle and install it:

```bash
npm run tauri build -- --bundles app
./scripts/reinstall_and_run.sh
```

## Publishing

Publishing is a separate human-gated step:

1. Confirm the candidate's signing mode in the workflow run. A public macOS
   release must use `developer-id`; `v*` tags always do. Unsigned builds are
   tester artifacts only.
2. Create an annotated tag only after the release notes are final. The tag
   run is the signed candidate.
3. Create the GitHub Release manually.
4. Attach the inspected bundles and their SHA-256 manifests to the release.
5. Record the release URL and the exact verification commands used.
6. Update `Casks/quotabar.rb` in
   [majiayu000/homebrew-tap](https://github.com/majiayu000/homebrew-tap): set
   `version` and both `sha256` values from the attached DMGs' SHA-256 manifest,
   then check `brew install --cask majiayu000/tap/quotabar` on a Mac.

Do not publish a release from an unreviewed workflow run.

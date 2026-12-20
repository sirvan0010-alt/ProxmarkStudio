# Android APK signing for personal forks

The upstream repository uses a private release-signing service. A personal fork does not have access to that service. Fork CI therefore produces debug-signed APKs unless the repository owner configures a persistent signing key.

The fork build workflow can sign both the ARM64 and universal APK artifacts with a user-owned keystore. The keystore and passwords must never be committed to Git.

## 1. Create a persistent keystore on Windows

Run in PowerShell on a computer you control. Keep the resulting file in a secure backup location.

```powershell
keytool -genkeypair -v `
  -keystore "$HOME\proxmarkstudio-release.jks" `
  -alias proxmarkstudio `
  -keyalg RSA `
  -keysize 3072 `
  -validity 10000 `
  -storetype JKS
```

Choose a strong keystore password and key password. Do not send either password to ChatGPT or include them in a repository file.

Create a Base64 value for the keystore:

```powershell
[Convert]::ToBase64String(
  [IO.File]::ReadAllBytes("$HOME\proxmarkstudio-release.jks")
) | Set-Clipboard
```

The clipboard now contains the Base64-encoded keystore. Paste it directly into the GitHub secret; do not save it in the repository.

## 2. Add four GitHub Actions secrets

Open the fork repository:

**Settings → Secrets and variables → Actions → New repository secret**

Create these secrets:

| Secret name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64 value copied above |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `proxmarkstudio` |
| `ANDROID_KEY_PASSWORD` | Password for the key alias |

Do not create similarly named repository variables; these values must be Actions secrets.

## 3. Build and verify

Run **Actions → Build → Run workflow** on the desired feature branch. The Android job signs the ARM64 and universal APKs when all four secrets are present, then verifies their signatures and prints the certificate fingerprints in the job log.

If the secrets are absent, the job intentionally leaves the CI debug signature in place and prints a warning.

The Android application ID is currently:

```text
com.rfidresearchgroup.proxmarkstudio
```

Keep this identifier unchanged for updates.

## 4. Important one-time migration

The APK currently installed from an earlier fork build was signed with a GitHub runner's debug certificate. Its private key is not available to this repository. A new persistent keystore therefore has a different certificate.

Before installing the first APK signed with the persistent key:

1. Export or otherwise back up any locally stored custom buttons and macros from the currently installed app.
2. Confirm the backups are readable.
3. Uninstall the current fork APK from Android.
4. Install the first APK signed with the persistent keystore.
5. Restore your buttons and macros.

This uninstall is a one-time migration. Future APKs signed with the same keystore can update the app in place, provided the application ID stays the same and the version code increases.

## 5. Protect the signing identity

- Keep at least two secure backups of the `.jks` file.
- Store passwords in a password manager.
- Never rotate or recreate the keystore casually. Android will reject updates signed with a different certificate.
- Do not expose signing secrets to untrusted pull-request workflows. The build workflow deliberately skips signing on `pull_request` events.
- Verify the certificate fingerprint in the Actions log after the first signed build and keep a record of it.

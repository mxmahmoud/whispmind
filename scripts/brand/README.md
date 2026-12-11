# Brand assets

The master drawings are in `assets/brand/`: `logo.svg` (app icon), `logo-maskable.svg` (Android/PWA
maskable icon), `mark.svg` (the mark alone, for use in the UI) and `social-preview.svg` (website preview).

Every icon and image the app, the desktop bundle and the website use is generated from them, in a
container:

```sh
docker build -f scripts/brand/Dockerfile --output type=local,dest=. .
```

The files are written at their final paths (`apps/web/public`, `apps/desktop/src-tauri/icons`,
`apps/desktop/launcher/logo.svg`, `site/src/assets/social-preview.png`). Review the diff and commit them.

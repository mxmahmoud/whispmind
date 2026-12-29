# Brand assets

The masters are in `assets/brand/` ([what is what](../../assets/brand/README.md)). Every icon and image that the web app,
the desktop, Android and iPhone apps and the pages in `site/` use is generated from them, in a container:

```sh
docker build -f scripts/brand/Dockerfile --output type=local,dest=. .
```

The files are written at their final paths. Review the diff and commit them. The step that generates them has no network,
and gives the same files again for the same masters and the same versions of the tools.

| Files | What they show | Format |
| --- | --- | --- |
| `apps/web/public/favicon.svg` | the bold shape on the tile | SVG |
| `apps/web/public/logo.webp`, `apps/desktop/launcher/logo.webp` | the picture, for the sign-in page and the launcher | WebP |
| `apps/web/public/icon-192.png`, `icon-512.webp` | the picture | PNG with 256 colours, WebP |
| `apps/web/public/apple-touch-icon.png`, `icon-maskable-512.png` | the picture without rim and round corners, which the system cuts itself | PNG with 256 colours |
| `apps/desktop/src-tauri/icons/` | the bold shape up to 48 pixels, the picture from 64 on | PNG in RGBA, ICO, ICNS |
| `apps/desktop/ios/icon/` | the picture without rim and round corners, for the iPhone and iPad app | PNG with 256 colours |
| `apps/desktop/android/icon/` | the picture for Android's icon, the bold shape for its themed icon | PNG with 256 colours, SVG |
| `apps/desktop/android/ic_notice.xml` | the bold shape, as the sign of a notification on Android | Android's vector |
| `site/src/assets/social-preview.jpg` | the link preview | JPEG |

- Tauri takes only PNGs in 8-bit RGBA. Those are reduced to 256 colours as well, which packs to about a third, and are
  then written in RGBA by `pack.mjs`, which also puts the `.ico` and the `.icns` together.
- `icon.json` in `apps/desktop/android/icon/` is written by hand: the Android build gives it to `tauri icon`.
- When the logo changes, raise the `?v=` in `apps/web/index.html`, `apps/web/public/manifest.webmanifest`,
  `apps/web/public/sw.js` and `apps/web/src/lib/branding.tsx`: browsers and installed apps may keep an icon for as long
  as its address stays the same.

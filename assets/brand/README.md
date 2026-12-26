# Whispmind logo (master files)

A bird and a face in profile, on a tile from teal to blue. The project's maintainer supplied the picture; it is under
the project's licence, like the rest of the repository.

- `logo.webp`: the picture on its tile (1024 x 1024, transparent outside the round corners). For 64 pixels and more: app
  icons, the sign-in page, the link preview.
- `drawing.webp`: the bird and the face without the tile (640 x 640), for icons that fill the whole square and are cut by
  the system: Android, iOS and the maskable icon of the web app. Its edges run out into the tile's colours; those stand in
  `scripts/brand/generate.sh`.
- `mark-small.svg`: the bold shape, drawn after the picture. On a tile of the same colours it is the logo below 64
  pixels (browser tab, sidebar, the small sizes of the app icons); alone, in one colour, it is Android's themed icon.
- `mark.svg`: the finer shape in one colour (`currentColor`), for large sizes. Nothing uses it yet.
- `social-preview.svg`: the link preview of the pages in `site/` (1280 x 640), which shows `logo.webp`.

The colours of the tile are `#3fd4c8`, `#2f8fbf` and `#1f56ae`, that of the bold shape on it `#effffd`. They belong to
the logo only: the interface keeps its neutral colours, and so do `theme_color` and `background_color` in the web app's
manifest, which colour the bars of the system and the screen shown while the app starts.

Every other size and format is generated from these files in a container; see `scripts/brand/README.md`.

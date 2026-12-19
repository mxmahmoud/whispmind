# Journal des modifications (français)

Traduction des notes de version de [CHANGELOG.md](../CHANGELOG.md), affichée dans la fenêtre « Quoi de neuf dans
Whispmind » après une mise à jour. Une version absente de ce fichier s'affiche en anglais.

## [5.0.1] - 2026-12-14

Whispmind 5.0.1 réunit les versions 5.0.0 et 5.0.1 de Nootion, dont les notes sont conservées telles que Nootion les a
écrites. Là où elles nomment Nootion, lisez Whispmind : les modèles s'exportent en fichiers
`.whispmind-template.json`, les thèmes en fichiers `.whispmind-theme.json`, et le menu de l'application de bureau est
Whispmind › Ouvrir le dossier des plugins. Les numéros tels que (#96) sont ceux du suivi des tickets de Nootion.

### Fixed

- Graphe sur téléphone et tablette : deux doigts zooment sur le graphe et un doigt le déplace, sans zoomer toute la
  page (Firefox sur Android, appli installée comprise). Lever un doigt pendant un zoom continue le déplacement, et un
  zoom n'ouvre plus la page sous le doigt (#96).
- Barre latérale sur téléphone : toucher une page ou un favori ne recharge plus parfois toute l'appli au lieu de
  l'ouvrir (Firefox sur Android, appli installée comprise). Sur écran tactile, les lignes ne se glissent plus, et un
  lien de l'appli lâché là où rien ne le prend n'est plus ouvert par le navigateur. Les favoris s'y rangent avec des
  flèches monter et descendre. Les pages se déplacent toujours depuis leur menu « … » (#95).
- Bases de données sur téléphone : la rangée d'onglets de vue et la barre d'outils n'élargissent plus la page, qui
  défilait alors de côté ; chacune défile dans sa propre bande (#94).

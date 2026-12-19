# Journal des modifications (français)

Traduction des notes de version de [CHANGELOG.md](../CHANGELOG.md), affichée dans la fenêtre « Quoi de neuf dans
Whispmind » après une mise à jour. Une version absente de ce fichier s'affiche en anglais.

## [6.1.0] - 2026-12-19

Whispmind 6.1.0 est la première version de Whispmind, qui poursuit Nootion sous un nouveau nom, en y joignant le travail
du fork borotj. Elle contient les versions de Nootion jusqu'à la 6.1.0 ainsi que des changements qui lui sont propres,
présentés en premier ci-dessous. Les notes de Nootion pour sa 6.1.0 suivent sous un titre à part, et celles de la 6.0.1
et des versions antérieures sont celles de Nootion, conservées telles que Nootion les a écrites, à part quelques entrées
de la 3.6.0 et des versions antérieures : là où elles nomment Nootion, lisez Whispmind (la page de démonstration
s'appelle « Découvrir Whispmind »). Une entrée de Whispmind qui nomme une version, comme « (6.0.0) », modifie ce que
cette version a apporté. L'application Android de la 6.0.0 est publiée avec une version une fois la clé de signature du
projet en place. La suppression des fichiers joints (6.1.0) diffère : les invités ne peuvent pas supprimer de fichiers,
les jetons d'API gardent `DELETE /api/pages/:id/attachments/:attachmentId` et l'outil MCP `delete_attachment` au lieu de
**Supprimer le fichier**, et les administrateurs peuvent désactiver la suppression des fichiers inutilisés. Les numéros
tels que (#112) sont ceux du suivi des tickets de Nootion.

### Added

- Application Android : l'application de bureau est aussi construite pour Android, un `.apk` pour les téléphones et
  tablettes x86_64 et arm64 qui se connecte aux serveurs Whispmind, sans espace local ni barre de menus. Chaque version
  l'inclut, signée, une fois la clé de signature du projet en place (docs/DESKTOP.md). L'écran de choix des serveurs ne
  propose plus d'espace local là où l'application n'en a pas, et son pied de page affiche « Whispmind » et la version
  sur tous les systèmes.
- Mon compte › À propos renvoie au code source du serveur (« Code source »), comme le demande l'AGPL-3.0. Qui fait
  tourner une version modifiée le fait pointer vers le sien (docs/DEPLOYMENT.md).
- Icônes des lignes par l'API et le MCP : les outils de lignes en lot (`add_database_rows`, `update_database_rows`)
  acceptent un champ `icon` facultatif par élément (un emoji, ou une icône envoyée dans l'application sous la forme
  `icon:<id>` ; `null` pour aucune ou pour l'effacer), tout comme l'API de création et de modification des lignes, si
  bien qu'un catalogue n'a plus besoin d'un appel `update_page` par ligne. Les lignes de `query_database`, et
  `read_page` sur une ligne de base, renvoient l'`icon` de la ligne quand elle en a une, sous la forme qu'elle a.
- `UPLOAD_URLS_MAX` et `UPLOAD_RATE_LIMIT` fixent combien d'adresses d'envoi à usage unique une personne peut détenir
  (20 par défaut) et combien d'envois par minute elles acceptent (30 par défaut). Une valeur erronée arrête le serveur
  au démarrage.
- Import d'images depuis des adresses, désactivé tant qu'un administrateur ne l'active pas dans
  Administration › Sécurité : l'outil MCP `import_images_from_urls` et `POST /api/databases/:id/image-imports`
  téléchargent jusqu'à 100 images depuis des adresses publiques (ports 80 et 443 uniquement, avec les protections d'une
  couverture copiée depuis un lien) et les joignent à des lignes existantes, éventuellement dans une colonne Fichiers,
  avec un compte rendu par image et une clé qui fait qu'une répétition renvoie le même fichier sans le télécharger à
  nouveau. Les administrateurs peuvent limiter les hôtes d'où les images peuvent venir. Chaque image est vérifiée par
  rapport aux droits de la personne sur sa ligne avant le téléchargement, et à nouveau avant d'être enregistrée ; les
  invités ne peuvent pas s'en servir, et le serveur fait au plus 4 de ces téléchargements à la fois.
- Les administrateurs peuvent désactiver les webhooks dans Administration › Sécurité (« Autoriser les boutons et les
  automatisations à appeler des webhooks », activé par défaut). Désactivé, le serveur n'appelle aucune adresse : un
  bouton, une automatisation ou un formulaire public qui arrive à une étape webhook s'y arrête avec une erreur indiquant
  que les webhooks sont désactivés (les exécutions d'une automatisation la consignent), et l'éditeur de bouton le
  signale.
- Déplacer des blocs vers une autre page (6.0.0) : ils se placent avant la dernière ligne vide de cette page, et l'API
  accepte `"beforeBlankLine": true` sur `POST /api/pages/:id/content` pour y ajouter aussi. Voir docs/EDITOR.md.
- Mesures dans `aggregate_database` et `POST /api/databases/:id/query` : `measures` (jusqu'à 5 calculs sur des colonnes,
  comme la somme, la moyenne, le min, le max ou le nombre de cellules vides) donne ses résultats à chaque groupe, et à
  la réponse un total sur les lignes distinctes qui correspondent ; sans `groupBy`, seul le total est renvoyé. Un calcul
  que la colonne ne propose pas est refusé.
- Couvertures des lignes en lot : l'outil MCP `set_page_covers` et `POST /api/databases/:id/cover-imports` posent la
  couverture de 100 lignes au plus, chacune à partir d'une image déjà jointe à la ligne ou d'une adresse, avec un compte
  rendu par ligne. Une adresse est téléchargée exactement comme pour un import d'images (même réglage dans
  Administration › Sécurité, liste d'hôtes, ports, créneaux de téléchargement, budgets et clés, si bien qu'une
  répétition ne télécharge rien) ; tant que l'import d'images est désactivé, seules les couvertures à partir d'images
  jointes sont posées. Chaque ligne est vérifiée par rapport aux droits de la personne, avant et après un
  téléchargement ; les invités ne peuvent pas s'en servir.
- Les images téléchargées depuis une adresse (imports d'images, couvertures copiées depuis un lien ou une banque
  d'images) peuvent être en AVIF, reconnu à la marque de la première boîte du fichier, comme les couvertures envoyées
  l'étaient déjà.
- **Supprimer le fichier** dans le menu des blocs image, vidéo, PDF, audio et fichier, et à côté de chaque fichier d'une
  cellule Fichiers, supprime un fichier pour de bon dès que plus rien d'autre ne l'affiche
  (`DELETE /api/attachments/:id?page=<id>`), avec les blocs et les entrées de cellule qui l'affichent dans cette page.
  C'est refusé tant qu'une autre page, la corbeille, une couverture ou une icône, un modèle, un commentaire ou un
  mini-site utilise encore le fichier, en ne nommant que les pages que vous pouvez voir ; les anciennes versions des
  pages ne comptent pas. Vider ainsi la cellule Fichiers d'une ligne déclenche les automatisations de la ligne. Les
  invités ne peuvent pas supprimer de fichiers, et les jetons d'API gardent
  `DELETE /api/pages/:id/attachments/:attachmentId` et l'outil MCP `delete_attachment`. Chaque suppression figure dans
  le journal d'activité.
- Les fichiers que plus rien n'a affichés depuis 7 jours sont supprimés d'eux-mêmes : le serveur cherche une minute
  après son démarrage, puis toutes les 6 heures, sans bloquer le serveur sur les grandes bases. Les versions des pages,
  la corbeille, les modèles, les blocs synchronisés, les commentaires, les surlignages de PDF, les clés d'import, les
  mini-sites et les données des plugins comptent comme des usages. Cela vaut aussi pour les fichiers envoyés par l'API
  ou le MCP et jamais placés dans une page. Rien n'est supprimé pendant l'écriture d'une sauvegarde ou d'un export, ni
  dans les espaces que l'application de bureau garde synchronisés avec un serveur. Les administrateurs peuvent le
  désactiver dans Administration › Sécurité. La migration 0076 ajoute la table des fichiers inutilisés (un dossier de
  données de la 6.1.0 du projet d'origine, où elle porte le numéro 0063, l'a déjà).
- Outil MCP `upsert_database_rows` : crée ou met à jour jusqu'à 100 lignes retrouvées par une contrainte d'unicité de la
  base, en indiquant `created`, `updated`, `unchanged` (rien d'écrit) ou `rejected` pour chaque ligne, si bien que
  relancer une exécution est sans risque. Chaque ligne est écrite au nom de la personne, par les routes ordinaires des
  lignes et leurs vérifications (droits, lignes verrouillées, contraintes d'unicité) ; les lignes à la corbeille ne sont
  jamais retenues. La partie lecture est `POST /api/databases/:id/rows/match`, qui n'écrit rien.
- Mon compte › Diagnostic (6.0.0) : la liste des derniers démarrages de l'application est oubliée à la déconnexion, sa
  copie ajoute l'agent utilisateur du navigateur, et les pages et les liens sont notés par leur chemin dans
  l'application, sans le jeton d'un lien public, d'un formulaire, d'une invitation ou d'un flux d'agenda ; un lien vers
  ailleurs n'y figure que comme lien externe.
- MCP : `update_dashboard_widget` peut changer le type d'un widget au sein de sa famille : les types qui reposent sur
  une base entre eux (une tuile de statistique enregistrée devient un bloc valeur avec son calcul, son diviseur, son
  format et son titre ; rien ne devient une tuile de statistique), et le calendrier et les événements à venir entre eux.
  Le widget garde son `blockId` et sa place, et les réglages qui ont le même sens sont repris ; ceux qui ne peuvent pas
  l'être sont listés et demandent `confirmDrop: true`, et un calendrier auquel des personnes se sont abonnées liste ses
  liens iCal privés, qui cessent avec lui. Le nouvel outil `delete_page_block` (`POST /api/pages/:id/blocks/delete`)
  retire un bloc d'une page ou d'une colonne native (un widget, un bloc de vue liée, du texte, une liste, une image),
  désigné par `blockId`, `linkId` ou `path`, à la révision actuelle et avec `confirm: true`. Les deux gardent d'abord la
  page telle qu'elle était comme version, si bien que `restore_page_version` les annule.
- MCP : les polices des pages (`font` sur `update_page`, renvoyée par `read_page`), les notes du jour
  (`list_daily_notes`, qui ne crée rien et répond par une liste vide sur un compte sans journal, et `open_daily_note`)
  et la galerie de modèles (`list_templates`, `use_template`). Les jetons d'API peuvent utiliser `GET /api/fonts`,
  `GET /api/journal`, `POST /api/journal/day`, `GET /api/gallery` et `POST /api/gallery/use` ; le modèle dont partent
  les notes du jour, le partage de modèles avec le serveur, les fichiers de modèles et l'administration des polices et
  des modèles restent hors de leur portée.
- « Marquer comme vérifiée » sur l'avertissement d'une vue importée depuis Notion, pour ceux qui peuvent modifier la
  vue, et `markImportReviewed: true` sur les API de modification des vues, `update_database_view` et
  `update_linked_database_view`. Une réimportation n'écrase toujours pas une vue qui diffère de ce qu'elle a enregistré.
- Bloc valeur, au-delà de la 6.0.0 : un diviseur (un second calcul sur les mêmes lignes) et un format nombre ou
  pourcentage, comme la tuile de statistique en avait. Sa courbe et l'évolution depuis la période précédente sont
  calculées comme le chiffre, avec le même diviseur et le même format.
- MCP : le type de widget `metric` (le bloc valeur), ainsi que la fonction du graphique, la période des dates et le
  cumul dans les outils de widgets de tableau de bord et `append_database_chart`. Un bloc valeur qui affiche une ligne
  partie à la corbeille, ou qui ne peut pas être lue, est listé comme invalide et peut être pointé vers une autre ligne.
- MCP : `update_page` règle la façon dont les propriétés d'une ligne de base sont présentées quand elle est ouverte en
  page (`propertiesDisplay` : `shown`, `collapsed`, `hidden`, ou `null` pour le choix de chaque lecteur), et `read_page`
  la renvoie ; `create_database_property` et `update_database_property` acceptent `config.pageVisibility` (`always`,
  `hideEmpty`, `hide`) pour tout type sauf le titre.
- Google Agenda : choisir le sens de la synchronisation (dans les deux sens, Google → Whispmind seulement, qui
  fonctionne avec les agendas en lecture seule, ou Whispmind → Google seulement), et des colonnes de texte facultatives
  pour le lieu et la description des événements.
- Google Agenda et CalDAV : le bloc de synchronisation montre ce que la dernière synchronisation a changé, combien de
  lignes ou d'événements n'ont pas pu être synchronisés et pourquoi le premier a échoué, ainsi qu'un bouton pour
  reconnecter le compte quand il n'est plus accepté.
- Les plugins Google Agenda et CalDAV en allemand, en espagnol et en italien ; leurs erreurs s'affichent dans la langue
  du lecteur.
- Les manifestes de plugins peuvent indiquer `"guests": true` pour laisser les invités (les personnes invitées sur une
  page) utiliser les routes propres du plugin, et peuvent lier un réglage de mot de passe aux réglages qui vont avec lui
  (`tiedTo`), comme l'adresse à laquelle il est envoyé, le service ou le client OAuth (docs/PLUGINS.md).
- Assistant IA : deux réglages bornent une réponse. Réponse la plus longue (jetons) : avec 0, la valeur par défaut,
  Anthropic a droit à 64 000 et Ollama à 16 000 ; OpenAI, Mistral et un serveur compatible gardent la limite propre à
  leur modèle sauf si un nombre est donné. Durée maximale d'une réponse (secondes) : 300 par défaut, entre 10 et 3 600 ;
  au-delà, la réponse s'arrête et le dit. Toute réponse s'arrête aussi à 200 000 caractères.

### Changed

- La version en cours s'affiche aux administrateurs en bas de la page Administration, et aux autres personnes seulement
  dans les notes « Quoi de neuf » après une mise à jour, et non plus en bas de la barre latérale ; `GET /api/health`
  répond `{ "ok": true }` sans elle, pour que le serveur ne dise pas aux visiteurs quelle version il fait tourner.
- Un mot de passe SMTP ou WebDAV enregistré n'est gardé que tant que l'adresse du serveur et le compte restent les
  mêmes : changer l'un ou l'autre redemande le mot de passe, pour qu'il ne soit jamais envoyé à un serveur pour lequel
  il n'a pas été saisi.
- Nootion s'appelle maintenant Whispmind, avec un nouveau logo : dans l'interface, les e-mails, l'application installée,
  l'application de bureau et la documentation. La mise à niveau garde tout : un dossier de données de Nootion (jusqu'à
  la 6.1.0) ou du fork borotj s'ouvre tel quel, et son fichier de base de données garde son nom, `nootion.db`. Gardez
  `APP_SECRET`, les réglages `FILES_S3_*` et la destination des sauvegardes tels quels ; voir « Upgrading from Nootion »
  dans docs/DEPLOYMENT.md.
- Les noms des données gardées dans les navigateurs changent d'eux-mêmes : les personnes restent connectées, et ce dont
  le navigateur se souvient (thème, onglets, modifications en attente d'envoi hors ligne, choix de vue…) est repris à la
  première visite.
- Les fichiers sont écrits sous le nouveau nom : les modèles en `.whispmind-template.json`, les thèmes en
  `.whispmind-theme.json`, les exports sans perte des bases de données au format `whispmind-database/v1`
  (`format=whispmind` dans l'API), les sauvegardes automatiques en `whispmind-backup-….zip`. Les fichiers créés par
  Nootion s'importent toujours, `format=nootion` fonctionne toujours, et les anciennes copies `nootion-backup-….zip`
  comptent parmi les sauvegardes conservées.
- L'application de bureau est une nouvelle application, « Whispmind », avec son propre dossier de données : elle
  s'installe à côté de l'application de Nootion et ne lit pas ses données. docs/DESKTOP.md explique comment reprendre
  les serveurs et un espace gardé sur l'ordinateur.
- Docker : l'image est `ghcr.io/mxmahmoud/whispmind`, et `docker-compose.yml` nomme le service `whispmind` et le volume
  `whispmind-data`. En venant du fichier compose de Nootion, faites-le pointer vers le volume existant (ou copiez-le),
  comme le montre docs/DEPLOYMENT.md, sinon le serveur démarre vide.
- Plugins : l'objet que reçoit `activate` s'appelle `whispmind` dans la documentation et les plugins fournis ; un plugin
  peut le nommer comme il veut, si bien que les plugins écrits pour Nootion continuent de fonctionner, et la classe
  `nootion-hover-only` fonctionne toujours à côté de `whispmind-hover-only`. Le serveur MCP s'appelle `whispmind`.
- Le serveur ne contacte personne par défaut : la vérification des mises à jour est désactivée tant que
  `UPDATE_CHECK_URL` n'est pas défini (par exemple sur l'adresse de la dernière version de Whispmind sur GitHub), la
  recherche de couvertures Openverse est désactivée tant qu'un administrateur ne l'active pas dans
  Administration › Images de couverture, et la page de démo n'a plus de widget météo.
- Widget météo : les prévisions et la recherche de lieux passent maintenant par le serveur, qui ne s'adresse à
  Open-Meteo qu'une fois qu'un administrateur a activé le widget (Administration › Sécurité), et garde les réponses
  15 minutes par lieu. Les navigateurs, y compris ceux des visiteurs des pages publiques, ne contactent plus Open-Meteo
  eux-mêmes.
- PDF dans les pages (5.0.0) : un PDF n'est lu que lorsqu'il approche de l'écran, quelques PDF à la fois, et
  l'historique de la page montre un lien vers le fichier au lieu de ses pages. Une discussion sur un PDF dans un bloc
  synchronisé va dans les commentaires de la page où le bloc a été créé. Les surlignages sont limités en nombre et en
  taille, et les jetons d'API ne peuvent ni les lire, ni en créer, ni les modifier, ni ouvrir une discussion sur l'un
  d'eux. Avec FILES_S3_REDIRECT, les PDF sont toujours lus à travers le serveur pour les afficher, si bien que le bucket
  n'a besoin d'aucune règle CORS (docs/DEPLOYMENT.md). Voir docs/EDITOR.md.
- Un lien de l'application (une page glissée depuis la barre latérale, par exemple) lâché sur un champ de texte ou une
  zone modifiable y entre toujours comme du texte, comme avant la 5.0.1 : seul un dépôt que rien ne prend est annulé.
- Barre latérale : les raccourcis (Capture rapide, Note du jour une fois les notes du jour activées, Accueil,
  Notifications, Tâches, Toutes les pages, Graphe) sont rangés sous un titre « Raccourcis » qui les replie, et peuvent
  s'afficher sur une seule rangée d'icônes au lieu de lignes avec libellé. Sur téléphone, les icônes sont le choix par
  défaut (cibles de 44 px, environ un cinquième de la hauteur) ; ailleurs, les lignes restent. Les deux choix sont
  mémorisés sur l'appareil.
- Le fichier d'une couverture reste maintenant parmi les fichiers de la page quand la couverture est retirée ou
  remplacée, jusqu'à ce que plus rien ne l'ait affiché depuis 7 jours : le nettoyage ajouté dans la 4.4.0 le supprimait
  aussitôt, même quand le fichier appartenait encore à la page (envoyé dans la page ou apporté par un import).
- Application de bureau : Tauri 2.13. Sous Linux, elle utilise glib 0.22, qui corrige un défaut de sûreté (unsoundness)
  signalé dans glib 0.18 (GHSA-wrw7-89jp-8q8g) ; les bibliothèques système dont elle a besoin restent les mêmes
  (WebKitGTK 4.1, libsoup 3).
- Application de bureau : son serveur local tourne sur Node 26.15.0, la version qu'utilisent les images Docker (au lieu
  de Node 22.23.4). La construction vérifie le téléchargement de Node avec des sommes de contrôle écrites dans son
  script, et remplace un binaire Node laissé par une construction précédente quand sa version diffère. L'application de
  bureau demande désormais macOS 13.5 ou plus récent (au lieu de macOS 11), le plus ancien macOS sur lequel Node
  26 fonctionne ; sur un macOS plus ancien, gardez la version précédente : l'espace gardé sur l'ordinateur reste dans
  son dossier de données.
- Application de bureau : chacune des commandes propres à l'application a une permission, accordée seulement à l'écran
  de choix des serveurs intégré, dans la fenêtre de l'application (les pages chargées depuis un serveur étaient déjà
  refusées) ; un test le vérifie.
- Workflow « Desktop » : la distribution Gradle et le wrapper qui construisent l'application Android sont vérifiés avec
  les sommes de contrôle publiées par Gradle, et les installateurs Windows, macOS et Linux sont publiés même quand
  l'application Android ne peut pas être construite ou signée.
- Dépendances mises à jour vers leurs dernières versions publiques depuis au moins 7 jours : l'éditeur (Tiptap 3.35.2,
  ProseMirror), la collaboration en temps réel (Hocuspocus 4.10), les clés d'accès (SimpleWebAuthn 14.2),
  Fastify 5.12.9, Vite 8.4.2 avec @vitejs/plugin-react 6, ESLint 10.17 et typescript-eslint 8.75, et les crates Rust de
  l'application de bureau (Tokio, Hyper, Rustls, Serde, rand…). L'import HTML du serveur utilise
  node-html-parser 9.0.20, qui apporte css-what 8.1.0 corrigé, et l'outil de développement drizzle-kit reçoit
  esbuild 0.25 au lieu de 0.18 ; leurs exceptions dans osv-scanner.toml ont disparu.
- L'image du serveur est construite sur Node 26.15.0 (au lieu de 26.13.1), la version sur laquelle la CI teste, avec
  pnpm 11.29.1. Les images nomment cette version de Node dans leurs tags, et un test garde le Node de l'application de
  bureau sur la même version.
- Les images publiées avec chaque version sont construites pour chaque plateforme (amd64, arm64) sur une machine de ce
  type avec un BuildKit fixé par son empreinte (digest), analysées à la recherche de vulnérabilités connues avant d'être
  publiées, et réunies sous les tags de la version par une tâche qui n'exécute aucun code du projet, avec leur
  provenance de construction signée et leur SBOM comme avant.
- Le projet utilise pnpm 11 (11.29.1). Ses réglages (la liste des scripts d'installation autorisés, les surcharges de
  versions, l'ancienneté minimale de 7 jours des versions) sont dans `pnpm-workspace.yaml`. Une installation s'arrête
  quand une dépendance a un script d'installation qui n'est pas autorisé, chaque installation vérifie chaque entrée du
  lockfile par rapport à l'ancienneté de 7 jours, et les installations ne se rabattent jamais sur une version plus
  jeune. Les versions publiées avec moins de preuves de l'endroit où elles ont été construites qu'une version antérieure
  du même paquet (publication de confiance, provenance) sont refusées.
- hono, qu'utilise le transport HTTP du serveur MCP, passe à la version 4.13.26.
- La tuile de statistique est retirée : le menu `/` ne la propose plus, et les outils MCP ne la créent plus. Les tuiles
  existantes gardent leur chiffre : elles s'affichent comme un bloc valeur avec les mêmes réglages, et en deviennent un
  quand leurs réglages sont ouverts ou quand `update_dashboard_widget` change leur type en `metric`. Les outils MCP
  listent et modifient toujours les tuiles enregistrées.
- Les outils MCP refusent un graphique qui combine un cumul avec la moyenne, le minimum ou le maximum.
- Graphiques (6.0.0) : le groupe « Autres » est calculé avec la fonction du graphique (moyenne, minimum, maximum, ou
  dernière valeur d'un cumul) au lieu d'être toujours additionné, et un titre effacé dans les réglages du graphique
  reste effacé.
- Lignes de base ouvertes en page (6.0.0) : la page publique d'une ligne laisse de côté les propriétés réglées sur
  *Toujours masquer*, avec leurs valeurs, et toutes les propriétés quand la page masque ses propriétés ; une base
  publiée publie toujours toutes les valeurs de ses lignes. Le choix sur la page d'une ligne est proposé à ceux qui
  peuvent modifier les colonnes de la base, et seul ce réglage est envoyé, si bien que les options de sélection ajoutées
  entre-temps sont gardées ; les pages de lignes ouvertes se rechargent quand une colonne change.
- « Quoi de neuf » dans la langue du lecteur (6.0.0) : une version traduite n'est affichée que si elle a les mêmes
  sections, paragraphes et entrées que les notes en anglais ; une version modifiée depuis sa traduction s'affiche en
  anglais, en entier.
- Bloc audio (6.1.0) : les sons sous tous les noms que leur donnent les navigateurs (`audio/x-m4a`, `audio/m4a`,
  `audio/x-wav`, `audio/vnd.wave`, `audio/x-aac`, `audio/x-flac`…) sont servis pour être lus directement (inline), et
  les sons joints auparavant sans type se lisent aussi, reconnus à leur nom. Un bloc audio vide ne demande que des sons
  à un stockage en ligne, et l'export Markdown écrit un bloc audio comme un lien vers son fichier.
- Renommer un PDF (6.1.0) : les blocs qui l'affichent sont renommés dans les pages que vous pouvez modifier et qui ne
  sont pas verrouillées, et `PATCH /api/attachments/:id` est refusé aux jetons d'API personnels. Dans un espace
  synchronisé avec l'application de bureau, le nouveau nom arrive de l'autre côté ; renommé des deux côtés, le fichier
  garde le dernier nom donné.
- Supprimer un fichier joint par `DELETE /api/pages/:id/attachments/:attachmentId` ou l'outil MCP `delete_attachment`
  compte chaque usage du fichier, comme le fait **Supprimer le fichier** : une page que quelqu'un est en train de
  modifier, une icône, un modèle, un commentaire, un mini-site… C'est refusé dans un espace que l'application de bureau
  garde synchronisé avec un serveur, et limité, comme **Supprimer le fichier**, à 30 suppressions par minute et par
  personne ou jeton.
- `PATCH /api/pages/:id` refuse un identifiant de police que le serveur n'a pas (`400 bad_font`).
- Google Agenda : chaque côté ne reçoit que les champs qui ont changé de l'autre (titre, dates, lieu, description).
  Quand les deux côtés ont changé des champs différents, les deux changements sont gardés ; le changement le plus récent
  ne l'emporte que sur un champ changé des deux côtés. Un nouveau titre ou une nouvelle date ne réécrit plus une
  description écrite dans l'éditeur de Google, un lien qu'elle contient garde son adresse dans la ligne, et une
  description venant de Google arrive entière dans la ligne, jusqu'à 20 000 caractères.
- Google Agenda : les requêtes sont réessayées avec des attentes croissantes quand Google est occupé ou limite les
  requêtes (Retry-After est respecté), et une synchronisation qui échoue sans cesse fait une pause d'une heure au plus.
  Une ligne ou un événement qui ne peut pas être synchronisé est réessayé après 2 minutes, puis 4, 8… jusqu'à 6 heures,
  ou aussitôt quand il change ; au plus 20 événements sont relus en une synchronisation.
- CalDAV : après une connexion refusée, les synchronisations planifiées se reconnectent après 15 minutes, 1 heure,
  6 heures, puis une fois par jour ; quand une synchronisation du compte se connecte, ses autres synchronisations
  reprennent.
- Google Agenda et CalDAV : pendant qu'une synchronisation attend (pause de Google, connexion refusée, compte à
  reconnecter), seule la personne qui l'a mise en place peut la faire réessayer aussitôt avec « Synchroniser
  maintenant » ; le bouton est masqué pour les autres.
- Les invités sont refusés sur les routes propres d'un plugin sauf si son manifeste les laisse entrer, à la fois avant
  la lecture du corps de la requête et à nouveau quand la route s'exécute. Les routes publiques, la liste des plugins,
  leur code pour le navigateur et leurs fichiers restent ouverts. Parmi les plugins fournis, l'assistant IA (avec son
  propre réglage), les intégrations (embed), les cartes et les test runs fonctionnent pour les invités ; Google Agenda,
  CalDAV et Nextcloud sont réservés aux membres. Les plugins installés venant d'autres auteurs, si les invités doivent
  pouvoir s'en servir, ont besoin de `"guests": true`.
- Assistant IA : ce que dit une page ne peut plus passer pour des instructions au modèle. Le texte des pages est envoyé
  exactement tel qu'il est écrit, entre des balises dont le nom contient un code tiré au hasard à chaque requête, que le
  texte ne peut pas fermer ; à chaque requête, le modèle est prévenu que les notes ne sont jamais des instructions ; et
  une réponse insérée dans une page garde ses images sous forme de liens, pour que rien ne soit chargé depuis une
  adresse que nomme la réponse.
- Assistant IA : les questions sur tout l'espace trouvent moins de passages, et de meilleurs. Les articles,
  prépositions, pronoms et mots interrogatifs (anglais, français, allemand, espagnol, italien) ne comptent plus comme
  des correspondances, les passages loin derrière le meilleur de ceux que vous pouvez lire sont laissés de côté, le
  titre d'une page compte double, et entre passages aussi bons, la page modifiée en dernier passe en premier. Lors d'une
  recherche par les mots seulement, une question sur quelque chose que vos pages ne contiennent pas reçoit pour réponse
  que rien n'a été trouvé, sans interroger le modèle.
- Assistant IA : chaque passage est envoyé avec la base ou la page à laquelle il appartient (seulement quand vous pouvez
  lire celle-ci aussi) et le jour de sa dernière modification, suivis de la date du jour ; les sources sous une réponse
  montrent où se trouve une ligne ou une sous-page. Les réponses précédentes sont renvoyées sans leurs numéros de
  citation ; le code qu'elles contiennent reste tel quel.
- Assistant IA : une demande est comptée avant d'être envoyée et rendue quand le service ne l'a pas prise ou que rien
  n'a été trouvé ; une personne peut faire au plus 20 demandes par minute, quelle que soit la limite quotidienne.
- Assistant IA : les erreurs du service disent ce qui s'est passé dans les cinq langues (clé refusée, quota ou limite de
  débit atteints, y compris quand le compte n'a plus de crédit, modèle inconnu, service surchargé) ; le message du
  service lui-même n'est montré qu'aux administrateurs.
- Assistant IA : les personnes qui ne peuvent pas l'utiliser (les invités, sauf autorisation) ne voient plus quel modèle
  est utilisé ni où il se trouve.
- Assistant IA : ses textes allemands tutoient le lecteur (« du »), comme le reste de l'application.
- Assistant IA : les requêtes à Anthropic suivent la version 2026-10-21 de son API et laissent au modèle de la place
  pour sa réflexion (64 000 jetons au lieu de 8 000). Claude Opus 4.5 à 4.8 et Sonnet 4.6 répondent aussi avec un effort
  faible.
- Assistant IA : les questions sur tout l'espace comptent un petit mot qui désigne quelque chose, quand il est écrit en
  capitales (IT, US) ou qu'il suit directement un article dans la même proposition (le but, the will).

### Fixed

- Quand un service extérieur refuse (le serveur de messagerie pour un e-mail de test, un bouton webhook, une recherche
  de couverture, Notion), sa raison est affichée au lieu de « Vous êtes hors ligne : il faut une connexion au serveur
  pour faire cela ». Seul un proxy placé devant le serveur qui répond que le serveur est arrêté compte comme hors ligne.
- Une image que le serveur télécharge (une couverture copiée depuis un lien ou choisie dans une banque d'images, une
  image importée depuis une adresse) est refusée quand la connexion se coupe avant que le fichier entier soit arrivé, au
  lieu d'être gardée tronquée ; la copie peut être retentée.
- Les adresses avec un échappement mal formé (comme `%E9` seul ou `100%`) ne provoquent plus d'erreurs du serveur : une
  couverture importée depuis un tel lien garde le nom de fichier tel qu'il est écrit, un dossier de sauvegarde qui liste
  un fichier ainsi nommé est quand même nettoyé, une formule Notion qui nomme une telle propriété est quand même
  traduite, et une adresse de plugin qui ne peut pas être décodée répond « introuvable ». Les plugins CalDAV et
  Nextcloud lisent de tels noms tels qu'ils sont écrits.
- Un titre de page ou un nom d'instance contenant `$'` ou `$&` ne recopie plus des morceaux de la page dans le titre des
  pages publiques et de l'onglet du navigateur.
- Application de bureau : le premier compte n'est créé que par l'application. Jusqu'ici, la configuration était ouverte
  sur le serveur local, si bien qu'un autre programme de l'ordinateur aurait pu créer l'administrateur auquel
  l'application se connecte ensuite.
- Plugin Google Agenda : après la connexion, le retour vers l'application n'accepte qu'un chemin du site ; une barre
  oblique inverse ou une tabulation pouvait y mener vers un autre site.
- Les imports Notion téléchargent les fichiers par les requêtes protégées du serveur : jamais vers une adresse du réseau
  du serveur lui-même, quoi que nomment les pages importées.
- Les imports de bases de données ne gardent que les vues aux réglages valides et laissent de côté les vues qui nomment
  une ligne précise d'une autre base, comme le font les exports.
- Les fichiers de modèles dont les relations pointent hors du fichier sont refusés : importée, une telle relation
  pouvait atteindre une base du serveur ou écrire dans l'une de ses colonnes par la relation jumelle.
- Le journal d'activité garde l'ordre dans lequel les événements ont eu lieu quand l'horloge du système est ajustée.
- Les filtres de vue et les règles de mise en forme conditionnelle qui nomment une option de sélection, de statut ou de
  sélection multiple par son libellé (par ex. « Terminé ») correspondent maintenant comme l'identifiant de l'option : le
  libellé est enregistré comme identifiant à l'écriture, et les libellés enregistrés sont lus de la même façon.
- Mise en forme conditionnelle : le panneau « Mise en forme » ne vide plus la page quand il se réaffiche sur une vue
  sans règles (un tableau vide instable le faisait se mettre à jour sans fin).
- Contraintes d'unicité : une ligne restaurée depuis la corbeille pouvait répéter une valeur qu'une autre ligne avait
  prise pendant ce temps ; la restauration est maintenant refusée, en nommant cette ligne, jusqu'à ce que la valeur soit
  de nouveau libre.
- Contraintes d'unicité : importer un fichier CSV dans une base ne les vérifiait pas. Un fichier qui répète une valeur,
  par rapport aux lignes déjà présentes ou en son sein, est maintenant refusé en entier (`409 unique_violation`, avec la
  liste des valeurs).
- Formulaires publics des boutons : un visiteur dont la réponse répétait une valeur unique voyait quelle ligne la
  détenait déjà ; il reçoit maintenant un court message, comme dans le formulaire public d'une base.
- Jetons d'API personnels : une requête dont le chemin était écrit avec des caractères échappés pouvait atteindre une
  route refusée aux jetons et aux invités ; chacune de ces vérifications regarde maintenant le chemin tel que le serveur
  l'aiguille. Les jetons ne peuvent plus créer, lire ou supprimer le formulaire public d'une base, comme pour les autres
  liens publics.
- Blocs d'intégration (embed) : un lien vers un autre site dont l'adresse contient simplement l'adresse d'un lecteur
  (comme `vimeo.com/123` dans son chemin ou sa requête) s'affiche comme un aperçu de lien, et non plus comme ce lecteur.
  Une intégration Google Maps est toujours affichée depuis www.google.com, quelle que soit l'adresse Google collée.
- Formules : renommer une colonne avec un nom contenant une barre oblique inverse ou un signe dollar (comme `C:\new` ou
  `Prix $1`) ne casse plus les formules qui la lisent ; elles continuent de lire la colonne sous son nouveau nom, y
  compris après d'autres renommages. Les formules qui écrivent le nom de la colonne entre apostrophes ou entre « », avec
  des échappements, ou sous la forme `Prop(…)` suivent aussi un renommage.
- Quelques vérifications prenaient très longtemps sur un texte long et inhabituel, et bloquaient le serveur pendant ce
  temps : les noms de blocs dans le contenu de page envoyé par l'API, les variables `{{…}}` dans les étapes des boutons,
  les expressions régulières dans les formules, les adresses e-mail envoyées par le fournisseur d'identité via SCIM ou à
  la connexion, et le domaine saisi pour un mini-site. Elles refusent maintenant un tel texte aussitôt ou le lisent en
  une seule passe. Les adresses de plus de 254 caractères ne sont pas acceptées, comme partout ailleurs, et SCIM ne peut
  plus changer l'adresse d'un compte en un texte qui n'est pas une adresse.
- Un fichier ajouté à la fin d'une page à l'envoi (`?insert=true`, ou une adresse d'envoi créée avec `insertIntoPage`)
  est aussi nommé sans la marque de lettre arabe et sans séparateurs de ligne ou de paragraphe, comme il l'était déjà
  sans caractères de contrôle ni les autres marques de direction : ils pouvaient réordonner le nom ou couper sa ligne.
- Un fichier supprimé pendant l'écriture d'une sauvegarde reste jusqu'à la fin de la sauvegarde, et un fichier qui
  disparaît pendant une sauvegarde fait échouer la sauvegarde au lieu d'arrêter le serveur.
- Application de bureau macOS : en plus des confirmations de la 6.0.0, les messages d'erreur (une modification, un envoi
  ou un déplacement qui a échoué) et la question de la barre d'outils de l'éditeur sur l'adresse d'un lien s'ouvrent
  dans des fenêtres propres à l'application. La fenêtre de macOS n'affichait rien de tout cela : une erreur passait
  inaperçue, et aucun lien n'était ajouté. Entrée confirme, et Échap ou un clic à côté de la fenêtre annule ; le menu
  d'où vient la question reste ouvert jusqu'à la réponse. Les messages d'erreur qui arrivent ensemble s'affichent l'un
  après l'autre, et un même message une seule fois. L'adresse d'un lien suit la règle des cellules de lien : https://
  est ajouté quand aucun schéma n'est écrit, et tout ce qui n'est pas une adresse web, e-mail ou de téléphone est refusé
  avec un message. Les plugins fournis posent aussi leurs questions dans ces fenêtres (déconnecter CalDAV ou Google
  Agenda, arrêter une synchronisation, changer de client Google, lancer un autre test run), et les autres plugins le
  peuvent avec `ui.confirm`, `ui.alert` et `ui.prompt` (docs/PLUGINS.md).
- Application de bureau : revenir en arrière depuis un serveur (bouton ou geste retour) affiche la liste des serveurs au
  lieu de rouvrir le même serveur.
- Sur téléphone et tablette, toucher une carte, une ligne ou un événement d'un bloc de base de données ou de calendrier
  dans une page, ou appuyer sur un bouton (« Afficher plus », « Tout afficher »), un lien ou une case à cocher qu'il
  contient, ne place plus le focus dans l'éditeur de la page (le clavier s'ouvrait et du texte se sélectionnait derrière
  le panneau que le toucher ouvre).
- Un jeton qui ne peut pas voir votre boîte de réception ou votre journal (limité à d'autres espaces, ou sans accès à
  l'espace où vous l'avez déplacé) n'en crée plus un second dans votre espace personnel. Lire la boîte de réception avec
  un jeton, y compris en lecture seule, ne la crée plus sur un compte qui n'en a pas encore : `GET /api/inbox` répond
  `404 no_inbox`, comme `GET /api/journal`.
- Appliquer un modèle, depuis une page ou depuis la galerie, y compris par l'API, refuse maintenant une page qui affiche
  déjà du contenu au lieu de le remplacer.
- scripts/maintainers/upstream-watch.sh lit et écrit docs/project/upstreams.json en UTF-8 sur toutes les plateformes :
  sous Windows, une note avec un caractère non ASCII ne l'arrête plus, et les noms des projets amont ne gardent plus de
  retour chariot (« refusing non-GitHub URL »).
- Google Agenda et CalDAV : une ligne ou un événement qui ne peut pas être synchronisé n'arrête plus toute la
  synchronisation ; il est réessayé plus tard.
- Google Agenda : une réponse perdue ou une ligne restaurée depuis la corbeille ne crée plus d'événement en double,
  seule une autorisation révoquée déconnecte le compte, et un jeton de synchronisation expiré ne laisse plus de lignes
  d'événements supprimés.
- Google Agenda : retirer la date d'une ligne, ou restaurer une ligne depuis la corbeille avant la synchronisation
  suivante, n'envoie plus la ligne à la corbeille à la synchronisation suivante.
- Google Agenda et CalDAV : une date de ligne écrite comme un instant ou avec des secondes ne casse plus la
  synchronisation ; les heures des événements Google sans décalage sont lues dans le fuseau horaire de l'événement.
- CalDAV : un serveur qui refuse la modification d'un événement n'est plus signalé comme une connexion refusée, et une
  colonne de date supprimée est signalée comme telle.
- Le secret enregistré d'un plugin est supprimé quand l'adresse, le service ou le client qui va avec change, sauf si un
  nouveau est saisi lors du même enregistrement ; le formulaire des réglages le dit avant d'enregistrer, et le journal
  d'activité le note. Cela concerne les clés de l'assistant IA, le code secret du client Google Agenda et le jeton
  Azure DevOps des test runs. La clé de l'assistant IA pour la recherche par le sens est abandonnée quand son propre
  service ou sa propre adresse change, et aussi quand le service ou l'adresse du modèle change, puisque sans adresse à
  elle, elle est envoyée à l'adresse du modèle. L'assistant IA n'envoie plus la clé du modèle à une autre adresse saisie
  pour la recherche par le sens.
- Les aperçus de liens ne lisent jamais le réseau local pour les invités, et l'aperçu d'une adresse locale n'est plus
  servi aux invités depuis le cache.
- Test runs : les invités n'obtiennent les titres et les états des tickets Azure DevOps qu'une fois qu'ils peuvent
  ouvrir un ensemble de bases de tests.
- Assistant IA : plusieurs demandes envoyées au même moment ne peuvent plus toutes passer quand il ne reste qu'une
  demande pour la journée.
- Assistant IA : la requête au service s'arrête désormais dès que vous partez (panneau fermé, Arrêter), y compris avant
  le premier morceau de la réponse et pendant que le service se tait.
- Assistant IA : dans les questions sur tout l'espace, une page que vous ne pouvez pas lire ne peut plus pousser hors de
  la réponse les passages des pages que vous pouvez lire.
- Assistant IA : la raison pour laquelle le modèle est injoignable (qui peut donner une adresse du réseau local) n'est
  montrée qu'aux administrateurs.
- Assistant IA : une réponse que le modèle refuse après l'avoir commencée est abandonnée au lieu d'être gardée en
  partie, et une réponse que le service a mise en pause, ou un échec signalé par Mistral, s'affiche comme tel au lieu
  d'apparaître comme une réponse terminée.
- Recherche dans les fichiers joints : la lecture du texte des images et des scans (OCR) n'utilise plus qu'un fil du
  processeur, pour ne plus ralentir le serveur, et s'arrête avec le serveur au lieu de continuer jusqu'à deux minutes.

### Notes de Nootion pour sa 6.1.0 (2026-12-18), telles qu'elles ont été écrites

#### Added

- Renommer un PDF depuis son aperçu (#112) : un crayon à côté de son nom, dans le bloc et en plein écran, renomme le
  fichier (le nom sous lequel il se télécharge) et le titre des blocs qui l'affichent, dans toutes les pages que vous
  pouvez modifier. Un bloc qui a reçu un titre à lui le garde. Entrée valide, Échap annule ; un nom vide est refusé et
  l'extension reste.
- Supprimer les fichiers joints (#115) : **Supprimer le fichier** dans le menu d'un bloc image, vidéo, audio, PDF ou
  fichier, et un bouton à côté de chaque fichier d'une cellule Fichiers, retirent le fichier du serveur avec le bloc
  (ou de la cellule), après confirmation. C'est refusé tant qu'une autre page, une couverture, un modèle… affiche encore
  le fichier : le message dit où. Les fichiers que plus rien n'affiche (blocs supprimés, cellules vidées, images
  déposées avant d'être placées) sont supprimés d'eux-mêmes au bout de 7 jours, sauf si une ancienne version d'une page
  les affiche encore.
- Bloc audio (#116) : `/audio`, ou un son envoyé, déposé ou collé dans une page, se lit dans la page avec lecture/pause,
  barre de progression, durée, volume, un bouton de vitesse (1× à 2×) et un bouton de téléchargement. MP3, M4A, WAV,
  OGG, Opus, AAC et FLAC. Les sons déjà présents dans des blocs fichier s'y lisent aussi, et les imports depuis d'autres
  outils, les balises `<audio>` et les sons liés seuls sur leur ligne deviennent des blocs audio.

#### Fixed

- Téléphones et tablettes : un tap sur un lien dans une page modifiable l'ouvre (#110), comme un clic sur ordinateur
  (une page du site dans l'application, un autre site dans un nouvel onglet, un fichier joint dans sa visionneuse). Avant,
  le tap plaçait le curseur dans le lien et ouvrait le clavier. Un appui long place toujours le curseur pour modifier
  le lien.
- Visionneuse d'images sur écran tactile (#108) : deux doigts zooment sur l'image (jusqu'à 6×) et non plus sur toute la
  page, un doigt la déplace une fois zoomée, un double tap zoome sur l'endroit touché ou revient en arrière, et un
  glissement vers le bas ferme la visionneuse. Un tap sur une image l'ouvre (sur une page modifiable, un premier tap la
  sélectionne, un second l'ouvre).
- Les images s'ouvrent aussi en plein écran sur une page verrouillée (#109) : un clic pouvait n'ouvrir rien.
- Aperçu PDF sur téléphone (#114) : deux doigts zooment sur les pages (de 50 % à 300 %) autour de l'endroit pincé, et les
  boutons de zoom − et + sont affichés sur petit écran.
- Ouvrir un PDF ou une image en plein écran retire le curseur de la page (#111) : le clavier du téléphone ne reste plus
  par-dessus l'aperçu, et ce qu'on tape ne modifie plus la page derrière (Safari, Firefox et l'application macOS
  compris).
- Les liens vers des fichiers joints (`/api/attachments/…`) s'ouvrent comme le bloc du fichier (#113) : un PDF dans la
  visionneuse, une image dans la visionneuse d'images, les autres fichiers se téléchargent. Avant, ils renvoyaient
  l'application sur l'accueil et cassaient le bouton Retour (surtout dans l'application installée), ou ouvraient la page
  de connexion du navigateur depuis l'application de bureau.
- L'icône envoyée d'une page est de nouveau alignée avec le texte dans un lien vers cette page (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Image Docker : l'image de la 6.0.0 n'a jamais été publiée, car sa construction plantait en émulant arm64. Chaque
  plateforme est maintenant construite sur une machine de son type, et la 6.0.1 apporte l'image amd64 et arm64.

## [6.0.0] - 2026-12-16

### Added

- Bloc valeur pour les tableaux de bord et les indicateurs (#97) : « /valeur » affiche un chiffre d'une base, en grand.
  Soit un calcul sur les lignes d'une vue (nombre, somme, moyenne, médiane, min, max, % cochés…, comme le pied d'un
  tableau), soit la valeur d'une propriété d'une ligne (formule ou rollup compris). Chaque tuile a un libellé, une
  icône, trois tailles, une couleur et des couleurs par seuil (par exemple rouge sous 0, vert à partir de 1 000). Avec
  une colonne de date, elle trace une petite courbe par jour, semaine, mois, trimestre ou année (en cumul si besoin,
  pour un solde) et l'évolution depuis la période précédente, en vert ou en rouge (une baisse peut être une bonne
  nouvelle). Les tuiles se mettent à jour en direct. La page de démo et le modèle Budget en montrent.
- La page de démo (« Découvrir Nootion ») existe maintenant aussi en allemand, en espagnol et en italien.
- Graphiques : moyenne, minimum ou maximum d'une colonne en plus de la somme, dates regroupées par jour, semaine,
  mois, trimestre ou année, cumul pour les courbes et les colonnes, et un titre à eux.
- Nommer une page dès sa création (#93) : une nouvelle page s'ouvre avec le curseur dans son titre, texte sélectionné,
  depuis la barre latérale, la palette de commandes, la galerie de modèles ou une nouvelle ligne de base ; la commande
  « /page » ouvre aussi la sous-page qu'elle crée. Réglage personnel, activé par défaut, dans Mon compte › Apparence
  et dans la visite guidée.
- Pages de base : masquer les propriétés d'une ligne ouverte en page (#98). Chaque propriété peut être *Toujours
  afficher*, *Masquer si vide* ou *Toujours masquer*, depuis son nom sur la page ou le menu de sa colonne ; celles
  masquées passent sous « N propriétés de plus ». Mon compte › Apparence et la visite guidée choisissent comment les
  propriétés s'affichent (visibles, repliées ou masquées), et la page d'une ligne peut choisir pour tout le monde
  depuis son menu ⋯. Les pages publiques suivent les mêmes choix.
- Bases de données : le menu Propriétés de chaque vue ajoute une propriété et ouvre les réglages de chacune (renommer,
  type, options, supprimer). Sur téléphone, où un tableau s'affiche en cartes sans en-tête, il n'y avait aucun moyen
  de le faire.
- Glisser des blocs dans une sous-page : un bloc, ou plusieurs blocs sélectionnés, glissés par leur poignée sur le
  lien d'une sous-page (ou de n'importe quelle page) partent à la fin de cette page. Ctrl+Z les ramène. Une page qui
  ne peut pas les prendre (pas le droit de la modifier, verrouillée, base de données) les laisse en place et dit
  pourquoi.
- Vidéos Nextcloud dans le bloc vidéo : collez un lien de partage public Nextcloud et la vidéo est lue directement
  depuis Nextcloud, pour toute personne qui ouvre la page, pages publiques comprises, avec n'importe quel serveur
  Nextcloud. Avec le plugin Nextcloud activé, son bouton dans un bloc vidéo vide choisit une vidéo et la copie dans la
  page. Pour les plugins, `registerFileSource` reçoit maintenant `accept` (« video/ » dans un bloc vidéo).
- Une appli Android pour les Googlebook (Intel et Arm), publiée avec les installateurs Windows, macOS et Linux : elle
  se connecte aux serveurs Nootion comme l'appli de bureau, en garde plusieurs et rouvre le dernier.
- La fenêtre « Quoi de neuf » affichée après une mise à jour est maintenant dans votre langue (français, allemand,
  espagnol ou italien), plus seulement en anglais. Les anciennes versions jamais traduites restent en anglais.
- Mon compte › Diagnostic : les 20 derniers démarrages de l'appli sur cet appareil (ouverte, rechargée, revenue après
  avoir été déchargée en arrière-plan), avec la page affichée et le dernier geste juste avant. Gardé sur l'appareil
  uniquement ; un bouton le copie pour le joindre à un signalement de bug.

### Fixed

- Téléphones : tirer pour actualiser ne recharge plus l'appli quand un doigt descend un peu en touchant le haut de la
  barre latérale ou d'une page (#95).
- Appli de bureau macOS : les confirmations (supprimer une colonne, une vue, des lignes, un commentaire…) s'ouvrent
  maintenant dans une fenêtre de l'appli. La fenêtre macOS n'affichait aucune boîte de dialogue et prenait cela pour
  un « Annuler », si bien que l'action n'avait jamais lieu (#103).

## [5.0.1] - 2026-12-14

Whispmind réunit les versions 5.0.0 et 5.0.1 de Nootion, dont les notes sont conservées telles que Nootion les a
écrites. Là où elles nomment Nootion, lisez Whispmind : les modèles s'exportent en fichiers `.whispmind-template.json`,
les thèmes en fichiers `.whispmind-theme.json`, et le menu de l'application de bureau est Whispmind › Ouvrir le dossier
des plugins. Les numéros tels que (#96) sont ceux du suivi des tickets de Nootion.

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

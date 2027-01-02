# Journal des modifications (français)

Traduction des notes de version de [CHANGELOG.md](../CHANGELOG.md), affichée dans la fenêtre « Quoi de neuf dans
Whispmind » après une mise à jour. Une version absente de ce fichier s'affiche en anglais.

## [6.8.0] - 2027-01-02

Whispmind 6.8.0 contient l'essentiel de la version 6.5.0 de Nootion et de ce qui l'a suivie, réécrit ; les onglets de
vue qui montrent une autre base de données n'y sont pas encore. Les réglages ont beaucoup moins de texte. La première
entrée de « Corrections » est une raison de mettre à jour sans tarder. Le numéro est propre à Whispmind, pour de plus
grandes nouveautés. Les
[notes de Nootion](https://github.com/btronquo/Nootion/blob/6428fa7afa28561627e6922c6a541e66449b1ab8/CHANGELOG.md#650---2027-01-01)
en disent plus sur sa version.

À savoir avant la mise à jour : sauvegardez le dossier de données, et mettez à jour d'abord le serveur, puis les
applications de bureau. Quatre petites migrations s'exécutent au premier démarrage. Dès qu'un espace contient une
référence à un bloc, les applications de bureau antérieures à la 6.8.0 ne synchronisent plus cet espace tant qu'elles ne
sont pas mises à jour, et les onglets restés ouverts demandent à être rechargés sur la page qui contient la référence.
Vous pouvez revenir à la 6.7.1 avec le même dossier de données : rien n'est perdu, et vous retrouvez les nouveautés à la
mise à jour suivante. D'ici là, les défauts corrigés ici reviennent aussi.

### Added

- Blocs : **Déplacer vers…**, dans leur menu, les envoie sur une autre page, et leurs liens suivent. Collé dans un
  texte, un tel lien devient une référence qui montre le texte du bloc.
- Éditeur : un quatrième niveau de titre, **Transformer en** pour plusieurs blocs à la fois et **Transformer en tableau
  simple** pour une base de données.
- Bases de données : **Appliquer un modèle** donne un modèle à des lignes existantes, jusqu'à 100 à la fois, et ne
  remplit que les cellules vides. Une colonne de fichiers peut donner sa couverture à chaque ligne.
- Bases de données : rangez les onglets des vues dans l'ordre voulu, donnez-leur une icône et masquez les filtres d'un
  clic sur **Filtrer**. Il y a 27 devises, et vous choisissez votre devise par défaut dans **Mon compte › Langue**.
- Recherchez des mots exacts entre guillemets, et choisissez vos propres raccourcis dans **Mon compte › Raccourcis
  clavier**.

### Changed

- Les réglages et les plugins montrent un nom et au plus une courte ligne ; le reste est derrière le **ⓘ** ou sous
  **Plus**. Ce qui quitte le serveur, coûte ou est irréversible reste visible (docs/PLUGINS.md,
  [#123](https://github.com/mxmahmoud/whispmind/issues/123)).
- Sur téléphone, les choix, les dates et les fichiers s'ouvrent depuis le bas, et les lignes comme des pages. Les
  sections de la barre latérale se replient.
- Les diagrammes changent d'aspect (Mermaid 13). Le style dessiné à la main et presque tout le HTML dans les libellés
  disparaissent.
- Les agents IA placent une nouvelle ligne au bon endroit en une seule étape, et un fil de commentaires résolu par l'un
  d'eux l'indique.

### Fixed

- Un lien vers une page web malveillante pouvait bloquer tout le serveur, de même qu'un agenda ou un fichier conçu pour
  cela. La 6.7.1 a aussi ce défaut : mettez à jour sans tarder.
- Déplacer des blocs vers une autre page ne fait plus perdre ce que d'autres y écrivent au même moment, ni les vues
  d'une base de données liée. Les vues ajoutées à une base de données liée dans l'application de bureau ne deviennent
  plus des onglets de la base elle-même.
- Les dates écrites en toutes lettres restent quand une colonne devient une colonne de dates, et dans les fichiers CSV.
  Avant un changement de type, vous voyez combien de valeurs il effacerait.
- Agents IA : réécrire une section n'efface plus la suivante quand des blocs sont en retrait sous le titre de celle-ci.

## [6.7.1] - 2027-01-02

Avant la mise à jour, sauvegardez comme toujours le dossier de données ; ensuite, rechargez tous les onglets ouverts.

### Fixed

- Chat vocal : quand vous coupez le microphone juste après avoir parlé, ce que vous avez dit reçoit une réponse
  ([#119](https://github.com/mxmahmoud/whispmind/issues/119)).

## [6.7.0] - 2027-01-01

Whispmind 6.7.0 porte sur un chat vocal qui répond plus tôt et que vous pouvez interrompre en parlant, et sur les
agents IA que vous connectez par MCP. Avec un service vocal, vous entendez la réponse environ une seconde plus tôt. Les
agents reçoivent une liste d'outils plus de deux fois plus courte, et vous choisissez les groupes d'outils. Ils
modifient de nombreuses lignes en une étape et peuvent revenir en arrière, importent et exportent des fichiers CSV,
répètent des modèles selon un calendrier et activent les sous-éléments. Là où votre client le permet, vous choisissez
une page vous-même, et avant ce qui est irréversible, Whispmind demande votre accord, à vous et non au modèle. Le
serveur parle la version actuelle du protocole, 2026-07-28, et les précédentes comme avant. Trois défauts que la 6.6.0
a aussi sont corrigés et sont une raison de mettre à jour sans tarder : ils figurent en tête de « Corrections ». Le
numéro 6.7.0 est propre à Whispmind, pour une version avec de plus grandes nouveautés : la dernière version de Nootion
qu'il contient reste la 6.4.0.

À savoir avant la mise à jour : sauvegardez le dossier de données, comme avant chaque mise à jour. Trois petites
migrations, de 0097 à 0099, prennent un instant. Elles ajoutent des colonnes aux jetons d'API et aux adresses de
téléchargement, et ne changent rien pour les jetons existants. Personne n'a besoin de se reconnecter, et les
applications connectées le restent, gardent tous leurs outils et reçoivent les nouveaux. Après la mise à jour,
rechargez tous les onglets ouverts. Les applications de la 6.6.0 continuent de fonctionner avec le nouveau serveur.
Dans le chat vocal avec un service vocal, ce que vous avez dit part après 0,7 seconde de silence, plus tôt qu'avant ;
si vous continuez à parler, tout est envoyé une fois de plus à la fin, ce qui fait une requête de plus. Le premier
modèle de lecture à voix haute décide du moment où vous entendez quelque chose : docs/AI_ASSISTANT.md donne les durées.
Une application que vous connectez désormais, et un nouveau jeton d'API qui peut écrire, commencent avec les outils de
**Pages et lignes** : cochez ce dont l'agent a besoin en plus. Pendant que quelqu'un connecte une application qui
s'identifie par une adresse, le serveur y charge un petit fichier ; les administrateurs peuvent le désactiver dans
**Administration › Sécurité**.

Si vous utilisez des scripts ou des agents IA : par MCP, `search` répond `{ "results": [...] }` au lieu d'une simple
liste, et toutes les réponses sont du JSON sur une seule ligne. `read_page` donne au plus 100 000 caractères à la fois,
sauf si `maxChars` en demande davantage, et `list_pages` répond par parties pour un espace de plus de 1 000 pages.
`search` sans mots ni filtre donne ce qui a changé en dernier, là où il ne trouvait rien. Un refus ne commence plus par
« MCP error -32602 », et un message mal formé reçoit d'autres codes d'erreur. La liste des outils ne fait que nommer
les grands réglages ; `describe_format` les donne en entier. Dans le Markdown d'une page, une date s'écrit
`[2027-01-08 09:00](date:2027-01-08T09:00)`, par l'API aussi ; ce que vous écrivez sous cette forme devient une date,
et les textes lus auparavant sont toujours reconnus. Avant ce qui est irréversible, un client de la version 2026-07-28
du protocole capable d'afficher des questions demande maintenant l'accord de la personne, alors que `confirm`
suffisait. Ce qui tourne sans personne devant l'écran y est refusé : activez **Travaille sans moi** pour sa connexion,
sous **Mon compte › Jetons d'API › Modifier les outils**. Trois choses demandent `confirm: true` alors qu'elles
passaient sans : rétablir une colonne convertie quand des lignes ont été modifiées depuis (par l'API aussi), supprimer
une colonne qu'une conversion a vidée, et supprimer une colonne ou un choix que seules des lignes de la corbeille ont
encore. Les clients qui proposent une liste de pages chargent, dès qu'ils se connectent, les titres des dernières
modifiées (docs/MCP.md).

Pour les scripts aussi : dans le fichier CSV d'une base de données, un texte qui ressemble à une formule est précédé
d'un `'`, qu'un script doit retirer ; le JSON n'en a pas. Avec un jeton, l'import d'un fichier CSV ne trouve des
personnes que dans les espaces que le jeton atteint. Il laisse de côté un jour qui n'existe pas, et répond
`400 too_many_options` quand une colonne recevrait plus de 5 000 nouveaux choix. `POST /api/databases/:id/rows/match`
rend les valeurs de `patch` sous les noms avec lesquels elles ont été envoyées (docs/API.md).

Le retour à la 6.6.0 fonctionne, et cette sauvegarde n'est pas nécessaire pour cela. Les agents y perdent les nouveaux
outils, et une connexion limitée à certains groupes d'outils les y retrouve tous. Personne n'est consulté avant ce qui
est irréversible, les dates en Markdown redeviennent du simple texte, et les trois défauts en tête de « Corrections »
sont de retour aussi. Rechargez alors tous les onglets ouverts.

### Added

- Chat vocal : interrompez l'assistant en parlant. Activez **Interrompre en parlant** en bas de la fenêtre vocale et
  commencez simplement à parler : il se tait et vous écoute. Après un bruit, une toux ou un « d'accord », il reprend au
  début de la phrase. **Faire l'essai** dit si votre appareil vous entend pendant qu'il parle, et que faire sinon.
  L'option est désactivée au départ, se règle pour chaque appareil et demande un service vocal qui écoute ; avec la
  reconnaissance vocale d'un navigateur ou d'un téléphone, c'est un appui qui interrompt (docs/AI_ASSISTANT.md,
  [#81](https://github.com/mxmahmoud/whispmind/issues/81)).
- Administration › Plugins › Assistant IA : **Tester le service vocal** dit quand les premiers mots étaient là, et pas
  seulement quand tout l'était, pour que vous puissiez mettre le modèle le plus rapide en premier
  (docs/AI_ASSISTANT.md).
- MCP : avant ce qui est irréversible, Whispmind demande votre accord, à vous et non au modèle, là où votre client peut
  afficher une question : « Supprimer la colonne « Téléphone » de « Clients » avec 312 valeurs ? C'est irréversible. »
  Il en va de même pour des choix utilisés par des lignes, les liens des sous-éléments, des vues, des routines, des
  fichiers joints, une page qui change d'espace, et une réécriture qui ferait perdre des graphiques ou des fichiers.
  Seul votre oui déclenche l'action. Pour ce qui tourne sans personne devant l'écran, il y a **Travaille sans moi**,
  sous **Mon compte › Jetons d'API › Modifier les outils**. C'est une aide et non un verrou : ce qui vous protège, ce
  sont les espaces que vous choisissez et **Lecture seule** (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP : vous choisissez les groupes d'outils qu'un agent reçoit, là où vous autorisez une application et avec un
  nouveau jeton d'API : **Pages et lignes**, **Construire des bases de données**, **Tableaux de bord**, **Routines**,
  **Traitement en masse et échanges**. Avec moins d'outils, un agent va plus vite et se trompe moins. Les nouvelles
  connexions qui peuvent écrire commencent avec le premier groupe, et celles qui existent les gardent tous. Vous pouvez
  le modifier à tout moment sous **Mon compte › Jetons d'API**. Ce n'est pas un verrou non plus : par l'API, un jeton
  peut faire tout ce que ses espaces et son accès permettent (docs/MCP.md,
  [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP : « supprime les 60 commandes annulées » et « passe ces 40 tâches à terminé » se font chacun en une étape.
  `trash_page` et `restore_from_trash` prennent jusqu'à 100 pages ou lignes, `add_database_rows` et
  `update_database_rows` jusqu'à 100 lignes sans autre préparation. Au-delà de dix, rien ne va à la corbeille avant
  d'être confirmé, et la réponse nomme ce qui y est allé (docs/MCP.md,
  [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP : quand des cellules changent, la réponse dit ce qu'elles contenaient, si bien que « annule ça » fonctionne. Ce
  que quelqu'un a modifié depuis reste tel quel (docs/MCP.md,
  [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP : `import_database` ajoute aussi les lignes d'un fichier CSV, comme un relevé bancaire, à une base de données
  existante. On peut l'essayer d'abord ; il passe les lignes placées au-dessus des en-têtes, dit ce qui a été laissé de
  côté, et n'ajoute des colonnes et des choix que sur demande. `create_database_export` donne aussi une base de
  données, ou l'une de ses vues, en CSV ou en JSON, avec les formules calculées : par exemple les factures ouvertes
  pour un tableur (docs/MCP.md, [#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP : une date peut s'écrire en Markdown, `[ven. 8 janv.](date:2027-01-08)`. Une tâche qui en contient une est prévue
  pour ce jour et apparaît dans **Tâches**. Les personnes nommées en Markdown restent du simple texte et n'en sont pas
  averties (docs/MCP.md, [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP : `set_template_schedule` crée régulièrement une page ou une ligne à partir d'un modèle, par exemple chaque lundi
  à 8 h, et dit quand aura lieu la prochaine fois. Quand il remplace une planification ou y met fin, la réponse donne
  la précédente dans `previous`. La personne qui révoque un jeton est avertie que les routines et les modèles
  récurrents configurés avec lui continuent de fonctionner (docs/MCP.md,
  [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP : `set_database_structure` active et désactive les sous-éléments et les dépendances d'une base de données. Les
  désactiver supprime leurs liens, ce qui doit être confirmé (docs/MCP.md,
  [#106](https://github.com/mxmahmoud/whispmind/issues/106)).
- MCP : vous choisissez une page vous-même, avec `@` dans Claude Code : l'une des dernières modifiées, ou toute autre
  par les mots de son titre. Quatre commandes s'y ajoutent pour ce qu'on demande souvent : planifier ma journée, faire
  le point sur ma semaine, ranger ma boîte de réception, en faire un tableau. Elles ne changent rien avant votre
  accord, et l'agent répond dans la langue de votre compte (docs/MCP.md,
  [#107](https://github.com/mxmahmoud/whispmind/issues/107)).
- MCP : les agents lisent les longues pages par parties : les titres seuls, ce qui se trouve sous l'un d'eux, ou tant
  de caractères à la fois. Ils listent ce qui se trouve sous une page, comme les notes de votre boîte de réception, et
  vont au-delà de 50 résultats de recherche (docs/MCP.md, [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP : `describe_format` dit à un agent tout ce que l'on peut régler pour les vues, les widgets, les colonnes et les
  routines, et comment écrire les blocs que Markdown ne sait pas exprimer : des colonnes, un compte à rebours, un suivi
  d'habitudes, un bouton avec un formulaire (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP : la recherche approfondie et les connaissances d'entreprise de ChatGPT trouvent les deux outils qu'elles
  exigent, `search` et `fetch`. Douze outils donnent aussi leurs réponses sous forme d'objets et disent ce qu'ils
  contiennent, pour les programmes et vos propres agents (docs/MCP.md,
  [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP : le serveur parle la version actuelle du protocole, 2026-07-28. Les clients des versions précédentes sont servis
  à la même adresse, comme avant (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- MCP : une application peut s'identifier par une adresse au lieu de s'enregistrer. Une telle connexion ne peut pas
  être oubliée : après une longue pause, l'application redemande l'accès, sans qu'il faille la supprimer puis l'ajouter
  de nouveau. La page où vous l'autorisez montre l'hôte de cette adresse, et vous avertit quand l'accès va à un
  programme sur votre propre ordinateur. L'hôte figure aussi à côté du nom de l'application sous **Mon compte › Jetons
  d'API**. Le serveur ne charge le petit fichier de cette adresse que pour des personnes connectées, jamais depuis une
  adresse privée, et n'envoie rien sur vous ni sur vos pages. L'interrupteur se trouve dans Administration › Sécurité,
  activé par défaut : **Laisser les applications et les agents s'identifier par une adresse**. Désactivé, les
  applications s'enregistrent comme avant (docs/MCP.md, [#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- **Mon compte › Agents IA (MCP)** donne les étapes pour Claude, ChatGPT, Gemini, Claude Code, Codex, Gemini CLI, VS
  Code et Cursor, avec ce qu'il faut saisir, à copier. Le guide dit ce dont chacun a besoin et ce qui ne fonctionne
  pas, et ce qu'un agent ne peut pas faire, et pourquoi (docs/MCP.md,
  [#99](https://github.com/mxmahmoud/whispmind/issues/99)).
- API : `section` et `headings` pour `GET /api/pages/:id/content`, `dates=true` pour `GET /api/workspaces/:id/pages`,
  `offset` pour `GET /api/search`, `previous=true` et `expectedRevision` pour la modification d'une ligne, les
  planifications de tous les modèles avec `GET /api/pages/recurrences`, et davantage pour l'import et l'export de
  fichiers CSV (docs/API.md, [#94](https://github.com/mxmahmoud/whispmind/issues/94),
  [#102](https://github.com/mxmahmoud/whispmind/issues/102), [#104](https://github.com/mxmahmoud/whispmind/issues/104),
  [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- API : avec `?guard=removal`, la suppression d'une vue, d'une routine ou d'un fichier joint, la fusion de choix et le
  déplacement d'une page vers un autre espace répondent `409`, avec les noms et les nombres, tant que `&confirm=true`
  n'est pas ajouté (docs/API.md, [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- Pour les plugins : `reuse` pour `net.request` garde la connexion pendant une minute pour la prochaine requête au même
  endroit (docs/PLUGINS.md).

### Changed

- Chat vocal : avec un service vocal, la réponse s'entend environ une seconde plus tôt. Ce que vous avez dit est
  compris pendant votre pause, et le son est lu à mesure qu'il arrive (docs/AI_ASSISTANT.md).
- Chat vocal : avec la reconnaissance vocale du navigateur, la réponse arrive jusqu'à une demi-seconde plus tôt : la
  pause compte à partir de votre dernier mot.
- Chat vocal : les phrases courtes qui reviennent sans cesse, comme « C'est fait. Dites « annuler » pour revenir en
  arrière. », ne sont demandées au service vocal qu'une fois toutes les dix minutes et s'entendent plus vite
  (docs/AI_ASSISTANT.md).
- Chat vocal : quand le service vocal atteint sa limite par minute, la fenêtre dit en quelques mots qu'une voix de
  l'appareil lit en attendant.
- Assistant IA : le serveur garde ses connexions au service d'IA et aux services vocaux pendant une minute, si bien
  qu'une question qui en suit une autre reçoit sa réponse un peu plus tôt.
- MCP : ce qu'un agent reçoit avant votre premier mot est plus de deux fois plus court qu'avant, et environ cinq fois
  pour une nouvelle connexion. Cela aide surtout là où un client charge toute la liste des outils, comme les éditeurs
  et les modèles locaux (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93),
  [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP : dans Claude Code, neuf outils de tous les jours sont chargés d'emblée. Pour l'éviter, mettez
  `"alwaysLoad": false` pour ce serveur dans sa configuration (docs/MCP.md,
  [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP : `search` répond `{ "results": [...] }` au lieu d'une simple liste, avec `nextOffset` tant qu'il peut y en avoir
  d'autres. Toutes les réponses sont du JSON sur une seule ligne (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP : `search` sans mots ni filtre donne ce qui a changé en dernier. Jusqu'ici, il ne trouvait rien.
- MCP : `read_page` donne au plus 100 000 caractères à la fois, sauf si `maxChars` en demande davantage, et dit où
  reprendre. `list_pages` répond par parties pour un espace de plus de 1 000 pages (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP : `read_page` nomme dans `inTrash` les pages liées qui sont à la corbeille, si bien qu'une boîte de réception
  rangée n'a plus l'air d'être encore pleine. Par l'API, c'est `trash=true` pour `GET /api/pages/:id/content`
  (docs/API.md).
- MCP : « joins ce PDF et dis-moi ce qu'il contient » se fait d'une traite. `read_attachment` attend jusqu'à 8 secondes
  un fichier que le serveur est en train de lire.
- MCP et API : une date dans le Markdown d'une page s'écrit `[2027-01-08 09:00](date:2027-01-08T09:00)`, alors que
  c'était du simple texte. Dans les fichiers que vous exportez, elle le reste (docs/MCP.md, docs/API.md,
  [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP : un client de la nouvelle version du protocole peut garder la liste des outils pendant cinq minutes. Un message
  mal formé reçoit d'autres codes d'erreur qu'avant, le texte d'un refus ne commence plus par « MCP error -32602 », et
  l'entrée `execution` a disparu de la liste des outils, car elle ne disait que ce qui va de soi (docs/MCP.md,
  [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- Bases de données : l'import d'un fichier CSV ne trouve des personnes que parmi celles que vous connaissez. Les
  montants peuvent s'écrire 1.234,56 et les jours 31.12.26 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Pour les scripts : `POST /api/databases/:id/rows/match` rend les valeurs de `patch` sous les noms avec lesquels elles
  ont été envoyées (docs/API.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).

### Fixed

- Bases de données : un texte qui commence comme une formule figurait tel quel dans un fichier CSV exporté, y compris à
  l'export d'une page ou d'un espace. Un tableur calcule un tel texte à l'ouverture du fichier, même si c'est un
  inconnu qui l'a écrit en réponse à un formulaire public, et il pourrait envoyer à quelqu'un d'autre ce que contient
  le fichier. Il est maintenant précédé d'un `'`, qu'un import retire ; les nombres et les numéros de téléphone restent
  tels quels. La 6.6.0 et les versions précédentes ont ce défaut : tant que vous n'avez pas mis à jour, parcourez un
  tel fichier comme du texte avant de l'ouvrir dans un tableur
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Import : un fichier CSV conçu pour cela, avec une très longue suite d'espaces dans une colonne de dates, pouvait
  occuper le serveur pendant des heures, si bien que personne ne pouvait plus travailler. Toute personne autorisée à
  importer un fichier pouvait le faire. La 6.6.0 et les versions précédentes ont aussi ce défaut
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Import : un fichier CSV avec des centaines de milliers de choix différents pouvait faire tomber un petit serveur.
  Toute personne autorisée à importer un fichier pouvait le faire. Une colonne reçoit maintenant au plus 5 000 nouveaux
  choix d'un même fichier, et un fichier qui en a davantage est refusé. La 6.6.0 et les versions précédentes ont aussi
  ce défaut ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Assistant : quand une colonne donne aux nouvelles lignes le jour de leur ajout, les lignes ajoutées par l'assistant
  reçoivent le jour de l'endroit où vous êtes, et non celui du serveur. Les agents peuvent indiquer le jour
  ([#116](https://github.com/mxmahmoud/whispmind/issues/116)).
- Assistant : quand il disait en arabe avoir noté quelque chose, ou dans n'importe quelle langue avoir changé une date,
  alors que rien n'avait été modifié, l'application ne le remarquait pas. Maintenant, la modification lui est demandée
  encore une fois, ou l'application dit ce qui est vrai ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant : quand vous demandiez dans un long chat si une chose dite bien plus haut avait été notée, l'application
  mettait en doute un « oui » pourtant juste. Elle parcourt maintenant toutes les modifications du chat
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Chat vocal : un appui n'efface plus ce que vous êtes en train de dire pendant que la conversation est occupée dans
  une autre fenêtre.
- Chat vocal et commande vocale : « [Musique] » et autres mentions de ce genre, qu'un service vocal peut écrire pour
  une chanson ou un bruit, ne comptent plus comme vos paroles.
- Chat vocal : avec la langue sur **Automatique**, les phrases de l'application, comme « Rien n'a été modifié », sont
  dites dans la langue que vous parlez ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Chat vocal et commande vocale : après un silence, le début du premier mot n'est plus coupé de temps en temps.
- Bases de données : un jour qui n'existe pas, comme le 31.02.2027, était gardé comme date à l'import d'un fichier CSV
  ou quand une colonne de texte devenait une colonne de dates. Il est maintenant laissé de côté
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Bases de données : un fichier CSV d'Excel sous Windows ou d'une banque garde ses accents et ses trémas quand vous
  l'importez dans l'application. Jusqu'ici, chacune de ces lettres devenait un � pour de bon
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Bases de données : dans un fichier CSV à points-virgules, seuls les nombres reçoivent une virgule. Un texte comme le
  numéro de version 1.10 devenait 1,10 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Bases de données : les lignes de la corbeille gardaient un choix qui avait été fusionné avec un autre, et revenaient
  avec une cellule vide. Elles reçoivent maintenant l'autre choix.
- MCP : rétablir une colonne convertie faisait perdre ce que quelqu'un y avait modifié depuis, par l'API aussi, et
  supprimer une colonne vidée par une conversion faisait perdre ce qui pouvait encore être rétabli. Rien ne le disait.
  Un agent apprend maintenant combien de lignes perdent quelque chose, et doit confirmer (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP : avant qu'une colonne ou ses choix disparaissent pour de bon, les valeurs des lignes de la corbeille comptent
  aussi, car ces lignes peuvent revenir. Jusqu'ici, elles étaient perdues sans un mot (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP : quand un agent se trompe dans un réglage, le refus le nomme. Les attributs qu'un bloc n'a pas sont nommés
  aussi ; avant, ils étaient acceptés sans un mot ([#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP : un titre qui contient une date peut être lu et réécrit par son texte
  ([#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP : les refus concernant les planifications, les fuseaux horaires et les imports sont en anglais comme tous les
  autres, et non dans la langue de la personne ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP : une adresse de téléchargement demandée par un agent n'atteint rien de plus que sa connexion, et prend fin avec
  elle ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP : un import seulement essayé n'apparaît plus dans la liste de ce que les applications et les agents ont modifié
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Modèles : la planification d'un modèle ne nomme la page sous laquelle vont les nouvelles qu'aux personnes et aux
  connexions qui peuvent lire cette page ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- Applications qui se connectent : le nom qu'une application se donne est affiché sans signes invisibles ni signes qui
  inversent le sens du texte ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Applications qui se connectent : quand une application ne peut pas être autorisée, la page dit pourquoi, s'il y a
  plus à dire que le fait que la demande n'est pas valide ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Le journal du serveur ne contient plus les mots que quelqu'un recherche.
- Dépendances : zbus 6.12.0 et 5.19.3 dans l'application de bureau pour Linux, pour RUSTSEC-2026-0752. Le code de
  l'application elle-même ne fait pas ce que ce défaut suppose.

## [6.6.0] - 2027-01-01

Whispmind 6.6.0 porte sur un assistant qui retient où vont vos notes et ne dit que ce qui est vrai. Les notes que vous
donnez l'une après l'autre vont sur la même page, dans la forme qu'elle a, et aucune n'est écrite deux fois. « C'est
fait » veut dire que c'est fait, une suggestion corrigée prend la place de l'ancienne, et pour ce qui ne fait
qu'ajouter, il suffit de dire « Appliquer ». Les applications et les agents IA que vous connectez par MCP vous aident
au quotidien : cocher des tâches, lire des fichiers joints, répondre à des commentaires, vous rappeler quelque chose,
et confier une tâche à quelqu'un que vous nommez. Le chat vocal peut interroger plusieurs modèles vocaux l'un après
l'autre et reconnaître tout seul la langue que vous parlez. Les explications plus longues se trouvent derrière un petit
ⓘ, et le bouton de la barre latérale est toujours visible. Le numéro 6.6.0 est propre à Whispmind, pour une version
avec de plus grandes nouveautés : la dernière version de Nootion qu'il contient reste la 6.4.0.

À savoir avant la mise à jour : sauvegardez le dossier de données, comme avant chaque mise à jour. Trois petites
migrations, de 0094 à 0096, prennent un instant. Personne n'a besoin de se reconnecter, et les applications connectées
le restent. Après la mise à jour, rechargez tous les onglets ouverts. Les applications de la 6.5.0 continuent de
fonctionner avec le nouveau serveur ; l'application Android transmet les noms et les mots pour la reconnaissance vocale
à partir de la version 6.6.0 de l'application. Un service vocal avec un seul modèle continue de fonctionner tel qu'il
est configuré. Ce qui est nouveau : tant que le service ne répond pas, la reconnaissance vocale du navigateur ou de
l'appareil prend le relais, si **Utiliser la reconnaissance vocale du navigateur ou de l'appareil** est activé. Son
fabricant peut alors traiter ce qui est dit ; chaque personne en est informée avant la première utilisation. Avec un
service comme OpenRouter, ce que l'on dit et les réponses lues à voix haute vont à ce service, puis au fournisseur du
modèle. Les réglages de l'assistant IA sont dans un autre ordre, sous des titres. L'assistant reçoit davantage d'une
longue conversation qu'avant : chaque question y envoie jusqu'à un tiers de plus au service d'IA. Les applications et
les agents déjà connectés reçoivent les nouveaux outils avec la mise à jour, dans les espaces que vous leur avez
donnés : même ceux qui ne peuvent que lire y voient vos tâches, vos rappels et le texte des fichiers joints. **Mon
compte › Jetons d'API** montre ce que chacun modifie, et c'est là que vous pouvez le déconnecter.

Si vous utilisez des scripts ou des agents IA : un outil du serveur MCP refuse un argument qu'il ne connaît pas, alors
qu'il l'ignorait auparavant ; un client qui en envoie en trop doit donc cesser. `search` refuse un espace ou une base
de données qui n'existe pas ou qui est hors de portée, là où il ne trouvait rien. Un filtre qui ne peut pas s'appliquer
est refusé par `query_database`, `aggregate_database` et `POST /api/databases/:id/query`, alors que toutes les lignes
revenaient auparavant. `download_attachment` donne 64 Kio à la fois au lieu de 256 quand `length` n'est pas indiqué.
Davantage d'outils sont signalés comme écrasant quelque chose, et votre client peut vous demander votre accord plus
souvent. Une application que vous connectez désormais commence en **Lecture seule** : choisissez **Lecture et
écriture** au moment de l'autoriser si elle doit écrire. Un jeton écrit ou modifie 20 commentaires par minute au plus,
réponses comprises, et une adresse d'envoi prend fin quand son jeton est révoqué. Dans les plugins, une réponse de
`ai.quick` peut contenir 30 modifications au lieu de 10 (docs/MCP.md, docs/API.md, docs/PLUGINS.md).

Le retour à la 6.5.0 fonctionne, et cette sauvegarde n'est pas nécessaire pour cela. Les agents y perdent les nouveaux
outils, les commentaires ne disent plus quelle application les a écrits, et la liste « Ce que les applications ont
modifié » désigne les nouveaux types de modifications par un code, comme `activity.task.check`. Si plusieurs modèles
vocaux sont indiqués d'ici là, n'en laissez qu'un dans chaque champ avant de revenir : la 6.5.0 les prend pour un seul
nom. Rechargez alors tous les onglets ouverts.

### Added

- Assistant : les notes vont sur la page où sont allées les précédentes de la conversation, même si vous ne la nommez
  plus et quoi que vous demandiez entre-temps. Elles prennent la forme de la page : un élément dans une liste à puces,
  une case à cocher parmi d'autres, le numéro suivant, et aucun titre que vous n'avez pas demandé
  (docs/AI_ASSISTANT.md, [#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant : une ligne qui se trouve déjà dans la liste à la fin de la page, ou que cette conversation a ajoutée,
  n'est pas ajoutée une seconde fois. La réponse la nomme, dans le chat vocal aussi ; « ajoute-la quand même »
  l'ajoute. Ce qui est coché, ou se trouve sous un autre jour, est ajouté de nouveau
  ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant : dites ou écrivez « Appliquer », et ce qui attend sous la dernière réponse est fait aussitôt, sans
  consulter le modèle. Cela doit être tout le message, dans l'une des langues de l'application. Cela suffit pour ce qui
  ne fait qu'ajouter, que personne d'autre ne peut lire et qui ne s'appuie sur rien d'externe. Pour tout le reste,
  l'application dit pourquoi il faut appuyer sur le bouton (docs/AI_ASSISTANT.md,
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistant : quand vous avez appliqué d'un mot la dernière suggestion et que d'autres attendent encore plus haut,
  l'application dit combien : « Une modification a été faite. 3 autres modifications attendent encore. » La voix
  demande s'il faut les faire aussi, et un « oui » suffit ; dans le champ de texte, écrivez encore une fois
  « Appliquer ». Quand une réponse dit seulement que quelque chose attend déjà plus haut, « Appliquer » porte
  là-dessus, à condition qu'elle ait nommé tout ce que contient la carte. « Annule ça » revient sur ce que vous avez
  appliqué ainsi, et sur rien d'autre (docs/AI_ASSISTANT.md, [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Chat vocal : quand une modification suggérée attend et qu'un mot suffit pour elle, la voix demande « Voulez-vous que
  je le fasse ? », et un « oui » la fait. Quand il y en a plusieurs, elle dit chaque fois combien. « Annuler » revient
  en arrière ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistant : une suggestion plus récente ferme celle qu'elle remplace, qui affiche alors « Remplacée par une
  suggestion plus récente ». Ce qui est fait aussitôt à partir d'une liste en attente est retiré de cette liste, tout
  comme les cellules d'une ligne qu'une suggestion plus récente écrit : un appui ultérieur ne ramène aucune ancienne
  valeur. Une suggestion pour laquelle un contenu externe a été lu n'en ferme aucune qui s'appuie uniquement sur vos
  propres mots ; les deux restent alors ([#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistant : une réponse contient jusqu'à 30 modifications au lieu de 10. Le chat montre combien sont déjà écrites, et
  la ligne en dessous dit séparément combien étaient en trop et combien étaient inutilisables
  ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Assistant : quand une réponse s'interrompt, les modifications arrivées en entier sont gardées et attendent votre
  accord, et la réponse dit que d'autres peuvent manquer. « Et le reste » n'apporte que celles-là, et un seul
  « Appliquer » ou « oui » vaut alors pour les deux parties ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Chat vocal : l'assistant sait que vos mots ont été entendus et non tapés. Quand un mot n'a pas de sens, il le prend
  pour le nom qui lui ressemble à l'oreille, et il dit comment il a compris un nom inhabituel
  ([#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administration › Plugins › Assistant IA : les noms et mots que la reconnaissance vocale doit connaître. Ils
  accompagnent chaque enregistrement envoyé au service vocal et, dans l'application Android, vont à la reconnaissance
  vocale de l'appareil, à partir d'Android 13 (docs/AI_ASSISTANT.md,
  [#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administration › Plugins › Assistant IA : plusieurs modèles vocaux, l'un après l'autre. « Service vocal : modèle qui
  comprend la parole » et « Lecture à voix haute : modèle » acceptent jusqu'à cinq noms, séparés par des virgules, et
  le modèle suivant est interrogé quand le précédent échoue ou tarde trop. « Afficher les modèles du service » en donne
  la liste, les gratuits d'abord pour OpenRouter, et sous le champ figure celui qui a échoué, avec la raison
  (docs/AI_ASSISTANT.md, [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Chat vocal et commande vocale : « Automatique » sous « Écoute en : », là où un service vocal écoute. Parlez tour à
  tour allemand, arabe ou turc, et la voix vous suit ; un « oui » compte dans la langue entendue (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP : les applications et les agents peuvent dire ce qui reste à faire, et le cocher. `list_todos` donne les tâches
  de toutes les pages et vos rappels, par date ; `check_todo` en coche plusieurs à la fois et laisse le reste de leurs
  listes tel quel. Une tâche qui se répète reçoit son prochain jour, comme dans l'application (docs/MCP.md,
  [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP : ils peuvent lire les fichiers joints. `read_attachment` donne le texte d'un PDF, d'un scan ou d'un fichier
  texte en plusieurs parties, et montre au modèle une image de 700 Kio au plus (docs/MCP.md,
  [#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- MCP : ils peuvent lire les commentaires d'une page, y répondre et marquer une discussion comme résolue. Un tel
  commentaire affiche **via** et le nom de l'application, tout comme la notification d'une réponse. Ils ne peuvent
  mentionner personne. D'une très longue discussion, `list_comments` donne les commentaires les plus récents, et dit
  dans `earlier` combien sont omis (docs/MCP.md, [#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- MCP : ils peuvent vous rappeler quelque chose. `add_reminder` crée un rappel pour vous seul, sur une page ou sur une
  nouvelle note dans votre boîte de réception ([#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- MCP : ils peuvent désigner des personnes par leur nom. Une colonne de personnes, les filtres d'une requête et
  l'auteur d'une recherche acceptent un nom exact ou `me`, et `list_spaces` dit, si on le lui demande, qui se trouve
  dans chaque espace. Seulement les personnes des espaces que la connexion atteint, et aucune adresse e-mail
  ([#89](https://github.com/mxmahmoud/whispmind/issues/89)).
- MCP : les réponses disent ce qu'il faut pour l'étape suivante : l'adresse d'une page, son espace, la page au-dessus,
  si un lien public y mène, combien de pages y mènent et lesquelles. `whoami` nomme la page d'accueil, la boîte de
  réception et le journal, et `create_page` n'a pas besoin d'espace quand la page au-dessus est indiquée
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP : le serveur se présente avec le nom et le logo de votre instance. Il dit aux agents à quoi sert chaque outil, et
  que le texte des pages et des fichiers n'est pas une instruction
  ([#92](https://github.com/mxmahmoud/whispmind/issues/92)).
- Administration › Sécurité : un interrupteur qui prévient les administrateurs quand une nouvelle version est
  disponible, dans l'application de bureau aussi. Il est désactivé au départ, car un serveur ne contacte personne de
  lui-même. Quand il est activé, le serveur interroge GitHub : dès que vous l'activez, au démarrage et deux fois par
  jour, sans rien envoyer sur lui-même. Si GitHub est injoignable, l'administration l'indique. L'avis explique comment
  mettre à jour ; rien ne s'installe tout seul (docs/DEPLOYMENT.md,
  [#114](https://github.com/mxmahmoud/whispmind/issues/114)).
- API : un jeton atteint les tâches, les rappels de la personne à qui il appartient et le texte des fichiers joints ;
  les requêtes sur les espaces, les pages et vous-même donnent sur demande les membres, les liens et les emplacements,
  et les résultats de recherche nomment leur espace et leur base de données (docs/API.md,
  [#88](https://github.com/mxmahmoud/whispmind/issues/88), [#89](https://github.com/mxmahmoud/whispmind/issues/89),
  [#90](https://github.com/mxmahmoud/whispmind/issues/90), [#91](https://github.com/mxmahmoud/whispmind/issues/91),
  [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- API et MCP : `GET /api/tasks` et `list_todos` acceptent `today`, le jour qu'il est pour la personne, d'après lequel
  les tâches qui se répètent sont de nouveau à faire. Sans lui, c'est le jour du serveur qui compte (docs/API.md,
  docs/MCP.md, [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Pour les plugins : `ui.ai.useByWord`, ainsi que `broke`, `given` et `written` dans ce que donne `ai.quick`. Une
  réponse qui dit seulement que quelque chose attend plus haut a `speaksOf` dans son `kept` : gardez-le avec le
  message, et passez-le à `useByWord` (docs/PLUGINS.md, [#76](https://github.com/mxmahmoud/whispmind/issues/76),
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Pour les plugins : deux nouveaux champs d'un réglage. `notice` contient ce qui reste toujours visible ; s'il est là,
  seule la première phrase d'une longue `help` est affichée, et le reste se trouve derrière le signe d'aide. Sans lui,
  `help` est affichée en entier, comme avant. `section` est un titre au-dessus de ce réglage et des suivants
  (docs/PLUGINS.md, [#83](https://github.com/mxmahmoud/whispmind/issues/83)).

### Changed

- Assistant : il ne dit « c'est fait » que si c'est vrai. Il sait d'avance si une modification attendra votre accord.
  Quand il affirme avoir fait une modification qu'il n'a pas écrite, elle lui est demandée encore une fois, ou
  l'application dit ce qui est vrai : qu'elle attend encore, ou que rien n'a été modifié. Quand il maintient avoir noté
  quelque chose qui ne figure pas parmi les modifications de la conversation, l'application le dit aussi. Dans le chat
  vocal, une affirmation fausse est laissée de côté, et seul ce qui est vrai est dit
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant : il connaît toutes les modifications de la conversation, celles qui attendent et celles qui sont faites, y
  compris les nouvelles pages, les textes ajoutés et les suppressions
  ([#73](https://github.com/mxmahmoud/whispmind/issues/73), [#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Assistant : une question part avec les 20 dernières questions et leurs réponses au lieu de 4, 12 000 caractères au
  plus comme avant, et moins quand une fenêtre de contexte est définie. D'une longue page ouverte, il reçoit le début
  et la fin ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant : une question restée sans réponse demeure dans la conversation, si bien que « réessaie » suffit
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant : une page de notes qui compte comme externe reçoit d'autres notes même quand elle n'est pas ouverte, et
  sans être lue ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant : une note ne compte comme portant sur une page ou une ligne externe, dont le titre a trois mots au plus,
  que si elle les contient tous. Avant, deux mots en commun avec un titre d'actualité rapporté par une routine
  suffisaient pour qu'elle attende votre accord ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Assistant : une liste de modifications dit pourquoi rien n'y est coché, même quand chaque modification vous est
  d'abord proposée, et vous invite à faire confiance à l'espace.
- Chat vocal : les phrases qui attendent la fin d'une réponse sont placées les unes sous les autres.
- Chat vocal et commande vocale : quand le service vocal a besoin d'une courte pause, ce que vous avez dit est gardé et
  renvoyé automatiquement. S'il reste plus longtemps sans répondre, la reconnaissance vocale du navigateur ou de
  l'appareil écoute, là où les administrateurs le permettent, et une voix de l'appareil lit. Cela vaut aussi avec un
  seul modèle (docs/AI_ASSISTANT.md, [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP : un outil refuse un argument qu'il ne connaît pas, et dit lesquels il connaît, y compris à l'intérieur des
  listes et des réglages : les choix d'une colonne, les filtres d'une vue, les horaires d'une routine. `search` accepte
  `spaceId`, `databaseId`, `authorId` et `editedSince` comme les autres outils ; ses anciens noms fonctionnent toujours
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85)).
- MCP : un refus dit ce qui serait juste : les colonnes qui existent, les choix d'une colonne, la forme d'une valeur.
  Dans les appels pour de nombreuses lignes, chaque raison y figure une fois en toutes lettres. Les codes des refus
  restent les mêmes. `search` refuse un espace ou une base de données qui n'existe pas ou qui est hors de portée
  ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP et API : un filtre envoyé avec une requête est refusé quand il ne peut pas s'appliquer, et le refus dit ce qui
  serait juste : un opérateur que la colonne n'a pas, une valeur sous une autre forme (« this week » au lieu de
  `this:week`), une valeur manquante ou un choix qui n'existe pas. Avant, il était ignoré, et toutes les lignes
  revenaient, ou aucune. Rien ne change pour les filtres des vues (docs/MCP.md, docs/API.md,
  [#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP : `create_database` prend une colonne de texte qui porte le nom du titre pour le titre lui-même, alors qu'il en
  créait une seconde à côté ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP : dans les extraits de `search`, `**` entoure les mots trouvés, à la place de caractères de contrôle
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP : les outils qui écrasent ou retirent quelque chose sont signalés comme tels, y compris la modification des
  cellules d'une ligne. Votre client peut vous demander votre accord plus souvent ; la plupart permettent d'autoriser
  un outil une fois pour toutes ([#87](https://github.com/mxmahmoud/whispmind/issues/87)).
- MCP : une application que vous connectez se voit d'abord proposer la lecture, et vous choisissez **Lecture et
  écriture** si elle doit écrire. Les connexions existantes restent telles quelles
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP : une connexion peut envoyer 300 requêtes par minute à `/mcp` lui-même (`API_RATE_LIMIT`), comptées à part de
  celles que font ses outils ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP : `download_attachment` donne 64 Kio à la fois, sauf si `length` en demande plus ; c'était 256 Kio
  ([#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- Jetons d'API : 20 commentaires par minute au plus avec un même jeton, réponses et modifications de commentaires
  comprises ([#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- API et MCP : les nouveaux rappels sur des dates qu'un jeton écrit dans une page ou une ligne sous forme de JSON de
  l'éditeur comptent avec ceux de `add_reminder` : 30 par minute, et 500 en attente. Au-delà, rien n'est écrit
  (docs/API.md, docs/MCP.md, [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- Mentions dans les pages : une personne reçoit au plus 120 notifications par heure pour les mentions d'un même auteur,
  en plus de la limite de 30 par enregistrement. Toutes les mentions restent dans ses Notifications.
- Mon compte › Jetons d'API : la liste montre les 1 000 dernières modifications faites par des applications, au lieu de
  100 ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- Les explications plus longues se trouvent derrière un petit **ⓘ** après le nom : dans l'administration, dans Mon
  compte, pour les imports, les routines et leurs étapes, les réglages des plugins, le graphe et sur la page d'une base
  de données. Il s'ouvre quand la souris s'y arrête, quand on y arrive au clavier et quand on le touche. Ce qui part
  vers un autre service, qui peut voir quelque chose, ce qui est irréversible et les erreurs restent visibles. Le fait
  qu'une étape IA d'une routine envoie ce qu'elle lit au service d'IA est désormais visible, lui aussi
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Administration › Plugins › Assistant IA : les réglages sont rangés sous des titres, d'abord le service et son modèle.
  Une ligne dit ce qu'est chacun. Ce qui part et vers quel service, ce qui compte comme une demande ou coûte de
  l'argent et ce qu'il faut saisir exactement restent visibles ; le reste est derrière le ⓘ. Il en va de même dans
  Administration › IA et dans la partie IA de Mon compte ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Plugins : le bouton qui enregistre les réglages reste visible au bord de la fenêtre tant qu'il y a quelque chose à
  enregistrer, et indique ensuite que c'est fait. Dans un long formulaire, il était tout à la fin
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Barre latérale : le bouton qui la ferme (**«**) est toujours visible en haut de la barre, sur tablette aussi, et
  assez grand pour un doigt. Ensuite, **☰** dans le coin de la fenêtre la fait revenir, même quand les onglets des
  pages ouvertes sont affichés ; `Ctrl+\` (`⌘\` sur Mac) fait les deux (docs/EDITOR.md,
  [#115](https://github.com/mxmahmoud/whispmind/issues/115)).

### Fixed

- Assistant : jusqu'à 5 heures du matin, « demain » est le jour qui commence. La réponse donne le jour de la semaine et
  la date ([#77](https://github.com/mxmahmoud/whispmind/issues/77)).
- Assistant : il nomme les réglages, les boutons et les menus dans la langue de votre interface
  ([#78](https://github.com/mxmahmoud/whispmind/issues/78)).
- Assistant : une réponse qui disait seulement « je regarde d'abord » mettait fin à tout, de même qu'une connexion
  coupée avant le premier mot. Le serveur redemande une fois de lui-même, ce qui peut compter comme une demande de plus
  dans la journée ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant : « Tu l'as noté ? », demandé à voix haute ou sans point d'interrogation, était pris pour une note, et une
  note en arabe qui commence par « ما زال » (« toujours »), pour une question.
- Assistant : en turc et en arabe, il trouve une page par son nom même quand « mon » ou « à » y est accolé, comme dans
  « notlarıma » ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Assistant : une réponse que vous aviez arrêtée comptait comme s'appuyant sur du contenu externe, et la modification
  demandée ensuite attendait votre accord.
- Assistant : le titre d'un élément que la conversation avait ajouté était encore envoyé au service d'IA après le
  passage de cet élément à la corbeille.
- Assistant : de deux pages à mettre à la corbeille, l'une sous l'autre, celle du dessous était présentée comme
  disparue quand seule celle du dessus y avait été mise. Elle compte comme faite, et il est indiqué qu'elle est partie
  avec l'autre.
- Chat vocal : une date en allemand comme « Freitag, 1. Januar » est lue d'une seule traite. Elle était coupée au
  point.
- Chat vocal : le son des modèles de HeyGen ne pouvait pas être lu, et des marques écrites par un modèle, comme
  `<|speaker:0|>`, figuraient dans ce que vous aviez dit ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Pages : les notes que l'assistant ajoute l'une après l'autre ne sont pas plus espacées que les éléments d'une liste.
- Barre latérale : quand les onglets des pages ouvertes étaient affichés, un clic sur **☰** ouvrait **Mon compte** au
  lieu de la barre latérale. Sur grand écran, la page d'accueil d'un invité n'avait pas de bouton **☰**. Et la barre
  réapparaissait un instant pendant qu'elle se fermait ([#115](https://github.com/mxmahmoud/whispmind/issues/115)).
- Tâches : une tâche qui se répète est de nouveau là le jour venu, avec sa nouvelle date, dans Tâches, dans les widgets
  de l'application Android et pour les agents. Avant, il fallait d'abord que quelqu'un ouvre sa page
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP : les notes envoyées à la boîte de réception, les modifications de routines, les fichiers envoyés à une adresse
  d'envoi et les modifications de ses propres commentaires figurent dans la liste « Ce que les applications ont
  modifié ». Une adresse d'envoi n'atteint rien de plus que son jeton, et prend fin avec lui
  ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- MCP : une application sur votre propre ordinateur qui revient par un autre port, comme le font les agents en ligne de
  commande, n'est plus refusée quand elle se connecte une deuxième fois
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP : quand vous refusez une application, ou que sa demande est incorrecte, elle apprend de quel serveur vient la
  réponse ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP : les agents apprennent que les jours d'une routine se comptent à partir de 0 pour dimanche, et comment donner la
  fin d'une date ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP : les agents peuvent définir des icônes qui ont été envoyées, et une nouvelle ligne peut commencer par le jour
  qu'il est pour la personne et non pour le serveur. Une ancienne version d'une page a les mêmes liens que la page
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85), [#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- Tâches : cocher une tâche qui se répète les jours ouvrés occupait le serveur pendant des secondes quand sa date était
  le dernier jour de l'an 9999. `POST /api/tasks/check` refuse un jour qui n'existe pas dans le calendrier
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Docker Compose : `UPDATE_CHECK_URL` et `UPDATE_CHECK` dans `.env` n'avaient aucun effet, car `docker-compose.yml` ne
  les transmettait pas. Celui de cette version le fait. Si vous en gardez un plus ancien, reprenez les deux lignes du
  nouveau, ou utilisez l'interrupteur dans **Administration › Sécurité** (docs/DEPLOYMENT.md,
  [#114](https://github.com/mxmahmoud/whispmind/issues/114)).

## [6.5.0] - 2026-12-31

Whispmind 6.5.0 porte sur la conversation à voix haute avec l'assistant. Une commande vocale attend pendant que vous
réfléchissez : une pause n'y met plus fin, et elle peut durer un quart d'heure. Dans un chat vocal, vous pouvez
interrompre à tout moment pendant que le travail continue, couper le microphone et choisir la vitesse de la voix. Quand
l'assistant suggère plusieurs modifications, un seul appui les fait toutes, et vos notes n'attendent plus votre accord
simplement parce qu'un tableau contient des lignes venues du web. La corbeille dit ce qu'il en est : un lien vers une
page qui s'y trouve l'indique et propose **Restaurer**, là où l'on lisait jusqu'ici que vous n'aviez pas accès. Le
numéro 6.5.0 est propre à Whispmind, pour une version avec de plus grandes nouveautés : la dernière version de Nootion
qu'il contient reste la 6.4.0.

À savoir avant la mise à jour : sauvegardez le dossier de données, comme avant chaque mise à jour. Il n'y a pas de
migration, et personne n'a besoin de se reconnecter. Après la mise à jour, rechargez tous les onglets ouverts. Les
applications de la 6.4.3 continuent de fonctionner avec le nouveau serveur ; la voix propre à l'application Android
suit la vitesse choisie à partir de la version 6.5.0 de l'application. Une page marquée comme externe avant la mise à
jour garde sa marque, et les modifications qui s'appuient sur elle attendent toujours votre accord : si le texte est de
vous, retirez la marque avec **Ne plus traiter comme externe…** dans le menu **⋯** de la page. Dans les conversations
d'avant la mise à jour, les questions posées à voix haute reçoivent l'effort de réflexion « Rapide » jusqu'à ce que
vous y choisissiez de nouveau un autre. Une question à l'assistant qui ne nomme ni tableau ni jour peut demander une
recherche de plus dans vos pages, qui compte comme une demande.

Si vous écrivez des scripts ou des plugins : une question à l'assistant de plus de 8 000 caractères, ou de plus de
2 000 quand elle porte sur un passage sélectionné, est refusée (400 `too_long`), alors que sa fin était coupée
auparavant. Une question posée à voix haute reçoit l'effort « Rapide », sauf si `effortChosen: true` accompagne son
`effort` ou est enregistré avec la conversation. `POST /api/ai/runs/:id/apply` et `/dismiss` décident de plusieurs
modifications suggérées à la fois, pour la personne connectée et non avec un jeton d'API (docs/AI_ASSISTANT.md).

Le retour à la 6.4.3 fonctionne, et cette sauvegarde n'est pas nécessaire pour cela. Les liens vers des pages de la
corbeille y affichent de nouveau « Pas d'accès à cette page ». Rechargez alors tous les onglets ouverts.

### Added

- Commande vocale : elle attend pendant que vous réfléchissez. Après un appui, elle écoute jusqu'à ce que vous appuyiez
  sur la coche, ou jusqu'à ce qu'une demi-minute passe sans un mot ; les dix dernières secondes sont décomptées
  au-dessus du champ. Les mots apparaissent dans le champ pendant que vous parlez, pendant 15 minutes au plus, et une
  croix les efface. Avec un service vocal, un long enregistrement est envoyé en plusieurs parties, et « … » remplace
  celle qui n'a pas pu être comprise (docs/AI_ASSISTANT.md, [#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Chat vocal : vous pouvez l'interrompre à tout moment, et le travail continue. Un appui sur le grand bouton, ou
  n'importe où dans la fenêtre, fait taire la voix, et il vous écoute aussitôt. Ce que vous dites pendant qu'une
  réponse se prépare est traité juste après elle. Seul « Annuler », d'un appui ou dit sans rien d'autre, met fin au
  travail (docs/AI_ASSISTANT.md, [#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat vocal : un bouton coupe le microphone, et la touche M aussi. Rien n'est entendu ni envoyé jusqu'à ce que vous le
  réactiviez, et l'assistant continue de lire et de travailler. Une phrase commencée reste dans la fenêtre, à envoyer
  ou à effacer ; avec un service vocal, elle ne peut pas être gardée, et la fenêtre dit qu'elle n'a pas été envoyée
  ([#67](https://github.com/mxmahmoud/whispmind/issues/67)).
- Chat vocal : choisissez la vitesse de la voix, de 0,75 à 1,75 fois la vitesse normale. Elle est enregistrée sur
  l'appareil, et y vaut pour toutes les voix ([#68](https://github.com/mxmahmoud/whispmind/issues/68)).
- Chat vocal : la fenêtre montre depuis combien de temps une réponse se prépare, ce qui attend, et l'effort de
  réflexion ([#66](https://github.com/mxmahmoud/whispmind/issues/66),
  [#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistant : plusieurs modifications en attente forment une seule liste, et un appui les fait : **Tout appliquer
  (10)**, ou **Appliquer 9 sur 10** quand vous décochez l'une d'elles. Ce qui ne fait qu'ajouter est coché au départ.
  Ce qui remplace une valeur, va à la corbeille ou s'appuie sur du contenu externe, c'est à vous de le cocher. Quand
  vous demandez seulement de supprimer, tout est coché, et le bouton indique combien d'éléments partent
  (docs/AI_ASSISTANT.md, [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant : une modification qui met une page à la corbeille indique combien de sous-pages partent avec elle, et le
  bouton pour plusieurs aussi. Si une page et une autre située en dessous sont cochées toutes les deux, les deux
  partent, et **Tout annuler** remet chacune à sa place (docs/AI_ASSISTANT.md,
  [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant : une ligne au-dessus des modifications dit si elles sont faites ou si elles attendent votre accord, quoi
  que dise la réponse ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant : chaque modification en attente dit pourquoi elle attend, et nomme le contenu externe qui a été lu. Une
  fois que vous l'avez appliquée, vous pouvez y dire qu'un tel texte est de vous
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Corbeille : cochez plusieurs éléments, ou tous ceux d'un espace, et restaurez-les ou supprimez-les définitivement
  ensemble. La suppression demande une seule confirmation, avec le nombre. Ce qui n'a pas pu être fait reste coché,
  avec la raison (docs/EDITOR.md, [#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Corbeille : dans une page, trois lignes ou plus qui se suivent et mènent à des pages de la corbeille n'en forment
  plus qu'une, « 10 pages dans la corbeille ». Elle se déplie, et propose **Tout restaurer** et **Retirer les lignes**
  (docs/EDITOR.md, [#72](https://github.com/mxmahmoud/whispmind/issues/72)).

### Changed

- Assistant : il ne lit les textes venus de l'extérieur que si vous posez une question à leur sujet. Les lignes qu'une
  routine a rapportées du web, un calendrier que vous suivez, les réponses à un formulaire et les pages importées lui
  sont donnés quand votre message nomme leur tableau ou leur titre, porte sur un jour ou sur ce qui est prévu, ou
  concerne la page ouverte. Sinon, il sait seulement combien ont été laissés de côté, et les cherche quand il en a
  besoin (docs/AI_ASSISTANT.md, [#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant : chaque nouvelle conversation commence avec l'effort de réflexion « Standard », et une question posée à
  voix haute reçoit « Rapide », sauf si vous avez choisi un autre effort dans cette conversation même. Avant,
  « Maximum », choisi une fois, ralentissait dès lors toutes les réponses à voix haute
  ([#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Assistant : **Oui, directement** fait aussi les modifications sous lesquelles il se trouve. Quand vous activez ce
  réglage à côté d'une conversation, il indique combien de suggestions attendent encore, avec un bouton qui applique
  celles qui sont cochées ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Chat vocal : pendant un long travail, la voix dit une fois ce qu'elle fait, puis, au bout de 20 secondes, que cela
  prend plus de temps et que vous pouvez continuer à parler. Ensuite, elle écoute. Quand une réponse n'a pas de texte à
  elle, la voix nomme jusqu'à trois des modifications suggérées
  ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Commande vocale : pendant que vous parlez, le champ a une ligne à lui, et **Envoyer** attend la fin de la commande.
  Si le champ était vide, le bouton **Chat vocal**, grisé, garde sa place jusque-là, pour qu'aucun bouton ne bouge sous
  votre doigt ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Corbeille : un lien vers une page qui s'y trouve affiche son nom barré et **Restaurer**, à la place de « Pas d'accès
  à cette page ». Il en va de même pour les bases de données, les vues liées, les blocs synchronisés, les graphiques,
  les calendriers et les autres widgets, et pour la page elle-même à son adresse. Le texte de vos pages ne change pas :
  une fois la page restaurée, tous les liens vers elle fonctionnent de nouveau, dans chaque onglet ouvert
  (docs/EDITOR.md, [#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Corbeille : les personnes qui ne peuvent ni restaurer une page ni écrire dans celle qui y mène ne voient pas ces
  lignes. Les pages publiques, les exports et le papier les omettent aussi, et gardent le nom au milieu d'une phrase.
  Une page publique ne nomme jamais une page qui était déjà dans la corbeille quand son lien a été créé
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Les liens vers une page qui n'est pas partagée avec vous, ou qui a été supprimée, affichent « Supprimé ou non partagé
  avec vous » ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Projet : les pipelines sur GitHub ne gardent plus de trace de la construction des images, et gardent les fichiers
  d'installation une semaine au lieu de 90 jours ([#112](https://github.com/mxmahmoud/whispmind/issues/112)).
- Dépendances : glob 15.0.14, pour GHSA-ph72-6qx5-m2gq et GHSA-w4g8-mp59-hhc3.
  Rien ne l'atteignait ici de l'extérieur.

### Fixed

- Assistant : avec **Appliquer directement les modifications de l'assistant**, les notes attendaient votre accord dès
  qu'un tableau contenait des lignes venues du web, et la page qui les recevait comptait dès lors comme externe. Une
  page déjà marquée reçoit maintenant les notes aussitôt, tant qu'elle est ouverte
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant : une note n'attend plus parce qu'un de ses mots est le titre d'une page importée, comme « Chauffage » dans
  « Le chauffage de la salle du petit déjeuner est froid », ou parce que seul son début ressemble à une question :
  « Quand les invités arrivent demain, ajoute des serviettes »
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant : un lien vers une page de la corbeille, ou vers une page supprimée définitivement, faisait attendre toutes
  les modifications d'une réponse. L'assistant ne reçoit plus son titre
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant : « Note ça », après une réponse sur un contenu externe, était exécuté sans qu'il sache ce que « ça »
  voulait dire. Il le sait maintenant, et la modification attend votre accord
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant : une réponse vide du service d'IA ne met plus fin à tout. Le serveur redemande une fois de lui-même, ce
  qui compte comme une demande de plus dans la journée ([#70](https://github.com/mxmahmoud/whispmind/issues/70)).
- Assistant : une note se perdait sans un mot quand le modèle d'IA disait seulement qu'il l'écrivait. La question lui
  est maintenant posée encore une fois, et si rien ne vient, la réponse dit que rien n'a été modifié. Quand il dit
  avoir déjà écrit quelque chose, ce n'est pas encore vérifié
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Assistant : quand vous dites « vas-y » alors que de nouvelles pages, un texte pour une page ou des suppressions
  attendent votre accord, exactement les mêmes ne sont plus suggérées une deuxième fois. La réponse dit qu'elles
  attendent déjà. Avant, une page pouvait ainsi être créée deux fois.
- Assistant : une note ajoutée à une page ouverte qui se termine par une liste se place juste sous le dernier élément.
  Avant, une ligne vide séparait les notes.
- Assistant : une modification que vous avez annulée il y a plus de 30 jours reste affichée comme annulée, et
  l'assistant ne la croit plus faite ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Assistant : quand vous appliquiez une modification d'une réponse plus ancienne, sa page était marquée comme externe
  si un contenu lu pour la réponse avait été marqué depuis. Seul compte maintenant ce que la réponse elle-même avait
  reçu ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Assistant : la carte d'une modification ne mène plus à une page qui est dans la corbeille ou qui n'est plus partagée
  avec vous.
- Assistant : quand une annulation était refusée, la réponse nommait la page. Si ce titre venait de l'extérieur,
  l'assistant le recevait avec le message suivant comme si c'étaient vos propres mots. Une telle réponse compte
  maintenant comme externe.
- Assistant : une modification suggérée que l'on appliquait au moment même où le serveur s'arrêtait, par exemple pour
  une mise à jour, finissait en échec avec « Erreur interne du serveur ». Elle reste maintenant en attente, et
  l'application montre ce qui a été fait dès que le serveur est de retour.
- Assistant : une question de plus de 8 000 caractères perdait sa fin sans un mot. Elle n'est plus envoyée : elle reste
  dans le champ, et le chat dit pourquoi. Une question sur un passage sélectionné était coupée de la même façon à 2 000
  caractères. Elle est maintenant refusée, avec la raison ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Assistant : un appui sur **Arrêter** pendant qu'une nouvelle conversation était encore en cours de création était
  ignoré, et la question recevait quand même sa réponse.
- Chat vocal : une réponse qui échouait sans un mot mettait fin à l'écoute. La voix le dit maintenant, et écoute de
  nouveau ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat vocal : un « oui » dit avant que l'assistant ait demandé s'il peut chercher quelque chose sur le web n'est
  jamais pris pour la réponse à cette question ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat vocal : **Réessayer**, sous une question posée à voix haute, la pose de nouveau comme telle, et la réponse est
  lue à voix haute, même quand la précédente avait déjà modifié quelque chose.
- Chat vocal : la fin de la conversation reste visible quand la fenêtre du chat vocal s'agrandit.
- Commande vocale : ce que vous aviez dit était perdu quand l'onglet passait à l'arrière-plan alors qu'un service vocal
  devait encore le comprendre ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Corbeille : quand un élément ne peut pas être restauré ou supprimé, la raison est indiquée ; avant, il ne se passait
  rien ([#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Corbeille : une sous-page supprimée définitivement emporte sa ligne dans la page où elle se trouvait
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Invités : les onglets ouverts des invités, et des autres personnes avec qui seules certaines pages d'un espace sont
  partagées, recevaient les identifiants, jamais les titres, d'autres pages de cet espace quand elles étaient
  renommées. Ils n'apprennent plus que ce qui concerne les pages partagées avec eux.
- Pages : déplacer une sous-page dont le lien a été créé avec **/page** emporte ce lien
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pages : « Visités récemment » est à jour après la suppression ou la restauration d'une page
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pages : la ligne qui dit pourquoi une base de données, une vue liée, un widget ou un calendrier ne peut pas être
  affiché n'apparaît et ne disparaît plus toutes les quelques secondes
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Pages : sur un téléphone, une page qui ne peut pas être affichée a le bouton du menu
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).

## [6.4.3] - 2026-12-30

Whispmind 6.4.3 accepte les imports volumineux. Les administrateurs choisissent ce que l'on peut envoyer en une fois, et
l'export d'un grand espace de travail, livré sous forme d'une archive de plusieurs archives, arrive en entier : avant,
ses grosses parties étaient laissées de côté, et presque rien n'était importé. Le numéro 6.4.3 est propre à Whispmind :
la dernière version de Nootion qu'il contient reste la 6.4.0.

À savoir avant la mise à jour : sauvegardez le dossier de données, comme avant chaque mise à jour. Il n'y a pas de
migration, et personne n'a besoin de se reconnecter. Après la mise à jour, rechargez tous les onglets ouverts. Le retour
à la 6.4.2 fonctionne : seul `IMPORT_MAX_MB` y compte de nouveau.

### Added

- Import de fichiers : les administrateurs fixent ce que l'on peut envoyer en une fois, jusqu'à 50 000 Mo, dans
  Administration › Sécurité. Tant que le champ est vide, `IMPORT_MAX_MB` compte, ou 500 Mo (docs/DEPLOYMENT.md,
  [#61](https://github.com/mxmahmoud/whispmind/issues/61)).
- Import de fichiers : quand les fichiers choisis sont trop volumineux ensemble, l'import le dit avant de les envoyer.

### Changed

- Import de fichiers : là où plus de 500 Mo sont autorisés, une archive peut contenir plus de 20 000 fichiers, en
  proportion.
- Dépendances : minimatch 11.0.25, pour GHSA-p9q2-3w37-w9wr. Rien ne l'atteignait ici de l'extérieur.

### Fixed

- Import de fichiers : un export qui est une archive de plusieurs archives est importé en entier. Les parties plus
  grosses que ce que peut être un fichier joint (`MAX_UPLOAD_MB`, 50 Mo par défaut) étaient laissées de côté.
- Import de fichiers : quand le disque du serveur est plein, l'import s'arrête et le dit. Avant, tout le serveur pouvait
  s'arrêter.
- Import de fichiers : ce qu'un import avait décompressé quand le serveur a été arrêté en plein milieu est supprimé au
  démarrage suivant. Avant, cela restait sur le disque pour toujours.

## [6.4.2] - 2026-12-30

Whispmind 6.4.2 accepte des photos et des fichiers dans le formulaire d'un bouton : photographiez un reçu avec votre
téléphone, et il arrive dans la nouvelle ligne. Une carte peut n'afficher que les lignes d'une vue de sa base de
données, par exemple les lieux d'un seul voyage parmi une longue liste. La page défile quand vous faites glisser quelque
chose vers son bord ou que vous sélectionnez du texte au-delà. Et une base de données s'imprime avec toutes ses lignes
et toutes ses colonnes : avant, une feuille en portrait ne contenait souvent que les premières lignes. En plus de ses
propres changements, cette version reprend en partie, en le réécrivant, ce que Nootion a fait après sa version 6.4.0 :
la ligne ouverte à côté de la page qui revient à l'endroit où vous l'avez quittée, le texte sur le bouton qui met les
longues lignes de code à la ligne, le défilement pendant que l'on déplace quelque chose ou que l'on sélectionne du
texte, et la façon dont s'affichent les fichiers que des agents IA mettent dans une page (commits 7befff287b8f,
9f937d5bb09f, d82c42dd3ee1 et e3e1da1e13c4 de Nootion). Du [fork de Nootion de
borotj](https://github.com/borotj/Nootion) viennent, en partie et réécrits eux aussi, les fichiers dans les formulaires,
la carte limitée à une vue, la vérification des boutons qu'un script écrit, et les pages dont seuls les blocs modifiés
sont écrits (7bccc16ada97, 9aa7e6cd7cb0, 020f0a4e04d3 et affa464c5082). Le numéro 6.4.2 est propre à Whispmind : la
dernière version de Nootion reprise ici reste la 6.4.0.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données, comme avant chaque mise à jour. Il n'y a
pas de migration, et l'index de recherche n'est pas reconstruit : vos pages, vos bases de données, vos conversations et
vos réglages restent tels quels, et personne n'a besoin de se reconnecter. Les plugins fournis sont mis à jour avec le
serveur. Après la mise à jour, rechargez tous les onglets ouverts. Un bouton dont le formulaire demande des photos ou
des fichiers ne peut pas être utilisé dans une application ou un onglet ouvert d'avant cette version : il affiche
« Rechargez ou mettez l'application à jour », et une confirmation est demandée avant d'enregistrer par-dessus. Les
applications antérieures à la 6.3.4 ne demandent rien : elles montrent un tel bouton sans ses réglages, et y enregistrer
les ferait perdre ; mettez-les donc à jour d'abord. Pour prendre une photo dans l'application Android, il faut
l'application de cette version ; une plus ancienne propose à la place la liste des fichiers, et tout le reste y
fonctionne. Là où les invités sont désactivés, leurs routines ne s'exécutent plus et ils ne reçoivent plus d'e-mails,
jusqu'à ce que les invités soient de nouveau autorisés.

Si vous écrivez des plugins : `ui.ai.consentWords` ne répond « yes » que pour un message fait uniquement de mots qui
disent oui. « Oui, et ajoute-le ensuite à ma liste » y comptait comme un oui depuis la 6.3.6, et ce n'est plus le cas.
Et une route ouverte à tous (`{ public: true }`) reçoit au plus 256 Ko de la part d'une personne qui n'est pas connectée
(docs/PLUGINS.md). Si vous utilisez des scripts ou des agents IA : une page envoyée dans le JSON de l'éditeur est
refusée quand un bloc se trouve là où l'éditeur ne peut pas l'avoir ou qu'un `content` n'est pas une liste ; un bouton
écrit avec un jeton d'API est refusé quand ses réglages ne peuvent pas être lus ; et un fichier ajouté avec
`?insert=true` ou `insertIntoPage` est un bloc de fichier ou un lecteur, là où il n'était qu'un lien (docs/API.md,
docs/MCP.md).

Revenir à la 6.4.1 est possible, et cette sauvegarde n'est pas nécessaire pour cela. Un bouton dont le formulaire
demande des photos ou des fichiers ne peut pas y être utilisé, et son formulaire public ne s'ouvre pas ; une carte qui
montre une vue y montre tous les lieux. Ces deux réglages restent enregistrés, tant que personne n'y enregistre
par-dessus le bouton, et s'appliquent de nouveau après la mise à jour suivante. Rechargez alors tous les onglets
ouverts.

### Added

- Boutons : une question d'un formulaire peut demander des photos ou des fichiers, jusqu'à 10 à la fois. Ils vont dans
  une colonne de fichiers de la ligne que le bouton ajoute, et sur un téléphone, une photo peut être prise sur place. Un
  fichier qui n'a pas pu être envoyé est nommé et peut être renvoyé, sans que le bouton s'exécute une deuxième fois. Un
  formulaire public ne demande pas de fichiers (docs/BUTTONS.md).
- Carte : une carte peut afficher les lignes d'une vue de sa base de données, avec les filtres de cette vue. Toute
  personne qui peut modifier la page la choisit sous la carte, à côté de **Affiche** (docs/MAP.md).
- Éditeur : la page défile quand vous faites glisser un bloc, une ligne, une carte, un événement de calendrier ou du
  texte sélectionné près de son bord supérieur ou inférieur, d'autant plus vite que vous êtes près du bord
  (docs/EDITOR.md).
- Éditeur : quand vous sélectionnez du texte à la souris et que vous la tenez au bord ou au-delà, la page défile vers le
  haut ou vers le bas, et un bloc de code aux longues lignes défile sur le côté. La sélection se poursuit sur ce qui
  apparaît, y compris sur les pages que vous pouvez seulement lire (docs/EDITOR.md).
- API et MCP : `PUT /api/pages/:id/content` et `replace_page_content` acceptent `expectedRevision`, et refusent quand la
  page a changé depuis sa lecture. La réponse donne la `revision` pour la modification suivante (docs/API.md,
  docs/MCP.md).
- MCP : `upload_attachment` accepte les images AVIF et les fichiers Markdown, CSV et JSON, ainsi que du base64 avec des
  retours à la ligne ou un préfixe `data:`. Ses refus disent quoi faire (docs/MCP.md).

### Changed

- Ligne à côté de la page : quand vous y revenez avec Précédent, Suivant ou par un onglet, vous la retrouvez à l'endroit
  où vous l'aviez quittée (docs/DATABASES.md).
- Assistant : quand il demande « Chercher cela sur le web ? », seul un oui clair compte. « Oui, et ajoute-le ensuite à
  ma liste » est pris pour une nouvelle question, et il redemande avant de chercher quoi que ce soit
  (docs/AI_ASSISTANT.md).
- Blocs de code : le bouton qui met les longues lignes à la ligne porte le texte **Retour à la ligne** là où le bloc est
  assez large.
- Historique de la page : restaurer une version n'écrit que les blocs qui diffèrent. Les commentaires des autres blocs
  gardent ainsi leur place, et les curseurs et les rappels des autres personnes restent.
- API et MCP : une page renvoyée dans le JSON de l'éditeur n'écrit, elle aussi, que les blocs qui diffèrent. Dans les
  autres, les mentions et les rappels restent à qui ils étaient, et le même contenu renvoyé ne change rien (docs/API.md,
  docs/MCP.md).
- API et MCP : un fichier ajouté à une page avec `?insert=true` ou `insertIntoPage` s'affiche comme quand vous l'y
  déposez : une image telle quelle, une vidéo ou un son dans un lecteur, tout le reste en bloc de fichier, un PDF avec
  ses pages. Avant, tout ce qui n'était ni une image ni un son devenait un lien. Quand la page est réécrite à partir de
  Markdown, un tel bloc est conservé, et la réécriture est refusée si elle devait le modifier ou le perdre (docs/API.md,
  docs/MCP.md).
- Importation : une image SVG d'une page importée devient un bloc de fichier, car l'image elle-même ne s'affichait
  jamais, et une vidéo d'un import Markdown reçoit un lecteur.

### Fixed

- Impression : une base de données s'imprime avec toutes ses lignes et toutes ses colonnes. Sur une feuille en portrait,
  seules les premières lignes étaient souvent imprimées, sous forme de cartes ; en paysage, les dernières colonnes
  étaient coupées. Un tableau large est maintenant imprimé en plus petits caractères, puis, si cela ne suffit pas,
  chaque ligne se poursuit sur une deuxième. Les noms des colonnes figurent sur chaque feuille, et chaque somme sous sa
  colonne (docs/EDITOR.md).
- Impression : un kanban avec beaucoup de colonnes continue en dessous au lieu d'être coupé, et une carte d'une galerie,
  une ligne d'une liste ou un jour d'un calendrier n'est plus réparti sur deux feuilles. Une chronologie est toujours
  coupée sur le côté.
- Impression : dans les versions récentes de Firefox, des colonnes côte à côte commencent là où il y a de la place sur
  la feuille et continuent côte à côte sur la suivante. Avant, elles commençaient sur une nouvelle feuille, et à la fin
  de celle-ci, une ligne était souvent coupée par le milieu.
- Impression : une vue qui ne montre que ses premières lignes indique combien il y en a en tout (docs/EDITOR.md).
- Impression : les longues lignes de code passent à la ligne au lieu d'être coupées (docs/EDITOR.md).
- Impression : un bloc de code reste avec la barre qui indique son langage. Avant, cette barre se retrouvait souvent
  seule en bas d'une feuille, et le code commençait sur la suivante.
- Impression : avec le thème sombre, les marges de la feuille restent blanches.
- Assistant : un oui avec une condition, un doute ou un autre endroit n'autorise plus une recherche sur le web : « oui,
  si c'est gratuit », « oui, peut-être », « oui, dans mes notes ». L'assistant redemande (docs/AI_ASSISTANT.md).
- Assistant : une phrase qui ne fait que parler du web ne compte plus comme une demande d'y chercher : « Ajoute une
  tâche : chercher des hôtels sur internet », « rappelle-moi de chercher sur internet », « oui, désactive la recherche
  web », « je chercherai moi-même sur internet », « demande-moi avant de chercher sur internet » (docs/AI_ASSISTANT.md).
- Assistant : « non annuler », « annuler ? » et « no undo » n'annulent plus rien.
- Ligne à côté de la page : quand une ligne était ouverte ainsi, un clic rapide sur une page de la barre latérale, sur
  un autre onglet ou sur un lien à côté de la ligne vous y emmenait, puis vous ramenait aussitôt. Vous y restez
  maintenant, et la ligne est toujours ouverte dans l'onglet que vous avez quitté.
- Colonne de fichiers : quand vous choisissez plusieurs fichiers à la fois et que l'un d'eux ne peut pas être envoyé,
  les autres sont conservés, et le message nomme celui qui manque.
- Invités : dès que les administrateurs désactivent les invités, ceux-ci ne reçoivent plus de messages : ni e-mails pour
  les mentions, les réponses, les rappels et les avis, ni lien pour un nouveau mot de passe. Une mention, une réponse ou
  un rappel qui arrive entre-temps figure dans leurs listes dès que les invités sont de nouveau autorisés, et n'est pas
  envoyé après coup (docs/DEPLOYMENT.md).
- Invités : tant que les invités sont désactivés, une routine qui s'exécute au nom d'un invité est ignorée, et une
  exécution d'IA qu'un invité a lancée s'arrête. L'historique de la routine dit pourquoi. Elle reste activée, et reprend
  à sa prochaine échéance une fois les invités de nouveau autorisés (docs/ROUTINES.md).
- Invités : les adresses d'envoi, les adresses d'exportation de bases de données et les liens de calendrier créés par
  des invités cessent eux aussi de fonctionner tant que les invités sont désactivés.
- Carte : la fiche ouverte d'un lieu reste ouverte tant que rien ne change, et une épingle dont le déplacement a été
  refusé revient à sa place.
- Carte : la recherche parmi vos lieux ne tient plus compte du point du i turc ni de la hamza des lettres arabes.
- Éditeur : tourner la molette de la souris pendant que vous sélectionnez du texte ne met plus fin à la sélection.
- Éditeur : le menu de mise en forme reste visible quand le texte sélectionné remplit la fenêtre, et ne se place plus
  par-dessus la barre latérale quand vous sélectionnez une longue ligne de code.
- Éditeur : le rectangle qui sélectionne des blocs fait défiler la page régulièrement près du haut et du bas.
- Blocs dépliables : un bloc dont le titre contient un lien vers une page ou une équation ne se défait plus lors des
  importations et dans le Markdown envoyé par des scripts. Le titre les garde sous forme de texte.
- Sécurité : une rafale de très grosses requêtes, envoyée par une personne sans compte, pouvait remplir la mémoire d'un
  petit serveur et le faire s'arrêter. D'une requête sans connexion ni jeton d'API, le serveur ne lit plus que 256 Ko au
  maximum ; rien ne change pour les fichiers envoyés (docs/API.md).
- Application de bureau sous Linux : un message conçu pour cela par un autre programme du même ordinateur pouvait couper
  l'application du bureau ou lui faire occuper beaucoup de mémoire (RUSTSEC-2026-0740).
- API : un contenu envoyé en JSON est refusé quand un bloc se trouve là où l'éditeur ne peut pas l'avoir, comme une
  colonne hors de son groupe ou du texte hors d'une ligne. Il était enregistré jusqu'ici, et la page ne pouvait alors
  plus être modifiée, ou perdait des blocs dès que quelqu'un l'ouvrait (docs/API.md).
- API : un contenu envoyé en JSON est aussi refusé quand le `content` d'un bloc ou de la page n'est pas une liste. Un
  texte à cet endroit était ignoré sans un mot, et à la place de la liste de la page elle-même, il vidait la page
  (docs/API.md).
- Jetons d'API : un bouton écrit en JSON dont les réglages ne peuvent pas être lus est refusé. Avant, il était
  enregistré comme un bouton que personne ne pouvait utiliser (docs/API.md).
- API : un bouton copié dans une page qui contient déjà l'original, par un script ou en y déplaçant des blocs, exécute
  ses propres étapes.
- API et MCP : un fichier envoyé sans type, comme `curl` envoie les fichiers WebP, AVIF, MP4 et WebM et comme `requests`
  en Python envoie tous les fichiers, est reconnu à la fin de son nom. Avec `?insert=true` ou `insertIntoPage`, il
  s'affiche comme image ou dans un lecteur, là où il n'était qu'un lien, et un PDF est conservé comme PDF et non comme
  texte (docs/API.md).
- API : quand un script avait envoyé un texte, un libellé, une légende ou un nom coupé au milieu d'un emoji, les
  modifications suivantes avec `expectedRevision` étaient refusées. Elles sont maintenant acceptées.
- API : une section de page renvoyée sans changement avec `keep` laisse la « Dernière modification » telle quelle, même
  quand quelqu'un a la page ouverte.
- Sauvegardes : un fichier qui n'a pas pu être inséré dans une page ne peut plus faire échouer une sauvegarde en cours.
- Tests : « Résultats ajoutés : 1 » au lieu de « 1 résultats ajoutés », et les statuts se lisent bien avec le thème
  sombre.
- Langues : en français, aucune ligne des modèles prêts à l'emploi et de la page de démo ne commence plus par un
  deux-points, un point d'interrogation ou un guillemet fermant.
- Langues : en arabe, un tableau dit combien de colonnes sont masquées, et non plus combien de lignes, et la ligne
  au-dessus de la liste d'une carte a la virgule arabe.

## [6.4.1] - 2026-12-29

Whispmind 6.4.1 parle turc et arabe : dans toute l'interface, dans ses e-mails et dans les applications pour ordinateur
et téléphone. Une date peut s'écrire « yarın 9'da » ou « غدًا الساعة 9 », la recherche trouve les mots comme on les
tape, et l'assistant comprend de courtes commandes dans les deux langues. En arabe, tout va de droite à gauche. Dans
toutes les langues, chaque bloc d'une page commence maintenant du côté de sa première lettre. Environ 2 600 textes en
allemand, en français, en espagnol et en italien ont été relus et rendus plus clairs. Et il y a une application pour
iPhone et iPad, que vous signez avec votre propre compte Apple ; pour la plupart des gens, Whispmind sur l'écran
d'accueil y reste la meilleure solution. Cette version ne contient que des modifications propres à Whispmind : le numéro
6.4.1 est le sien, et la dernière version de Nootion qu'elle contient reste la 6.4.0.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données, comme avant chaque mise à jour. Il n'y a
pas de migration, et l'index de recherche n'est pas reconstruit : vos pages, vos bases de données, vos conversations et
vos réglages restent tels quels, et personne n'a besoin de se reconnecter. Chacun garde sa langue ; le turc et l'arabe
se choisissent sous **Mon compte › Langue**. Seule une personne qui n'est pas connectée, par exemple sur une page
publique, peut les voir sans les avoir choisis, quand son navigateur les demande. Après la mise à jour, rechargez tous
les onglets ouverts : un onglet plus ancien ne connaît pas les nouvelles langues, et peut s'arrêter sur une erreur si
vous en choisissez une dans une autre fenêtre. En allemand, en français, en espagnol et en italien, certains boutons et
réglages ont changé de nom. Un paragraphe en arabe ou en hébreu sur une page en français se trouve maintenant à droite ;
seul l'affichage change, rien n'est modifié dans la page. Les plugins fournis sont mis à jour avec le serveur.
L'application Android et l'application de bureau de la 6.4.0 continuent de fonctionner avec le nouveau serveur ;
mettez-les à jour pour que leurs propres textes, comme la liste des serveurs, les menus et les widgets, soient eux aussi
en turc ou en arabe.

Revenir à la 6.4.0 est possible, et cette sauvegarde n'est pas nécessaire pour cela. Avant, les personnes qui utilisent
le turc ou l'arabe devraient choisir une autre langue : la 6.4.0 ne connaît pas ces deux-là. Tant qu'elles n'en ont pas
choisi une autre, elle leur affiche l'application en anglais, ne leur envoie aucun e-mail et ne les prévient pas quand
quelqu'un les mentionne. Rechargez alors tous les onglets ouverts.

### Added

- Langues : le turc et l'arabe, pour l'interface, l'assistant, les plugins fournis, les e-mails, les modèles prêts à
  l'emploi, la page de démo et les applications pour ordinateur, Android, iPhone et iPad. Dans ces deux langues, les
  noms des emojis restent en anglais. Les notes de version y sont traduites à partir de cette version
  (docs/TRANSLATING.md).
- Arabe : toute l'interface va de droite à gauche, avec la barre latérale à droite, tout comme les tableaux, les
  calendriers, les chronologies et les e-mails. Le code, les formules et les adresses web vont toujours de gauche à
  droite. Les dates et les nombres utilisent les chiffres 0 à 9 et le calendrier grégorien ; dans les cellules de
  nombre, les chiffres d'un clavier arabe sont lus aussi (docs/TRANSLATING.md, docs/DATABASES.md).
- Dates en toutes lettres : « yarın 9'da », « 3 gün sonra », « غدًا الساعة 9 » et « بعد يومين » sont compris partout où
  une date peut s'écrire avec des mots, quelle que soit la langue de votre application (docs/TRANSLATING.md).
- Cases à cocher : « evet » et « نعم » cochent une case quand un fichier CSV est importé, qu'une colonne devient une
  colonne de cases à cocher, ou qu'un bouton ou une routine les écrit, comme « oui ».
- Assistant : les mots qu'il reconnaît sans interroger le service d'IA, comme oui et non, « annule ça » (« geri al »,
  « تراجع ») et « rappelle-moi » (« hatırlat », « ذكرني »), fonctionnent aussi en turc et en arabe, tapés ou dits à voix
  haute. Dans ces deux langues, un oui à sa question « Chercher cela sur le web ? » est un message qui ne dit rien de
  plus ; un message plus long compte comme une nouvelle question. Le chat vocal peut écouter dans les deux langues. La
  qualité de la reconnaissance dépend du service vocal, du navigateur ou du téléphone (docs/AI_ASSISTANT.md).
- Application pour iPhone et iPad : la version contient un fichier non signé, `Whispmind_6.4.1_ios-unsigned.ipa`. Un
  outil sur votre ordinateur le signe avec votre propre compte Apple ; avec un compte gratuit, l'application fonctionne
  7 jours, puis il faut la signer de nouveau. Elle a une liste de serveurs, comme l'application Android, mais pas de
  notifications, et elle n'ouvre aucune page sans connexion. Pour la plupart des gens, l'écran d'accueil est la
  meilleure solution : dans Safari, **Partager**, puis **Sur l'écran d'accueil**. Cela ne coûte rien, cela reste, et
  c'est la seule solution avec des notifications. L'application est construite et vérifiée sur GitHub, et elle a été
  lancée dans les simulateurs d'un iPhone et d'un iPad, mais elle n'a encore été essayée sur aucun appareil : merci de
  signaler ce qui ne marche pas (docs/DESKTOP.md).
- README : deux nouveaux clips. Dans l'un, l'assistant nomme chaque ligne qu'il supprimerait et attend **Appliquer** ;
  dans l'autre, quelqu'un lui parle dans le chat vocal.

### Changed

- Pages : chaque bloc commence du côté de sa première lettre, dans toutes les langues : un paragraphe en arabe à droite
  sur une page en français, un paragraphe en français à gauche sur une page en arabe. Les puces, les cases et les
  flèches des listes suivent. Les titres, les commentaires, les cellules et les réponses de l'assistant obéissent à la
  même règle, tout comme un champ de texte pendant que vous tapez. Une page publique et un formulaire public suivent le
  sens de la langue dans laquelle ils sont écrits, pour tous les visiteurs ; seules les bases de données d'une telle
  page suivent la langue du visiteur.
- Formulations : environ 2 600 textes en allemand, en français, en espagnol et en italien sont plus clairs, ou nomment
  une même chose partout de la même façon. Certains boutons et réglages ont un nouveau nom : en français, par exemple,
  la section « Marque » sous **Administration** s'appelle maintenant **Nom et logo**, et elle a changé de même en
  allemand, en espagnol et en italien.
- Recherche : les lettres que l'on tape souvent l'une pour l'autre comptent comme une seule. « ışık » trouve aussi
  « isik », et là où l'application est en turc, « isik » trouve aussi « ışık ». « احمد » trouve « أحمد », et « مدرسة »
  trouve « المدرسة ». Dans une base de données, le champ de recherche et les filtres confondent eux aussi ces lettres,
  mais pas un mot avec et sans l'article arabe. Un filtre sur du texte peut donc afficher quelques lignes de plus
  qu'avant (docs/DATABASES.md).

### Fixed

- Routines : dans l'application Android, deux liens de l'éditeur d'une routine, vers **À propos de moi** et vers les
  réglages de notifications, ouvraient leur page à la place de l'éditeur, et ce qui n'était pas enregistré disparaissait
  sans question. Maintenant, l'application demande d'abord.
- Assistant : « oui, ça suffit » ou « oui, évite internet » ne compte plus comme un oui quand il demande s'il doit
  chercher quelque chose sur le web. Et « non annullare » et « no deshacer », qui veulent dire « ne pas annuler » en
  italien et en espagnol, n'annulent plus la dernière modification.
- Cases à cocher : le « sì » italien coche une case quand un fichier CSV est importé, qu'une colonne devient une colonne
  de cases à cocher, ou qu'un bouton ou une routine l'écrit. Avant, la case restait vide, et une colonne CSV de « sì »
  et de « no » devenait une colonne de texte.
- Téléphones : un long nom d'espace ne pousse plus les listes déroulantes hors de l'écran, comme celles de **Toutes les
  pages**. Le tableau des utilisateurs, sous **Administration**, se fait défiler jusqu'à sa dernière colonne, et sous
  **Services connectés**, l'indication pour en connecter un se lit en entier.
- Vues et listes : dans une vue en liste, les noms des colonnes ne sont plus coupés après une ou deux lettres. Un long
  titre de page ne cache plus l'heure d'une notification ou d'une conversation avec l'assistant.
- Langues : en français, aucune ligne de l'interface ne commence plus par un deux-points, un point d'interrogation ou un
  guillemet fermant. En allemand, les touches à côté des menus s'appellent comme sur le clavier, « Strg » et
  « Umschalt ». En espagnol, l'heure des rappels, des versions et des sauvegardes s'écrit « 09:00 » comme partout
  ailleurs, et non plus « 9:00 ».

## [6.4.0] - 2026-12-29

Whispmind 6.4.0 laisse l'assistant finir ce que vous avez demandé pendant que vous êtes ailleurs : verrouillez le
téléphone ou fermez l'application, et la réponse est dans la conversation à votre retour. « Rappelle-moi demain à 8 h
d'appeler le plombier » crée maintenant un rappel, à la voix aussi, et le lait qui est déjà sur la liste de courses n'y
est plus ajouté une deuxième fois sans que vous le demandiez. Les routines peuvent se taire quand il n'y a rien à
signaler, s'en tenir à ce qui commence bientôt et réunir les nouvelles du jour dans une seule notification. Les
administrateurs voient combien chaque personne utilise l'IA, et à peu près ce que cela coûte. Plusieurs lignes
sélectionnées d'un tableau se modifient d'un coup, avec un retour en arrière possible, et une question du formulaire
d'un bouton peut tirer ses choix d'une colonne. Les agents IA peuvent corriger une page sans qu'elle perde ses couleurs,
ses graphiques et ses boutons. Et dans l'application Android, les liens vers d'autres sites web s'ouvrent dans le
navigateur du téléphone.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Les migrations 0090 à 0093 s'exécutent au
premier démarrage. Elles ajoutent le réglage des nouvelles pages en pleine largeur (0090), les espaces auxquels se
limite une routine ou un modèle récurrent enregistré avec un jeton d'API (0091), une table qui dit où en est chaque page
dans l'index de recherche (0092), et les jetons utilisés par les exécutions d'IA (0093). Avec 88 747 pages et lignes
(891 Mo), le serveur était prêt au bout de 5 secondes, sur un seul cœur de processeur et avec 512 Mo de mémoire ; si les
données sont sur une carte mémoire, cela peut durer plus longtemps. Si le serveur est éteint en plein milieu, il reprend
à son prochain démarrage, et rien n'est perdu. Le fichier de données grossit de 3 à 8 %. Ensuite, le serveur réécrit en
arrière-plan le texte de recherche des lignes, dans les bases de données qui ont une colonne de personnes : une
demi-minute pour un dossier de cette taille, pendant laquelle une recherche peut prendre jusqu'à deux secondes. Vos
pages, vos bases de données, vos conversations et vos réglages restent tels quels, et personne n'a besoin de se
reconnecter. Après la mise à jour, rechargez tous les onglets ouverts : un onglet plus ancien continue jusque-là comme
avant. Le quitter met donc encore fin à sa réponse, et il ne montre pas les nouveautés. Une réponse que l'assistant est
en train d'écrire s'arrête avec la mise à jour, comme avant. L'application Android et l'application de bureau de la
6.3.6 continuent de fonctionner avec le nouveau serveur. Certaines corrections se trouvent dans les applications
elles-mêmes, mettez-les donc à jour aussi : les liens qui s'ouvrent dans le navigateur du téléphone sous Android, et
l'espace sous **Sur cet ordinateur** sous macOS. Si votre dossier de données vient du fork de Nootion de borotj et que
Whispmind l'a déjà utilisé, les routines qui y avaient été enregistrées avec un jeton d'API ne sont plus limitées aux
espaces de ce jeton : enregistrez-les de nouveau avec le jeton (docs/DEPLOYMENT.md).

Certaines choses se comportent ensuite autrement. Fermer l'application ou verrouiller le téléphone ne met plus fin à une
réponse de l'assistant : elle continue, et peut encore modifier ce que vous avez demandé, jusqu'à ce que vous appuyiez
sur **Arrêter**. Un rappel que vous demandez est créé tout de suite, même là où vos autres modifications attendent
**Appliquer**. Ce qui est déjà sur une liste sans être coché n'est ajouté de nouveau que si vous appuyez sur **Ajouter à
nouveau** ou le dites. Ce qu'un bouton dans une page d'autres personnes écrit dans vos propres pages, et ce que
l'assistant y copie de textes d'autres personnes, continue de compter comme venant d'elles. Des modifications qui se
font tout de suite peuvent donc attendre votre accord plus souvent. Sur un téléphone, le partage, l'étoile, l'historique
et la corbeille d'une page se trouvent dans son menu **⋯**. Importer un fichier CSV demande un appui de plus : une
fenêtre demande d'abord si vous l'avez écrit vous-même. L'étape d'IA d'une routine est ignorée quand il reste moins de
demandes d'IA du jour qu'il ne lui en faut. Une routine qui échoue cinq fois de suite n'est mise en pause que si une
demi-heure ou plus sépare le premier échec du dernier ; après vingt échecs de suite, elle l'est dans tous les cas. Une
exportation s'interrompt quand une page qu'elle contient est supprimée définitivement entre-temps, plutôt que de laisser
un trou. Si vous utilisez des jetons d'API, des scripts ou des agents IA : une routine ou un modèle récurrent enregistré
désormais avec un jeton s'en tient aux espaces de ce jeton quand il s'exécute, jusqu'à ce que quelqu'un l'enregistre
dans l'application ; ceux d'avant continuent comme avant. Dans le Markdown qu'envoient les scripts, les agents, les
boutons et les routines, une citation qui commence par un emoji devient un bloc mis en évidence, et `==words==`, `<u>`
et `<br>` sont interprétés ; une barre oblique inverse, comme dans `\==`, garde les signes tels quels. Un agent qui
réécrit une page essuie un refus quand cela déferait ce que le Markdown ne sait pas dire, sauf s'il confirme la perte
(voir « Modifications »).

Revenir à la 6.3.6 est possible, et cette sauvegarde n'est pas nécessaire pour cela : la 6.3.6 démarre avec le dossier
de données mis à jour. Les pages, les lignes, la recherche, les formulaires, les jetons et les routines y sont aussitôt
en ordre, et vous pouvez refaire la mise à jour plus tard. Ce qui est nouveau y est ignoré, mais reste conservé tant que
personne n'enregistre par-dessus. Les routines et les modèles récurrents enregistrés avec un jeton d'API n'y sont plus
tenus aux espaces de ce jeton : lors d'un essai, une routine que la 6.4.0 avait refusée a écrit dans un autre espace.
Les routines s'y passent de leurs nouvelles options : un message arrive aussi quand il n'y a rien à signaler ; des
lignes sont ajoutées même si elles commencent bien plus tard, et une fois pour chaque site web qui donne la même
nouvelle ; les entrées sont notées de nouveau à chaque exécution ; une notification prend la place de la précédente. Si
vous y enregistrez une telle routine, elle perd ces options sans un mot ; si vous la désactivez puis la réactivez, elle
les garde. Une exécution qui n'avait rien à signaler, ou un horaire manqué, y apparaît comme « Rien à exécuter. » dans
l'historique. Dans le formulaire d'un bouton, une question qui tire ses choix d'une colonne y affiche les noms
enregistrés avec le bouton et n'accepte qu'un choix. Une question sur des lignes liées y a une liste vide. **Commence
par aujourd'hui** et **Tous cochés au départ** y sont sans effet. L'application demande confirmation avant d'enregistrer
par-dessus un tel bouton. **Créer les nouvelles pages en pleine largeur** et **Fenêtre de contexte (jetons)** y sont
aussi sans effet. Les rappels créés par l'assistant arrivent toujours à leur heure, et **Annuler** les retire toujours,
même si leur carte dit seulement « Modification », avec les mots de l'assistant lui-même. Un rappel qui attend
**Appliquer** ne peut pas y être appliqué. Rechargez alors tous les onglets ouverts.

Cette version contient aussi la version 6.4.0 de Nootion, réécrite. Les notes de Nootion pour sa 6.4.0 suivent sous un
titre à part, telles que Nootion les a écrites. Une chose est différente ici : **Modifier** existe pour les lignes d'un
tableau et pour les cartes qu'un tableau montre sur un téléphone, pas pour les cartes des autres vues ; il change aussi
les textes, les nombres et les dates, demande d'abord confirmation, et peut être annulé. Ce que Whispmind 6.3.0 a laissé
de côté de la 6.3.0 de Nootion n'est toujours pas là, sauf la modification de plusieurs lignes sélectionnées à la fois.
Les choix tirés d'une colonne, la couverture à côté de la page, les routines qui s'en tiennent aux espaces d'un jeton
d'API et la plupart des nouveaux outils pour les agents IA viennent du [fork de Nootion de
borotj](https://github.com/borotj/Nootion) et sont réécrits eux aussi. Les numéros tels que (#150) sont ceux du suivi
des tickets de Nootion.

### Added

- Assistant : une réponse continue quand vous verrouillez le téléphone, fermez le chat ou l'application, ou perdez la
  connexion. À votre retour, elle est dans la conversation, avec ses sources et ses modifications, ou le chat dit « La
  réponse est encore en préparation… » jusqu'à ce qu'elle soit là. Si elle se termine en votre absence, vous recevez une
  notification : votre réponse est prête, quelque chose a été modifié ou attend votre accord, une partie seulement est
  faite, ou l'assistant a une question. Elle arrive dans les navigateurs et les applications web installées où
  **Recevoir les notifications sur cet appareil** est activé, et ne contient rien du texte. L'application Android ne
  l'affiche pas. Un chat vocal prend fin quand vous partez, et sa réponse n'est pas lue à voix haute plus tard. Deux
  réponses d'une même personne peuvent continuer ainsi en même temps, et huit sur tout le serveur
  (docs/AI_ASSISTANT.md).
- Assistant : **Arrêter** met aussi fin à une réponse qui s'écrit dans une autre de vos fenêtres ou sur un autre de vos
  appareils, à une réponse qui continue pendant que la connexion est coupée, et à une demande à laquelle le service d'IA
  n'a pas encore commencé à répondre. Après un redémarrage du serveur au milieu d'une réponse, le chat le dit, et
  indique si quelque chose avait déjà été modifié. **Réessayer** pose alors la question encore une fois, et ce qui a été
  modifié ne l'est pas deux fois (docs/AI_ASSISTANT.md).
- Assistant : **Chercher à nouveau** apparaît sous la dernière réponse quand un site web était trop lent ou injoignable,
  ou quand la recherche n'a pas fonctionné. La même question est alors reposée, et ce que la première réponse a modifié
  ne l'est pas deux fois (docs/AI_ASSISTANT.md).
- Assistant : il crée des rappels. « Rappelle-moi vendredi à 8 h d'appeler le plombier », saisi ou dit, met une note
  dans votre boîte de réception et vous la rappelle à cette heure-là, à vous et à personne d'autre ; un jour sans heure
  veut dire 9:00. La carte nomme le jour et l'heure, et la voix les dit, pour que vous remarquiez une heure mal
  comprise. **Annuler** retire le rappel, et c'est dans **Notifications** que vous le modifiez. Il est créé tout de
  suite, sauf si l'assistant a lu pour cela quelque chose de l'extérieur, ou des mots d'autres personnes dans un espace
  auquel vous ne faites pas confiance, ou si d'autres peuvent lire votre boîte de réception. L'assistant connaît aussi
  les rappels encore à venir : « Qu'est-ce que tu devais me rappeler ? » Les invités ne peuvent pas en demander
  (docs/AI_ASSISTANT.md).
- Routines : **Ne rien dire quand il n'y a rien à signaler**, sous **Où va le résultat**, pour une routine dont le
  résultat est un texte. « Dis-moi le matin ce qui arrive à échéance » ne donne alors un message que les jours où c'est
  le cas ; les autres jours, aucun message ne vient et rien n'est écrit. L'historique ne dit qu'il n'y avait rien à
  signaler que si tout ce que la routine devait lire a été lu. S'il manquait quelque chose, comme une page choisie ou le
  web, il dit cela, et après trois exécutions de ce genre à la suite, vous êtes prévenu. Vous l'êtes aussi quand une
  source contenait un texte adressé à une IA et qu'il ne restait rien à signaler après la vérification
  (docs/ROUTINES.md).
- Routines : **Seulement ce qui commence bientôt : dans** tant de jours, sous **Autres options** : la routine n'ajoute
  que les lignes qui commencent dans les prochains jours, de 1 à 366 selon votre choix. Avec 28, un concert dans quatre
  semaines est ajouté, et un autre un jour plus tard est laissé de côté. La note de l'exécution dit combien de lignes
  ont été laissées de côté et les nomme (docs/ROUTINES.md).
- Routines : **Laisser de côté la même nouvelle d'un autre site web**, sous **Autres options**, n'ajoute qu'une fois ce
  que deux sites web annoncent sous le même titre, quand trois jours au plus les séparent. Plus tard, le même titre
  redevient une nouvelle et est ajouté. L'option s'adresse à une routine qui rassemble des nouvelles du web dans une
  base de données avec une colonne de lien (URL), et qui ne cherche pas par type ni ne donne de notes
  (docs/ROUTINES.md).
- Routines : chaque entrée peut n'être notée qu'une seule fois. Réglez **Entrées déjà là** sur **noter seulement celles
  sans note**, et une exécution ne dépense plus de demandes d'IA pour ce qu'elle a déjà noté. Effacez la note d'une
  entrée, ou reportez à plus tard une entrée qui était passée, et cette entrée est notée de nouveau (docs/ROUTINES.md).
- Routines : **Réunir les nouvelles du jour dans une seule notification**, sous **Qui est prévenu**. Tant qu'une
  notification de la routine n'est pas lue, la suivante du même jour s'y ajoute, alors qu'elle prenait sa place. Le push
  et l'e-mail arrivent toujours à chaque exécution (docs/ROUTINES.md).
- Administration : **Administration › IA** montre sous **Jetons** combien chaque personne utilise l'IA, aujourd'hui, en
  7 et en 30 jours ; **Afficher le chat et les routines séparément** fait la part de chacun. Les jetons sont des
  morceaux de mots, selon lesquels les services d'IA facturent. Ils sont affichés tels que le service les a comptés, et
  les demandes revenues sans décompte sont signalées comme telles ; rien n'est estimé. La liste des exécutions les
  montre pour chacune. Dans les réglages de l'assistant IA, sous **Administration › Plugins**, indiquez ce que votre
  service demande pour un million de jetons lus et écrits, et vous voyez aussi à peu près ce que les 30 derniers jours
  ont coûté. Chacun voit sa propre utilisation sous **Mon compte › IA**, sans le coût. Les décomptes sont gardés 35
  jours (docs/AI_ASSISTANT.md).
- Service d'IA : un réglage **Fenêtre de contexte (jetons)** pour un modèle sur un serveur à vous. Souvent, Ollama ne
  lit que quelques milliers de jetons à la fois et laisse de côté, sans un mot, le début d'un message plus long. Or
  c'est au début que se trouvent les règles. Avec un nombre ici, comme 16 000, Ollama reçoit la consigne de l'utiliser,
  et ce qu'envoient le chat et les routines y tient. Le réglage est à 0 au départ, ce qui ne change rien
  (docs/AI_ASSISTANT.md).
- Bases de données : plusieurs lignes se modifient d'un coup. Cochez-les dans un tableau, ou cochez ses cartes sur un
  téléphone, appuyez sur **Modifier** (un crayon sur un téléphone étroit), et choisissez une colonne et sa valeur :
  marquez dix tâches comme faites, ou attribuez-les toutes à une personne. Les personnes, les lignes liées et les choix
  d'une colonne à sélection multiple peuvent être ajoutés, retirés ou remplacés, et **Vider les cellules** vide la
  colonne. Une question dit d'abord dans combien de lignes quelque chose change, et elles sont modifiées toutes ou
  aucune. Ensuite, **Annuler**, au-dessus du tableau, rend à chaque ligne ce qu'elle contenait, sauf aux lignes que
  quelqu'un a modifiées depuis. Cela marche pour 1 000 lignes au plus à la fois, et les routines s'exécutent pour chaque
  ligne modifiée, dans leurs limites (docs/DATABASES.md).
- Boutons : une question de type **Choix** dans le formulaire d'un bouton peut prendre ses choix **D'une colonne** d'une
  base de données, pour que personne ne tienne deux fois la même liste. Une colonne de sélection, de sélection multiple
  ou de statut donne ses choix, et une relation les lignes auxquelles elle mène, avec une recherche : « Dans quel groupe
  vous entraînez-vous ? » propose alors les groupes que votre club de natation a aujourd'hui. Sur un lien public, les
  visiteurs voient les noms des choix, et jamais des lignes (docs/BUTTONS.md).
- Boutons : avec **Plusieurs choix**, la réponse à une telle question peut en contenir plus d'un, avec **Tous cochés au
  départ** si vous le voulez. Chaque choix est écrit séparément dans une colonne à sélection multiple ou une relation.
  Pour une question sur une date, il y a **Commence par aujourd'hui** (docs/BUTTONS.md).
- Boutons : vous recevez une notification quand quelqu'un d'autre reprend un formulaire public que vous avez publié, car
  les réponses s'exécutent alors avec les droits de cette personne (docs/BUTTONS.md).
- Pages : **Créer les nouvelles pages en pleine largeur**, sous **Mon compte › Apparence**, s'adresse à qui active
  **Pleine largeur** page après page. Cela vaut pour les pages, les bases de données, les lignes, les notes de la boîte
  de réception et les notes du jour que vous créez. Ce qui vient d'un modèle garde la largeur du modèle
  (docs/EDITOR.md).
- Bases de données : une ligne ouverte à côté de la page montre sa couverture. Si vous pouvez modifier la ligne, vous
  pouvez y changer la couverture, ou en mettre une première avec **Ajouter une couverture** (docs/DATABASES.md).
- Importation : dites de vos propres notes qu'elles sont de vous. Ce qui est importé compte comme venant de l'extérieur,
  si bien que les modifications de l'assistant attendent votre accord dès qu'il l'a lu. Cochez **J'ai écrit cela
  moi-même** quand vous importez des fichiers, un fichier CSV ou depuis Notion, et elles n'attendent plus pour cette
  raison ; avant l'importation d'un fichier CSV, une petite fenêtre s'ouvre maintenant pour cela. Pour ce qui est déjà
  là, le menu d'une page, d'une ligne ou d'un tableau contient **Ne plus compter comme extérieur…**, si vous y avez un
  accès complet. L'application demande d'abord confirmation, car la marque ne peut pas être remise
  (docs/AI_ASSISTANT.md).
- Modèles : après l'exportation d'un modèle dans un fichier, ou son partage avec tout le serveur, l'application dit
  combien de ses routines n'y sont pas, et pourquoi (docs/EDITOR.md).
- Agents IA : ils peuvent lire et écrire une page, et le contenu d'une nouvelle ligne, dans le JSON de l'éditeur, pour
  ce que le Markdown ne sait pas dire : `read_page` le donne avec `format: "json"`, et les outils d'écriture l'acceptent
  dans `content` (docs/MCP.md).
- Agents IA : `whoami` dit à un agent pour quel compte il travaille, avec le nom et l'identifiant mais sans l'adresse
  e-mail, et quels espaces il atteint. `update_page` règle aussi la pleine largeur, l'affichage compact, le fait d'être
  un modèle et la description d'une base de données, et verrouille une page. Aucun outil ne retire un verrou ; un script
  avec un jeton d'écriture le peut toujours (docs/MCP.md).
- Agents IA : de nouveaux outils copient une page ou une ligne, listent la corbeille et en ressortent quelque chose,
  créent des modèles de ligne et choisissent celui par défaut, et mettent en ordre les lignes, les colonnes et les vues.
  `move_page` place une page à un endroit précis parmi les autres ou, une fois confirmé, dans un autre espace. Les
  copies viennent sans les étapes de boutons qui mènent hors des espaces du jeton, et la réponse le dit (docs/MCP.md).
- Agents IA : avec le plugin Carte activé, un agent peut créer une colonne pour des lieux, mettre une carte sur une page
  et la modifier. Il peut aussi garder des colonnes côte à côte sur un téléphone, et retirer une colonne vide d'un
  groupe de trois (docs/MCP.md).
- API : `GET /api/workspaces/:id/pages` donne les réglages de chaque page (`fullWidth`, `compact`, `locked`, `font`,
  `description`), et une nouvelle ligne accepte `content` à la place de `markdown`. Avec un jeton d'écriture, il est
  possible de copier des pages, de lister la corbeille d'un espace, et de mettre en ordre toutes les colonnes ou toutes
  les vues d'une base de données en une seule requête (docs/API.md).
- Plugins : l'argument du gestionnaire d'une route a `signal`, qui est interrompu quand la personne part avant la fin de
  la réponse. `whispmind.ai.tellAnswer` prévient les personnes sur leurs appareils qu'une réponse est arrivée dans une
  conversation qu'elles ont quittée. `whispmind.ai.complete` donne aussi les jetons utilisés, `whispmind.ai.quick`
  reçoit avec `askedAt` le moment où une question a été posée pour la première fois, et le `ready()` d'un panneau dit si
  le plugin sait déjà si le panneau doit être affiché (docs/PLUGINS.md).

### Changed

- Assistant : ce qui est déjà là n'est plus ajouté une deuxième fois de lui-même. Demandez du lait et du pain alors que
  le lait est sur la liste sans être coché, et le pain est ajouté ; pour le lait, une carte dit « Déjà dans Courses :
  Lait », avec **Ajouter à nouveau**. « Ajoute encore un lait » et « ajoute-le quand même » l'ajoutent. Seul compte le
  même titre dans la même base de données, sans tenir compte des majuscules ni des accents, et seulement tant que ce
  n'est pas fait ; là où les lignes ont des dates, le jour compte aussi, si bien qu'un café hier et un café aujourd'hui
  sont deux entrées. Et « Coche le lait », quand il est déjà coché, reçoit pour réponse **C'est déjà le cas** et ne
  demande aucun appui (docs/AI_ASSISTANT.md).
- Assistant : l'aide intégrée connaît les nouveautés de cette version. Demandez à l'assistant comment modifier plusieurs
  lignes à la fois, ou pourquoi une routine a été manquée.
- Routines : un service absent pendant quelques minutes ne met plus en pause une routine qui s'exécute souvent. Cinq
  échecs de suite ne la mettent en pause que si une demi-heure ou plus sépare le premier du dernier, et vingt dans tous
  les cas. Le webhook d'une routine est appelé une nouvelle fois au bout de deux secondes quand l'adresse était
  injoignable, ou quand le serveur appelé était trop occupé (docs/ROUTINES.md).
- Routines : une routine hebdomadaire ou mensuelle dont l'heure est passée parce que le serveur est resté arrêté plus
  d'un jour affiche « Manquée » dans son historique et reste sous **À vérifier** jusqu'à sa prochaine exécution.
  **Relancer** l'exécute tout de suite. Comme avant, un horaire manqué n'est rattrapé que dans un délai d'un jour
  (docs/ROUTINES.md).
- Routines : les exécutions qui ont échoué restent 7 jours dans l'historique, jusqu'à 20 d'entre elles sous les 20
  dernières, et la notification d'un échec ouvre l'historique sur l'exécution en question. Pour une routine qui
  s'exécute souvent, une telle exécution disparaissait en moins d'une heure (docs/ROUTINES.md).
- Routines : **Relancer**, sur une exécution qui a échoué, dit ce que celle-ci avait déjà fait, comme des lignes
  ajoutées, et demande confirmation avant de refaire toutes les étapes (docs/ROUTINES.md).
- Routines : une étape d'IA est ignorée quand il reste moins de demandes du jour qu'il ne lui en faut pour un résultat.
  Avant, l'exécution dépensait les dernières et échouait. L'historique dit que le budget d'IA est épuisé, ou qu'il en
  reste trop peu (docs/ROUTINES.md).
- Routines : une liste de plus de 20 sites web est gardée telle que vous l'avez saisie. Une ligne sous le champ dit
  qu'elle est trop longue, et la routine s'enregistre une fois que vous en avez retiré quelques-uns. Avant, tous ceux
  qui venaient après le 20e disparaissaient sans un mot (docs/BUTTONS.md).
- Agents IA : un agent qui corrige une phrase dans une page n'efface plus le reste. `replace_page_content` et
  `replace_page_section` laissent tel quel chaque bloc dont le Markdown revient inchangé, avec ses couleurs, ses
  colonnes, ses fichiers et ses mentions. Quand une modification déferait un tel bloc, rien n'est écrit et la réponse
  nomme le bloc ; `confirmLoss: true` accepte la perte. Un graphique ou un bouton posé seul dans la page reste dans tous
  les cas, et `read_page` nomme ce que son Markdown laisse de côté. Les scripts obtiennent la même chose de l'API avec
  `"keep": true` (docs/API.md).
- Agents IA, scripts, boutons et routines : le Markdown qu'ils envoient peut contenir des blocs mis en évidence
  (`> 💡 text` ou `> [!note]`), des blocs dépliables et du texte surligné ou souligné, comme un fichier importé le
  pouvait déjà. Une page lue en Markdown puis renvoyée les garde donc. Un surlignage revient en jaune, car le Markdown
  n'a pas de couleur. Une note pour la boîte de réception qui commence par une citation, un bloc dépliable, du code ou
  un tableau garde cette ligne, et ses premiers mots deviennent le titre (docs/API.md).
- API : `expected`, dans la modification d'une ligne, accepte les noms de colonnes et de choix comme le fait `values`,
  et une colonne qui n'existe pas ou qui est calculée est refusée avec `400`. Jusqu'ici, la réponse était `409` dans les
  deux cas (docs/API.md).
- Application Android : un lien vers un autre site web s'ouvre dans le navigateur du téléphone, et une adresse e-mail
  dans l'application d'e-mail : dans une page, dans un tableau et sous une réponse de l'assistant. Jusqu'ici, le site
  web prenait la place de la page dans l'application, ou rien ne se passait. Se connecter par authentification unique
  (SSO) ou relier un compte Google reste dans l'application (docs/DESKTOP.md).
- Rapidité : un petit serveur peut exporter un grand espace. Avec 2 000 pages et 5 000 lignes, la 6.3.6 échouait même
  avec 1 Go de mémoire ; il faut maintenant 11 à 14 secondes et environ 210 Mo, y compris sur un serveur de 512 Mo, et
  le serveur répond aux autres pendant ce temps. Là où la mémoire suffisait déjà, une exportation dure maintenant
  jusqu'à deux fois plus longtemps. Si une page à exporter est supprimée définitivement avant son tour, ou si une base
  de données ou une ligne part à la corbeille, le téléchargement s'interrompt : relancez-le (docs/DEPLOYMENT.md).
- Rapidité : supprimer définitivement une base de données prend moins d'une seconde avec 5 000 lignes, contre 4 avant,
  et environ une seconde avec 20 000, contre 19 ou plus. Pendant ce temps, le serveur ne répond à personne. La galerie
  de modèles s'ouvre sans lire chaque modèle partagé avec ses fichiers.
- Pour qui compile soi-même l'application de bureau : il faut Rust 1.94 ou plus récent (docs/DESKTOP.md).

### Fixed

- Assistant : « demain » reste le jour qui suit votre question, même quand la réponse ne vient que le lendemain, par
  exemple parce que la carte sur le web a attendu toute la nuit (docs/AI_ASSISTANT.md).
- Assistant : quand un modèle a épuisé la longueur de sa réponse à réfléchir, le chat et l'exécution d'une routine le
  disent et nomment les réglages qui aident. Le chat disait « La réponse a été coupée : elle est trop longue. » alors
  qu'il n'y avait aucune réponse (docs/AI_ASSISTANT.md).
- Assistant : il revient de lui-même quand le réseau a manqué juste à l'ouverture de l'application. Son bouton était
  absent jusqu'à un rechargement, et l'application disait que l'assistant n'était pas configuré. Dans le menu d'une
  sélection, la page de connexion d'un proxy n'est plus prise pour le texte de l'IA.
- Assistant : une ligne qui attend encore votre accord sur une carte n'est pas écrite une deuxième fois quand vous
  demandez autre chose.
- Assistant : « Oui, et ajoute-le à ma liste » et « Sí, y luego… » sont compris comme un oui à la carte sur le web. En
  espagnol, les messages et les réglages de l'assistant s'adressent à vous avec « tú ».
- Assistant : les longues réponses avec un modèle de votre propre réseau ne dépassent plus la place dont il dispose, et
  la progression d'une routine ne montre plus les réflexions du modèle pendant qu'elle s'exécute.
- Assistant : ajouter un lieu sur la carte, ou un résultat dans la gestion des tests, ne marque plus tout le tableau
  comme rempli par un agenda. Dans un tableau qui porte cette marque, les modifications de l'assistant attendent
  toujours votre accord, et les webhooks qui prennent leur adresse dans une colonne échouent. Les tableaux déjà marqués
  le restent (docs/BUTTONS.md).
- Web : une page qui ne montre rien sans scripts ne prend plus la place d'une page qui a du contenu, et les images,
  feuilles de calcul, présentations et enregistrements parmi les résultats ne sont plus demandés. Un jour écrit sans son
  année, comme « sam. 14 mars », reçoit l'année que la page indique pour lui, et une liste placée à côté de la partie
  principale d'une page est lue aussi (docs/AI_ASSISTANT.md).
- Recherche : elle trouve les pages qui conviennent le mieux et que vous avez le droit de voir, même quand des centaines
  d'autres sont dans la corbeille ou dans des espaces que vous ne pouvez pas lire. Il arrivait alors qu'elle ne trouve
  rien. Il en va de même pour la recherche d'un site publié et pour ce que trouve l'assistant, et un mot qui donne des
  milliers de résultats est trouvé plusieurs fois plus vite.
- Routines : une routine qui attend qu'un nombre devienne 1234,5 se déclenche, que vous ayez saisi une virgule ou un
  point. Avec une virgule, comme en allemand ou en français, elle ne se déclenchait jamais (docs/ROUTINES.md).
- Routines : une entrée dont l'IA a donné le nom sous un autre mot, comme « titre » pour une colonne appelée « Nom »,
  n'est plus ajoutée comme « Sans titre ». Un serveur qui démarre avec une horloge en retard de plusieurs jours ne perd
  plus l'historique de ses routines. Et désactiver une routine dans sa fenêtre ne décale plus tout ce qui se trouve sous
  l'interrupteur.
- Bases de données : le nom d'une base de données dans une page est enregistré à mesure que vous le saisissez, y compris
  quand vous fermez l'onglet ou n'avez pas de connexion. Il ne l'était que lorsque vous quittiez le champ.
- Bases de données : un calendrier range les entrées d'un jour selon l'heure, sous celles qui n'ont pas d'heure ou qui
  continuent depuis la veille. 18:00 pouvait se trouver au-dessus de 9:00, et une soirée qui dépasse minuit au-dessus du
  matin. Sur un téléphone, les flèches restent à côté de **Aujourd'hui**, et une heure n'est plus coupée en deux.
- Bases de données : dans une vue liée, une galerie dont le nombre de lignes est limité dit de nouveau combien elle en
  laisse de côté, et propose d'en afficher davantage. Quand une colonne ou une vue ne peut pas être supprimée,
  l'application dit pourquoi ; elle revenait sans un mot. Quand un modèle de ligne se répète, la notification aux
  personnes qui y sont mentionnées nomme la nouvelle ligne et non le modèle.
- Pages : quand quelqu'un renomme une page ou change son icône, tous ceux qui l'ont ouverte le voient aussitôt. Un nom
  donné sans connexion apparaît partout où il figure, et plus seulement dans la barre latérale.
- Pages : une page déposée entre d'autres dans votre espace personnel se place là où vous la déposez. Elle pouvait se
  retrouver une place trop haut, ou ne pas bouger du tout.
- Pages : **Visités récemment** ne liste plus des lignes qui ont seulement un onglet ouvert et que vous n'avez pas
  regardées, et ne met plus une page en tête parce que quelqu'un d'autre l'a renommée ou verrouillée pendant que vous
  l'aviez ouverte.
- Pages : un commentaire commencé depuis le menu d'un bloc a le curseur dans son champ. **Événements à venir**, sur une
  page compacte, peut de nouveau être replié avec **Réduire** (docs/EDITOR.md).
- Téléphones et tablettes : la barre en haut d'une page tient dans l'écran. Elle garde le retour à la page au-dessus, le
  nom de la page, un signe pour la connexion et le menu **⋯**. Ce qui n'y trouve pas de place est dans ce menu, qui dit
  aussi si la page est verrouillée, ce que vous pouvez y faire et quand elle a été modifiée pour la dernière fois. Sur
  un téléphone, le retour ne répondait pas au toucher, et des boutons étaient coupés ou se chevauchaient
  (docs/EDITOR.md).
- Téléphones et tablettes : la ligne que vous écrivez, ou touchez, reste au-dessus de la barre de mise en forme. Les
  lignes où l'on choisit des personnes, des lignes liées et des dates, de même que **Par page** et **Par date** dans
  **Tâches**, sont assez grandes pour un doigt. Le bouton des réglages d'un widget qui montre un chiffre ne couvre plus
  le message qui demande sa base de données. **Mon compte** marque la bonne section après que vous avez actionné un
  interrupteur. Quand vous partagez une page, vous pouvez lire le nom de la personne que vous invitez.
- Boutons : un nom long sur un bouton affiché en tuile se termine par trois points entiers. Ils étaient coupés, ou
  recouvraient un trait d'union.
- Au clavier : quand vous fermez un menu ou un panneau, vous repartez du bouton qui l'a ouvert. Jusqu'ici, la touche Tab
  suivante repartait du haut de l'application.
- Saisie en japonais ou en chinois : la touche Entrée qui termine un mot ne choisit plus une entrée, n'envoie plus un
  commentaire ni, dans Safari, une question à l'assistant, et n'enregistre plus la moitié d'un nom. La touche Échap qui
  abandonne un mot ne ferme plus le menu, la ligne ou l'assistant autour du champ.
- Sans connexion : se déconnecter de son compte envoie d'abord ce qui attend encore, les modifications comme ce que vous
  avez écrit sur des pages, y compris sur celles que vous avez quittées depuis. Quand quelque chose ne peut pas être
  envoyé, l'application demande votre accord avant que ce soit perdu, et nomme les pages. Jusqu'ici, c'était supprimé
  sans un mot. S'il n'y a pas de connexion du tout, vous restez connecté à votre compte, et tout continue d'attendre
  (docs/DEPLOYMENT.md).
- Sans connexion : derrière un tunnel Cloudflare, un serveur éteint compte comme hors ligne, et vos modifications
  attendent son retour ; l'application affichait « Erreur 530 ». Une modification faite au moment même où expirait la
  session d'un proxy placé devant le serveur est gardée et envoyée plus tard. Et ce que vous saisissez juste après vous
  être reconnecté dans le même onglet est enregistré (docs/DEPLOYMENT.md).
- Formulaires publics : quand un choix est renommé ou supprimé pendant qu'un visiteur a le formulaire ouvert, le
  formulaire propose maintenant les choix qui existent et garde le reste de la saisie. Jusqu'ici, la réponse était
  refusée tant que la page n'était pas rechargée.
- Importation et exportation : un espace de plus de 32 766 pages peut être exporté ; avant, cela échouait. Dans un
  fichier Markdown, le code placé dans une liste est lu comme du code, même s'il contient des lignes vides.
- Application de bureau sous macOS : l'espace sous **Sur cet ordinateur** s'ouvre, là où la fenêtre pouvait afficher
  « Not found » (docs/DESKTOP.md).
- Application de bureau sous Linux : quand vous activez le microphone, elle dit qu'elle n'y a pas accès, et qu'un
  navigateur y a accès. Elle nommait un réglage qui n'existe pas (docs/DESKTOP.md).
- Application Android : le widget avec une liste ne montre plus une ligne deux fois quand sa case a disparu juste après
  un appui.
- Avec un navigateur ou une vue web trop anciens pour afficher toutes les couleurs, une ligne au-dessus de la page le
  dit, et indique ce qu'il faut mettre à jour. Certains boutons, comme celui de connexion, étaient invisibles, et rien
  ne disait pourquoi (docs/DESKTOP.md).
- Plugins : le cadre affiché à la place d'un bloc dont le plugin n'est pas installé ne vous demande plus de recharger la
  page.
- Administration : le journal d'activité dit en toutes lettres quand un lien public ou un formulaire a été repris, ou
  quand un formulaire a reçu une nouvelle version.

### Security

- Une routine ou un modèle récurrent enregistré avec un jeton d'API n'atteint que les espaces du jeton quand il
  s'exécute, quelle que soit la personne qui le déclenche. Jusqu'ici, il s'exécutait avec tous les droits de son
  propriétaire et, si une colonne de formule était modifiée après coup, il pouvait amener une valeur d'un autre espace à
  la portée du jeton. Les réglages de la routine nomment les espaces ; l'enregistrer dans l'application lève la limite.
  Ce qu'elle crée à partir d'un modèle vient sans les étapes de boutons qui mènent hors de ces espaces, et les colonnes
  de boutons sans les étapes qui préviennent des personnes. Les routines enregistrées avant la mise à jour, et les
  boutons, n'y sont pas tenus : passez en revue ceux que vos jetons ont écrits (docs/API.md).
- Le texte d'une étape d'IA ne peut plus remplacer l'adresse d'un lien que vous avez écrit autour de lui dans une
  routine. Le texte est relu une fois de plus tel que la page le lira, et ne mène qu'à vos adresses et à celles que
  l'exécution a trouvées (docs/AI_ASSISTANT.md).
- Pour l'assistant, les mots d'autres personnes restent les leurs quand un bouton d'une page partagée les écrit dans vos
  propres pages, ou quand l'assistant les y copie après **Appliquer** ou **Insérer dans la page**. Ils comptaient comme
  les vôtres, et pouvaient alors entraîner une modification faite tout de suite (docs/AI_ASSISTANT.md).
- Quand **Questions sur tout ce qu'on peut lire** est désactivé, le service d'IA n'apprend les noms, les colonnes et les
  choix d'aucune autre base de données que celles de la page ouverte, sauf si votre question en nomme une
  (docs/AI_ASSISTANT.md).
- Une question sur des fichiers, comme « Qu'est-ce qui a changé dans README.md/CHANGELOG.md ? », ne laisse plus
  l'assistant chercher sur le web sans la carte qui vous le demande. Le nom des fichiers était pris pour une adresse web
  (docs/AI_ASSISTANT.md).
- Un formulaire public dont le lien a été supprimé n'est plus rouvert quand quelqu'un qui a encore ses réglages à
  l'écran change le mot de passe ou la date de fin (docs/BUTTONS.md).
- La recherche ne trouve plus de lignes par le nom d'une personne dont le compte a été supprimé. La mise à jour retire
  aussi ces noms des textes de recherche déjà présents.

### Notes de Nootion pour sa 6.4.0 (2026-12-27), telles qu'elles ont été écrites

#### Added

- Bases de données : l'action **Modifier** de la barre de sélection change aussi les colonnes de relation et de personne
  sur toutes les lignes sélectionnées : ajouter des lignes liées ou des personnes à celles de chaque ligne, en retirer,
  les remplacer ou les vider ; une relation dans les deux sens suit de l'autre côté (#150).
- Mon compte › Apparence › **Créer les pages en pleine largeur** : les pages, bases de données, lignes de base, notes de
  la boîte de réception et notes du jour que vous créez démarrent en pleine largeur, au lieu d'activer Pleine largeur
  page après page (#146). Chaque page reste réglable dans son menu.
- Assistants connectés en MCP : un outil `whoami` indique au nom de quel utilisateur agit la connexion (id, nom, rôle)
  et ce qu'elle peut atteindre, pour se mettre dans une colonne Personne ou filtrer une recherche par auteur (#147).
  `update_page` change aussi la pleine largeur, la police et la description d'une base, et les outils d'écriture
  acceptent le JSON de l'éditeur (`content`) pour ce que le Markdown ne sait pas dire ; `read_page` le donne avec
  `format: "json"`.
- API : la liste des pages d'un espace donne pour chaque page `fullWidth`, `locked`, `font` et `description`, et une
  nouvelle ligne de base accepte `content` (le JSON de l'éditeur) en plus de `markdown`.

#### Fixed

- Appli de bureau sur macOS : l'espace sur cet ordinateur s'ouvre au lancement au lieu d'afficher
  `{"error":"not_found","message":"Not found"}` (#151).
- Le Markdown envoyé par l'API et les outils MCP garde les blocs mis en évidence (`> [!note]`, ou une citation qui
  commence par un emoji), les blocs dépliables `<details>`, le `==surlignage==` et le `<u>soulignement</u>`, comme
  l'import de fichiers le faisait déjà : une page exportée en Markdown puis renvoyée garde sa mise en page (#145).
- MCP : `read_page` montre les valeurs de n'importe quelle ligne de base ; dans une base de plus de 1000 lignes, celles
  au-delà du millier ressemblaient à des pages ordinaires (#148).

## [6.3.6] - 2026-12-29

Whispmind 6.3.6 donne à l'assistant un seul chat. Vous ne choisissez plus entre **Rapide**, **Réponse directe** et
**Travailler par étapes** : vous posez votre question, et l'assistant décide de ce qu'elle demande. Il répond tout de
suite, cherche dans vos pages et vos bases de données, cherche dans l'aide, cherche quelque chose sur le web ou fait la
modification demandée, et il montre pendant ce temps ce qu'il fait. Le web demande votre oui : une carte pose la
question avant la première recherche, et **Toujours** met fin aux questions. Le chat vocal dit qu'il cherche quelque
chose, demande ce oui à voix haute et écoute dans la langue que vous parlez. Une routine qui cherche sur le web peut
recevoir des pages qu'elle lit à chaque exécution.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Il n'y a pas de migration : vos pages, vos
bases de données, vos conversations et vos réglages restent tels quels, et personne n'a besoin de se reconnecter.
Certaines choses se comportent ensuite autrement. Les trois façons de répondre disparaissent, avec le sélecteur
au-dessus du champ, la profondeur, la carte avant une exécution et les boutons qui proposaient de travailler par étapes.
Une seule les remplace : elle cherche d'elle-même ce dont une réponse a besoin, plusieurs choses à la fois et plus d'une
fois, si bien que ce qui se traitait par étapes se cherche désormais au sein de la réponse. Les conversations
antérieures restent lisibles, et une réponse traitée par étapes garde sa carte. Pour les administrateurs : le chat suit
désormais les interrupteurs d'**Administration › IA**, qui ne parlaient que d'exécutions. Là où **Autoriser les
exécutions d'IA** et l'interrupteur du web sont activés et où un service de recherche est configuré, le chat cherche de
lui-même sur le web et lit des pages, pour les membres et jamais pour les invités ; là où les deux étaient activés pour
le travail par étapes, c'est le cas dès la mise à jour. Chaque personne est d'abord interrogée, sur une carte avec
**Oui**, **Toujours** et **Non** : Oui vaut pour la conversation, Toujours pour toutes, jusqu'à ce qu'elle le retire
dans les réglages du chat. Là où l'un des interrupteurs est désactivé, le chat n'utilise pas le web, et le dit quand on
le lui demande. Une recherche du chat sur le web compte comme une demande du jour, de même que chaque nouvelle fois où
le modèle est interrogé pour une même réponse : une réponse qui cherche quelque chose comptait une fois, et compte
maintenant deux ou trois fois, ou davantage pour une question difficile, si bien qu'une valeur basse de **Demandes par
personne et par jour** est atteinte plus tôt. Une réponse fait au plus 4 recherches sur le web, et une personne au plus
60 par heure. Les questions saisies reçoivent l'effort d'**Effort de réflexion : chat**, ou celui choisi pour la
conversation, alors que la façon rapide utilisait Faible tant qu'aucun n'était choisi : avec ce réglage sur Élevé ou
Maximum, une réponse commence plus tard qu'une réponse rapide ne le faisait, surtout à une question difficile, et coûte
davantage. Choisissez **Rapide** dans une conversation, ou baissez le réglage, pour retrouver les réponses d'avant.
Après la mise à jour, rechargez tous les onglets ouverts : un onglet plus ancien garde jusque-là ses trois façons, et
ses réponses rapides cherchent dans vos pages, mais pas sur le web. L'application Android et l'application de bureau de
la 6.3.5 continuent de fonctionner avec le nouveau serveur. Pour les plugins : les éléments du navigateur destinés aux
trois façons restent exportés tels quels, l'argument du gestionnaire d'une route a `session`, et un plugin qui répond
lui-même avec `whispmind.ai.quick` doit suivre ses tours (voir « Modifications »). Une routine qui cherche sur le web
peut recevoir jusqu'à cinq pages web à lire à chaque exécution ; aucune ne lit davantage qu'avant tant que personne n'en
indique.

Revenir à la 6.3.5 est possible, et cette sauvegarde n'est pas nécessaire pour cela : aucune migration n'a été exécutée,
et la 6.3.5 démarre avec le dossier de données tel qu'il est. Elle affiche les réponses écrites par la 6.3.6 avec leur
texte, sans la ligne qui dit ce qui a été cherché. Une réponse qui attend encore un oui sur sa carte y apparaît comme
une réponse vide : reposez la question. Ce que chacun a choisi pour le web, Toujours ou le oui d'une conversation, y est
ignoré, de même que la langue choisie pour la voix. Les pages web indiquées à une routine ne sont pas lues par la 6.3.5,
et sont perdues quand la routine y est enregistrée.

### Added

- Assistant : le chat cherche de lui-même. Quand il n'a pas reçu assez pour répondre, le modèle demande ce qu'il lui
  faut, jusqu'à quatre choses à la fois, et continue avec ce qui a été trouvé : des passages et des lignes d'après des
  mots, une page ou une ligne en entier, le tableau d'une base de données, les lignes de certains jours, une section de
  l'aide. « Qu'avons-nous décidé pour le chauffage, et le plombier est-il dans la liste des tâches ? » lit la page et le
  tableau en une fois. Pour une réponse, le modèle est interrogé jusqu'à 3 fois avec **Rapide**, 5 fois avec
  **Standard** et 8 fois avec **Approfondi** et **Maximum** (docs/AI_ASSISTANT.md).
- Assistant : le chat cherche sur le web, là où les administrateurs l'autorisent et où un service de recherche est
  configuré. « Quand la piscine ouvre-t-elle dimanche ? » lance une recherche, lit les meilleures pages et répond avec
  leurs numéros ; les pages figurent sous la réponse avec leur site, et s'ouvrent après une question. Une adresse dans
  votre question est lue elle aussi : « Résume https://example.org/horaires ». Le modèle n'écrit jamais une adresse
  lui-même : seul est lu ce qu'une recherche de cette réponse a trouvé, ou ce que vous avez saisi
  (docs/AI_ASSISTANT.md).
- Assistant : avant la première recherche, une carte demande **Chercher cela sur le web ?**, avec les mots qui seraient
  cherchés et le service de recherche auquel ils vont, et avec **Oui**, **Toujours** et **Non**. Oui vaut pour la
  conversation, Toujours pour toutes. Un « oui » ou un « non » saisi ou dit répond aussi à la carte, et ce que vous
  dites en plus du oui est pris en compte : « Oui, et ajoute-le ensuite à la liste de courses ». Aucune carte ne vient
  quand votre question nomme elle-même le web (« cherche sur le web… », « google… ») ou contient l'adresse à lire. Sous
  **Réglages** dans le chat, **Recherches sur le web** permet de retirer un Toujours, et **Retirer** le oui d'une
  conversation, y compris pour la réponse en train de s'écrire. Un oui vaut pour le service de recherche pour lequel il
  a été donné, et une carte attend votre réponse pendant 12 heures (docs/AI_ASSISTANT.md).
- Assistant : une question qui dit de ne pas utiliser le web reçoit une réponse sans lui, quoi que vous ayez autorisé
  avant : « Ne cherche pas sur le web : que disent mes notes sur la piscine ? » (docs/AI_ASSISTANT.md).
- Assistant : une réponse montre ce qu'elle fait : une ligne par recherche en cours, par exemple « Recherche sur le web
  » avec les mots cherchés, un chronomètre dès la première seconde, et le texte à mesure qu'il s'écrit. Une fois la
  réponse là, les lignes se replient en une seule, par exemple « Recherché sur le web : example.org · 8 s », qui s'ouvre
  sur les pages lues et dit pourquoi l'une d'elles ne l'a pas été (docs/AI_ASSISTANT.md).
- Chat vocal : il écoute dans la langue que vous parlez, qui n'est pas forcément celle de l'interface : celle choisie
  sur l'appareil, sinon celle de l'appareil. Là où l'appareil et l'interface diffèrent, la fenêtre demande une fois
  **Quelle langue parlez-vous ?** et écoute dès que vous avez choisi ; elle affiche la langue et vous laisse la changer.
  La voix qui lit et les phrases propres à la voix la suivent (docs/AI_ASSISTANT.md).
- Chat vocal : il dit « Je cherche sur le web. » quand il le fait, et « Encore un instant. » quand cela dure. Avant la
  première recherche, il demande à voix haute, avec les mots quand ils sont courts, « Voulez-vous que je cherche
  “horaires de la piscine” sur le web ? Dites oui ou non. Oui vaut pour cette conversation. », et entend votre réponse.
  L'écran ne reste allumé que tant que le chat vocal est actif, là où le navigateur le permet : quand le microphone est
  coupé, il s'éteint comme d'habitude (docs/AI_ASSISTANT.md).
- Routines : une routine qui cherche sur le web peut recevoir jusqu'à cinq pages web qu'elle lit à chaque exécution,
  quoi que trouve la recherche, sous **Autres options** : **Toujours lire ces pages**. Les copies et les modèles
  viennent sans elles. Le champ des sites web reste ce qu'il était : une adresse qui y est saisie limite la recherche à
  son site, et n'est pas lue pour autant (docs/ROUTINES.md).
- Plugins : l'argument du gestionnaire d'une route a `session`, vrai quand la personne a elle-même envoyé la requête
  depuis l'application. `whispmind.ai.lookLimits` donne les limites de ce qu'une réponse cherche.
  `whispmind.ai.namesTheWeb`, `refusesTheWeb` et `plainConsent` lisent ce qu'une personne dit du web. Dans le
  navigateur, `ui.ai.consentWords(message)` lit un oui ou un non bref, `ui.ai.plainConsent(message)` dit s'il n'y avait
  rien de plus, et `ChangeCards` accepte `asking` (docs/PLUGINS.md).

### Changed

- Assistant : le chat a une seule façon de répondre à la place de trois. Le sélecteur **Rapide**, **Réponse directe**,
  **Travailler par étapes** au-dessus du champ disparaît, avec la profondeur d'une exécution, la carte qui posait la
  question avant une exécution et les boutons qui proposaient de travailler par étapes. Les onglets **Cette page** et
  **Tout l'espace** restent : ils disent à quoi une conversation appartient et ce que l'assistant reçoit au départ. Les
  conversations antérieures restent lisibles, et une réponse traitée par étapes garde sa carte, ses étapes et ses
  modifications suggérées (docs/AI_ASSISTANT.md).
- Assistant : une question saisie reçoit l'effort de réflexion du chat, le réglage **Effort de réflexion : chat** du
  plugin ou celui choisi dans la conversation, alors qu'une réponse rapide utilisait Faible tant qu'aucun n'était
  choisi. Une question dite garde Rapide tant qu'aucun n'est choisi. Un effort plus élevé laisse aussi l'assistant
  chercher plus souvent et plus longtemps : toutes les recherches d'une réponse disposent de 20 secondes, et de 45 avec
  **Approfondi** et **Maximum** (docs/AI_ASSISTANT.md).
- Assistant : chaque fois que le modèle est interrogé compte comme une demande du jour, y compris la deuxième et la
  troisième fois pour une même réponse, de même que chaque recherche du chat sur le web. Une demande que le service n'a
  pas prise est rendue. Le modèle peut faire chercher au plus 4 choses à la fois, une réponse fait au plus 4 recherches
  sur le web et lit au plus 8 pages web, et une personne déclenche au plus 60 recherches sur le web par heure
  (docs/AI_ASSISTANT.md).
- Assistant : les modifications d'une réponse sont faites dès que le modèle les écrit, avant ce qu'il demande de
  chercher en même temps. « Ajoute du lait à la liste de courses, et dis-moi ce qui est prévu aujourd'hui » ajoute
  d'abord le lait, tout de suite là où vous faites appliquer les modifications tout de suite, puis répond. Une
  modification qui repose sur quelque chose de lu sur le web attend toujours **Appliquer**, de même que celle que vous
  demandez après une telle réponse, comme avec « note ça » : l'assistant reçoit de nouveau cette réponse, et sait donc
  ce que « ça » désigne (docs/AI_ASSISTANT.md).
- Assistant : une réponse est aussi longue que la question le demande : un fait brièvement, davantage quand vous en
  demandez plus, un résumé, un plan ou un brouillon. Après un fait, elle donne le numéro de sa source, comme [1], y
  compris pour la page ouverte.
- Assistant : une réponse arrêtée, ou dont la connexion se rompt, garde ce qu'elle a modifié avant. Le chat affiche les
  modifications avec **Annuler** et dit « Arrêté. Ce qui a été modifié avant reste, et peut être annulé. »
  (docs/AI_ASSISTANT.md).
- Assistant : **Réessayer** ne fait jamais une modification deux fois. Quand une réponse a mis du lait sur la liste de
  courses et que le service d'IA a ensuite échoué, le nouvel essai reprend cette réponse : le lait n'est qu'une fois sur
  la liste, et le reste de la réponse est repris à neuf (docs/AI_ASSISTANT.md).
- Administration : **Administration › IA** dit ce que ses interrupteurs ouvrent au chat. **Autoriser les exécutions à
  chercher et lire sur le web** s'appelle maintenant **Autoriser la discussion et les routines à chercher et lire sur le
  web**, **Laisser les invités lancer des exécutions** s'appelle **Laisser la discussion faire des modifications pour
  les invités aussi**, et l'aide sous **Autoriser les exécutions d'IA** et **Exécutions par personne et par jour** dit
  ce qu'ils signifient pour le chat, qui ne lance plus d'exécution (docs/AI_ASSISTANT.md).
- Chat vocal : le grand bouton arrête toute réponse, y compris celle qui est en train de chercher. « C'est fait. » est
  dit dès que quelque chose est modifié, et non à la fin de la réponse. C'est là que la voix dit comment revenir en
  arrière : « Dites “annuler” pour revenir en arrière. » Demander par la voix un travail par étapes disparaît avec les
  étapes (docs/AI_ASSISTANT.md).
- Web : le serveur lit quatre pages web à la fois, contre deux auparavant. Le chat en prend au plus trois, pour qu'une
  routine ait toujours son tour (docs/AI_ASSISTANT.md).
- Plugins : `whispmind.ai.quick` travaille par tours. Son `look()` disparaît : après chaque réponse du modèle, `next()`
  fait ce qu'elle demande et dit si le modèle doit être appelé de nouveau. La question accepte `v`, `turns`, `lookMs`,
  `web`, `answerOf` et `said`, et `help` dit avec `on` si l'aide peut être consultée. Les éléments du navigateur
  destinés aux trois façons (`RunMode`, `StepsButton`, `RunOffer`, `looksComplex`, `needsConsent`, `consentMemory`)
  restent exportés et inchangés, même si le chat de l'assistant ne s'en sert plus (docs/PLUGINS.md).

### Fixed

- Assistant : quand on lui demandait de chercher quelque chose sur le web, une réponse rapide ne pouvait que dire qu'il
  faudrait des étapes. Le chat le cherche maintenant. Là où il ne le peut pas, il dit pourquoi en une phrase : aucun
  service de recherche n'est configuré, les administrateurs ne l'ont pas autorisé, ou les invités n'y ont pas droit.
- Assistant : un numéro entre crochets qu'aucune source ne porte, comme [2] sous une réponse qui n'a qu'une source, est
  retiré avant que la réponse soit conservée. Il en va de même des liens vers des adresses que la réponse n'a pas lues,
  des images et des noms courts que le modèle emploie pour les lignes et les pages. Le code reste tel qu'il est écrit,
  de même que les adresses de votre question et les nombres qui ne sont pas des renvois, comme `row[0]`. Cela vaut aussi
  pour une réponse arrêtée, et pour ce qu'écrit **Insérer dans la page** (docs/AI_ASSISTANT.md).
- Chat vocal : une modification est nommée dans la langue que vous parlez. Avec une interface en anglais et une voix en
  allemand, la voix disait « Added to Shopping: Milk. » puis « Erledigt. » ; elle dit maintenant les deux en allemand.
- Chat vocal : une réponse qui échoue ne coupe plus la phrase en train d'être dite. Elle est dite jusqu'au bout, puis le
  microphone se repose.
- Chat vocal : une question dite ne vide plus le champ de texte. Ce qui s'y trouve reste, par exemple une question qui a
  été refusée auparavant.
- Assistant : en espagnol, les textes propres au chat s'adressent à vous avec « tú » partout, comme le reste de
  l'application. Treize d'entre eux disaient « usted ».
- Sécurité : une adresse du réseau local est refusée aussi sous sa forme IPv6 traduite, comme
  `http://[::ffff:0:10.0.0.8]/`, partout où le serveur ouvre une adresse que quelqu'un a saisie.

## [6.3.5] - 2026-12-28

Whispmind 6.3.5 améliore les routines avec IA et l'assistant. Une routine qui cherche des entrées laisse de côté ce que
vous avez mis à la corbeille, ce qui attend encore votre accord et ce qui est déjà passé, et elle distingue le même nom
dans deux villes ou sur deux années. Une date ou une heure fixe est retentée après une courte panne, et une routine dont
la colonne a été supprimée est mise en pause et dit pourquoi. Les réponses rapides de l'assistant lisent le tableau
d'une base de données sur laquelle porte votre question, peuvent demander les lignes d'autres jours et disent quand une
modification a été omise. Le travail par étapes reçoit davantage de ce dont il a besoin, et les étapes d'une exécution
disent quand une page web a été lue en partie et pourquoi une autre ne l'a pas été.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Il n'y a pas de migration : vos pages, vos
bases de données et vos réglages restent tels quels, et personne n'a besoin de se reconnecter. Certaines choses se
comportent ensuite autrement. Une routine n'ajoute plus une entrée que vous avez mise à la corbeille, et ne propose plus
de nouveau ce qui attend encore votre accord. Si vous avez supprimé une entrée avant son jour, la routine laisse aussi
de côté la même chose à d'autres jours, jusqu'à trois mois après son dernier jour ; supprimez-la définitivement, et la
routine l'oublie. Quand une routine dit après quelle date une entrée est passée, elle n'ajoute plus ce qui est déjà
passé d'après cette date. Quand l'adresse web d'une ligne ne peut pas être ouverte, comme dans un essai ou quand un
formulaire l'a écrite, une routine qui devait ajouter des lignes à partir d'elle n'en ajoute aucune, sauf si elle a lu
une autre page web, et son exécution est ignorée. Un résultat qui doit être vérifié attend votre accord quand les
corrections qu'il lui fallait n'ont pas pu être faites. Une routine est mise en pause, et son propriétaire prévenu,
quand une colonne qui la déclenche a été supprimée ou a pris un type qui ne peut pas la déclencher. Une date ou une
heure fixe est retentée après 5 minutes, puis 15 minutes plus tard et encore 45 minutes plus tard, quand la demande des
prévisions échoue ou qu'aucun service d'IA n'est en place au moment où elle démarre. L'exécution d'IA d'une routine
retente une étape quatre fois quand le service d'IA est trop sollicité ou en panne : elle peut donc attendre environ 19
minutes avant d'être ignorée, au lieu d'une demi-minute. Les réponses rapides envoient à un service sur internet réglé
avec son adresse, comme DeepSeek, OpenRouter ou Groq, autant de texte qu'aux autres services : jusqu'à environ quatre
fois plus qu'avant, ce qui peut coûter un peu plus par question. Un modèle à vous en reçoit autant, sauf s'il est réglé
comme Ollama ou si son adresse est celle du serveur lui-même ou de votre réseau local (voir « Modifications »). Une
question qui contient le nom d'une base de données en mots entiers envoie aussi le tableau de cette base. Le travail par
étapes envoie lui aussi plus de texte : avec **Approfondi**, ce qui a été lu accompagne les notes, et une question de
suivi emporte davantage de la réponse précédente. Une question sur tout l'espace attend au plus 15 secondes la recherche
par le sens, 45 avec Ollama ou une adresse à vous, puis reçoit sa réponse par les mots. **Ajouter des colonnes utiles**
ajoute désormais aussi une colonne **Ce que c'est**. Après la mise à jour, rechargez tous les onglets ouverts : un
onglet plus ancien ne montre aucune des nouvelles notes du chat et des étapes d'une exécution, et appelle « En pause
après des erreurs » une routine mise en pause à cause d'une colonne. L'application Android et l'application de bureau de
la 6.3.4 continuent de fonctionner avec le nouveau serveur.

Revenir à la 6.3.4 est possible, et cette sauvegarde n'est pas nécessaire pour cela : la 6.3.4 démarre avec le dossier
de données tel qu'il est. Les routines retrouvent alors les entrées de la corbeille, proposent de nouveau ce qui attend
votre accord, et ignorent aussitôt une date ou une heure fixe quand les prévisions ou le service d'IA manquent. Une
routine mise en pause à cause d'une colonne y reste désactivée : la liste la montre comme désactivée, sans la raison, et
le journal d'activité note sa pause comme « Routine mise en pause après des erreurs répétées ». Une exécution ignorée à
cause de l'adresse web de sa ligne apparaît comme « Rien à exécuter. » dans l'historique. Un résultat qui attend votre
accord peut aussi y être appliqué : sa note nomme alors ce qui a été laissé de côté à cause de la corbeille, de sa date
ou d'un résultat précédent comme déjà présent dans la base. La colonne **Ce que c'est** reste, comme une colonne de
texte ordinaire.

### Added

- Routines qui cherchent des entrées : **Ajouter des colonnes utiles** ajoute aussi une colonne de texte **Ce que
  c'est**, pour quelques mots simples sur chaque entrée, dont se sert la notation des entrées. Elle n'est pas ajoutée
  quand la base a déjà une colonne de texte qui n'est ni la raison ni le lieu (docs/ROUTINES.md).
- Routines : une routine est mise en pause quand une colonne qui la déclenche a été supprimée ou a pris un type qui ne
  peut pas la déclencher : la date qu'elle attend, la colonne qui doit prendre une valeur, ou l'une des colonnes dont
  elle suit les modifications. Son propriétaire est prévenu une fois, et la liste, l'éditeur et le journal d'activité
  disent pourquoi. Choisissez une colonne sous **Quand** et réactivez-la (docs/ROUTINES.md).
- Routines : vous recevez une notification quand l'une de vos exécutions est retrouvée inachevée au redémarrage du
  serveur, comme après un plantage ou quand une étape a duré plus longtemps que n'attend un arrêt, pour vérifier ce
  qu'elle a fait. Vous êtes aussi prévenu une fois quand trois exécutions de suite ont été ignorées parce que 20
  résultats attendent votre accord, ou parce qu'aucune page web n'a pu être lue (docs/ROUTINES.md).
- Assistant : une question rapide qui contient le nom complet d'une base de données en mots entiers, comme « Qu'y a-t-il
  sur la liste de courses ? » ou « Combien de tâches sont ouvertes ? », reçoit sa réponse à partir du tableau de cette
  base, avec des décomptes sur toutes ses lignes. Deux bases au plus sont lues ainsi (docs/AI_ASSISTANT.md).
- Assistant : une réponse rapide peut demander les lignes d'autres jours que ceux proches d'aujourd'hui, 92 jours au
  plus : « Qu'ai-je de prévu en mai ? » reçoit sa réponse à partir des lignes de mai (docs/AI_ASSISTANT.md).
- Assistant : la carte d'une modification nomme la date de sa ligne, pour distinguer deux lignes du même nom
  (docs/AI_ASSISTANT.md).
- Web : les étapes d'une exécution disent **lue en partie** à côté d'une page web plus longue que les 8 000 caractères
  lus d'une page, et le modèle est prévenu qu'il n'en a que le début (docs/AI_ASSISTANT.md).
- Web : à côté d'une page qui n'a pas été lue, les étapes disent pourquoi : le site a refusé, la page est introuvable,
  elle a mis trop de temps, ce n'est pas une page web, elle est hors des sites web autorisés, ou elle n'a pas de texte.
  Une recherche qui a fonctionné sans trouver de page dit **Rien trouvé.**, et une routine qui devait ajouter des lignes
  à partir du web dit alors que la recherche n'a rien trouvé, et non qu'elle n'a pas fonctionné (docs/AI_ASSISTANT.md).

### Changed

- Routines qui cherchent des entrées : une entrée que vous avez mise à la corbeille n'est plus ajoutée de nouveau, et la
  note de l'exécution dit qu'elle est dans la corbeille. Si vous l'avez supprimée avant son jour, la même chose à
  d'autres jours est laissée de côté aussi, jusqu'à trois mois après son dernier jour. Supprimez-la définitivement, et
  la routine l'oublie. Comme ce qui est dans la corbeille ou attend votre accord prendrait la place de quelque chose de
  nouveau, l'IA est priée de donner autant d'entrées en plus, 10 au maximum (docs/ROUTINES.md).
- Routines qui cherchent des entrées : avec une colonne de villes sous **Chercher chaque type de**, le même nom dans
  deux villes le même jour donne une entrée pour chaque ville. Cela vaut quand la colonne porte un nom de lieu, comme
  « Ville », et qu'aucune colonne de type Texte ou Sélection ne dit le lieu. Une telle ville ne fait que distinguer les
  entrées : deux noms trouvés pour la même ville sont comparés comme s'il n'y avait pas de lieu (docs/ROUTINES.md).
- Routines qui cherchent des entrées : l'IA qui écrit les lignes reçoit jusqu'à 200 choix d'une colonne, au lieu des 40
  premiers, tant que leurs noms laissent de la place.
- Routines et assistant : une valeur que l'IA donne pour une cellule est lue comme les gens l'écrivent : un jour comme
  15.01.2027 ou 15 janvier 2027, deux jours comme une période, un nombre comme 2,5, 1 200 ou 1.200,50, ainsi que ja,
  nein, oui, non, sí et sì. Un jour sans son année n'est toujours pas accepté. Un seul groupe de trois chiffres après
  une virgule, comme 3,141 ou 1,000, ne l'est pas non plus : ce peut être un millier ou trois décimales.
- Routines : une date ou une heure fixe n'est plus ignorée aussitôt quand la demande des prévisions échoue, ou qu'aucun
  service d'IA n'est en place au moment où elle démarre, comme lorsque l'assistant est désactivé ou redémarre. Elle est
  retentée après 5 minutes, puis 15 minutes plus tard et encore 45 minutes plus tard, tant que ce n'est pas trop tard
  pour elle. Entre-temps, l'historique dit que l'exécution attend son tour, ce qui peut prendre environ une heure. Si
  une heure plus tardive de la même routine arrive avant l'une de ces tentatives, seule la plus tardive s'exécute. Si la
  routine est désactivée, reprise par quelqu'un d'autre ou modifiée dans ce qui la déclenche ou dans ce qu'elle fait
  pendant que l'exécution attend, cette exécution est ignorée. Une modification dans une base de données et une
  exécution à la main sont ignorées aussitôt, comme avant (docs/ROUTINES.md).
- Routines : l'exécution d'IA d'une routine retente une étape quatre fois quand le service d'IA est trop sollicité ou en
  panne : après 5 et 30 secondes, 3 minutes et 15 minutes, ou après le délai que demande le service, jusqu'à 15 minutes.
  Elle essayait deux fois, en une demi-minute. Une date ou une heure fixe n'a ensuite plus d'autre tentative. La
  notification après trois exécutions ignorées dit que le service n'a pas répondu ou était trop sollicité
  (docs/AI_ASSISTANT.md).
- Routines : quand l'adresse web d'une ligne ne peut pas être ouverte, comme dans un essai ou quand un formulaire l'a
  écrite, la note de l'exécution dit qu'elle n'a pas été lue. Une routine qui devait ajouter des lignes à partir de
  cette adresse, et n'a lu aucune autre page web, n'en ajoute alors aucune : son exécution est ignorée, et l'historique
  dit pourquoi. Auparavant, une telle exécution se poursuivait et pouvait ajouter des lignes à partir des seules valeurs
  de la ligne (docs/BUTTONS.md).
- Assistant : une ligne qu'une réponse rapide déplace à un autre jour garde son heure, et celle qui a une fin sa durée,
  y compris quand vous donnez une nouvelle heure, sauf indication contraire de votre part (docs/AI_ASSISTANT.md).
- Assistant : les lignes que lit une réponse rapide portent leur jour de la semaine, et hier est nommé, si bien que les
  questions sur un week-end ou sur « vendredi dernier » ne demandent aucun calcul. Quand il cherche quelque chose, il
  lit les bases de données dont les noms correspondent le mieux à ses mots, et non les deux modifiées en dernier.
- Assistant : « Dis-moi… », « Montre-moi… » et, en anglais, en allemand et en français, une question sans point
  d'interrogation, comme « Est-ce que j'ai quelque chose vendredi », sont pris pour des questions. Les demandes polies
  comme « Können Sie… », « Tu peux… », « Me puedes… » et « Mi puoi… » sont prises pour des demandes, comme l'était déjà
  « Peux-tu… ».
- Travail par étapes : quand une exécution peut suggérer des modifications, le modèle est prié de nommer dans sa réponse
  chaque chose à ajouter ou à modifier, avec ses valeurs, car les suggestions sont écrites à partir de cette seule
  réponse. Quand la réponse ne tient pas en entier dans une demande, comme avec un petit modèle et une longue réponse,
  elles sont écrites à partir de son début, et une ligne sous la réponse le dit. Une suggestion peut aussi modifier les
  lignes que l'exécution a lues dans une base de données, 60 au plus, réparties entre les bases lues, avec leurs dates
  et leurs cases à cocher sous les yeux ; auparavant, elle ajoutait de nouvelles lignes à côté ou ne suggérait rien. Une
  ligne qu'une suggestion déplace à un autre jour garde son heure, et celle qui a une fin sa durée
  (docs/AI_ASSISTANT.md).
- Travail par étapes : avec **Approfondi**, la réponse est écrite à partir de ce qui a été lu autant que des notes,
  chaque fois que les deux tiennent dans une seule demande au modèle (docs/AI_ASSISTANT.md).
- Travail par étapes : une question de suivi reçoit la réponse précédente en long, jusqu'à 6 000 caractères, et un
  message coupé le dit. Les étapes qui vérifient et corrigent la réponse reçoivent aussi la conversation, tant qu'il y a
  de la place, si bien que « Résume ça » n'est plus jugé comme ne reposant sur rien (docs/AI_ASSISTANT.md).
- Web : une recherche garde une page une seule fois, quelle que soit l'écriture de son adresse, avec ou sans `www.`,
  barre finale ou `utm_source`, et demande dix résultats pour qu'il en reste cinq. Les adresses qui finissent par
  `.pdf`, `.jpg`, `.png`, `.zip`, `.ics` ou `.docx` ne sont plus demandées, car seuls les pages web et le texte brut
  sont lus (docs/AI_ASSISTANT.md).
- Web : pour une routine, le modèle est prié de formuler ses recherches en mots-clés plutôt qu'en phrase, de garder un
  lieu que nomment les instructions, et d'écrire « cette semaine » comme le mois et l'année où elle tombe
  (docs/AI_ASSISTANT.md).
- Web : un site web écrit avec `www.` dans la liste propre à une routine vaut aussi pour le même site sans `www.`
  (docs/BUTTONS.md).
- Web : quand une page ne peut pas être lue, les quelques lignes que le service de recherche en a données vont au modèle
  comme un extrait d'un résultat de recherche, et non comme une page web. Une routine n'écrit plus de lignes à partir
  d'un tel extrait, et ne les relie plus à cette page (docs/AI_ASSISTANT.md).
- Service d'IA : les réponses rapides envoient la page et la conversation entières à un service sur internet réglé avec
  son adresse, comme DeepSeek, OpenRouter ou Groq. Seuls Ollama et les adresses du serveur lui-même ou de votre réseau
  local reçoivent le message plus court, car un modèle y met longtemps à en lire un long : `localhost`, une adresse
  privée comme `192.168.1.20`, et un nom sans point ou finissant par `.local`, `.lan`, `.internal`, `.home.arpa` ou
  `.fritz.box`. Toute autre adresse reçoit le message entier, même quand le modèle qui s'y trouve est le vôtre
  (docs/AI_ASSISTANT.md).
- Service d'IA : le chat et le menu de la sélection redemandent d'eux-mêmes, une fois, à un service occupé pour un
  instant : après l'attente qu'il indique si elle est de 3 secondes au plus, ou après une seconde et demie. La demande
  compte une fois, et une attente plus longue est dite aussitôt (docs/AI_ASSISTANT.md).
- Service d'IA : une question sur tout l'espace attend au plus 15 secondes la recherche par le sens, 45 avec Ollama ou
  une adresse à vous, puis reçoit sa réponse par les mots, comme les questions de la minute suivante. Une indexation qui
  échoue attend plus longtemps à chaque fois, jusqu'à 15 minutes ; elle réessayait toutes les 15 secondes
  (docs/AI_ASSISTANT.md).

### Fixed

- Routines qui cherchent des entrées : une routine qui demande d'abord ne propose plus les mêmes lignes dans chaque
  nouveau résultat tant qu'un résultat précédent attend votre accord : seul ce qui est nouveau attend à côté, et il en
  va de même quand une entrée est notée à nouveau. La note de l'exécution dit combien de propositions ont été laissées
  de côté parce qu'elles attendent, et n'en nomme aucune. Quand un résultat en attente est appliqué et que l'une de ses
  lignes a été ajoutée entre-temps à un autre jour, la note de l'exécution nomme ce jour (docs/ROUTINES.md).
- Routines qui cherchent des entrées : une routine qui dit après quelle date une entrée est passée, sous **Passée après
  la date de**, n'ajoute plus les entrées dont la date dans cette colonne est déjà passée. La note de l'exécution les
  nomme (docs/ROUTINES.md).
- Routines qui cherchent des entrées : une page qui liste un même nom en plusieurs lieux, comme les marchés de Noël
  d'une région, donne une entrée pour chaque lieu, et plus seulement pour le premier. Un marché qui dure des semaines
  n'écarte plus tous les autres dont le nom compte un mot de plus. Des limites demeurent. Quand une colonne de type
  Texte ou Sélection dit le lieu, un nom de trois mots ou plus en deux lieux le même jour compte toujours pour un seul.
  Et d'un nom en deux lieux, le second est laissé de côté quand c'est une exécution ultérieure qui le trouve
  (docs/ROUTINES.md).
- Routines qui cherchent des entrées : les entrées sans date qui ne diffèrent que par l'année de leur titre, comme
  « Guide fiscal 2026 » et « Guide fiscal 2027 », sont ajoutées comme deux entrées. La même chose trouvée sous « Bal du
  village » et sous « Bals du village » est ajoutée une seule fois.
- Routines qui cherchent des entrées : une routine dont toutes les entrées sont dans le passé, comme une collection
  d'articles, pouvait retrouver les mêmes articles à chaque exécution et n'arriver ainsi à rien de nouveau : l'IA
  n'était informée d'aucune d'elles. Elle est maintenant informée aussi des entrées passées venues des pages qu'elle
  relit, et priée d'en chercher d'autres (docs/ROUTINES.md).
- Routines qui cherchent des entrées : avec plusieurs types, les lignes d'un type cherché à part ne sont plus perdues
  quand l'IA le numérote à sa façon ou laisse son numéro vide. Une entrée trouvée pour deux types est ajoutée au second
  quand le premier a déjà ses lignes.
- Routines qui cherchent des entrées : quand une réponse contenant des lignes est coupée, les lignes entières sont
  gardées, et le résultat dit qu'il a été coupé. Auparavant, l'exécution redemandait ou échouait (docs/AI_ASSISTANT.md).
- Routines : l'IA d'une routine reçoit le jour de la routine comme date d'aujourd'hui, avec son jour de la semaine ;
  elle recevait celui du serveur. « Demain » et « samedi » se comptent maintenant à partir du même jour que `{{today}}`
  (docs/BUTTONS.md).
- Routines : un résultat qui doit être vérifié attend votre accord quand la vérification a demandé des corrections qui
  n'ont pas pu être faites. Auparavant, le texte non corrigé était écrit et envoyé (docs/ROUTINES.md).
- Routines : tant qu'une base de données est dans la corbeille, ses routines ne s'exécutent pas, et rien ne compte comme
  un échec ; auparavant, elles échouaient et étaient mises en pause. Une exécution dont la ligne a été mise à la
  corbeille avant que son tour vienne ne fait rien non plus (docs/ROUTINES.md).
- Routines : une date ou une heure fixe qui a trouvé trop d'exécutions en attente de leur tour auprès de l'IA n'est plus
  perdue : elle s'exécute à la vérification suivante. Une heure fixe ne s'exécute plus une seconde fois après vingt
  autres exécutions de la routine le même jour, et après un arrêt de plus d'un jour, celles qui attendaient encore ne
  s'exécutent plus en retard (docs/ROUTINES.md).
- Routines : une routine à heures fixes dans un fuseau horaire que le serveur ne connaît pas n'arrête plus la
  vérification de toutes les routines qui la suivent, et ne casse plus la liste de son propriétaire. Elle ne peut être
  activée que lorsque son fuseau horaire est connu.
- Assistant : avec une base de données ouverte derrière le chat, une réponse rapide lit ses lignes et les compte. Elle
  prenait la page ouverte pour vide.
- Assistant : une réponse rapide ne prend plus une partie pour le tout. Quand il y a plus de lignes proches qu'elle n'en
  a reçu, elle est informée de leur nombre, de leur base de données et de leurs jours (docs/AI_ASSISTANT.md).
- Assistant : une courte suite comme « la plus tardive » ou « mets-la à 15 h » retrouve les lignes dont parlait
  l'échange précédent, y compris celle que l'assistant vient d'ajouter ou de modifier.
- Assistant : dans une réponse rapide, « aujourd'hui » et ce qui est en retard dans les décomptes d'une base de données
  suivent le jour du fuseau horaire de votre appareil, même quand le serveur est dans un autre (docs/AI_ASSISTANT.md).
- Assistant : quand le modèle a demandé plus de modifications qu'il n'en était utilisable, une ligne sous les cartes dit
  combien ont été omises ; le texte parlait de toutes. Le chat vocal lit cette ligne à voix haute. Quand l'assistant
  annule la dernière modification et que la nouvelle n'est pas faite (« Non, prends du lait d'avoine »), la réponse le
  dit (docs/AI_ASSISTANT.md).
- Assistant : une annulation que le modèle a écrite après ses modifications n'est plus affichée comme une erreur. Les
  modifications qu'il a écrites après son texte sans la marque demandée n'apparaissent plus en JSON brut dans le chat :
  la réponse dit que rien n'a été modifié.
- Assistant : la suggestion de travailler par étapes ne prend plus une date comme « am 3. Mai » ou une abréviation comme
  « z. B. » pour la fin d'une phrase.
- Travail par étapes : les suggestions comportant une longue page ou beaucoup de lignes ne sont plus coupées ni perdues
  à 16 000 caractères : l'étape qui les écrit dispose maintenant de 30 000.
- Travail par étapes : quand le modèle n'écrit rien en réponse, il est interrogé une fois de plus avant que l'exécution
  abandonne, s'il reste une demande disponible (docs/AI_ASSISTANT.md).
- Travail par étapes et routines : un fait exact n'est plus retiré d'une réponse parce que l'étape qui la vérifie a reçu
  moins d'une source que ce dont la réponse a été tirée. Le résultat dit « Seules des parties ont été lues » chaque fois
  qu'une source a été coupée faute de place, y compris une ligne de plus de 30 000 caractères : une routine qui lit
  beaucoup de pages web montre donc cette ligne plus souvent (docs/AI_ASSISTANT.md).
- Web : les pages qu'un outil de création de sites place dans un seul formulaire, et les listes à l'intérieur d'un
  formulaire de filtres, revenaient vides et étaient montrées comme illisibles. Elles sont lues maintenant, tout comme
  les titres d'un accordéon écrits sous forme de boutons.
- Web : une page qui n'indique aucun encodage et n'est pas en UTF-8 était lue avec des accents et des trémas abîmés.
  Elle est maintenant lue comme les navigateurs lisent une telle page.
- Service d'IA : une demande contenant plus de texte que le modèle ne peut en lire d'un coup le dit dans le chat et le
  menu de la sélection, avec ce qui aide : sélectionner moins de texte, ou commencer une nouvelle conversation. Elle
  disait « HTTP 400 », ou qu'il ne restait plus de crédit (docs/AI_ASSISTANT.md).
- Service d'IA : la réflexion qu'un serveur écrit dans la réponse elle-même, entre `<think>` et `</think>` avant la
  réponse, n'apparaît plus dans le chat ni dans le menu de la sélection. Elle n'est ni insérée dans la page ni gardée
  avec la conversation (docs/AI_ASSISTANT.md).
- Service d'IA : quand la seconde demande d'une réponse rapide est refusée, la réponse se termine par la raison, et rien
  n'est modifié. Elle se terminait comme une connexion coupée (docs/AI_ASSISTANT.md).

### Security

- Un service de recherche par le sens peut répéter dans son message d'erreur la clé qui lui a été envoyée. Ce message
  est montré aux administrateurs dans le chat et écrit dans le journal du serveur : la clé y est donc désormais
  remplacée par des points au préalable. Le journal note une recherche par le sens qui échoue quand sa raison change, et
  non plus à chaque question (docs/AI_ASSISTANT.md).

## [6.3.4] - 2026-12-28

Whispmind 6.3.4 rend les pages plus pratiques sur un téléphone : les boutons peuvent se placer côte à côte ou en tuiles,
et des colonnes de chiffres peuvent rester l'une à côté de l'autre. La carte n'envoie une adresse au service de
recherche que si vous le demandez, et un onglet ou une application plus ancienne n'écrase plus un bouton réglé par une
version plus récente. Cette version comble aussi des failles autour des boutons, des jetons d'API et de ce que les
navigateurs gardent d'une recherche (voir « Sécurité »). Plusieurs de ces idées viennent du
[fork de Nootion de borotj](https://github.com/borotj/Nootion) et sont réécrites ici.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Il n'y a pas de migration : vos pages, vos
bases de données et vos réglages restent tels quels, et personne n'a besoin de se reconnecter. Après la mise à jour,
rechargez tous les onglets ouverts et mettez à jour l'application de bureau : seules les applications à partir de cette
version évitent d'écraser des boutons plus récents. L'application Android et l'application de bureau de la 6.3.3
continuent de fonctionner avec le nouveau serveur. S'il manque ensuite des lieux sur une carte, ou si une routine
s'arrête avec « Aucun utilisateur nommé … », voir « Modifications ».

Revenir à la 6.3.3 est possible, et cette sauvegarde n'est pas nécessaire pour cela : la 6.3.3 démarre avec le dossier
de données tel qu'il est. Les boutons sont alors de nouveau l'un sous l'autre, tout comme les colonnes sur un téléphone.
Un bouton que quelqu'un y enregistre, ou des colonnes dans lesquelles quelqu'un y écrit, perdent le nouveau réglage.

### Added

- Les boutons d'une page peuvent se placer côte à côte ou en tuiles, trois par ligne, aussi sur un téléphone :
  choisissez la **Position** dans les réglages du bouton. Les pages publiques les montrent de la même façon
  (docs/BUTTONS.md).
- Des colonnes peuvent rester côte à côte sur un téléphone, pour des chiffres, des boutons ou des barres de
  progression : sur un ordinateur, ouvrez le menu d'un bloc des colonnes et activez **Garder les colonnes côte à côte
  sur téléphone**. Deux ou trois se placent l'une à côté de l'autre, quatre ou plus deux par deux (docs/EDITOR.md).
- Carte : appuyez de nouveau sur **Près de moi** pour le quitter. Le repère disparaît, la carte reste où elle est, et la
  liste suit de nouveau la carte (docs/MAP.md).
- Carte : le bloc, la colonne **Lieu** et les réglages existent aussi en allemand, en espagnol et en italien. Les
  colonnes qui portent un nom dans ces langues sont reconnues, comme Koordinaten, Standort, Latitud ou Posizione.
- Pour les auteurs de plugins : `ui.focusOnOpen` et `ui.keepEditorUnfocused`, pour les champs et les blocs sur écran
  tactile (docs/PLUGINS.md).

### Changed

- Carte : ce que vous tapez dans la recherche ne part vers le service d'adresses que lorsque vous appuyez sur Entrée ou
  sur **Chercher l'adresse**, et non plus pendant la saisie. Les lieux de votre liste apparaissent toujours aussitôt, et
  le navigateur lit lui-même les coordonnées et les liens de cartes.
- Carte : une colonne de texte ne compte comme coordonnées que si son nom le dit, comme « Coordonnées », « GPS » ou « My
  location », et non plus « Job position » ou « Meeting place ». S'il manque des lieux après la mise à jour, renommez la
  colonne ou prenez-en une du type **Lieu**.
- Boutons et routines : un nom ou une adresse e-mail qu'une étape écrit dans une colonne de personnes ne trouve que les
  personnes connues de celle pour qui elle s'exécute : celles de ses espaces, de ses groupes et des pages partagées. Les
  personnes présentes dans la ligne sont toujours trouvées. Les membres peuvent toujours donner l'adresse exacte de
  toute personne ayant un compte, pas les invités, et les administrateurs trouvent tout le monde. Si une routine
  s'arrête maintenant avec « Aucun utilisateur nommé … », écrivez l'adresse exacte dans son étape (docs/BUTTONS.md).
- Le formulaire public d'un bouton n'affiche plus les questions sur des personnes. Les visiteurs ne pouvaient pas y
  répondre, et une question obligatoire les empêchait d'envoyer le formulaire.

### Fixed

- Un onglet ouvert ou une application de bureau d'avant une mise à jour n'écrase plus un bouton réglé par une version
  plus récente. Le bouton garde son nom et invite à recharger ou à mettre l'application à jour. Ses réglages ne
  s'ouvrent qu'après une question, et l'enregistrement en pose une aussi quand de tels réglages sont arrivés
  entre-temps. Cela vaut pour les applications à partir de cette version (docs/BUTTONS.md).
- Un bloc déposé sur un bouton se place avant ou après lui. Jusqu'ici, il restait où il était.
- Un long nom de bouton ne pousse plus l'accès à ses réglages hors de l'écran d'un téléphone.
- Carte : déplacer une épingle n'écrase plus une colonne de texte comme « Location » quand les coordonnées sont en
  latitude et longitude. Ce sont les deux nombres qui changent, et les nouveaux lieux y sont écrits aussi.
- Carte : des adresses comme « Flat 3, 10 Downing Street » peuvent être cherchées. Elles étaient prises pour des
  coordonnées. Et les liens tels qu'openstreetmap.org et Google Maps les affichent sont lus.
- Carte : quand l'adresse d'un nouveau lieu ne peut pas être trouvée, sa fiche dit pourquoi et permet de réessayer.
  Quand trop de personnes cherchent en même temps, la carte le dit aussitôt, et une seule personne ne fait plus attendre
  toutes les autres.
- Carte : l'adresse d'un nouveau lieu ne va plus dans une colonne d'adresses e-mail. Sur un téléphone, les boutons de la
  carte ne restent plus colorés après un appui.
- Les fichiers d'un plugin sont à jour juste après une mise à jour. Le navigateur pouvait en garder certains pendant un
  jour.
- Application de bureau sous Linux : les liens qui ouvrent un nouvel onglet s'ouvrent dans votre navigateur. Un clic sur
  certains ne faisait rien. L'application démarre aussi quand un autre programme occupe son nom sur le bureau, et si
  l'application ouverte ne répond pas, un second lancement se termine après cinq secondes.
- Administration › Plugins : les lecteurs d'écran lisent le nom du plugin sur son interrupteur. Il était en français
  dans toutes les langues.

### Security

- Si le formulaire public d'un bouton écrit une réponse dans une colonne de personnes, quiconque avait son lien pouvait
  savoir si quelqu'un a un compte. Les visiteurs reçoivent maintenant la même réponse dans tous les cas : si personne
  n'est trouvé, la cellule reste vide et la ligne est ajoutée. Une très longue liste de noms dans une réponse ne
  ralentit plus le serveur non plus : une cellule accepte jusqu'à 100 personnes.
- Avec un jeton d'API limité à certains espaces, on pouvait écrire un bouton qui atteignait des bases de données et des
  pages en dehors d'eux dès qu'une personne appuyait dessus. Dans quelques cas, une routine le pouvait aussi. Les deux
  sont maintenant refusés, pour les boutons avec `button_out_of_scope`. Les boutons créés par une personne peuvent être
  réécrits avec les mêmes étapes, et une importation avec un jeton laisse de côté les étapes qui mènent ailleurs et le
  dit dans son rapport. Les boutons d'avant la mise à jour restent tels quels : si vous avez donné de tels jetons,
  passez en revue les boutons qu'ils ont écrits. Ce qui n'est pas vérifié se trouve dans docs/API.md.
- Le navigateur ne garde plus de copie de ce que des recherches ont trouvé : pages, adresses sur la carte, fichiers de
  Nextcloud, personnes cherchées par adresse e-mail, blocs synchronisés, lieux pour la météo, journal d'activité et
  recherches sur les pages publiques. C'est important quand plusieurs personnes utilisent le même ordinateur. Les copies
  gardées pour l'utilisation hors ligne sont supprimées avec la mise à jour ; ce que le navigateur a dans son propre
  cache disparaît avec le temps, ou quand vous le videz.
- Application de bureau sous Linux : un seul message défectueux d'un autre programme du même ordinateur pouvait couper
  l'application du bureau (RUSTSEC-2026-0724). La lancer de nouveau restait alors bloqué et ne ramenait plus sa fenêtre
  au premier plan. Rien ne pouvait être lu ainsi. Les autres applications et le serveur ne sont pas concernés.

## [6.3.3] - 2026-12-26

Avec Whispmind 6.3.3, un administrateur peut choisir deux services vocaux : l'un comprend ce que vous dites, l'autre lit
les réponses à voix haute. Les deux s'essaient dans les réglages, qui montrent les secondes qu'ils prennent. Cette
version corrige aussi de petits défauts de l'application, comme l'ombre grise de la barre latérale fermée et les noms de
mois qui se chevauchaient dans la chronologie.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Il n'y a pas de migration : vos pages, vos
bases de données et vos réglages restent tels quels, et personne n'a besoin de se reconnecter. Après la mise à jour,
rechargez tous les onglets ouverts. L'application Android et l'application de bureau de la 6.3.2 continuent de
fonctionner avec le nouveau serveur.

Pour revenir à la 6.3.2, cette sauvegarde n'est pas nécessaire : la 6.3.2 démarre avec le dossier de données tel qu'il
est. Elle ne connaît pas le deuxième service vocal ; jusqu'à la prochaine mise à jour, le premier lit les réponses s'il
a un modèle pour cela, sinon c'est l'appareil.

### Added

- Les réponses peuvent être lues à voix haute par un autre service vocal que celui qui comprend ce que vous dites,
  chacun avec son adresse, sa clé et son modèle. Configuré pour la seule lecture, il fonctionne avec la reconnaissance
  vocale du navigateur ou de l'appareil. Sans deuxième adresse, tout reste comme avant. La note du chat et le chat vocal
  nomment les deux services (docs/AI_ASSISTANT.md).
- Les administrateurs peuvent essayer les services vocaux dans les réglages de l'assistant : un bouton fait lire une
  phrase à voix haute et montre ce qui en a été compris, avec la durée de chaque étape en secondes. Les derniers essais
  restent sur la page, pour comparer deux services ou modèles. Les modèles qu'un service propose se choisissent dans une
  liste, et tout autre nom peut toujours être saisi (docs/AI_ASSISTANT.md).

### Fixed

- La barre latérale fermée ne projette plus d'ombre grise sur le bord gauche de la page.
- La barre de mise en forme disparaît dès que vous commencez un commentaire. Elle restait sur le texte jusqu'au
  prochain clic.
- Les commentaires ne coupent plus « Modifié à … » en haut de la page : l'indication est masquée tant qu'ils sont
  ouverts.
- Sur une horloge de 12 heures, l'heure n'a plus de zéro devant : 8:58 AM, et non 08:58 AM.
- « Événements à venir » range aussi les événements d'une journée dans l'ordre sur une horloge de 12 heures. 1 PM
  venait avant 9 AM.
- Chronologie : les noms de deux mois ne se chevauchent plus quand elle commence quelques jours avant un nouveau mois.
- Activer une routine ne déplace plus tout ce qui se trouve sous l'interrupteur.
- La recherche du menu des blocs et le lien des événements synchronisés n'écrivent plus d'espace devant les deux-points
  dans les langues qui n'en mettent pas. En français, « Base de données : » a retrouvé le sien dans les routines.
- Les raccourcis de l'application Android vers l'assistant disent aussitôt qu'il n'est pas configuré sur le serveur, et
  non après dix secondes.
- Sur un téléphone, la barre au-dessus des cartes sélectionnées tient sur une ligne dans toutes les langues.

## [6.3.2] - 2026-12-26

Whispmind 6.3.2 met votre journée sur l'écran d'accueil d'un téléphone Android. Des widgets montrent vos rendez-vous,
vos tâches et une liste que vous choisissez, par exemple une liste de courses, et vous y cochez directement ce qui est
fait. Les choix d'une colonne se préparent maintenant dans son menu, même avant la première entrée, et sur un téléphone,
plusieurs lignes d'un tableau peuvent être sélectionnées à la fois. Ce que quelqu'un d'autre écrit dans un bloc pendant
que vous le faites glisser n'est plus perdu. Et dans un réseau inconnu, comme celui d'un café, l'application Android
n'interroge plus d'elle-même un serveur sans HTTPS ; jusqu'ici, elle y envoyait aussi votre connexion.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Il n'y a pas de migration cette fois : vos
pages et vos bases de données restent telles quelles, et personne n'a à se reconnecter. Après la mise à jour, rechargez
tous les onglets ouverts, et mettez aussi à jour l'application de bureau. Les widgets demandent à la fois le serveur et
l'application Android de cette version. Installez le nouveau .apk par-dessus l'ancien : vos serveurs et vos réglages
restent. Ouvrez ensuite l'application une fois. Si l'adresse de votre serveur commence par `http://`, l'application ne
lui demande de nouveau les notifications qu'à partir de ce moment ; d'ici là, elle ne montre que les rappels qu'elle a
déjà. Si l'un de vos programmes modifie des lignes par l'API : `expected` y était ignoré jusqu'ici, et devient une
condition à partir de cette version. Si une cellule contient autre chose, rien n'est écrit, et la réponse est
`409 cells_changed`.

Pour revenir à la 6.3.1, vous n'avez pas besoin de cette sauvegarde : la 6.3.1 démarre avec le dossier de données tel
qu'il est, et ce que vous avez écrit entre-temps reste. Rechargez alors tous les onglets ouverts. L'application Android
peut rester : ses notifications continuent d'arriver, et ses widgets disent que le serveur a besoin d'une mise à jour.
Les erreurs que cette version corrige dans le serveur et dans les pages reviennent alors, et `expected` est de nouveau
ignoré.

Cette version apporte aussi ce qui est utile ici de la version 6.3.1 de Nootion, réécrit. Whispmind 6.3.1 ne la
contenait pas, bien qu'elle porte le même numéro : elle n'avait que des changements propres à Whispmind. Les notes de
Nootion pour sa 6.3.1 suivent sous un titre à part, telles que Nootion les a écrites. Trois choses qu'elles décrivent
sont différentes ici : une page qui contient des blocs que l'application ne connaît pas reste modifiable autour d'eux,
comme depuis Whispmind 6.3.0 ; quand il ne reste qu'une colonne après un glisser, ses blocs y restent, sur toute la
largeur ; et la barre au-dessus des cartes sélectionnées sur un téléphone n'a pas de **Modifier**. Les numéros tels que
(#143) sont ceux du suivi des tickets de Nootion.

### Added

- L'application Android a des widgets pour l'écran d'accueil : **Aujourd'hui** avec les rendez-vous, les tâches et les
  rappels, **Tâches**, où vous les cochez, et **Accès rapide** pour une note, la recherche et l'assistant. Gardez le
  doigt sur l'écran d'accueil, choisissez *Widgets* et cherchez Whispmind. Un appui long sur l'icône de l'application
  montre *Nouvelle note*, *Rechercher*, *Tâches* et *Assistant*. Les rendez-vous viennent des calendriers de votre page
  d'accueil. Un téléphone perdu que vous déconnectez continue d'afficher ses widgets jusqu'à ce qu'il joigne le serveur,
  pendant 7 jours au plus (docs/DESKTOP.md).
- Un autre widget de l'application Android, **Une liste**, montre une vue d'une base de données sur l'écran d'accueil,
  comme une liste de courses ou des idées triées par note, avec jusqu'à deux colonnes à côté du nom. Si la base a une
  case à cocher ou un statut, vous y cochez les entrées. En le plaçant sur l'écran d'accueil, choisissez la base et la
  vue, ou appuyez simplement sur *Terminé* (docs/DESKTOP.md).
- **Choix** dans le menu d'une colonne : ceux d'une colonne sélection, sélection multiple ou statut s'y saisissent l'un
  après l'autre avec Entrée, même dans une base vide, et depuis une propriété sur la page d'une ligne. Jusqu'ici, un
  nouveau choix ne pouvait être saisi que dans une cellule. Un choix qu'aucune entrée n'a est supprimé aussitôt ; pour
  les autres, la question dit combien d'entrées l'ont. Sur un téléphone, chaque bouton est assez grand pour un doigt
  (docs/DATABASES.md).
- Sur un téléphone, où un tableau s'affiche en cartes, plusieurs lignes peuvent être sélectionnées : un appui long coche
  une carte, puis un toucher coche ou décoche les autres au lieu de les ouvrir. Une barre qui reste visible dit combien
  il y en a, les sélectionne toutes ou les met à la corbeille (docs/DATABASES.md).
- Là où une routine demande une colonne à choix, **Nouvelle colonne avec des choix** en crée une : saisissez un nom et
  les choix, séparés par des virgules ou avec Entrée. Pour ce que vous avez aimé, un clic ajoute la colonne **Avis**
  avec « Bien » et « Pas pour moi », et **Ajouter des colonnes utiles** l'ajoute aussi ; une routine qui en tient compte
  vous laisse le soin de la remplir (docs/ROUTINES.md).
- Par l'API, une ligne peut être modifiée à condition que ses cellules contiennent encore ce que vous avez vu : `expected`
  dans `PATCH /api/databases/:id/rows/:rowId` (docs/API.md).

### Changed

- La recherche du menu d'un bloc trouve aussi par son nom anglais ce en quoi il peut être transformé, comme le menu
  « / », et ignore les accents : « callout » trouve le bloc mis en évidence dans toutes les langues.
- Quand un plugin est installé pendant qu'une page est ouverte, ses blocs y apparaissent d'eux-mêmes. Jusqu'ici, un
  cadre restait à leur place jusqu'au rechargement de la page.
- Les choix d'une colonne sélection, sélection multiple ou statut portent un seul nom dans l'application : dans le menu
  de la colonne, dans le menu d'une cellule, dans les étapes des boutons et des routines, dans les messages et dans les
  guides. En français, en anglais et en allemand, ils s'appelaient aussi options, et en italien aussi « scelte ».
- Bibliothèques mises à jour : l'éditeur (Tiptap 3.35.3) avec son édition en direct (@tiptap/y-tiptap 3.3.3), et React
  Query 5.108.9.

### Fixed

- Ce que quelqu'un d'autre écrit dans un bloc pendant que vous le faites glisser est déplacé avec lui. Jusqu'ici,
  c'était perdu, et si l'autre personne avait supprimé le bloc entre-temps, le déposer faisait disparaître le bloc
  suivant. Il en va de même pour plusieurs blocs et pour du texte sélectionné.
- Quand deux personnes écrivent en même temps dans le même paragraphe ou bloc de code, les lettres de l'une ne sortent
  plus dans l'ordre inverse.
- La poignée à côté de la première ligne d'un bloc mis en évidence ou d'une citation, ou à côté du titre d'un bloc
  dépliable, déplace le bloc entier. Jusqu'ici, cette ligne sortait seule du bloc, en texte simple (docs/EDITOR.md).
- La poignée d'une ligne dans une citation, dans un bloc dépliable ou dans une liste à l'intérieur d'une autre reste en
  place pendant que le pointeur va vers elle. Elle sautait auparavant au bloc qui l'entoure, et c'est lui qui était
  déplacé. Entre deux colonnes, la barre qui change leur largeur ne recouvre plus la poignée.
- Une colonne dont on fait glisser le dernier bloc au-dehors disparaît. Jusqu'ici, elle restait, vide. Les autres
  colonnes se partagent sa place, et rien ne change dans leur texte, même quand quelqu'un d'autre est en train d'y
  écrire (docs/EDITOR.md).
- Cocher une tâche dans **Tâches** ne peut plus en cocher une autre au même texte mais à une autre date, quand sa page a
  changé après l'affichage de la liste. La liste dit alors que la tâche a changé, comme elle le fait quand le texte est
  différent.
- Dans un export Markdown, du code, une équation ou un lien dans la cellule d'un tableau ne casse plus le tableau quand
  il contient une barre oblique inverse devant un `|`, comme dans `grep "a\|b"` : certains programmes y lisaient une
  cellule de trop. Un retour à la ligne dans une cellule le reste ; jusqu'ici, il devenait des espaces. À l'import d'un
  tel fichier, un `<` du texte ne reçoit plus de barre oblique inverse devant lui, et du code qui contient un accent
  grave reste tel quel. Dans le Markdown qu'envoie un programme, `<br>` dans une cellule compte aussi comme un retour à
  la ligne.
- Avec un navigateur très ancien, ou un Android System WebView très ancien dans l'application Android, la page d'un
  serveur restait vide sans un mot, et avec les plus anciens, même la liste des serveurs de l'application n'apparaissait
  pas. Une phrase dans votre langue dit maintenant ce qui est trop ancien et ce qu'il faut mettre à jour. Le WebView le
  plus ancien qui fonctionne est la version 111 (docs/DESKTOP.md).
- Quand le navigateur refuse d'activer les notifications, par exemple dans une fenêtre privée, la page **Notifications**
  dit dans votre langue quelle peut en être la cause et que faire. Jusqu'ici, elle montrait le texte du navigateur
  lui-même, en anglais.
- Quand l'appareil passait du clair au sombre, ou l'inverse, pendant que l'application Android était ouverte, les bandes
  derrière la barre d'état et les boutons de navigation gardaient l'ancienne couleur jusqu'au démarrage suivant. Elles
  changent maintenant en même temps, avec les signes et les boutons qui s'y trouvent.
- Quand deux choix d'une colonne sont fusionnés par l'API ou par MCP, les routines suivent, comme les vues et les
  formulaires : celles qui y cherchent chaque type ou tiennent compte de ce que ses choix disent d'une entrée, et celles
  qui se lancent quand elle prend le choix fusionné ou ont une condition sur lui. Jusqu'ici, elles le perdaient, tout
  comme les entrées qui attendaient votre accord.
- Une routine qui nomme un choix supprimé parmi ses types ou ses marques, ou une vue supprimée dont elle note les
  entrées, est reprise dans un fichier de modèle, sans eux. Jusqu'ici, elle en était absente sans un mot. Une routine
  dont il ne reste aucun type n'y figure toujours pas (docs/EDITOR.md). Enregistrer une routine en retire aussi les
  choix supprimés, tant qu'il en reste un.
- Quand une application d'avant la version 6.3.1 enregistre la routine de quelqu'un d'autre, l'interrupteur **Utiliser
  ce que j'ai écrit sur moi** est ensuite désactivé. Jusqu'ici, la routine tenait compte de ce que son nouveau
  propriétaire avait écrit sur lui-même, sans qu'il l'ait choisi (docs/ROUTINES.md).
- Le rapport d'un import compte pour chaque fichier séparément ce qui a été laissé de côté, même quand deux archives
  contiennent un fichier de même chemin. Un fichier HTML de plus de 5 Mo coupé au milieu d'un commentaire n'apporte
  plus ce qui est écrit dans ce commentaire.
- Une cellule d'un fichier CSV qui nomme deux fois le même choix pour une colonne à sélection multiple, comme « Rouge,
  rouge », ne le reçoit qu'une fois.

### Security

- L'application Android n'interroge un serveur sans HTTPS pour les notifications que dans le réseau où vous l'avez
  ouvert en dernier. Jusqu'ici, elle l'interrogeait dans tous les réseaux où se trouvait le téléphone, et envoyait aussi
  votre connexion : dans un café, un autre appareil qui y avait l'adresse de votre serveur pouvait la recevoir. Les
  rappels que le téléphone a déjà arrivent toujours à l'heure. Des réseaux organisés de la même façon ne peuvent pas
  être distingués : seul HTTPS protège vraiment (docs/DESKTOP.md).
- Une personne ayant un compte pouvait épuiser la mémoire d'un petit serveur, et ainsi l'arrêter, avec un seul fichier
  de modèle : un fichier de quelques mégaoctets fait de très nombreux blocs minuscules. Un fichier de modèle contient
  maintenant au plus 120 000 blocs et morceaux de texte, toutes ses pages comprises, et moins quand ils sont longs ou
  que beaucoup d'entre eux ont plusieurs styles ou réglages ; un serveur qui a plus de 512 Mo en accepte davantage, en
  proportion. Un fichier plus grand est refusé, avec ce nombre et ce qu'il faut faire. Un modèle exporté d'une page
  aussi longue qu'un import peut la créer est toujours accepté, et les longs modèles arrivent plus vite
  (docs/EDITOR.md).
- Deux autres fichiers pouvaient occuper un serveur pendant des minutes, durant lesquelles il ne répondait à
  personne : un CSV importé dans une base de données avec de très nombreux noms différents pour une colonne à sélection
  simple ou multiple, et un fichier Markdown ou HTML avec un chemin très long et de très nombreux liens. Les deux prennent
  maintenant une ou deux secondes.

### Notes de Nootion pour sa 6.3.1 (2026-12-25), telles qu'elles ont été écrites

#### Fixed

- Ouvrir une page ne supprime plus jamais les blocs que l'appli ne connaît pas. Une fenêtre ouverte avant l'installation
  (ou la mise à jour) d'un plugin supprimait ses blocs de la page, pour tout le monde, dès qu'elle l'affichait ; elle
  recharge maintenant les plugins et les affiche. Les blocs d'un plugin désinstallé sont gardés en attente au lieu
  d'être supprimés, et les blocs d'une version plus récente de Nootion laissent la page en lecture seule jusqu'à son
  rechargement. De même dans les blocs synchronisés.
- Glisser un bloc mis en évidence, un bloc de citation ou un bloc dépliable par la poignée de sa première ligne déplace
  le bloc entier. Cette ligne sortait seule du bloc, en texte simple : le bloc mis en évidence disparaissait alors, et le
  titre d'un bloc dépliable laissait derrière lui un bloc dépliable sans titre.
- Sortir le seul bloc d'une colonne supprime la colonne qu'il laisse vide ; s'il ne reste qu'une colonne, ses blocs
  prennent la place des colonnes, comme Retour arrière dans une colonne vide le faisait déjà.
- La recherche du menu **Transformer en** trouve aussi chaque type de bloc par son nom anglais et d'autres mots, comme
  le menu « / » (« callout » trouve le bloc mis en évidence), et ignore les accents.
- Téléphones : les cartes de la vue tableau peuvent être sélectionnées (#143). Un appui long coche une carte, puis un
  toucher coche ou décoche les autres au lieu de les ouvrir, et la barre de sélection (modifier, tout sélectionner,
  supprimer) s'affiche au-dessus.

## [6.3.1] - 2026-12-26

Whispmind 6.3.1 aide les routines à trouver davantage de ce que vous aimez, vous garde connecté et apporte les
notifications à l'application Android. Une routine qui cherche quelque chose sur le web, par exemple des événements près
de chez vous, peut maintenant en trouver plusieurs de chaque type, écarter les doublons, relever les prix et les dates
de fin, et noter chaque trouvaille selon vos goûts. **À propos de moi** dit une fois à l'assistant ce que vous aimez.
Dans les boutons et les routines, les valeurs apparaissent par leur nom au lieu d'accolades. Vous voyez où vous êtes
connecté, et pouvez déconnecter un téléphone perdu. Et Whispmind a un nouveau logo.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Les migrations 0087 à 0089 s'exécutent au
premier démarrage. Elles font de la place pour le texte sur vous, les notes données par les routines, les anciens noms
des colonnes, et l'appareil et les notifications de chaque connexion. Elles retirent aussi les appareils des comptes
désactivés de la liste de ceux qui reçoivent des notifications. Vos pages et vos bases de données restent telles
quelles, et personne n'a à se reconnecter. Après la mise à jour, rechargez tous les onglets ouverts, et mettez aussi à
jour l'application de bureau et l'application Android : les notifications de l'application Android demandent à la fois
le serveur et l'application de cette version.

Pour revenir à la 6.3.0, restaurez cette sauvegarde. Sans elle, la 6.3.0 démarre aussi, et vos pages restent. Mais une
routine ne s'exécute alors qu'à son premier horaire, ne cherche plus par type et ne note rien, et qui l'enregistre là
perd ces réglages. Les boutons dans les pages ne retrouvent plus une colonne par un ancien nom. Les connexions ne sont
plus prolongées, et un appareil déconnecté continue de recevoir des notifications.

### Added

- Une routine qui ajoute des lignes trouvées sur le web peut en chercher plusieurs de chaque type : sous **Chercher
  chaque type de**, choisissez une colonne à choix, par exemple Musique, Cuisine et Théâtre. Chaque choix a ses propres
  recherches et jusqu'au nombre de lignes que vous indiquez, 30 en tout au plus. L'historique et le message disent
  combien il y en a eu de chaque type (docs/ROUTINES.md).
- Les doublons restent dehors : la même chose sous un nom un peu différent, sur une autre page ou un autre jour n'est
  ajoutée qu'une fois, ce qui est déjà là est laissé de côté, et la note de l'exécution le nomme. L'IA sait ce qui est
  déjà là. Une date reçoit sa fin quand la page en donne une, et un prix va dans une colonne de montant, dans sa devise,
  seulement s'il figure dans ce qui a été lu. **Ajouter des colonnes utiles** crée les colonnes pour tout cela en un
  clic (docs/ROUTINES.md).
- Une routine peut noter ses entrées de 0 à 100 selon ce que vous aimez, avec une courte raison, et note à nouveau
  celles déjà là à chaque exécution : une vue triée par la note montre les meilleures d'abord. Un nombre que vous
  saisissez reste, et ce qui est passé tombe à 0 (docs/ROUTINES.md).
- **À propos de moi**, sous **Mon compte › IA** : écrivez une fois ce que vous aimez, ce que vous mangez, pour qui vous
  organisez et ce qu'il ne faut jamais proposer. L'assistant en tient compte dans chaque discussion, et une routine
  quand vous le lui permettez. Dans l'application, vous seul pouvez lire ce texte, et aucune recherche web n'en est
  tirée. La section s'appelait « Activité de l'IA » (docs/AI_ASSISTANT.md).
- L'application Android affiche des notifications. Ouvrez **Notifications** dans l'application et choisissez **Recevoir
  les notifications sur cet appareil**, sur chaque serveur dont vous les voulez. Les rappels arrivent à l'heure, même
  avec l'application fermée et sans connexion. Les mentions, les réponses et les messages des routines et des boutons
  arrivent en un quart d'heure environ. L'application interroge votre propre serveur, en `http://` aussi : aucun service
  de push de Google ou d'un autre n'intervient. Il faut l'application et le serveur de cette version (docs/DESKTOP.md).
- Une routine peut s'exécuter à plusieurs horaires : *Ajouter un autre horaire*, sous **Quand**, lui en donne jusqu'à
  10. Un autre horaire vaut les mêmes jours que le premier ou a ses propres jours. Une routine peut ainsi s'exécuter
  tous les jours à 08:00, 12:00 et 15:00, ou tous les jours à 08:00 et le samedi aussi à 12:00. Si plusieurs exécutions
  sont manquées pendant que le serveur est arrêté, seule la dernière est rattrapée. Un horaire passé depuis plus de dix
  minutes au moment où vous le choisissez, ou réactivez la routine, ne s'exécute plus aussitôt, mais la prochaine fois
  qu'il arrive. Le jour du passage à l'heure d'été, une routine quotidienne s'exécute maintenant à son heure, et non
  jusqu'à une heure plus tard (docs/ROUTINES.md).
- **Mon compte** a une nouvelle section, **Où vous êtes connecté**. Elle montre vos appareils, par exemple « Chrome sur
  Android » ou « Application Whispmind sur Android », depuis quand vous y êtes connecté, et quand chacun a ouvert
  l'application pour la dernière fois. **Se déconnecter** met fin à l'un d'eux, et **Déconnecter partout ailleurs** à
  tous sauf celui que vous utilisez : aussitôt, et sans nouveau mot de passe. Vous pouvez ainsi déconnecter un téléphone
  perdu. Les pages qu'il a gardées pour un usage sans connexion y restent, et l'application Android continue d'afficher
  les rappels qu'elle a déjà, pendant 14 jours au plus, jusqu'à ce qu'elle joigne le serveur (docs/DEPLOYMENT.md).
- Un calcul avec une date n'a plus à être écrit comme une formule : **Calcul…**, dans la liste des valeurs, le compose à
  partir de listes, un jour plus ou moins tant de jours, de semaines ou de mois, et montre ce qu'il donne. Toute autre
  formule peut aussi y être écrite, avec les colonnes et les fonctions à choisir (docs/BUTTONS.md).

### Changed

- Vous restez connecté tant que vous utilisez l'application. Une connexion prenait fin 30 jours après son début, même si
  vous utilisiez l'application tous les jours. Désormais, quand vous ouvrez l'application ou y revenez et qu'il reste
  moins de trois semaines, elle dure de nouveau 30 jours à partir de ce moment, jusqu'à un an au plus après votre
  connexion. Une connexion par authentification unique (SSO) prend toujours fin quand votre organisation l'a décidé.
  Pour mettre fin aux connexions de vos autres appareils, voyez **Où vous êtes connecté** ci-dessus
  (docs/DEPLOYMENT.md).
- Dans les textes des boutons et des routines, une valeur comme une colonne, la date du jour ou une réponse du
  formulaire apparaît désormais par son nom au lieu d'`{{accolades}}`. **Insérer une valeur**, ou `@`, ouvre une seule
  liste avec une recherche et des exemples, aussi pour les boutons ; un appui sur une valeur montre ce qu'elle est, et
  un signe d'avertissement que rien n'y serait écrit. Ce qui est enregistré reste le même, et **Afficher en texte**
  ramène les accolades (docs/BUTTONS.md).
- Un bouton dit quand l'une de ses étapes s'est exécutée mais a laissé quelque chose de côté : une valeur qui n'existe
  plus, ou des personnes qui n'ont pas été prévenues. Une routine note dans son historique la valeur qui manque.
- **Un nouveau logo** : un oiseau et un visage de profil sur un fond allant du turquoise au bleu, à la place du « w »
  dessiné. Vous le voyez sur la page de connexion, dans l'onglet du navigateur, sur les applications pour téléphone et
  ordinateur, sur le site web et dans l'aperçu de ses liens ; là où il est petit, sous une forme plus épaisse. Sur
  Android, il prend la couleur de votre thème si vous avez activé les icônes à thème. Une instance qui a son propre logo
  le garde. Une application déjà sur votre écran d'accueil peut mettre un moment à montrer la nouvelle icône.

### Fixed

- Une routine qui ajoute des lignes trouvées sur le web ajoute maintenant toutes les entrées qu'une page énumère. Avant,
  elle n'ajoutait que la première et prenait les autres pour des doublons, car elles avaient le même lien.
- Un bouton dans la page d'une ligne, ou venu d'un modèle de ligne, laissait vide sans un mot la place d'une colonne dès
  que celle-ci changeait de nom. Il retrouve maintenant la colonne par ses anciens noms, à partir de cette mise à jour ;
  une colonne renommée auparavant est à choisir de nouveau, tout comme dans une application de bureau qui ne l'a pas vue
  changer de nom (docs/BUTTONS.md).
- Renommer un champ du formulaire d'un bouton ne vide plus les étapes qui utilisent sa réponse.
- Enregistrer un bouton avec une étape inachevée, par exemple une qui prévient des personnes alors qu'aucune n'est
  choisie, laissait tout le bouton vide. L'éditeur dit maintenant quelle étape est à compléter ou à retirer, et reste
  ouvert.
- **Notifications** ne prend plus l'application Android pour un navigateur et ne renvoie plus ses utilisateurs à l'écran
  d'accueil d'un iPhone. Chaque appareil qui ne peut pas afficher de notifications dit maintenant pourquoi, et que
  faire : dans l'application, dans un navigateur sur téléphone ou ordinateur, sur iPhone ou iPad, et dans l'application
  pour ordinateur.
- Une colonne avec un guillemet ou une barre oblique inverse dans son nom peut être choisie dans l'éditeur de formules.

### Security

- Un appareil déconnecté ne reçoit plus de notifications. Un téléphone perdu, ou un ordinateur que vous n'utilisez plus,
  continuait d'afficher des titres de pages et des textes de rappels après que vous aviez choisi un nouveau mot de
  passe, que vous l'aviez réinitialisé, ou que votre compte avait été désactivé. Les notifications prennent désormais
  fin avec la connexion de l'appareil. Les appareils qui les ont activées avant cette mise à jour sont rattachés à leur
  connexion dès qu'ils ouvrent de nouveau l'application. D'ici là, **Déconnecter partout ailleurs** et un nouveau mot de
  passe mettent aussi fin aux leurs. Une connexion qui arrive simplement à son terme garde ses notifications, sauf dans
  l'application Android, qui s'en sert pour interroger le serveur. Les invités n'en reçoivent pas tant qu'un
  administrateur a désactivé les invités.

## [6.3.0] - 2026-12-25

Whispmind 6.3.0 apporte ce qui est utile ici de la version 6.3.0 de Nootion, réécrit, avec des changements qui lui sont
propres. Une colonne de tableau peut être décrite, renvoyée à la ligne, copiée, et insérée où vous le voulez. Les blocs
en retrait sous un autre sont conservés et affichés. L'icône d'un bloc mis en évidence peut être changée, **Tâches**
peut ne montrer que les tâches planifiées, et la barre en haut d'une page reste visible.

Les notes de Nootion pour sa 6.3.0 suivent sous un titre à part, telles que Nootion les a écrites. Tout ce qu'elles
décrivent n'est pas ici. Il manque à Whispmind 6.3.0 : la création et le repli de blocs sous un autre ; la modification
des lignes sélectionnées d'un coup, et la sélection de cartes ; les colonnes figées ; les automatisations d'une page,
qui s'exécutent quand une page y est ajoutée, et les webhooks signés ; les icônes au trait pour les blocs mis en
évidence ; la carte qui montre où mène un lien, et les liens de la couleur du texte ; les réglages des barres de
défilement, d'une barre d'outils avec les seules icônes et du bouton des colonnes masquées. Certaines choses sont
différentes : **Tâches** montre toutes les cases tant que vous n'activez pas **Planifiées** ; les options se déplacent
comme avant, seules leurs poignées sont toujours visibles ; une application plus ancienne est tenue à l'écart de
certaines pages, pas de toutes ; après un rechargement, une page s'ouvre en haut ; et fermer une ligne ouverte à côté de
la page laisse encore une étape dans l'historique du navigateur. Les corrections de sécurité de ces notes, et celle des
pages avec beaucoup de blocs de code, sont arrivées dès la 6.2.4. Ici, le formulaire public d'un bouton continue avec la
version que son auteur a publiée, au lieu de s'arrêter. Les numéros tels que (#139) sont ceux du suivi des tickets de
Nootion.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. La migration 0085 s'exécute au premier
démarrage. Elle note les pages dont le texte pour la recherche doit être réécrit, ce que le serveur fait ensuite en
arrière-plan. Vos pages restent telles quelles. Après la mise à jour, rechargez tous les onglets ouverts et mettez
l'application de bureau à jour : les versions jusqu'à la 6.2.5 n'ouvrent plus une page contenant un bloc en retrait, et
ne savent pas dire pourquoi (voir « Modifications »). Pour revenir à une version antérieure, restaurez cette sauvegarde.
Sans elle, la 6.2.5 démarre aussi, sauf si le dossier venait de Nootion 6.3.0 avec de tels blocs, mais son éditeur
supprime les blocs en retrait d'une page que quelqu'un ouvre, les visiteurs d'une base de données publiée peuvent lire
les descriptions de ses colonnes, et lors d'une nouvelle mise à jour, plus tard, le texte pour la recherche des pages
écrites entre-temps n'est pas réécrit.

### Added

- Les blocs en retrait sous un autre, comme dans un plan, sont maintenant conservés et affichés avec leur retrait : sur
  la page, dans son historique et sur les pages publiques. Ils viennent avec les pages importées d'autres outils, qui
  perdaient ce retrait jusqu'ici, et avec un dossier de données de Nootion 6.3.0, sur lequel le serveur démarre
  désormais. Vous ne pouvez pas encore créer de tels blocs ici (docs/EDITOR.md).
- **Partager** indique maintenant combien de blocs synchronisés les visiteurs d'un lien public ne voient pas, et
  pourquoi.
- Une colonne d'une base de données peut dire à quoi elle sert : cliquez sur son en-tête et ajoutez une description.
  Elle s'affiche quand la souris s'arrête sur le nom, au clavier ou en touchant le nom, figure à côté du nom sur la page
  d'une ligne, et est transmise à l'assistant IA. Les pages publiques ne la montrent pas. Une application de version
  6.2.5 ou antérieure sur un ordinateur ne peut pas changer les réglages d'une telle colonne : mettez-la à jour aussi
  (docs/DATABASES.md).
- Le menu d'une colonne de tableau propose davantage : **Renvoyer le texte long à la ligne** montre les valeurs longues
  sur plusieurs lignes, vue par vue ; **Insérer une colonne à gauche** et **à droite** placent une nouvelle colonne où
  vous le voulez ; **Dupliquer la colonne** en copie une avec ses valeurs, ou sans elles (docs/DATABASES.md).
- L'icône d'un bloc mis en évidence peut être changée : cliquez dessus ou touchez-la, et choisissez un autre emoji, une
  image à vous, ou aucune icône. *Icône du bloc mis en évidence* fait de même dans le menu du bloc et dans le menu « / »
  (docs/EDITOR.md).
- **Tâches** a un interrupteur, **Planifiées**, qui ne laisse que les tâches avec une date, une répétition ou une
  mention de vous, sans les autres cases de vos pages. Il est désactivé tant que vous ne l'activez pas, et dit combien
  de tâches il laisse de côté (docs/EDITOR.md).

### Changed

- Un onglet du navigateur ou une application de bureau plus ancienne que le serveur ne reçoit plus une page contenant
  une sorte de bloc qu'elle ne connaît pas, car son éditeur supprimerait ce bloc pour tout le monde. Pour l'instant, il
  ne s'agit que des blocs en retrait. La page vous demande alors de recharger, et *Synchronisation* vous demande de
  mettre l'application à jour ; ce que vous avez écrit entre-temps est conservé. Les versions jusqu'à la 6.2.5 ne savent
  pas encore le dire. Un onglet indique qu'il se reconnecte ou qu'il est hors ligne : rechargez-le. L'application de
  bureau indique « Le serveur a refusé : reconnectez-vous en le liant à nouveau » : mettez-la à jour, lier de nouveau
  n'y change rien. Dans un onglet, tout ce qui n'a pas de tels blocs continue de fonctionner. Dans l'application de
  bureau, un espace contenant une telle page n'est plus synchronisé tant que l'application n'est pas à jour ; les autres
  espaces continuent de l'être, et rien n'est perdu (docs/DESKTOP.md). Dans un bloc synchronisé, un onglet d'avant la
  mise à jour ne dit rien du tout : rechargez ensuite tous les onglets ouverts.
- Après la mise à jour, le serveur réécrit le texte par lequel la recherche trouve les pages, pour toutes les pages avec
  des listes, des citations, des tableaux ou des blocs mis en évidence. Il le fait en arrière-plan, pendant que vous
  continuez à travailler ; avec des milliers de pages sur un petit ordinateur, cela peut prendre un moment. D'ici là, la
  recherche ne trouve pas certains mots de ces pages, comme avant. La migration 0085 note les pages.
- Les colonnes de cases à cocher dont personne n'a changé la largeur ne prennent plus que la place de leur case. Leur
  en-tête montre l'icône seule, et le nom quand la souris s'y arrête ; tirez le bord de l'en-tête pour revoir le nom.
  Les colonnes avec un calcul ou un badge gardent leur largeur.
- La barre avec le chemin et les boutons d'une page reste désormais visible quand vous faites défiler, sur un grand
  écran aussi, comme sur un téléphone.
- Avec une souris, les barres de défilement sont fines et aux couleurs du thème. Celle de la page elle-même est aussi
  large qu'avant.
- Les poignées qui déplacent les options d'une colonne de sélection sont toujours visibles dans le menu d'une cellule,
  pas seulement sous la souris, et sur les écrans tactiles aussi.
- Sur les écrans tactiles, les entrées du menu d'une colonne, les options d'une cellule, les emojis du choix d'icône et
  les interrupteurs de **Tâches** sont assez grands pour un doigt.
- Dans un lien vers une page, seul le titre est souligné, pas l'icône qui le précède.
- Mises à jour : @floating-ui/dom 1.8.1, qui place les menus de l'éditeur.

### Fixed

- La recherche trouve maintenant les mots des listes imbriquées, ainsi que ceux des citations, des cellules de tableau
  et des blocs mis en évidence de plus d'une ligne. Jusqu'ici, le dernier mot d'une ligne et le premier de la suivante
  étaient enregistrés comme un seul. L'assistant IA lit lui aussi ces lignes séparément.
- Une page ne perd plus les blocs que l'application ne connaît pas. Lorsqu'un plugin était désinstallé, ou installé
  pendant qu'une page était ouverte, ses blocs étaient supprimés pour tout le monde dès que quelqu'un ouvrait ou
  modifiait la page. Un cadre occupe maintenant leur place, et le bloc reste. Une page publique ou une ancienne version
  d'une page contenant un tel bloc était vide ; elle montre maintenant le reste. Un tel bloc peut être déplacé dans sa
  page, mais pas encore collé dans une autre : un message le dit, et rien n'est collé.
- Renommer, recolorer, déplacer ou supprimer une option d'une propriété de sélection, de sélection multiple ou de statut
  n'enlève plus les options que quelqu'un d'autre vient d'ajouter, et ne vide plus les cellules qui les utilisent. Cela
  vaut aussi pour les autres réglages de la propriété, et pour les onglets ouverts avant la mise à jour.
- Plus de 1 000 lignes sélectionnées d'un tableau peuvent maintenant être supprimées d'un coup. Jusqu'ici, rien ne se
  passait, sans un mot. Quand la suppression de lignes échoue, un message le dit maintenant, avec le nombre de celles
  qui sont déjà dans la corbeille.
- Sur un téléphone, un saut depuis la table des matières ne s'arrête plus sous la barre en haut de la page, sur les
  pages publiques aussi, et le curseur ne passe plus dessous.
- **Visités récemment** ne montre plus de pages que vous n'avez pas ouvertes : chaque lien vers une page comptait comme
  une visite dès qu'il était affiché.
- Un lien vers une page à laquelle vous n'avez pas accès le dit dans votre langue. C'était en français dans toutes les
  langues. Sans connexion, les liens vers des pages gardent leur titre au lieu de dire que vous n'avez pas accès.
- Sur un téléphone étroit sans connexion, *Hors ligne* ne recouvre plus le bouton du menu, et l'avis d'une page compacte
  ne recouvre plus son titre.
- D'un fichier CSV de plus de 5 Mo, un import n'apportait que les premières lignes, sans un mot, et la dernière d'entre
  elles pouvait être coupée au milieu. Le rapport le dit maintenant, et cette ligne est laissée de côté
  (docs/DEPLOYMENT.md). Une liste ou un tableau où un fichier HTML de plus de 5 Mo est coupé ne se défait plus en
  paragraphes.

### Security

- Le texte d'un bloc synchronisé créé dans une page publiée, puis retiré de celle-ci, pouvait encore être lu par toute
  personne ayant le lien et connaissant l'identifiant du bloc. Ce n'est plus possible.
- La réponse à partir de laquelle une page publique est affichée ne dit plus qui a modifié chaque bloc en dernier, ni
  quand. La page ne le montrait pas, mais toute personne ayant le lien pouvait lire ces noms dans la réponse.
- Toute personne ayant un compte pouvait épuiser la mémoire d'un petit serveur et l'arrêter, ou l'occuper pendant une
  minute, avec un seul import de quelques mégaoctets, par **Importer des fichiers** ou dans une base de données : un
  fichier Markdown, HTML, Word, texte ou CSV fait d'un très grand nombre de blocs ou de cellules minuscules, de noms de
  colonnes ou de liens vers des fichiers absents. Une page prend maintenant au plus 100 000 blocs et morceaux de texte
  d'un fichier, et le rapport dit quelles pages ont été coupées ; les autres fichiers de l'import arrivent toujours
  (docs/DEPLOYMENT.md).
- La recherche d'un mini-site trouvait et montrait les titres de pages privées vers lesquelles une page du site renvoie.
  La page elle-même ne les montrait pas. Elle ne porte plus que sur ce que voient les visiteurs.

### Notes de Nootion pour sa 6.3.0 (2026-12-24), telles qu'elles ont été écrites

#### Added

- Des blocs sous un bloc de texte (#139) : Tab place n'importe quel bloc sous le bloc de texte au-dessus, Maj+Tab l'en
  ressort, pour écrire ses notes en plan. Le parent ressemble à du texte ordinaire et emmène ses enfants quand on le
  déplace, le copie ou le supprime ; transformer un enfant en un autre bloc (code, titre, liste) le garde sous son
  parent. La flèche à gauche d'un parent (ou Ctrl+Entrée dedans) replie ses enfants ; comme pour les blocs dépliables,
  ce choix est retenu sur chaque appareil et ne change pas la page pour les autres. Les pages importées depuis d'autres
  outils gardent leurs blocs indentés.
- Modifier plusieurs lignes à la fois (#133) : les lignes cochées dans une vue ont une action **Modifier**, pour leur
  donner à toutes la même valeur dans une colonne. Les cases à cocher, sélections et statuts sont remplacés, les
  sélections multiples peuvent ajouter, retirer ou remplacer des options, et toutes peuvent être vidées. Les
  automatisations se lancent pour chaque ligne.
- Sélectionner aussi les cartes des vues Kanban, galerie, liste, calendrier et chronologie (#134) : une case au survol,
  un appui long sur écran tactile, ou Maj+clic, avec la même barre de sélection que les tableaux (modifier, tout
  sélectionner, supprimer, Échap pour annuler).
- Automatisations sur une page (#132) : une page qui n'est pas une base, comme la boîte de réception, a ses
  automatisations (⋯ › Automatisations) avec le déclencheur « Une page est ajoutée sous celle-ci » : créée là, capturée
  dans la boîte de réception (capture rapide, partage vers l'appli, API, assistant) ou déplacée là. Sur la boîte de
  réception, elle envoie chaque note capturée vers un autre service dès son arrivée (n8n, Zapier, Home Assistant…).
  `{{page.content}}` donne le contenu de la page en Markdown, et un webhook sans corps l'envoie aussi.
- Webhooks signés : une case **Signer la requête** dans l'étape webhook ajoute les en-têtes [Standard
  Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`). Les
  administrateurs créent, remplacent ou retirent le secret de signature dans Administration › Sécurité ; il est chiffré
  sur le serveur et n'apparaît jamais dans un bouton. Une étape qui demande une signature échoue quand le serveur n'a
  pas de secret, au lieu d'envoyer une requête non signée.
- Colonnes des tableaux, depuis leur menu : **Figer jusqu'à cette colonne** garde les premières colonnes visibles quand
  le tableau défile vers la droite, **Insérer à gauche / à droite** ajoute une colonne à côté, et **Dupliquer la
  propriété** la copie avec ses réglages et ses valeurs (la copie d'une relation à double sens est une relation simple).
  **Renvoyer à la ligne** affiche tout le contenu d'une colonne sur plusieurs lignes. Figer et renvoyer à la ligne se
  règlent par vue.
- Description des propriétés : le ⓘ à côté du nom d'une propriété dit à quoi elle sert ; la description s'affiche au
  survol de l'en-tête de la colonne et de la propriété sur la page d'une ligne.
- Les encadrés prennent n'importe quelle icône : un clic sur l'icône ouvre le sélecteur des icônes de page, avec les
  emojis, les images importées sur le serveur, un nouvel onglet **Icônes** de près de 300 icônes au trait, sobres, à la
  couleur du texte de l'encadré, ou pas d'icône du tout.
- Des barres de défilement fines, arrondies et aux couleurs du thème, qui s'affichent quand la souris est sur ce qui
  défile. Mon compte › Apparence › Barres de défilement propose « Au survol » (par défaut), « Toujours visibles » ou «
  Masquées ». Téléphones et tablettes gardent les leurs.
- En laissant la souris sur un lien, on voit où il mène : l'adresse d'un lien web, ou la page (icône, titre et pages
  au-dessus) d'un lien vers une page, avec un bouton pour copier l'adresse et, sur une page modifiable, un pour modifier
  le lien.

#### Changed

- L'en-tête de la page reste en haut au défilement (#135), sur ordinateur aussi : le fil d'Ariane et les boutons de la
  page ne partent plus avec le contenu.
- Les colonnes case à cocher ne sont pas plus larges que leur case (#136), avec seulement l'icône dans leur en-tête (le
  nom s'affiche au survol) et des cases centrées. Les colonnes dont la largeur était déjà réglée la gardent.
- Les liens prennent la couleur du texte qui les entoure, avec un soulignement doux, au lieu du bleu vif ; les liens
  vers des pages ne soulignent que leur titre.
- La page Tâches et son widget de l'accueil ne listent que les tâches prévues : celles qui ont une date, une répétition
  ou une mention de vous (ou d'un de vos groupes). Une ligne dit combien de cases sont laissées de côté, et l'option
  **Toutes les cases**, retenue sur l'appareil, les affiche toutes à nouveau. `GET /api/tasks?planned=1` fait de même
  pour les scripts.
- Réordonner les options d'une sélection ou d'un statut : les poignées sont toujours visibles, et l'option soulevée suit
  le pointeur pendant que les autres s'écartent, comme les colonnes des tableaux. Une option de statut peut se poser en
  tête ou en fin de n'importe quelle catégorie, même vide.
- La barre d'outils des vues de base peut n'afficher que les icônes (décocher « Afficher le nom des outils » dans le
  menu ⋯ de la vue), et le bouton « N masquées » de l'en-tête d'un tableau peut être retiré, puis remis depuis le menu
  Propriétés de la vue.
- Une appli restée ouverte pendant la mise à jour du serveur (un onglet du navigateur, l'appli de bureau ou Android) ne
  peut plus modifier les pages : elle demande à être rechargée. Son ancien éditeur aurait supprimé les sortes de blocs
  qu'il ne connaît pas encore. L'appli de bureau et le serveur avec lequel elle se synchronise doivent maintenant être à
  jour tous les deux : le plus ancien est refusé, avec un message qui dit lequel.

#### Fixed

- Ouvrir une page avec des centaines de blocs de code ne fige plus l'éditeur (#137) : chaque langage n'est chargé qu'une
  fois pour toute la page, et un langage qui ne peut pas être téléchargé (hors ligne) n'est plus redemandé sans fin.
- La recherche plein texte trouve les mots des listes imbriquées, citations, cellules de tableau et encadrés (#138) :
  leur texte était collé à celui des blocs qu'ils contiennent (« Start » + « 0001 » donnait « Start0001 »). Les pages
  existantes sont réindexées en arrière-plan après la mise à jour.
- Appli Android : un serveur du réseau local (un NAS à 192.168.1.20:3000, par exemple) ne répondait plus sous Android
  17, alors que le navigateur du téléphone y arrivait. Android 17 demande désormais aux applis la permission Appareils à
  proximité (réseau local) : l'appli la demande au premier lancement.
- Précédent et Suivant (#131), un rechargement de l'appli ou un changement d'onglet dans la barre d'onglets retrouvent
  une page là où on l'avait laissée. Elle revenait en haut, ou défilée comme la page que l'on quittait. Un lien ouvre
  toujours la page en haut.
- Le titre d'une page ne perd plus de lettres quand la connexion est lente : la réponse à un enregistrement précédent
  remettait l'ancien titre par-dessus ce qui venait d'être tapé. Le titre d'une ligne modifié juste avant de fermer son
  panneau latéral est lui aussi enregistré.
- Fermer une ligne ouverte à côté de la page ne laisse plus d'étape dans l'historique : un seul retour arrière quitte la
  page, au lieu de deux.
- La barre latérale retient les pages dépliées après un rechargement, et se déplie jusqu'à la page ouverte depuis un
  lien ou la recherche.
- Précédent et Suivant ferment la fenêtre ouverte par-dessus la page (recherche, visionneuse d'images ou de PDF,
  confirmation…), qui restait sur la page suivante. Une capture rapide déjà commencée reste ouverte.
- En revenant sur une page, la recherche tapée dans ses vues de base est retrouvée. Une nouvelle visite repart sans
  recherche.

#### Security

- Les formulaires publics de boutons n'exécutent plus que les étapes validées. Un formulaire agit avec les droits de la
  personne qui a créé son lien ; ce lien garde désormais une empreinte des étapes et des questions validées. Si
  quelqu'un d'autre les change, le formulaire est suspendu (« Ce formulaire n'existe pas ou n'est plus ouvert ») jusqu'à
  ce qu'une personne revalide les étapes depuis les réglages du bouton ; il agit alors avec les droits de cette
  personne. Enregistrer son propre bouton valide ses étapes, donc rien ne change pour vous. Les réglages du lien
  indiquent avec les droits de qui les réponses s'exécutent. Seule cette personne peut retirer le mot de passe ou la
  date de fin sans revalider les étapes, et les invités ne peuvent plus créer, revalider ni supprimer le lien public
  d'un formulaire. Les liens existants valident les étapes de leur bouton au premier démarrage après la mise à jour.
- Les pages publiques et la galerie de modèles du serveur n'affichent un bloc synchronisé venant d'une autre page que si
  toutes les personnes qui peuvent modifier la page publiée peuvent le lire. Sinon, « Pas d'accès à ce contenu »
  s'affiche à sa place.
- Une invitation ne fonctionne plus si son auteur a perdu le droit de la créer (accès à la page retiré, compte
  désactivé, rôle d'administrateur retiré). Les invitations en attente d'un compte désactivé ou rétrogradé sont
  supprimées.
- Dupliquer une ligne, ou en créer une depuis un modèle de ligne, ne garde ses liens de relation à double sens que vers
  les bases que vous pouvez modifier.
- Un modèle récurrent ou une automatisation ne copie plus un modèle dans une page que certains éditeurs du modèle ne
  peuvent pas modifier : l'exécution s'arrête et les nomme, et une telle récurrence ne peut pas être enregistrée.
- En édition en direct, une mention est toujours attribuée à la personne qui l'a écrite, et on ne peut plus programmer
  un rappel pour quelqu'un d'autre.
- La mise à jour est recommandée.

## [6.2.5] - 2026-12-25

Whispmind 6.2.5 ferme des moyens de saturer la mémoire d'un petit serveur, dont l'un était ouvert à toute personne
pouvant joindre le serveur. Mettez à jour rapidement. Il n'y a rien à préparer : aucune migration ne s'exécute, et le
retour à la 6.2.4 fonctionne. Les programmes qui utilisent l'API ou le serveur MCP rencontrent de nouvelles limites, que
seules de très grandes requêtes atteignent (voir Security).

### Changed

- Mises à jour : la bibliothèque MCP (@modelcontextprotocol/sdk) 1.32.3 et tauri-action 1.0.1, qui sert à construire les
  applications de bureau.

### Security

- Toute personne pouvant joindre le serveur pouvait saturer la mémoire d'un petit serveur et l'arrêter par une seule
  requête très volumineuse à l'adresse de synchronisation de l'application de bureau, sans compte. La connexion et le
  rôle dans l'espace sont maintenant vérifiés avant de lire une telle requête.
- Une seule requête au serveur MCP (`/mcp`) pouvait avoir le même effet sur un petit serveur : avec un très grand nombre
  d'entrées, avec du Markdown fait d'un très grand nombre de blocs minuscules, ou avec une liste de nombreux appels. Il
  fallait pour cela un jeton valide (GHSA-46jr-4wx8-v453). Une requête contient maintenant au plus 30 000 entrées, son
  Markdown donne au plus 30 000 blocs et morceaux de texte, et une liste de messages contient au plus un appel d'outil.
  La réponse à une requête plus grande indique la limite (docs/MCP.md). La limite du Markdown vaut aussi pour l'API, et
  la conversion d'une propriété par l'API, qui demandait d'être connecté, est protégée aussi.

## [6.2.4] - 2026-12-25

Whispmind 6.2.4 apporte surtout des corrections de sécurité. Après la mise à jour, certains formulaires publics sont
fermés jusqu'à ce que quelqu'un les publie de nouveau, certaines répétitions et routines qui copient un modèle
s'arrêtent, et une page publique peut ne plus montrer un bloc synchronisé qui se trouve dans une autre page. Quand c'est
le cas, et ce qu'il faut faire alors, est décrit sous Changed. Les administrateurs devraient aussi partager de nouveau
les modèles de tout le serveur.

Au premier démarrage, la migration 0084 ajoute une colonne et ne change rien d'autre. Faites avant cela une sauvegarde
du dossier de données, comme pour chaque mise à jour. Pour revenir à la version 6.2.3, restaurez cette sauvegarde. Sans
elle, la version 6.2.3 démarre aussi, mais les formulaires publics des boutons exécutent alors de nouveau ce que le
bouton contient à ce moment-là, y compris ceux qui étaient fermés.

### Changed

- Après la mise à jour, certains formulaires publics sont fermés jusqu'à ce que quelqu'un les publie de nouveau : ceux
  des boutons dont la page peut être modifiée par des personnes qui ne peuvent pas modifier la base où le formulaire
  ajoute des lignes, et tous les formulaires créés par des invités, de boutons comme de bases. L'auteur du formulaire
  d'un bouton reçoit une notification. Ouvrez les réglages du bouton, ou le **Formulaire** de la base, vérifiez-le et
  publiez-le là ; son adresse reste la même (docs/BUTTONS.md). La migration 0084 ajoute une colonne et ne change rien
  d'autre.
- Après la mise à jour, une page publique, un mini-site ou un modèle partagé avec tout le serveur peut ne plus montrer
  un bloc synchronisé qui se trouve dans une autre page. C'est le cas quand une personne qui peut modifier la page
  publique ne peut pas lire cette autre page, ou quand le compte de la personne qui a créé le lien est désactivé. Les
  visiteurs voient alors « Pas d'accès à ce contenu ». Dans le premier cas, partagez la page où se trouve le bloc, en
  lecture, avec toutes les personnes qui peuvent modifier la page publique, et le bloc revient. Dans le second, une
  personne qui gère la page publique et peut lire l'autre change un réglage quelconque du lien, quitte à le remettre
  ensuite : le lien est alors à elle et garde son adresse. Mais il ne change pas de propriétaire si la page montre un
  bloc que le compte désactivé ne pouvait pas lire ; le guide dit que faire dans ce cas (docs/EDITOR.md).
- Les modèles partagés avec tout le serveur avant la mise à jour gardent la copie faite alors, y compris un bloc
  synchronisé qui serait maintenant laissé de côté. En tant qu'administrateur, ouvrez la page du modèle et cliquez sur
  **Mettre à jour la copie partagée**, ou retirez le modèle dans Administration › Modèles (docs/EDITOR.md).
- Une page ou une ligne créée à partir d'un modèle, et la copie d'une page ou d'une ligne, laisse désormais de côté un
  bloc synchronisé d'une autre page quand une personne qui peut modifier l'original ne peut ni lire ce bloc, ni modifier
  l'endroit où va la copie. « Pas d'accès à ce contenu » s'affiche à sa place. Les pages créées avant la mise à jour
  gardent ces blocs : relisez ce que vous publiez (docs/EDITOR.md).
- Les modèles répétés (**Répéter**) et les routines qui créent des pages à partir d'un modèle s'arrêtent désormais quand
  une personne peut modifier ce modèle, mais pas l'endroit où vont ses copies. Leur propriétaire reçoit une notification
  qui dit de qui il s'agit. Retirez à cette personne le droit de modifier le modèle, ou permettez-lui de modifier aussi
  cet endroit. Dans ce cas, une ligne ajoutée par une routine, un formulaire public, un script ou l'assistant IA l'est
  sans le modèle par défaut de la base (docs/ROUTINES.md). La raison de l'échec de la dernière exécution d'une
  répétition n'est plus montrée qu'à la personne qui l'a configurée.
- Les personnes mentionnées dans un modèle sont désormais prévenues dès que vous créez à partir de lui une ligne, ou une
  page avec des sous-pages, et en votre nom. Avant, pour une ligne et pour les sous-pages, elles ne l'étaient que quand
  quelqu'un en changeait le texte (docs/EDITOR.md).
- Le serveur ne démarre pas sur un dossier de données de Nootion 6.3.0 ou plus récent qui contient des blocs en retrait
  sous un autre bloc : Whispmind ne les connaît pas encore, et son éditeur les supprimerait. Il ne change rien au
  dossier, et dit dans son journal de quelles pages il s'agit et ce que vous pouvez faire (docs/DEPLOYMENT.md).

### Fixed

- Une page qui contient beaucoup de blocs de code ne fige plus l'onglet du navigateur : 200 blocs dans un même langage
  le bloquaient une vingtaine de secondes. Quand les couleurs d'un langage ne pouvaient pas être chargées, par exemple
  sans réseau, l'onglet pouvait rester bloqué pour de bon. Ces blocs restent maintenant sans couleurs et les reçoivent
  dès que le serveur est de nouveau joignable.
- La synchronisation de l'application de bureau ne s'arrête plus pour tout un espace à cause d'une seule vue. Un espace
  contenant une vue filtrée sur une ligne qui se trouvait dans la corbeille, ou supprimée définitivement, ne pouvait pas
  être lié, et dès qu'une telle vue était modifiée, plus rien de l'espace n'était synchronisé. La vue est maintenant
  transmise et indique que son filtre n'est pas disponible, jusqu'à ce que vous restauriez la ligne ou changiez le
  filtre. Seule une vue filtrée sur une ligne d'un autre espace reste là où elle a été créée ; sur un ordinateur, son
  filtre est perdu dès que quelqu'un modifie cette vue sur le serveur (docs/DESKTOP.md).
- Quand vous annulez l'ajout d'une page ou d'une ligne par l'assistant, elle reste désormais aussi si quelqu'un d'autre
  a coché une de ses tâches sous **Tâches**, ou a lié la ligne depuis l'autre côté d'une relation dans les deux sens.
  Avant, elle allait dans la corbeille avec ce que cette personne avait fait.
- Le formulaire public d'une base indique désormais tout de suite aux visiteurs qu'il n'accepte plus de réponses quand
  la personne qui l'a publié ne peut plus modifier la base. Avant, ils ne l'apprenaient qu'après l'avoir rempli.

### Security

- Une invitation ne vaut désormais que tant que la personne qui l'a envoyée peut encore inviter : un administrateur pour
  un compte, quelqu'un qui gère la page pour un invité. Dans les versions précédentes, une invitation en attente restait
  valable jusqu'à 7 jours après que cette personne avait perdu ce droit. Désactiver un compte, y compris par l'annuaire
  de l'entreprise (SCIM), supprime ses invitations en attente ; retirer le rôle d'administrateur supprime celles qui
  concernent des comptes. Les listes ne montrent que les invitations valables.
- Le formulaire public d'un bouton exécute désormais les questions et les étapes que son auteur a publiées, et non plus
  ce que le bouton contient à ce moment-là. Dans les versions précédentes, d'autres personnes pouvant modifier la page
  pouvaient changer ce que le formulaire faisait avec les droits de son auteur. Un changement fait par quelqu'un d'autre
  n'atteint plus les visiteurs qu'une fois publié : les réglages du bouton indiquent qu'il a changé et proposent
  **Publier cette version avec mes droits**. Un formulaire s'arrête aussi quand son auteur ne peut plus modifier la
  page, et seul son auteur change son mot de passe et sa date de fin.
- Les invités ne peuvent plus publier le formulaire d'un bouton ou d'une base. Il acceptait, avec leurs droits, les
  réponses de toute personne ayant le lien. Les versions précédentes sont concernées.
- Dans l'adresse d'un webhook, une réponse à un formulaire public, une cellule remplie par un formulaire public, toute
  cellule d'une base remplie par un calendrier ou un autre plugin et une valeur de l'IA forment désormais chacune une
  seule partie de l'adresse. Dans les versions précédentes, elles pouvaient mener à une autre adresse du même serveur, y
  compris par une invitation envoyée à un calendrier synchronisé. « a/b » arrive maintenant sous la forme « a%2Fb », une
  réponse avec une espace ne fait plus échouer l'étape, et une adresse entière ne peut plus venir d'une telle valeur.
  Cela vaut aussi quand une étape de la même exécution a d'abord enregistré la valeur dans une cellule. Quand une
  personne sans compte a déclenché le webhook, une redirection vers un autre serveur n'est pas suivie (docs/BUTTONS.md).
- Une personne qui pouvait modifier une page publiée pouvait, dans certains cas, y publier un bloc synchronisé d'une
  page à laquelle elle n'avait pas accès, et ainsi le lire. Il en allait de même pour les modèles partagés avec tout le
  serveur, et pour les pages et les lignes que quelqu'un d'autre créait à partir d'un modèle ou copiait. Ces blocs sont
  maintenant laissés de côté, comme décrit sous Changed. Les versions précédentes sont concernées.
- Une mention dans une page est désormais annoncée au nom de la personne qui l'a écrite, et un rappel sur une date
  n'existe que pour la personne qui l'a mis. Dans les versions précédentes, une personne qui pouvait modifier une page
  pouvait faire passer une mention pour celle de quelqu'un d'autre, et mettre des rappels aux autres. Une conséquence :
  quand vous restaurez une ancienne version d'une page, ou qu'un modèle redevient une page, seuls vos propres rappels
  reviennent.
- Une personne qui pouvait modifier un modèle, mais pas la page ou la base où une répétition, une routine ou un
  formulaire public le copiait, pouvait y écrire en passant par le modèle. Ces copies ne sont plus faites, comme décrit
  sous Changed. Les versions précédentes sont concernées.
- Copier une ligne, ou en commencer une à partir d'un modèle, ne change plus les lignes liées d'une base que vous ne
  pouvez pas modifier. La relation dans les deux sens reste vide dans la copie.
- Une propriété réglée sur **Toujours masquer** reste maintenant masquée quand elle change de type. Avant, ses valeurs
  pouvaient alors être lues sur les pages publiques des lignes.
- La synchronisation de l'application de bureau ne peut plus désigner quelqu'un d'autre comme la personne qui a ajouté
  un fichier ou résolu un fil de commentaires.

## [6.2.3] - 2026-12-25

Whispmind 6.2.3 contient des changements qui lui sont propres. L'assistant IA répond vite et fait ce que vous lui
demandez, et ce qu'il a modifié peut être annulé. Dans l'application Android, vous pouvez lui parler avec la
reconnaissance vocale et les voix de l'appareil, même sur un serveur sans certificat. Des bibliothèques sont mises à
jour, dont une pour corriger une faille qui permettait d'empêcher le serveur de répondre pendant quelques secondes.

Au premier démarrage, la migration 0083 ajoute deux colonnes et six tables, et ne change rien d'autre. Faites avant cela
une sauvegarde du dossier de données, comme pour chaque mise à jour. Pour revenir à la version 6.2.2, restaurez cette
sauvegarde. Sans elle, la version 6.2.2 démarre aussi et ne touche pas à ce qui a été ajouté, mais elle prend les
réponses rapides qui ont modifié quelque chose pour des exécutions : le travail par étapes peut alors être refusé
pendant un jour au plus.

### Added

- Le chat de l'assistant répond vite et fait ce que vous demandez. **Rapide** est le premier choix au-dessus du champ,
  et celui qui s'applique tant que vous n'en choisissez pas un autre : « Ajoute du lait et du pain à la liste de
  courses » ou « Déplace le dentiste à vendredi 15 h » se règle en un court échange. Sous la réponse, une carte dit ce
  qui a été modifié, avec un lien vers l'endroit, l'ancienne et la nouvelle valeur d'une cellule, et **Annuler**, puis
  **Rétablir**. Au début, chaque modification attend **Appliquer**. Avec « Appliquer tout de suite les modifications de
  l'assistant », dans les réglages du chat et dans Mon compte › Activité de l'IA, la plupart se font sans cela ; celles
  qui attendent quand même disent pourquoi. Mon compte › Activité de l'IA liste les modifications des 30 derniers jours,
  aussi celles du travail par étapes, et permet d'annuler chacune. Dans le chat vocal, dites « annuler »
  (docs/AI_ASSISTANT.md).
- Ce que l'assistant a modifié pour vous peut être annulé pendant 30 jours, puis rétabli une fois, y compris les
  modifications proposées par le travail par étapes : les nouvelles pages et lignes vont à la corbeille, les cellules
  reprennent leur valeur d'avant, le texte ajouté est retiré de la page, et ce qui était allé à la corbeille en revient.
  Ce que quelqu'un d'autre a modifié depuis reste tel quel, et l'assistant le nomme. Il en va de même d'une nouvelle
  page ou ligne que d'autres ont modifiée, commentée ou complétée, sauf si vous choisissez **Mettre quand même à la
  corbeille**. La migration 0083 ajoute une colonne aux modifications proposées, une aux comptes et six petites tables,
  et ne change rien d'autre.
- Même quand les modifications sont faites aussitôt, certaines attendent un clic : plus de 20 lignes ou de 5
  modifications dans une réponse, la corbeille, les modèles, les endroits qu'un invité ou un lien public atteint, les
  modifications qui préviendraient quelqu'un d'autre, lanceraient une routine qui fait plus que remplir la même ligne ou
  arriveraient dans un agenda synchronisé, et toute modification d'une réponse pour laquelle l'assistant a lu quelque
  chose que d'autres ont pu écrire. Une modification n'est faite aussitôt que là où personne d'autre que vous ne peut la
  lire, ou dans un espace auquel vous faites confiance. Vous pouvez faire confiance à un espace, avec une case pour
  chacun à côté du réglage : ce qui s'y trouve ne fait alors plus attendre aucune modification, et quiconque y écrit
  peut en provoquer une, que vous pouvez annuler. Ce qui vient de l'extérieur fait toujours attendre : le texte d'un
  invité, les réponses à un formulaire public, un agenda, un fichier importé, le web. Les modifications demandent que
  les exécutions d'IA soient autorisées dans Administration › IA ; sinon, une réponse rapide ne fait que répondre.
- L'assistant peut proposer de mettre une ligne ou une page à la corbeille. Il ne le fait jamais sans votre clic.
- Chaque réponse du chat de l'assistant peut être lue à voix haute, même ancienne : le bouton avec le haut-parleur à
  côté de **Copier** lance et arrête la lecture. C'est la voix du chat vocal, sans microphone et sans HTTPS, partout où
  le service vocal ou votre appareil a une voix pour votre langue.
- Parlez avec l'assistant dans l'application Android, gratuitement et même sans HTTPS. Le chat vocal, la commande vocale
  et les réponses lues à voix haute utilisent la reconnaissance vocale et les voix de l'appareil lui-même, y compris sur
  un serveur ouvert en `http://` ou avec votre propre certificat. Il faut pour cela l'application de cette version. Le
  chat vocal et la commande vocale ont aussi besoin de l'option **Utiliser la reconnaissance vocale du navigateur ou de
  l'appareil** dans les réglages de l'assistant IA : elle s'appelait **Utiliser la reconnaissance vocale du
  navigateur**, et là où elle est activée, elle vaut désormais aussi pour l'application Android. Si l'appareil a sa
  propre reconnaissance pour votre langue (à partir d'Android 13), ce que vous dites ne le quitte pas. Sinon, le service
  de reconnaissance de l'appareil, souvent celui de Google, peut le traiter sur ses propres serveurs, et vous en êtes
  informé une fois avant la première utilisation. Un service vocal configuré est utilisé comme avant (docs/DESKTOP.md).

### Changed

- Pour une réponse rapide, le modèle reçoit plus que la page ouverte : jusqu'à 60 lignes proches dans le temps, encore à
  faire ou qui correspondent à vos mots, et les noms et colonnes de 8 bases de données au plus, le tout seulement dans
  la mesure où vous pouvez les lire. **Réponse directe** envoie la même chose qu'avant (docs/AI_ASSISTANT.md).
- **Dicter**, dans le chat de l'assistant, s'appelle maintenant **Commande vocale** et s'utilise plus simplement :
  appuyez sur le microphone pour parler et appuyez encore pour arrêter, ou maintenez-le enfoncé pendant que vous parlez.
  Une ligne au-dessus du champ dit « Parlez maintenant » et montre, avec un service vocal ou dans l'application Android,
  le niveau de votre voix. Ensuite, le texte est dans le champ, le curseur à la fin, et **Envoyer** ressort, pour que
  vous puissiez d'abord le relire. Rien n'est envoyé tout seul. Sur un écran tactile, le bouton est plus grand.
- L'image du serveur et le serveur local de l'application de bureau tournent sur Node 26.15.1 (au lieu de 26.15.0).
  L'image passe ainsi à Alpine 3.25 et à Tesseract 5.5.5, le programme qui lit le texte des images et des scans.
- Bibliothèques mises à jour, dont celles de l'édition en direct, des clés d'accès, des e-mails et de l'import de HTML,
  et Tauri 2.13.1 dans l'application de bureau. Une page web importée dont le HTML est fautif peut donner un résultat un
  peu différent, plus proche de ce que montre un navigateur, et les couleurs des blocs de code peuvent légèrement
  changer.

### Fixed

- Quand la connexion est coupée pendant que le chat de l'assistant répond, le chat le dit et demande au serveur ce
  qu'est devenue votre question : il affiche ensuite la réponse avec ses modifications, ou dit que rien n'a été modifié.
  Il affichait un message technique du navigateur, ou votre question sans réponse. **Réessayer** ne fait pas deux fois
  la même chose.
- Sur une tablette, et sur tout autre écran tactile, chaque bouton du chat de l'assistant est assez grand pour un doigt.
  Sur un téléphone, le haut du chat laisse de la place au titre de la conversation.
- Un administrateur ne voit plus la clé du service d'IA ou du service vocal dans un message d'erreur quand le service la
  répète : des points la remplacent.
- Sur un téléphone, la marque d'une autre personne sur une page compacte, ou un avertissement sur la connexion, ne
  couvre plus la fin du titre de la page.
- Après l'ouverture d'un lien public, d'un formulaire ou de la page où l'on autorise des applications, puis une courte
  absence du serveur, le chat vocal ne dit plus que le navigateur refuse le microphone jusqu'au rechargement de la page.
- Un navigateur qui ne peut pas enregistrer n'affiche plus les boutons pour parler avec un service vocal. Il disait que
  la page devait être ouverte en HTTPS, ce qui n'était pas la raison.
- Avec l'application de bureau, un texte seulement supprimé d'une page d'un espace synchronisé disparaît maintenant
  aussi de l'autre côté. Il y restait jusqu'à ce que quelque chose soit ajouté à la page. À la première synchronisation
  après la mise à jour de l'application et du serveur, les pages qui diffèrent pour cette raison redeviennent
  identiques : ce qui a été supprimé d'un côté ou de l'autre disparaît des deux et, là où c'était encore affiché,
  l'historique de la page le garde (docs/DESKTOP.md).

### Security

- Une personne qui pouvait joindre le serveur, même sans compte, pouvait l'empêcher de répondre pendant quelques
  secondes avec des messages fabriqués exprès, envoyés à l'édition en direct. La bibliothèque qui les reçoit est mise à
  jour vers une version qui corrige ce défaut (ws 8.23.4). L'attaque fonctionne par une connexion directe au serveur,
  par exemple depuis le même réseau. Les versions précédentes sont concernées : faites bientôt la mise à jour.

## [6.2.2] - 2026-12-24

Whispmind 6.2.2 contient des changements qui lui sont propres : des pages qui montrent plus de choses à l'écran, et la
conversation parlée avec l'assistant IA. Au premier démarrage, la migration 0082 ajoute une colonne aux pages et n'y
change rien d'autre. Faites avant cela une sauvegarde du dossier de données, comme pour chaque mise à jour.

### Added

- Pages compactes : « Compacte », dans le menu d'une page (⋯) et dans la palette de commandes, met l'icône et le titre
  sur une seule ligne et réduit à peu près de moitié l'espace entre les blocs, les titres et les colonnes. Les chiffres
  clés, les lignes d'une base, les événements à venir, les graphiques et les tâches y prennent moins de hauteur. Le
  réglage est enregistré avec la page, vaut pour toutes les personnes qui l'ouvrent et est désactivé sur les pages que
  vous avez déjà. Sur une telle page, l'icône ou la couverture s'ajoute depuis le menu de la page, « Événements à
  venir » montre les cinq premiers puis le reste d'un appui, et sur une tablette tenue en hauteur trois ou quatre
  colonnes se placent deux par deux.
- Vous pouvez parler avec l'assistant IA. **Chat vocal**, dans son chat, écoute, envoie ce que vous avez dit dès que
  vous faites une pause et lit la réponse à voix haute ; **Dicter** écrit ce que vous dites dans le champ de la
  question. Tout ce qui est dit est un message ordinaire, et rien de ce qui est dit n'applique une modification. Les
  deux apparaissent dès qu'un administrateur indique l'adresse d'un service vocal (tout service doté de l'API audio
  d'OpenAI, y compris le vôtre) ou autorise la reconnaissance vocale du navigateur, dans Administration › Plugins ›
  Assistant IA. HTTPS est nécessaire. Whispmind ne conserve aucun enregistrement (docs/AI_ASSISTANT.md). Les
  deux marchent aussi dans les applications de cette version pour Android, macOS et Windows ; celle de Linux n'a pas
  accès au microphone : utilisez-y le navigateur.

### Changed

- Le modèle « Centre de planification » tient sans défilement sur l'écran d'une tablette tenue en largeur. Il utilise la
  pleine largeur et il est compact : quatre chiffres sur une rangée, puis côte à côte les tâches bientôt dues, les
  événements à venir et les paiements ouverts, ensuite les nouvelles idées à côté des paiements par catégorie, et les
  liens sur une ligne. Le texte de bienvenue se trouve maintenant sur la page « Premiers pas ». Un centre que vous avez
  déjà reste tel quel.
- Application Android : quand un serveur dont le certificat vient d'une autorité que l'application ne connaît pas ne
  s'ouvre pas, l'écran de chargement nomme maintenant d'abord le certificat et dit quoi faire : installer le certificat
  de cette autorité comme « certificat CA » dans les réglages d'Android, revenir et choisir de nouveau le serveur. Un
  serveur enregistré avec une version précédente en profite dès que vous l'enregistrez à nouveau (docs/DESKTOP.md).

### Fixed

- Le nom d'un chiffre clé (bloc « Valeur ») n'est plus coupé par son bouton de réglages. Il se termine par « … » avant
  le bouton et, sur un écran tactile, il peut prendre une deuxième ligne.
- Dans une colonne étroite, l'en-tête d'« Événements à venir » reste sur une ligne et ne pousse plus sa liste plus bas
  que ses voisines : « 14 prochains jours » est raccourci d'abord, et le nom seulement ensuite.
- Dans une liste de lignes d'une base, les valeurs sont à côté du nom partout où il y a la place. Jusqu'ici, dans une
  colonne étroite, elles passaient dessous même quand elles étaient courtes.

## [6.2.1] - 2026-12-24

Whispmind 6.2.1 contient des changements qui lui sont propres et ce qui est utile ici dans deux changements faits par
Nootion après sa 6.2.0. Il n'y a rien à préparer : aucune migration ne s'exécute, et le retour à la 6.2.0 fonctionne.
Une habitude change : un nombre tapé avec un séparateur de milliers est maintenant lu comme l'application écrit les
nombres dans votre langue (voir « Modifications »).

### Added

- La barre latérale se déplie jusqu'à la page que vous ouvrez, même quand vous y arrivez par la recherche, un lien ou le
  bouton Retour du navigateur. Les pages que vous y dépliez vous-même restent dépliées sur l'appareil, même après un
  rechargement, jusqu'à ce que vous vous déconnectiez.

### Changed

- Quand un même enregistrement d'une page apporte beaucoup de nouvelles mentions de vous, vous recevez au plus 30
  notifications sur vos appareils et au plus 30 e-mails. La page Notifications montre ces mentions comme avant.
- Les nombres que vous tapez dans une cellule, un filtre ou un formulaire sont lus comme l'application les écrit dans
  votre langue : en français, « 1,234 » et « 1.234 » restent 1,234, et « 1.234,5 » n'est plus refusé ; en allemand, en
  espagnol et en italien, « 1.234 » vaut désormais 1234, de même que « 1,234 » en anglais. Tant qu'un signe seul est lu
  comme séparateur de milliers, le champ montre comment il comprend le texte : « = 1234 ». Un formulaire public suit la
  langue de la personne qui le remplit. Les importations et l'API lisent les nombres comme avant (docs/DATABASES.md).

### Fixed

- Quand un élément placé devant le serveur, comme la page de connexion d'un proxy, répond à sa place avec une page à
  lui, ce qui est tapé dans un tableau n'est plus perdu sans un mot. L'application indique maintenant qu'elle est hors
  ligne et garde la modification jusqu'à ce que le serveur réponde. La copie gardée pour l'utilisation hors ligne reste
  elle aussi telle qu'elle était.
- Les titres et les cellules modifiés hors ligne ne sont plus perdus s'ils sont modifiés une nouvelle fois pendant leur
  envoi, ni si la session a pris fin entre-temps, y compris celle d'un proxy placé devant le serveur. Dans ce cas, ils
  attendent dans le navigateur que la même personne se reconnecte.
- Une page rechargée pendant que le serveur est injoignable, par exemple lors d'un redémarrage, n'aboutit plus à la page
  de connexion. L'application indique que le serveur est injoignable et ouvre la page d'elle-même dès qu'il est de
  retour.
- La déconnexion et la suppression d'un compte vont maintenant jusqu'au bout quand seule la réponse du serveur s'est
  perdue en route : l'application demande si la session est terminée, puis retire ce qu'elle gardait sur l'appareil.
  Avant, elle disait qu'il fallait une connexion, et les textes des pages restaient sur l'appareil. La déconnexion
  attend aussi, trois secondes au plus, les modifications en cours d'enregistrement.
- Un onglet qui affiche une base de données ou la page « Tâches » passe maintenant lui aussi à la page de connexion
  quand la personne se déconnecte dans un autre onglet. Avant, il restait ouvert avec « Base de données introuvable ou
  non partagée » ou les anciennes tâches. Et quand un proxy a répondu par une erreur pendant un redémarrage du serveur,
  la barre latérale suit de nouveau les modifications des autres sans qu'il faille recharger la page.
- Une page ouverte se reconnecte en une dizaine de secondes quand le serveur est de retour, et aussitôt quand le
  navigateur retrouve le réseau. Avant, elle pouvait encore afficher « Hors ligne » pendant une demi-minute.
- Avec une image, un PDF, l'historique de la page, la recherche, la galerie de modèles ou une capture rapide vide à
  l'écran, le bouton Retour du navigateur ne ferme que cela, et la page reste. Avant, Retour quittait la page : un PDF
  et l'historique de la page partaient avec elle, et les autres restaient ouverts sur la page précédente.
- Quand vous revenez à une base de données avec Retour ou Suivant dans le navigateur, les mots cherchés dans sa vue sont
  de nouveau là, avec les lignes trouvées. Avant, la recherche avait disparu, et la page se trouvait quelque part dans
  la liste entière. Après un rechargement, le champ reste vide.
- Quand les onglets des pages ouvertes sont affichés, un onglet choisi de nouveau montre sa page là où vous l'avez
  laissée, jusqu'au rechargement de l'application. Avant, elle s'ouvrait toujours en haut.
- Le menu « / » trouve désormais les blocs base de données, vue liée, bloc synchronisé, table des matières et lignes
  d'une base aussi par les noms que l'application leur donne dans votre langue, et plus seulement en anglais.
- Les lettres tapées dans le titre d'une page, y compris dans le panneau latéral d'une ligne, ou dans la description
  d'une base de données ne sont plus perdues quand le serveur répond lentement, ni quand vous fermez le panneau ou
  l'onglet juste après. Si le serveur refuse un tel texte, l'application dit pourquoi et montre de nouveau celui qui est
  enregistré ; avant, le champ continuait d'afficher un texte qui ne l'était pas. Un titre s'arrête désormais aux 500
  caractères que le serveur accepte, et le verrou posé par quelqu'un d'autre ne disparaît plus de l'écran pendant que
  vous tapez.
- Quand vous videz le titre d'une page et continuez à écrire dans le texte, le curseur y reste. Avant, il revenait dans
  le titre au milieu d'un mot, et la fin de la phrase devenait le titre.
- Le titre d'une base de données placée dans une page suit quand la base est renommée ailleurs. Avant, il montrait
  toujours l'ancien nom, et il suffisait d'y cliquer puis d'en sortir pour que la base reprenne ce nom. Quand un nouveau
  nom ne peut pas être enregistré, l'application le dit maintenant.
- Quand un fichier ne peut pas être envoyé parce que le serveur est injoignable, l'application le dit dans votre
  langue : pour les fichiers d'une page, les importations, les modèles, les icônes, les photos, le logo, les polices et
  les plugins. Avant, un message du navigateur en anglais s'affichait, ou « Erreur 0 », et après le refus d'un proxy,
  parfois un texte destiné aux programmeurs.
- Ce que vous êtes en train de taper dans une cellule est maintenant enregistré quand l'onglet est fermé ou rechargé,
  dans un tableau comme sur la page d'une ligne. Avant, c'était perdu dans la plupart des navigateurs. Échap permet
  toujours d'y renoncer.
- Quand vous modifiez une cellule plusieurs fois de suite, la dernière modification n'est plus perdue si l'onglet est
  fermé pendant que la précédente est encore en cours d'enregistrement. Et une modification qui attend encore quand
  votre session prend fin n'est plus envoyée une fois que quelqu'un d'autre s'est connecté.
- Ce que vous tapez dans le menu d'une vue, d'une colonne ou d'un filtre, comme un nouveau nom, est maintenant
  enregistré quand vous cliquez à côté du menu. Avant, c'était souvent perdu sans un mot. Échap permet toujours d'y
  renoncer. Et un nom que vous n'y avez pas touché ne remplace plus celui que quelqu'un d'autre a donné entre-temps. La
  touche Entrée qui termine un mot saisi avec une méthode de saisie (japonais, chinois, coréen) n'enregistre plus trop
  tôt le nouveau nom d'une vue ou d'une colonne.
- Dans un tableau groupé, le groupe suivant et « Afficher plus » sont maintenant là aussi quand les groupes précédents
  comptent exactement autant de lignes qu'il s'en affiche au début (100, sur un téléphone 50). Avant, le tableau
  semblait s'arrêter là.
- Quand Tab fait sortir du menu ouvert d'une cellule, passe la fin de la page et revient par le début jusqu'à une autre
  cellule, ce menu se ferme maintenant. Avant, il restait ouvert, et la cellule suivante en ouvrait un second.
- Quand quelqu'un supprime une ligne pendant que vous la modifiez, le message dit maintenant que la ligne a été
  supprimée ou que vous ne pouvez plus la modifier, et que votre saisie n'a pas été enregistrée. Avant, il disait
  seulement « Ressource introuvable. »
- L'export d'une page ou d'un espace, et le graphe, contiennent maintenant aussi ce qui a été tapé dans les dernières
  secondes. Jusqu'ici, ces mots, et les liens parmi eux, pouvaient manquer.

### Security

- Enregistrer, lire et exporter des pages au contenu très abondant ne prend plus au serveur qu'une fraction du temps.
  Dans les versions précédentes, une personne qui pouvait modifier une page pouvait ralentir le serveur pour tout le
  monde avec une telle page.

## [6.2.0] - 2026-12-24

Whispmind 6.2.0 contient les versions de Nootion jusqu'à la 6.2.0 ainsi que des changements qui lui sont propres,
présentés en premier ci-dessous. Les notes de Nootion pour sa 6.2.0 suivent sous un titre à part, telles que Nootion les
a écrites. Trois choses qu'elles décrivent sont différentes ici : on ne peut pas recopier une cellule en tirant sa
poignée ; une option de statut déplacée dans la liste garde sa catégorie ; et la touche Tab s'arrête à chaque cellule
modifiable, à chaque lien et à chaque bouton d'un tableau, et non une seule fois pour tout le tableau. Les numéros tels
que (#125) sont ceux du suivi des tickets de Nootion.

À savoir avant la mise à jour : faites une sauvegarde du dossier de données. Les migrations 0077 à 0081 s'exécutent au
premier démarrage. Les quatre premières n'ajoutent que des colonnes, des index et des tables ; la 0081 reconstruit la
table des automatisations, pour que l'une d'elles puisse appartenir à une personne plutôt qu'à une base de données. Les
données existantes restent telles quelles. Les automatisations s'appellent désormais routines, et quelques règles à leur
sujet ont changé : voir le début de « Modifications ». Un bouton ou une routine dont une étape prend une valeur dans une
autre base de données échoue désormais si tous ceux qui peuvent ouvrir l'endroit où elle écrit ne peuvent pas ouvrir
aussi cette base : partagez-la d'abord avec eux. Les exécutions d'IA (travail par étapes), l'IA dans les routines et les
recherches sur le web sont désactivées tant qu'un administrateur ne les active pas. Deux nouveautés de l'assistant IA
sont actives : les conversations sont maintenant conservées sur le serveur, et les questions sur Whispmind reçoivent
leur réponse d'une aide intégrée (« Conserver les conversations » et « Aide sur Whispmind » dans les réglages du
plugin). Les modèles Claude peuvent répondre plus lentement et coûter plus cher qu'avant si vous ne choisissez pas
d'effort (voir « Modifications »). L'authentification unique ne lit plus l'adresse d'une personne que dans la
revendication `email` : vérifiez avant la mise à jour que votre fournisseur l'envoie, sinon la première connexion d'une
personne par ce fournisseur est refusée, y compris pour les comptes créés par SCIM ou par invitation. Les rattachements
faits avant la mise à jour restent en place : parcourez donc le journal d'activité si chacun peut choisir son
identifiant chez votre fournisseur (voir « Sécurité »). Les applications connectées, et les ordinateurs dont
l'application de bureau est liée à un serveur, restés 90 jours sans activité doivent être connectés ou liés de nouveau.

### Added

- Routines, une page pour ce que Whispmind fait tout seul, dans la barre latérale et la palette de commandes. Elle liste
  les vôtres, avec la prochaine exécution de chacune et le résultat de la dernière ; ce qui demande votre attention
  vient en premier. Une routine n'a plus besoin d'une base de données : l'une des vôtres s'exécute à des moments fixes
  ou à la main, et personne d'autre ne la voit, pas même les administrateurs. « Nouvelle routine » propose des départs
  tout prêts, comme un rappel avant une date ou un message quand de la pluie est prévue (docs/ROUTINES.md).
- Une tâche décrite avec des mots pour l'IA, dès qu'un administrateur autorise l'IA dans les routines. Vous choisissez
  ce qu'elle peut lire : jusqu'à 5 pages, avec leurs sous-pages si vous le voulez, jusqu'à 3 bases de données ou une vue
  de chacune, le web, ou tout ce que vous pouvez lire. Le résultat va dans une base de données sous forme de nouvelles
  lignes, à la fin d'une page, sur une nouvelle page à chaque fois, ou seulement dans un message pour vous. L'historique
  dit combien de sources n'ont été lues qu'en partie ou n'ont pas pu l'être. Tant que l'IA dans les routines est
  désactivée, une routine qui a besoin de l'IA le dit, dans la liste et à son ouverture.
- « Me demander d'abord » : le résultat de l'IA d'une routine attend dans son historique que vous l'appliquiez ou
  l'écartiez, pendant 14 jours, et il est montré en entier avant d'être appliqué : tout le texte, ou chaque cellule de
  chaque nouvelle ligne. Les réglages d'une routine disent quand un résultat attend et y mènent, tout comme son état
  dans la liste, et enregistrer un changement qui écarterait un résultat en attente demande d'abord confirmation.
- « Essayer une fois » pour un message ou une tâche : un essai ne change rien de lui-même et ne prévient que vous, même
  quand la routine est désactivée. Pour une routine sur des lignes, il prend la ligne que vous indiquez, la dernière
  modifiée, ou celle dont la date vient ensuite.
- Les routines peuvent ne s'exécuter qu'à la main, ou chaque fois qu'une ligne change, dans n'importe quelle colonne ou
  dans 10 colonnes au plus que vous choisissez. Dans l'API, ce sont les déclencheurs `manual` et `row_changed`.
- `{{result}}` dans le message d'une routine dit ce que l'exécution a écrit et où, par exemple « 3 nouvelles lignes dans
  Idées ». Le message qui suit une tâche peut n'être envoyé que si quelque chose a été ajouté, et une routine sans base
  de données peut prévenir des personnes choisies par leur nom.
- L'historique d'une routine liste ses 20 dernières exécutions, avec ce que chacune a fait, en chiffres : lignes
  ajoutées, pages créées ou complétées, personnes prévenues et personnes laissées de côté. En appuyant sur la ligne
  d'une exécution qui a une étape d'IA, le propriétaire voit ce que l'IA a fait.
- Vous êtes prévenu une fois quand une routine a été ignorée trois fois de suite parce que les demandes à l'IA sont
  épuisées, que l'IA est désactivée, ou que le service d'IA ou les prévisions sont indisponibles. Quand une routine est
  mise en pause et que son propriétaire ne peut plus l'exécuter, les personnes qui ont l'accès complet à sa base de
  données sont prévenues, pour que quelqu'un la reprenne ou la supprime.
- Le propriétaire d'une routine de base de données choisit qui peut la modifier : lui seul, ou tous ceux qui peuvent
  modifier la base.
- API : `GET` et `POST /api/automations` pour les siennes, `GET /api/automations/:id`, `GET /api/automations/:id/holds`,
  ainsi que `POST /api/automations/:id/runs/:runId/apply` et `…/dismiss` pour les résultats en attente. Elles sont
  fermées aux jetons d'API. Les automatisations ont un champ `access` et, dans la liste, `usesAi` (une de leurs étapes
  fait appel à une IA), leurs exécutions un champ `outcome` (docs/API.md).
- « Centre de planification », un modèle tout prêt sous Travail et sous Personnel, dans les cinq langues : tâches,
  paiements, rendez-vous, et idées et événements, avec un tableau de bord et une page de prise en main. Ses routines
  rappellent les échéances, les paiements dus et les rendez-vous, préviennent les personnes à qui une tâche est confiée,
  inscrivent la date de paiement et ajoutent le paiement suivant quand il se répète. Le bilan de la semaine et deux
  routines qui interrogent l'IA arrivent désactivés (docs/EDITOR.md).
- Rappels sans date dans une page : ajoutez-en un sur n'importe quelle page que vous pouvez lire, ou sur une nouvelle
  note de votre boîte de réception, avec « Nouveau rappel » sur la page Notifications, « Me rappeler cette page… » dans
  les menus d'une page et la palette de commandes, ou une heure dans la capture rapide. « Plus tard » repousse n'importe
  quel rappel, jusqu'à un an. Chaque personne peut en avoir 500 non terminés. Les routes sont `POST`, `PATCH` et
  `DELETE /api/reminders` et `POST /api/reminders/:id/snooze`, fermées aux jetons d'API (docs/EDITOR.md, docs/API.md).
- Choisissez la page ou la base de données sur laquelle Whispmind s'ouvre : « Utiliser comme page de démarrage » dans
  les menus d'une page ou la palette de commandes, et « Retour à mon accueil personnel » pour revenir en arrière. Quand
  cette page est dans la corbeille ou n'est plus partagée avec vous, votre accueil personnel s'ouvre. Les invités n'ont
  pas de page de démarrage.
- Les boutons et les routines ont deux nouvelles étapes. « Prévenir des personnes » prévient les personnes d'une colonne
  Personne, des personnes choisies ou le propriétaire de la routine, s'ils peuvent voir la page : dans le fil des
  notifications, sur leurs appareils et par e-mail, ou, avec « Discrètement », dans le fil seulement. Une personne
  reçoit au plus 30 de ces notifications par heure, une étape prévient au plus 20 personnes, et seuls les membres
  connectés à l'application peuvent en créer une. « Ajouter à une page » ajoute du texte Markdown à la fin d'une page
  choisie ou de la page actuelle (docs/BUTTONS.md).
- Le fil des notifications contient ces messages, avec un titre et un lien vers leur page, à côté des mentions et des
  réponses. Un message plus récent sur le même sujet remplace le précédent, et « Me le rappeler plus tard » fait un
  rappel d'une entrée qui concerne une page. Les messages lus disparaissent après 90 jours, et 500 au plus sont gardés
  par personne. Mon compte propose un choix d'e-mail pour eux, activé par défaut, y compris pour les comptes existants.
- Les routines peuvent se déclencher avant une date : des minutes, des heures, des jours ou des semaines, jusqu'à un an,
  à une heure choisie pour les dates sans heure (09:00 par défaut). « Rappeler avant… » dans le menu d'une colonne de
  dates met en place un tel rappel dans un formulaire court.
- Les routines peuvent s'exécuter quand une ligne est retirée (mise à la corbeille, y compris par la synchronisation
  d'un calendrier). Leurs étapes lisent la ligne telle qu'elle était. La requête qui retire la ligne répond une fois
  qu'elles sont terminées, ou après 2 secondes.
- Les routines peuvent avoir jusqu'à cinq conditions « Seulement si », sur la ligne ou sur les prévisions météo d'un
  lieu (une fois la météo activée par un administrateur), et peuvent ne compter que les changements faits par des
  personnes, des formulaires, des services connectés, des agents (jetons d'API et MCP) ou des planifications.
- Les routines peuvent avoir leur propre fuseau horaire. Les étapes peuvent lire `{{row.<column id>}}` et, avec une
  condition météo, `{{weather.summary}}`, `{{weather.max}}` et d'autres. Les planifications et les modèles qui se
  répètent proposent un rythme trimestriel et annuel.
- « Lancer maintenant » pour les routines à des moments fixes ou seulement à la main, et « Relancer » pour une exécution
  qui a échoué ou a été ignorée (`POST /api/automations/:id/run`, 6 par minute, fermé aux jetons d'API ; la réponse
  contient l'automatisation et, dans `run`, l'exécution lancée, `{ "id" }` ou `null`). Les deux sont réservés à la
  personne au nom de qui la routine s'exécute.
- Les colonnes peuvent avoir une valeur par défaut pour les nouvelles lignes : une valeur pour les colonnes texte,
  nombre, devise, pourcentage, sélection, sélection multiple, statut, case à cocher, lien, e-mail et téléphone, la
  personne qui ajoute la ligne pour les colonnes Personne, aujourd'hui ou jusqu'à 365 jours plus tard pour les colonnes
  de dates. Elle remplit aussi les lignes ajoutées par les formulaires, les boutons, les routines, les modèles qui se
  répètent, l'API, le MCP et les plugins, mais pas par les imports CSV et Notion ni par la synchronisation de
  l'application de bureau. Une valeur donnée, ou celle du modèle de ligne, l'emporte. Une colonne qui doit être unique
  ne peut pas en avoir (400 `default_unique` ; docs/DATABASES.md).
- Les modèles, les fichiers de modèle et les copies de pages emportent les routines de leurs bases de données que la
  personne qui fait la copie peut modifier. Elles sont ajoutées en pause et appartiennent à cette personne ; seul un
  modèle tout prêt utilisé dans l'application garde actives celles qu'il active, sauf celles qui ont une étape d'IA. La
  galerie dit combien ont été ajoutées en pause et combien sont restées sur place. Celles qu'apporte un invité peuvent
  être reprises par un membre qui peut modifier la base. `POST /api/gallery/use` et `POST /api/gallery/import` acceptent
  une `timeZone` pour leurs planifications et indiquent combien d'automatisations ont été ajoutées (`added`), mises en
  pause (`paused`) et laissées (`left`) ; la première accepte aussi `automations: "paused"`.
- Le bloc Lignes d'une base peut afficher jusqu'à trois colonnes de plus après le titre de chaque ligne (`properties`
  dans les outils et l'API des widgets de tableau de bord).
- Dans un tableau, les flèches vont de cellule en cellule, avec Ctrl ou Cmd jusqu'au bord du tableau, et Début et Fin
  vont à la première et à la dernière cellule de la ligne. Entrée ou F2 modifie une cellule ; Entrée enregistre ensuite,
  et Échap rend l'ancienne valeur. Ce que vous tapez sur une cellule titre, texte, nombre, devise, pourcentage, lien,
  e-mail ou téléphone remplace sa valeur, et cela ne s'annule plus une fois enregistré ; sur une cellule de sélection,
  de sélection multiple ou de statut, la frappe cherche parmi ses options. Espace ou Entrée coche une case et appuie sur
  un bouton (docs/DATABASES.md).
- Un champ de recherche, derrière la loupe de la barre au-dessus d'une base de données, filtre les lignes de la vue à
  mesure que vous tapez, en plus de ses filtres et de ses tris et dans toutes les présentations. Il cherche dans le
  titre, dans les colonnes texte, lien, e-mail et téléphone et dans le nom des options choisies, même dans les colonnes
  que la vue masque ; chaque mot doit être trouvé, sans tenir compte des majuscules ni des accents. Dans une vue liée
  dont le nombre de lignes est limité, la recherche porte sur toutes les lignes. Elle n'est pas enregistrée avec la vue,
  et personne d'autre ne la voit. Sur téléphone, la loupe est à côté de « Filtrer » et de « Trier » ; les pages
  publiques n'ont pas de champ de recherche (docs/DATABASES.md).
- Les options d'une colonne de sélection, de sélection multiple ou de statut peuvent être mises en ordre : avec des
  flèches dans les réglages de la colonne, sur téléphone aussi, ou en les faisant glisser à la souris, là et dans le
  menu des options d'une cellule. L'ordre est le même pour tout le monde et se retrouve dans les menus des cellules,
  dans les groupes des kanbans et des tableaux, dans les filtres et dans les graphiques. Chaque cellule garde son
  option, et une option de statut reste dans sa catégorie (docs/DATABASES.md).
- Calendrier CalDAV 1.2.1 : un calendrier peut être suivi par son adresse (un lien .ics), en lecture seule et sans
  compte CalDAV. Il est lu toutes les 15 minutes dans une base de données : un nouvel événement devient une ligne, un
  événement modifié la met à jour, et un événement retiré ou annulé l'envoie à la corbeille. L'adresse est conservée
  chiffrée. Le réglage « Autoriser les serveurs du réseau local » décide désormais aussi si l'on peut saisir de telles
  adresses sur le réseau local ou en simple `http://` (docs/CALDAV.md).
- Assistant IA 1.12.2 : les conversations sont conservées sur le serveur, visibles de leur seul auteur, et peuvent être
  reprises sur n'importe quel appareil sous « Historique », où elles se renomment et se suppriment. Une conversation sur
  une page est masquée tant que son auteur ne peut pas lire la page, et supprimée avec elle. Les administrateurs peuvent
  désactiver cela (« Conserver les conversations ») ou faire supprimer les anciennes (« Supprimer les conversations
  après (jours) » ; docs/AI_ASSISTANT.md).
- Assistant IA : le chat s'ouvre sur tous les écrans, bases de données comprises, et peut être élargi ou remplir la
  fenêtre. Les réponses, y compris celles du menu de la sélection, s'affichent en texte mis en forme avec tableaux et
  code, et un lien vers un autre site demande avant de s'ouvrir. Une réponse continue de s'écrire quand le chat est
  fermé, et un point sur le bouton signale qu'une réponse est arrivée.
- Assistant IA : les questions sur le contenu des bases de données (« Quels paiements restent dus, et quel est leur
  total ? ») reçoivent leur réponse des lignes de trois bases au plus, lues avec vos droits à ce moment-là, avec des
  décomptes et des sommes que Whispmind calcule. Ces lignes sont envoyées au service d'IA avec la question.
- Assistant IA : les questions sur Whispmind lui-même reçoivent leur réponse d'une aide intégrée, dans les cinq langues
  de l'interface, citée sous le nom « Aide ».
- Assistant IA : un effort de réflexion pour le menu de la sélection, le chat et les exécutions d'IA, de « Par défaut du
  service » à Maximum en passant par Désactivé, Faible, Moyen et Élevé, transmis à chaque service dans ses propres
  termes. Dans une conversation, on peut choisir Rapide, Approfondi ou Maximum, jusqu'à l'effort le plus élevé que les
  administrateurs autorisent (Élevé par défaut). Pendant que le modèle réfléchit, le panneau et le chat affichent «
  Réflexion… » avec le temps écoulé.
- Assistant IA : « Demandes par jour pour tout le serveur » limite toutes les personnes et tous les usages ensemble (0,
  la valeur par défaut, pour aucune limite).
- Exécutions d'IA, une fois activées par un administrateur dans la nouvelle page Administration › IA : avec « Travailler
  par étapes », le chat planifie une question plus longue, lit les pages, les bases de données et l'aide dont il a
  besoin, écrit une réponse avec des sources numérotées, puis la relit et la corrige. Une carte montre avant le départ
  les étapes, le nombre maximal d'appels au modèle et ce qui peut être lu. L'exécution travaille sur le serveur,
  l'application peut donc être fermée, et elle survit à un redémarrage. Limites par défaut : 10 exécutions par jour et
  par personne, 12 appels au modèle et 20 minutes de travail par exécution, une exécution à la fois sur le serveur. Ce
  qu'une exécution a lu est gardé 7 jours (docs/AI_ASSISTANT.md).
- Une exécution peut suggérer des changements : une nouvelle page, du texte ajouté à une page, jusqu'à 20 nouvelles
  lignes, des cellules modifiées, ou un modèle tout prêt. Rien n'est écrit avant que la personne qui a demandé ne
  l'applique, avec les droits qu'elle a alors, et un changement qui remplacerait ou viderait une valeur doit d'abord
  être regardé.
- Les exécutions peuvent chercher sur le web, une fois que les administrateurs l'autorisent : avec votre propre serveur
  SearXNG, ou Brave Search ou DeepSeek Search avec votre clé, dans les réglages du plugin. Le serveur lit lui-même les
  pages publiques trouvées, dans la limite de listes de domaines autorisés et refusés, et jamais une page du réseau
  local. Les exécutions des invités ne cherchent jamais sur le web.
- Les étapes d'une routine peuvent commencer par « Demander à l'IA », une fois les exécutions d'IA et l'IA dans les
  routines toutes deux activées. Elle suit les instructions de son propriétaire, lit ce qu'il autorise, et donne aux
  étapes suivantes un texte ou des valeurs nommées, ou ajoute jusqu'à 10 lignes à une base de données. Les membres la
  mettent en place dans l'application, jamais les invités ni les jetons d'API (docs/BUTTONS.md).
- Une routine dont l'étape d'IA lit des pages ou des bases de données choisies, une vue ou tout ce que vous pouvez lire
  est toujours vérifiée, sauf si son résultat ne va qu'à son propriétaire : l'IA relit le brouillon et le corrige. Cela
  demande deux à quatre appels au modèle. Quand la relecture trouve dans ce qui a été lu un texte adressé à une IA, ou
  ne peut pas se faire, le résultat attend l'accord du propriétaire. Une routine qui ne lit que sa propre ligne ou le
  web n'est pas vérifiée : activez « Me demander d'abord » pour voir son résultat avant que quoi que ce soit ne soit
  écrit.
- Ce que l'IA a écrit n'est envoyé qu'au propriétaire de la routine. Une étape qui l'envoie à d'autres ne peut pas être
  enregistrée : écrivez vous-même le texte des autres, ou utilisez `{{result}}`. Il ne peut pas non plus servir de titre
  à une nouvelle page.
- Un avis de routine dont le titre ou le texte reprend la réponse de l'IA (`{{ai.…}}`) parvient au propriétaire de la
  routine aussi quand c'est sa propre modification qui l'a déclenchée.
- Quand d'autres peuvent voir son résultat, une étape d'IA qui travaille sur sa propre ligne ou sur une vue d'une base
  de données ne reçoit pas les titres et les valeurs d'autres bases de données, ni les blocs synchronisés créés sur
  d'autres pages. Ces valeurs ne décident pas non plus des lignes d'une vue qu'elle reçoit, ni de leur ordre : une vue
  filtrée sur l'une d'elles ne donne aucune ligne, et un tri sur l'une d'elles n'a aucun effet.
- Mon compte › Activité de l'IA liste vos propres exécutions d'IA, pour les arrêter ou les supprimer. Administration ›
  IA contient les réglages et les limites, et liste les exécutions de tout le monde sans leur texte. Leurs routes sont
  sous `/api/ai` et `/api/admin/ai`, fermées aux jetons d'API.
- Le journal d'activité a deux nouveaux filtres : « Routines » (créée, modifiée, activée ou désactivée, supprimée, mise
  en pause après des erreurs) et « Exécutions d'IA » (lancée, terminée, arrêtée par un administrateur, une suggestion
  appliquée). Ce qui a été demandé ou répondu n'est jamais consigné.
- Application Android : « Changer de serveur » ramène à la liste des serveurs, depuis la barre latérale, sous la carte
  de la page de connexion et depuis la palette de commandes. S'il y a des changements non enregistrés, dans une routine
  par exemple, une confirmation est demandée avant (docs/DESKTOP.md).
- Application Android : un serveur dont le certificat HTTPS vient de votre propre autorité de certification peut être
  ajouté, et l'application fait confiance aux autorités ajoutées sur l'appareil. Quand son propre contrôle ne
  connaît pas l'autorité, elle vous avertit et n'enregistre le serveur qu'au deuxième appui ; la vue web d'Android
  vérifie le certificat à chaque ouverture du serveur. docs/DESKTOP.md dit ce qu'implique la confiance accordée à ces
  autorités.
- MCP : `create_database_automation` et `update_database_automation` acceptent les déclencheurs pour les lignes
  retirées, pour les lignes qui changent et pour un départ à la main, le délai avant une date, les auteurs des
  changements à compter, `conditions` et `timeZone` ; `create_database_property` et `update_database_property` acceptent
  une valeur par défaut ; `use_template` dit combien d'automatisations il a ajoutées, mises en pause et laissées,
  toujours en pause ici (docs/MCP.md).
- MCP et API : `query_database`, `aggregate_database` et `POST /api/databases/:id/query` acceptent `search`,
  200 caractères au plus, qui garde les lignes que trouverait le champ de recherche d'une vue (docs/MCP.md,
  docs/API.md).
- MCP : `upload_attachment` accepte aussi les fichiers audio (MP3, M4A, AAC, Ogg, WAV, WebM et FLAC), jusqu'à 1 Mio, et
  vérifie à leurs premiers octets qu'ils sont du type indiqué (docs/MCP.md).
- API : `optionOrder` sur `PATCH /api/databases/:id/properties/:propId` ne change que l'ordre des options d'une colonne
  et n'en retire jamais (docs/API.md).
- API : `POST /api/databases/:id/rows` accepte `today`, le jour à partir duquel comptent les dates par défaut, et les
  réponses à l'ajout, à la modification ou à la copie d'une ligne indiquent `automationsRan` quand des étapes de
  routines se sont exécutées, car d'autres lignes peuvent alors avoir changé aussi (docs/API.md).
- Les plugins peuvent utiliser de nouvelles fonctions de l'hôte : `ui.Markdown`, `ui.copyText` et `ui.ai` pour afficher
  du texte, le copier et montrer des exécutions d'IA ; `records` pour garder de petits enregistrements par personne dans
  la base ; `pages.exists` et `pages.within` ; `content.databases`, `content.databasesOn` et `content.rows` pour lire
  des lignes sous forme de texte ; `ai.provide`, `ai.runs` et `ai.fence` ; et `signal` dans `net.request`. Un panneau
  (`registerPagePanel`) peut être `resizable`, porter un `badge` et apparaître sur tous les écrans (`scope: "app"`), un
  réglage numérique peut avoir un `min` et un `max`, et les erreurs transmettent leurs `details` (docs/PLUGINS.md).

### Changed

- Les automatisations s'appellent désormais routines partout dans l'application (docs/ROUTINES.md). Celles que vous avez
  continuent comme avant, avec les changements ci-dessous. L'API, les outils MCP et les fichiers de modèle gardent le
  nom `automation`.
- Seule la personne au nom de qui une routine s'exécute peut l'activer ou la lancer à la main ; les administrateurs ne
  peuvent pas le faire à sa place. Les autres personnes qui peuvent modifier la base de données peuvent toujours la
  mettre en pause. Enregistrer la routine de quelqu'un d'autre la reprend, comme avant : elle s'exécute alors en votre
  nom, et vous seul pouvez désormais la modifier, jusqu'à ce que vous en décidiez autrement.
- Une nouvelle routine ne peut être modifiée que par son propriétaire, qu'elle ait été créée dans l'application, avec un
  jeton d'API ou par un agent, jusqu'à ce qu'il l'ouvre à ceux qui peuvent modifier la base. Celles enregistrées avant
  peuvent toujours être modifiées par ces personnes.
- API : une nouvelle automatisation qui interroge l'IA, prévient quelqu'un d'autre que son propriétaire ou appelle un
  webhook est désactivée au départ quand la requête ne dit rien de `enabled`. Les scripts qui en créent une avec un
  webhook doivent envoyer `"enabled": true` pour qu'elle s'exécute aussitôt. Un `PUT` sans `enabled` la laisse comme
  elle était.
- La raison d'un échec n'est donnée qu'au propriétaire de la routine. Tous les autres, scripts et agents compris, voient
  comment l'exécution s'est passée, en codes et en chiffres (`error` et `note` sont `null` pour eux), et ces textes sont
  supprimés quand quelqu'un reprend la routine.
- Qui ne peut pas modifier une routine voit son nom, si elle est active, quel genre de chose la déclenche et comment se
  sont passées ses exécutions, mais plus le détail du déclencheur, les conditions ni les étapes.
- Limites : une routine lance au plus 200 exécutions en 24 heures, et 60 en une heure quand ce sont des changements dans
  une base qui la déclenchent ; la première synchronisation d'un grand calendrier ne la lance donc plus pour chaque
  entrée. Une personne peut avoir 100 routines, reprises comprises ; qui en a davantage, par des copies par exemple, ne
  peut plus en activer d'autre.
- Le message d'une routine sans ligne mène à la page ou à la base où elle a écrit, et seules les personnes qui peuvent
  l'ouvrir le reçoivent.
- Le résultat d'une formule dans le texte d'une étape est inséré tel quel : une variable écrite dans une cellule n'est
  plus remplacée.
- `fromTimestamp()` d'un nombre qui n'est pas un instant donne une erreur au lieu d'une valeur vide.
- Un bouton ou une routine dont une étape prend une valeur d'une autre base de données échoue désormais, avant que cette
  étape n'écrive quoi que ce soit, sauf si toutes les personnes qui peuvent ouvrir son emplacement peuvent aussi ouvrir
  cette base ; pour une étape qui écrit ou qui prévient d'autres personnes, il en va de même pour toutes celles qui
  peuvent ouvrir l'endroit où elle écrit ou la ligne sur laquelle elle s'exécute. Seule la personne au nom de qui elle
  s'exécute apprend quelle base de données partager. Une routine ou un bouton dont toutes les étapes ne font que
  prévenir cette personne n'est pas concerné.
- Les messages disant qu'une routine a échoué ou a été mise en pause ouvrent son historique, et comptent dans les 30
  notifications qu'une personne reçoit par heure.
- Une routine s'ouvre dans une seule fenêtre compacte, à la place de celle des automatisations : une phrase qui dit ce
  qu'elle fait, et une ligne par réglage, une seule ouverte à la fois. Une ligne dit ce qui manque, un enregistrement
  refusé ouvre la ligne concernée, et quitter avec des changements non enregistrés demande d'abord, aussi par un lien ou
  par le bouton Retour du navigateur. Dans les routines d'une base de données, Retour, Échap et Annuler reviennent à la
  liste.
- Sur téléphone, les outils d'une base de données autres que la recherche, Filtrer et Trier sont derrière « Plus » et ne
  défilent plus hors de l'écran, les raccourcis de la barre latérale forment une grille avec leurs noms, et les boutons
  des questions de l'application, avant une suppression par exemple, sont assez grands pour être touchés.
- Assistant IA sur téléphone : le chat remplit l'écran, ses boutons sont plus grands, et ouvrir une page depuis le chat
  le ferme pour que la page soit visible. Sur tous les écrans, la note sur ce qui est envoyé et où se replie derrière un
  bouton après votre première question ; les avertissements restent visibles.
- Assistant IA : on ne demande plus un effort faible aux modèles Claude. Avec « Par défaut du service », c'est le modèle
  qui décide, ce qui peut être plus lent et coûter plus cher. Pour garder la vitesse de la 6.1.0 dans le menu de la
  sélection, choisissez Faible sous « Effort de réflexion : menu de la sélection ».
- Assistant IA : une limite de débit et un quota ou un crédit épuisé donnent des messages différents, avec le temps
  d'attente quand le service l'indique. Les réglages numériques refusent une durée maximale hors de 10 à 3 600 secondes
  et les nombres négatifs.
- Les routines passent par une file d'attente, et chaque exécution apparaît aussitôt dans l'historique, d'abord en
  attente de son tour, puis en cours. Celles qui appellent un webhook, consultent la météo ou interrogent l'IA ont leur
  propre file, où 20 exécutions au plus attendent ; les suivantes sont ignorées parce que trop d'exécutions attendaient.
  Les exécutions encore en attente quand le serveur s'arrête ont lieu après le redémarrage, celles dont l'IA est au
  travail continuent, et celles qui ont été coupées au milieu de leurs étapes sont notées comme échouées.
- Une routine qui échoue cinq fois de suite est mise en pause, et la personne au nom de qui elle s'exécute est prévenue,
  comme au premier échec après une bonne exécution. Une routine qui s'est déjà exécutée six fois sur la même ligne en
  une heure est ignorée, ce qui arrête les boucles.
- `{{today}}` et `{{now}}` dans les routines à des moments fixes suivent le fuseau horaire de la planification. Ils
  suivaient celui du serveur, comme le fait encore `{{= today()}}` dans une formule.
- Une routine qui attend une option de sélection ou de statut continue de fonctionner quand l'option est renommée :
  l'option est enregistrée par son identifiant. Celles de la 6.1.0 contiennent le nom jusqu'à ce qu'on les enregistre de
  nouveau.
- Renommer une colonne met aussi à jour les étapes des routines et des colonnes de boutons de la base qui la nomment,
  dans `prop()` et dans `{{row.<column name>}}`, y compris quand le changement de nom arrive par la synchronisation de
  l'application de bureau (docs/BUTTONS.md).
- Les exécutions des routines sont gardées 400 jours au plus. Dans l'API, elles ont `id`, `aiRunId`, `reason` et `note`,
  et leur `status` peut aussi être `queued`, `running`, `waiting` ou `held`. `PUT /api/automations/:id` garde les
  conditions et le fuseau horaire qu'une requête omet.
- Les rappels échus plus d'un jour plus tôt pendant que le serveur était arrêté ne sont plus perdus : chaque personne
  reçoit une notification qui les nomme, et ils restent listés comme échus. Pour un appareil qui n'accepte pas une
  notification, l'envoi est retenté trois fois en dix minutes.
- Événements à venir ne liste plus les lignes dont le statut est dans le groupe Terminé, et garde les noms lisibles dans
  une colonne étroite.
- Les panneaux des plugins (les boutons ronds en bas à droite) appartiennent à l'application et non plus à chaque page :
  ils restent utilisables pendant qu'une ligne est ouverte à côté de la page, et s'en servir ne la ferme plus.
- Le refus d'une valeur qui doit être unique nomme les colonnes et la ligne dans la langue du lecteur. L'API donne les
  identifiants dans `details` (`constraintId`, `propertyIds`, `row`) au lieu du message, et les outils MCP les ajoutent
  au leur.
- Trop de requêtes en peu de temps reçoivent une réponse dans la langue de la personne, avec le code `too_many_requests`
  au lieu de `request_error`.
- `GET /api/home` renvoie aussi `personalPageId` et `custom`, `PUT /api/home` définit la page de démarrage, et
  `GET /api/buttons/webhook-policy` dit aussi si la météo est active (`weather`).
- L'import d'un export de base de données vérifie ses réglages de colonnes : les réglages inconnus sont laissés de côté,
  et ceux qui sont illisibles bloquent l'import.
- Les fenêtres gardent le focus du clavier tant qu'elles sont ouvertes et le rendent à sa place quand elles se ferment.
- Partager une page avec une personne, modifier les membres d'un espace, ou modifier ou désactiver un compte ne fait
  plus se reconnecter un instant les pages ouvertes de tout le monde, mais seulement celles des personnes concernées.
- Une colonne de tableau déplacée par son en-tête, à la souris ou au stylet, se soulève maintenant avec ses cellules et
  suit le pointeur, tandis que les autres colonnes s'écartent pour montrer où elle se posera. Près de ses bords, le
  tableau défile en même temps, et Échap remet la colonne à sa place. Rien ne glisse quand le système demande de réduire
  les animations (docs/DATABASES.md).
- Dans le menu des options d'une cellule, les flèches parcourent les options jusqu'à « Créer », et Entrée prend celle
  qui est en surbrillance. Quand vous avez tapé une partie d'un nom, Entrée prend désormais la première option qui la
  contient, alors qu'avant elle créait une option du nom tapé : pour un nouveau nom qu'une option existante contient,
  appuyez sur Flèche haut puis sur Entrée, ou cliquez sur « Créer ». Dans une cellule de sélection ou de statut, Entrée
  ferme aussi le menu, et elle garde l'option déjà choisie, alors qu'avant elle vidait la cellule. Une sélection
  multiple liste d'abord les options déjà choisies. Le champ de recherche ne vérifie plus l'orthographe, ne corrige plus
  et ne met plus de majuscules, et sur ordinateur il reste contre la cellule quand le menu s'ouvre au-dessus d'elle,
  dans le menu d'une relation aussi (docs/DATABASES.md).
- L'administration montre une section à la fois, chacune à sa propre adresse (`/admin/sso`, `/admin/backups`…), à mettre
  en favori ou à envoyer à un autre administrateur. `/admin` s'ouvre sur Utilisateurs, les anciens liens comme
  `/admin#sso` mènent à leur section, et ce que vous avez saisi dans une section y est encore quand vous y revenez
  depuis une autre. Le test de l'authentification unique revient à la section SSO (docs/DEPLOYMENT.md).
- Quand les onglets des pages ouvertes sont affichés, un onglet retient la section de l'administration ou la routine
  qu'il montre, et un onglet épinglé reste dans Administration ou dans Routines pendant que vous vous y déplacez.
- Un son envoyé avec `?insert=true` (`POST /api/pages/:id/attachments`) ou `insertIntoPage` (`upload_attachment`,
  `create_upload_url`, `POST /api/pages/:id/upload-urls`) est mis dans la page sous forme de bloc audio qui le lit, et
  non plus de lien (docs/API.md, docs/MCP.md).
- Quand un serveur est encore en train de s'ouvrir après 8 secondes, l'application de bureau et l'application Android
  donnent les raisons probables à côté de « Choisir un autre serveur ». Après un serveur qui ne répond pas,
  l'application Android ajoute où lui permettre d'atteindre le réseau domestique, ce que demandent Android 17 et les
  versions suivantes (docs/DESKTOP.md).
- La construction de l'application Android s'arrête quand le NDK d'Android est antérieur à r28, aligne le `.apk` signé
  pour les appareils à pages mémoire de 16 Ko, et vérifie le `.apk` terminé (paquet, autorisations, réglages réseau,
  alignement) avant de le garder (docs/DESKTOP.md).

### Fixed

- Une routine dont cette version ne peut pas lire le déclencheur ou une étape, par exemple parce qu'elle vient d'une
  version plus récente, n'empêche plus toute la liste de se charger. Elle est montrée comme illisible, et l'enregistrer
  ne retire jamais l'étape sans le dire.
- Une routine déclenchée par une requête faite avec un jeton d'API s'exécute avec les droits de son propriétaire et
  n'échoue plus en dehors des espaces du jeton.
- Quand une routine ne peut pas s'exécuter parce que son propriétaire n'a plus le droit de modifier la base de données
  ou n'a plus de compte, la raison donnée dans l'avis et dans l'historique est maintenant dans la langue du propriétaire
  au lieu d'être toujours en anglais.
- Dans une vue liée, les personnes qui peuvent seulement lire la base de données ne se voient plus proposer une nouvelle
  routine qu'elles ne pourraient pas enregistrer.
- Assistant IA : un proxy inverse ne coupe plus une réponse pendant que le modèle réfléchit longtemps : le serveur
  envoie une courte marque toutes les 10 secondes jusqu'au premier mot.
- Assistant IA : les réponses des modèles de raisonnement de Mistral, qui arrivent en morceaux, sont lues correctement.
- Assistant IA : Copier sous une réponse fonctionne sur les serveurs ouverts à une adresse en simple `http://`, et le
  petit texte gris est lisible dans l'apparence sombre.
- Assistant IA : en espagnol, l'indication dans le champ de la discussion tient sur un écran de téléphone.
- Une routine qui attend une personne dans une colonne Personne se déclenche quand cette personne est ajoutée à la
  cellule, même à côté d'autres. Le nom d'une personne ne la déclenchait jamais.
- Les lignes qu'une routine ajoute ou modifie juste après une modification apparaissent dans le tableau sans recharger
  la page.
- Les dates et les moments fixes des routines ne se déclenchent plus au mauvais moment quand l'horloge du serveur
  retarde, comme sur une petite carte sans pile d'horloge. Les routines et les rappels attendent qu'elle soit juste, 30
  minutes au plus, et le serveur le note dans son journal.
- Une case à cocher d'un formulaire public de base de données que le visiteur n'a pas cochée est enregistrée comme non
  cochée, même quand le modèle de ligne la coche.
- Les notifications de rappel ne montrent plus l'identifiant interne de l'icône personnalisée d'une page, et
  l'application le dit quand marquer un rappel comme terminé ou changer un choix d'e-mail échoue.
- Le texte gris de la page Notifications est plus lisible en mode sombre.
- Pour un fichier que Whispmind a supprimé de lui-même, le journal d'activité indique « Automatiquement » au lieu de «
  Personne inconnue ».
- Dans l'éditeur des boutons et des routines, les variables peuvent être insérées au clavier.
- Dans l'éditeur des boutons et des routines, une colonne formule ou agrégation est maintenant proposée comme une valeur
  calculée par une formule. Avant, sa valeur était toujours vide.
- Une étape qui crée une page ne laisse plus de page vide quand une formule de son contenu échoue.
- Une formule dont la date est hors limites n'empêche plus d'ouvrir toute la base de données et n'affiche plus
  `NaN-NaN-NaN`, même pour une date sans heure : l'erreur reste dans sa cellule, et une étape qui a besoin de la valeur
  échoue.
- Une fenêtre plus haute que l'écran défile, pour que ses derniers boutons soient accessibles, et une fenêtre ouverte
  depuis le menu d'une colonne couvre tout l'écran.
- Un petit menu qui grandit après son ouverture ne sort plus de la fenêtre, et les réglages d'un bloc Lignes d'une base
  restent à côté du bloc après le choix de sa base.
- Les champs numériques de la fenêtre de répétition et des réglages de plugin peuvent être vidés pour saisir un autre
  nombre, et les longues adresses dans l'aide d'un réglage ne sont plus coupées sur téléphone.
- Les règles de filtre passent à la ligne dans les fenêtres étroites, les boutons rouges et les textes d'erreur ont
  assez de contraste dans l'apparence sombre, et les titres de groupe allemands gardent la majuscule du nom de la
  colonne.
- Modifier un plugin deux fois au même moment ne laisse plus tourner une copie plus ancienne, et un plugin désactivé
  pendant qu'il s'arrête encore reste désactivé.
- Un import d'images respecte sa durée maximale, et la liste des changements faits avec des jetons d'API son ordre,
  quand l'horloge du serveur est corrigée.
- Dans le HTML importé, un texte que Word marque en gras seulement pour les écritures de droite à gauche n'est plus en
  gras.
- La synchronisation de l'application de bureau ne peut plus supprimer la colonne du titre d'une base de données ni lui
  en ajouter une deuxième.
- Les pages que la synchronisation de l'application de bureau supprime définitivement, ou par elle une application avec
  un jeton d'API, figurent dans le journal d'activité.
- La modification d'une ligne n'échoue plus quand une cellule de date ou une liste de lignes bloquées arrivée par la
  synchronisation de l'application de bureau contient autre chose, dans une base où déplacer une ligne déplace aussi
  celles qu'elle bloque. Un texte à la place de la date ne rend plus illisibles les dates de ces lignes.
- La recherche (Ctrl+K) s'ouvre par-dessus une fenêtre ouverte, comme « Capture rapide », au lieu de derrière elle, et
  Échap ferme d'abord la recherche.
- Dans la recherche, la touche Entrée ou Échap qui termine ou annule un mot saisi avec une méthode de saisie (japonais,
  chinois, coréen) n'ouvre plus de résultat et ne ferme plus la recherche.
- En anglais et en allemand, l'exemple de `parseDate()` dans l'aide des formules est désormais un exemple que la
  fonction sait lire.
- Sur téléphone et tablette, toucher un bouton, un lien ou une case à cocher dans un bloc bouton, fichier, audio, vidéo
  ou dessin, dans un widget ou dans le panneau sous une sélection n'ouvre plus le clavier.
- Ouvert au doigt ou au stylet, un menu qui est une liste où choisir ne fait plus apparaître le clavier sur la liste :
  l'ajout d'un filtre, les options d'une cellule, les lignes ou la base d'une relation, la base d'une vue liée, le menu
  d'une ligne, d'une vue ou d'une propriété, le langage d'un bloc de code. Toucher son champ le fait apparaître. Ouvert
  avec une touche, une souris ou un pavé tactile, le champ est prêt pour la saisie, comme avant (docs/DATABASES.md).
- Avec une souris ou un pavé tactile sur une tablette, un appui dans un bloc de base de données ou de calendrier d'une
  page n'est plus retenu ; avant, on ne pouvait pas y sélectionner de texte.
- Après Entrée ou Échap dans le champ d'une cellule, le focus du clavier reste sur la cellule au lieu de se perdre, dans
  les tableaux et sur la page d'une ligne, et Entrée sur un lien dans une cellule modifiable suit le lien au lieu
  d'ouvrir la cellule à la modification.
- Les colonnes d'une vue liée ne peuvent plus être déplacées sur une page verrouillée, où le serveur refusait ensuite le
  nouvel ordre.
- Quand le serveur est injoignable pendant que des colonnes d'un tableau sont déplacées ou masquées, les colonnes
  reviennent à leur état précédent, avec le message, au lieu de montrer un changement qui n'a jamais été enregistré.
- L'annulation d'une conversion de colonne n'est plus refusée quand les options de la colonne ont seulement été mises
  dans un autre ordre.
- Une base de données affichée dans une page y reste quand le serveur est injoignable, au lieu de laisser place à un
  message disant qu'elle est introuvable ou n'est pas partagée avec vous.
- Revenir en arrière ou aller en avant montre une page là où vous l'avez laissée, et un lien ouvre une page en haut.
  Avant, une page pouvait s'ouvrir plus bas, aussi loin que la page précédente avait défilé. Un lien vers un bloc mène
  toujours à ce bloc.
- Application de bureau sur macOS et Linux : « Changer de serveur… » et « Recharger » dans le menu sont désactivés tant
  que la liste des serveurs est affichée, comme sur Windows.
- Application Android : une page reçoit l'espace entre la barre d'état, la barre de navigation et l'encoche de la
  caméra, et l'espace au-dessus du clavier tant qu'il est ouvert. Avant, l'application la plaçait derrière eux
  (docs/DESKTOP.md).
- Application Android : elle a l'autorisation d'accéder aux appareils à proximité, sans laquelle Android 17 et les
  versions suivantes empêchent une application d'atteindre un serveur du réseau domestique, et la demande au démarrage.
  Sur les versions précédentes d'Android, rien n'est demandé (docs/DESKTOP.md).
- Quand les fichiers joints sont dans un bucket, le serveur ne s'arrête plus si le bucket est injoignable pendant
  l'export d'une page, d'un espace ou d'une base de données, ni si la connexion se coupe pendant qu'il récupère un
  fichier pour en lire le texte.
- Une page ou une base de données peut maintenant être exportée même si un emoji se trouve à l'endroit où son long titre
  est coupé pour le nom du fichier, et un long nom de fichier n'est plus coupé au milieu d'un emoji, ce qui laissait un
  caractère illisible à la fin.
- Une page ouverte signale maintenant que l'accès à cette page ou la session a pris fin, et n'accepte plus de saisie :
  elle indique que la page est introuvable, passe en lecture seule ou mène à la connexion. Avant, elle semblait toujours
  modifiable, avec « Enregistrement… » ou « Hors ligne » au-dessus, alors que plus rien de ce qui était tapé n'était
  enregistré.
- Après le verrouillage ou le déverrouillage d'une page, les personnes qui l'ont ouverte sont reconnectées en une ou
  deux secondes. Avant, un éditeur ouvert pouvait rester sans connexion jusqu'à une demi-minute, et ce qui était tapé
  après le déverrouillage n'était enregistré et visible pour les autres qu'à ce moment-là.
- Les dossiers d'un export peuvent être décompressés sur Windows même quand le titre d'une page est long : un nom coupé
  ne se termine plus par un point ou une espace. Avant, les sous-pages d'un tel dossier pouvaient manquer, ou la
  décompression s'arrêtait là.
- Quand un espace est vidé ou supprimé et que l'opération s'interrompt à mi-chemin, les pages déjà supprimées sont
  fermées chez toutes les personnes qui les ont ouvertes. Avant, une telle page restait ouverte et semblait enregistrée,
  alors que rien de ce qui y était tapé n'était conservé. Les lignes supprimées ensemble dans un tableau et les pages
  d'un import annulé sont maintenant fermées de la même façon.
- Ce qui a été tapé dans une page est enregistré même si la dernière personne à avoir tapé supprime son compte juste
  après. Avant, les derniers mots de tout le monde dans la page pouvaient manquer si personne ne continuait à taper. Une
  date avec un rappel pour une personne dont le compte n'existe plus n'empêche plus la page d'avoir de nouvelles
  versions dans son historique et ne fait plus échouer les modifications par l'API.
- Quand une page ne peut pas être enregistrée, par exemple parce que le disque du serveur est plein pendant un moment,
  le serveur réessaie de lui-même, et pendant dix minutes de plus au maximum une fois que tout le monde a fermé la page.
  Avant, le texte manquait dans la page si personne ne tapait à nouveau, et seul son historique l'avait.
- Dans le menu d'une cellule Personne ou Fichiers, les flèches parcourent les personnes, ou les fichiers et leurs
  boutons, Entrée ou Espace choisit ce qui a le focus, et Échap revient à la cellule. Avant, le focus restait sur la
  cellule pendant que le menu était ouvert, et ni une personne ni un fichier ne pouvait être choisi au clavier
  (docs/DATABASES.md).
- Créer une option dans la cellule d'un tableau ne supprime plus une option que quelqu'un d'autre a ajoutée quelques
  secondes avant, et ne vide plus les cellules qui l'utilisent. Quand deux personnes créent en même temps une option du
  même nom, il y a une seule option, et les deux cellules la contiennent. Les options ajoutées dans les réglages d'une
  colonne de statut sont enregistrées de la même façon. API : `addOption` sur
  `PATCH /api/databases/:id/properties/:propId` ajoute une option et laisse les autres telles quelles (docs/API.md).
- Dans le menu des options d'une cellule, ce que vous tapez après un clic sur une option ou sur « Créer » va de nouveau
  dans le champ de recherche ; avant, c'était perdu. Les champs du nom d'une option n'acceptent pas plus que les 100
  caractères qu'il peut avoir ; avant, un nom plus long était refusé avec un message technique. Un long menu s'ouvre sur
  l'option déjà choisie, et la coche à côté d'un long nom garde sa taille.
- Quand le serveur n'a plus de place pour une version dans l'historique d'une page, la page s'ouvre quand même, et elle
  ne reste plus dans la mémoire du serveur une fois que tout le monde l'a fermée. Cette version est créée quand la page
  est ouverte à nouveau.
- Un export peut être décompressé sur Windows même quand une page porte un nom que Windows se réserve, par exemple
  « CON » ou « NUL » : son fichier et son dossier s'appellent alors « CON_ » ou « NUL_ ». Avant, PowerShell ne
  décompressait rien d'un tel export. Deux sous-pages dont les titres ne diffèrent que par la façon dont leurs accents
  sont enregistrés reçoivent maintenant deux noms, la seconde avec « (2) » ; avant, certains programmes n'en gardaient
  qu'une.
- Quitter le champ d'une cellule sans y avoir rien tapé ne remet plus l'ancienne valeur à la place de celle que
  quelqu'un d'autre a enregistrée entre-temps.
- Ce que vous êtes en train de taper dans une cellule n'est plus perdu quand la modification de quelqu'un d'autre fait
  sortir la ligne du filtre de la vue ou la place dans un autre groupe : c'est enregistré quand le champ se ferme. Si la
  ligne a été supprimée, un message d'erreur s'affiche.
- Avec une connexion lente, dans un tableau comme sur la page d'une ligne, cocher rapidement plusieurs options d'une
  cellule n'en perd plus aucune, et une cellule qui vient d'être enregistrée n'affiche plus à nouveau son ancienne
  valeur pendant quelques secondes.
- Les lignes sélectionnées dans un tableau ne le sont plus dès que la vue ne les contient plus, que ce soit après
  l'ouverture d'une autre vue, un filtre modifié ou la modification de quelqu'un d'autre : « Supprimer » n'y touche
  alors plus. La largeur que vous donnez à une colonne dans une vue n'apparaît plus dans les autres vues de la base de
  données et n'y est plus enregistrée.
- La connexion ouvre à chaque fois la page demandée, avec un mot de passe, le code d'une application d'authentification
  ou une clé d'accès. Avant, la page de démarrage s'ouvrait parfois à la place.
- La personne qui se connecte après que quelqu'un a cliqué sur « Se déconnecter » dans le même onglet arrive sur la page
  de démarrage. Avant, ce pouvait être la page ouverte au moment où l'autre personne s'était déconnectée.
- Quand le serveur ne peut pas répondre pendant un moment, une page ouverte reste à l'écran et se met à jour
  d'elle-même. Une page qui ne peut pas être chargée à ce moment-là le dit, et apparaît dès que le serveur répond.
  Avant, « Page introuvable » pouvait s'afficher dans les deux cas jusqu'à ce que la page soit rechargée.
- Après la création du premier compte d'un nouveau serveur, l'assistant de configuration s'ouvre à chaque fois. Avant,
  la page de démarrage pouvait s'ouvrir à la place.
- Un lien vers un bloc d'une page mène à ce bloc même quand vous devez d'abord vous connecter, y compris avec
  l'authentification unique. Avant, la page s'ouvrait en haut.

### Security

- Les étapes d'un bouton ou d'un formulaire public pouvaient être écrites de façon à atteindre une autre partie de
  l'application, au nom de la personne qui avait appuyé sur le bouton ou créé le formulaire. Ce n'est plus possible. Les
  versions précédentes sont concernées.
- L'adresse d'un lien public ne montre plus, dans l'onglet du navigateur ni dans la carte d'aperçu, le titre d'une page
  que le lien ne donne pas, comme une sous-page d'une page publiée seule, une page dans la corbeille ou une ligne d'une
  base de données qui n'est pas affichée. Dans les versions précédentes, quelqu'un qui connaissait l'identifiant d'une
  telle page pouvait ainsi lire son titre.
- Un jeton d'API ne peut plus enregistrer ni activer une routine qui calcule sur une vue d'une base de données hors des
  espaces du jeton, ou dont une formule ou un calcul tire par une relation une valeur d'une telle base.
- Les formules (`{{= ...}}`) et les calculs (`{{calc…}}`) des étapes des boutons et des routines n'utilisent plus les
  valeurs d'une autre base de données que si toutes les personnes qui peuvent ouvrir l'emplacement du bouton ou de la
  routine peuvent aussi ouvrir cette base et, pour une étape qui écrit ou qui prévient d'autres personnes, aussi toutes
  celles qui peuvent ouvrir l'endroit où elle écrit ou la ligne sur laquelle elle s'exécute. Une routine ou un bouton
  dont toutes les étapes ne font que prévenir la personne au nom de qui elles s'exécutent n'est pas concerné. Dans les
  versions précédentes, quelqu'un qui pouvait modifier une base partagée pouvait faire écrire par une telle étape des
  valeurs d'une base privée à un endroit où il pouvait les lire.
- Activer une routine avec un jeton d'API est vérifié comme l'enregistrer : ses étapes doivent rester dans les espaces
  du jeton.
- Un envoi de la synchronisation de l'application de bureau ne peut plus déplacer une colonne ou une vue d'une autre
  base, peut-être dans un autre espace, vers la base qu'il nomme.
- Un envoi de la synchronisation de l'application de bureau ne peut plus créer une colonne de ces façons, que
  l'application refuse à la personne qui l'envoie : une relation vers une base qu'elle ne peut pas ouvrir, une relation
  à double sens vers une base qu'elle ne peut pas modifier, une autre base pour une relation existante, ou une formule,
  une relation, une agrégation ou un bouton à la place d'une autre colonne. Dans les versions précédentes, les éditeurs
  d'un espace pouvaient le faire.
- Un envoi de la synchronisation de l'application de bureau ne peut plus placer une page ou une ligne sous une page ou
  une base de données d'un autre espace. Dans les versions précédentes, quelqu'un pouvait ainsi ajouter une ligne à une
  base d'un espace dont il n'est pas membre, lire ses colonnes et déclencher ses routines.
- Une relation à double sens envoyée par la synchronisation de l'application de bureau ne peut plus servir à modifier
  des lignes ou des colonnes d'une base de données qui n'a rien à voir avec elle, quand une ligne est dupliquée, créée à
  partir d'un modèle ou modifiée, ou quand la colonne est supprimée.
- Une cellule de forme incorrecte envoyée par la synchronisation de l'application de bureau ne peut plus empêcher tout
  le monde d'ouvrir, de trier ou d'exporter une base de données ; une telle cellule est lue comme vide.
- Les pages que la synchronisation de l'application de bureau ajoute ou met à la corbeille sont attribuées à la personne
  qui synchronise, quel que soit le nom que donne l'ordinateur.
- Un texte Markdown (un import, la réponse d'un formulaire public, la réponse d'un modèle) ne peut plus faire tomber ni
  bloquer le serveur avec une imbrication très profonde, de longues suites d'espaces ou de très larges tableaux. Les
  citations, les listes et les blocs repliables sont lus jusqu'à 20 niveaux de profondeur, et le gras, l'italique et les
  autres marques jusqu'à 10 ; ce qui est plus profond reste du texte.
- Importer un fichier HTML prend un temps proportionnel à sa taille ; un fichier avec des milliers de balises jamais
  fermées pouvait bloquer tout le serveur. Les éléments au-delà de 100 niveaux sont lus sans ceux qui les entourent, et
  les tableaux qui demanderaient plus de 50 000 cellules vides dans un fichier deviennent des paragraphes.
- Les adresses d'un réseau NAT64 local (`64:ff9b:1::/48`) comptent comme locales, si bien que les aperçus de liens, les
  imports d'images et les webhooks ne peuvent pas les atteindre, sauf si le réseau local est autorisé.
- La première configuration ne crée plus qu'un seul administrateur. Dans les versions précédentes, des demandes de
  configuration envoyées au même instant pouvaient créer chacune un compte administrateur : quelqu'un qui atteignait un
  nouveau serveur pendant que son propriétaire le configurait pouvait ainsi en obtenir un sans que cela se voie.
- L'authentification unique ne prend plus l'adresse d'une personne que dans la revendication `email`, et plus dans des
  identifiants de connexion comme `preferred_username` ou `upn`. Dans les versions précédentes, chez un fournisseur qui
  laissait chacun choisir son identifiant et n'envoyait pas de revendication `email` pour lui, quelqu'un pouvait se
  donner pour identifiant l'adresse d'une autre personne, puis se connecter au compte de celle-ci, s'il n'était pas
  encore rattaché et que le rattachement par adresse e-mail était activé, utiliser une invitation envoyée à cette
  adresse, ou contourner les domaines autorisés. Les comptes déjà rattachés continuent de se connecter, avec ou sans la
  revendication ; les autres en ont besoin à la première connexion (voir docs/SSO.md). Un rattachement fait avant la
  mise à jour reste en place : si votre fournisseur laisse choisir de tels identifiants, parcourez dans le journal
  d'activité les connexions et les nouveaux comptes par SSO.
- Une application connectée (un assistant IA, par exemple) qui ne fait aucune demande et ne renouvelle pas son accès
  pendant 90 jours est déconnectée et doit être autorisée de nouveau ; certaines devront peut-être être retirées puis
  ajoutées de nouveau pour cela. Il en va de même pour un ordinateur dont l'application de bureau est liée à un
  serveur : après 90 jours sans l'atteindre, il doit lier le serveur de nouveau ; rien de ce qui a été écrit sur
  l'ordinateur n'est perdu, et tout est envoyé une fois les mêmes espaces liés de nouveau. Les jetons d'API personnels
  ne sont pas concernés. Dans les versions précédentes, une telle connexion pouvait être renouvelée sans fin, y compris
  depuis une ancienne sauvegarde ou un ordinateur cédé.
- Une page ouverte cesse de recevoir et d'envoyer des modifications dès que le droit de le faire prend fin : quand la
  personne est retirée d'un groupe ou que le groupe est supprimé (aussi par SCIM), quand le partage de la page avec le
  groupe ou la place du groupe dans l'espace est retiré ou abaissé, quand la personne est de nouveau invitée sur la page
  avec un rôle moindre, quand les invités sont désactivés, quand la page est déplacée hors d'une page partagée, et quand
  la connexion prend fin (déconnexion, mot de passe modifié ou réinitialisé ou, dans la minute, session expirée). Dans
  les versions précédentes, la page pouvait continuer d'afficher ce que les autres écrivaient, et pouvait encore être
  modifiée, jusqu'à ce qu'elle soit fermée ou rechargée. Le serveur ne prend en outre plus rien d'une connexion qu'il
  est en train de fermer, que l'autre côté réponde ou non.
- Les mises à jour en direct de la barre latérale prennent fin elles aussi avec la connexion. Dans les versions
  précédentes, un onglet resté ouvert après la déconnexion, après un changement de mot de passe ou après la
  désactivation de son compte apprenait encore quels espaces et quelles pages changeaient, mais jamais leur contenu.
- Une requête dont la première ligne porte une adresse entière au lieu d'un chemin (`POST http://…/api/…`) est refusée.
  Envoyée directement au serveur, sans proxy inverse devant lui, une telle requête échappait aux règles qui tiennent les
  invités à l'écart de certaines parties de l'application, et à la vérification de la provenance d'une requête : dans
  les versions précédentes, un invité pouvait ainsi créer un espace, lister les groupes et rechercher des personnes et,
  là où il a le droit de modifier, importer des fichiers et des images et supprimer définitivement des fichiers joints.
  Les navigateurs et les proxys inverses comme Caddy et Nginx n'envoient pas de requêtes de cette forme.
- Les caractères de contrôle et les marques qui font lire un nom de fichier dans un autre ordre sont retirés du nom d'un
  fichier envoyé (dans l'application, par l'API ou une adresse d'envoi, le serveur MCP ou un plugin), comme ils
  l'étaient déjà quand un fichier est renommé. Dans les versions précédentes, un fichier pouvait être envoyé, puis
  téléchargé, sous un nom qui cachait sa véritable extension. Un fichier enregistré auparavant est téléchargé, et listé
  parmi les fichiers de sa page, sous un nom qui n'en contient pas, et un export donne lui aussi à ses fichiers des noms
  qui n'en contiennent pas.
- Une image Docker que vous construisez vous-même depuis un dossier où Whispmind a été développé ou exécuté n'emporte
  plus ces fichiers locaux du dossier : les fichiers nommés `.env` ou `.env.*`, les fichiers de base de données,
  dossiers `data`, bundles Git et notes locales. Dans les versions précédentes, ceux du dossier source du serveur, comme
  la base de données qu'y laisse le mode de développement, étaient même copiés dans l'image finale : si vous avez
  partagé une telle image, remplacez-la et changez les secrets qu'elle contenait. Les images publiées ne les ont jamais
  contenus.
- Un envoi de la synchronisation de l'application de bureau ne peut plus placer une page sous elle-même, et ni une
  recherche ni une liste comme la corbeille ne bloque plus le serveur quand des pages sont enregistrées ainsi ou
  imbriquées à une profondeur extrême. Dans les versions précédentes, des pages pouvaient se retrouver en cercle,
  chacune sous l'autre, par exemple quand deux personnes déplaçaient deux pages l'une sous l'autre alors que l'une
  d'elles était hors ligne : elles disparaissaient de la barre latérale, et, avec beaucoup de pages de ce genre, une
  recherche, la corbeille ou la liste des modèles pouvait empêcher le serveur de répondre à qui que ce soit pendant une
  demi-minute ou plus. Une nouvelle page dont la place fermerait un tel cercle est désormais enregistrée à la racine de
  son espace, et une nouvelle ligne reste dans sa base de données. Les pages qu'une version précédente a laissées en
  cercle peuvent être ouvertes depuis une recherche ou depuis « Toutes les pages », sorties du cercle et supprimées. Une
  page qui en a plus de 1 000 au-dessus d'elle ne s'ouvre que lorsque l'une d'entre elles est déplacée plus haut.
- Une personne qui peut seulement lire une page ne peut plus mettre un autre fichier à la place de celui qui est en
  route vers cette page depuis un ordinateur, avec la synchronisation de l'application de bureau. Dans les versions
  précédentes, c'était possible jusqu'à la fin de la synchronisation, et tout l'espace recevait alors l'autre fichier.
  Une personne qui peut modifier l'espace le peut encore, puisqu'elle peut aussi en changer les pages, mais plus une
  fois le fichier envoyé. Si une synchronisation reste inachevée, cette protection prend fin au bout de 7 jours et les
  fichiers déjà envoyés sont supprimés du serveur.
- Un partage, un lien public, la corbeille, un déplacement ou une suppression d'une page n'atteint plus les pages d'un
  autre espace qui se trouvent sous elle, ni dans l'application ni par une synchronisation, et ses copies, ses modèles
  et ses exports ne les contiennent plus ; une base de données n'affiche plus non plus de lignes d'un autre espace. Dans
  les versions précédentes, un envoi de la synchronisation de l'application de bureau pouvait laisser une page d'un
  espace sous une page d'un autre. Quelqu'un sans aucun rôle dans l'espace de cette page pouvait alors l'ouvrir et la
  modifier grâce à un partage de la page au-dessus, la lire par un lien public, ou la déplacer ailleurs, la mettre à la
  corbeille ou la supprimer définitivement en même temps que la page au-dessus. Désormais, elle n'appartient qu'à son
  propre espace : seul un rôle dans celui-ci, ou un partage ou un lien public de la page elle-même, permet de l'ouvrir.
  Quand la page au-dessus est déplacée vers un autre espace, mise à la corbeille, restaurée ou supprimée définitivement,
  elle reste dans son espace, sans page au-dessus d'elle : une page apparaît à la racine de cet espace, et une ligne se
  retrouve par une recherche. Une ligne redevient une ligne de sa base de données dès que celle-ci est déplacée dans
  l'espace de la ligne.
- Un site affiché dans un bloc vidéo pouvait se donner le nom de quelque chose qui manque à un navigateur, et vider
  ainsi toute l'application, par exemple pour les personnes qui avaient la page ouverte dans Safari sur un iPhone, dès
  que leurs rappels changeaient. Sur un serveur sans HTTPS, « Se déconnecter » pouvait y échouer de la même façon : la
  page restait à l'écran et son texte sur l'appareil. Toute personne pouvant modifier une page pouvait le faire. Ni l'un
  ni l'autre n'est plus possible. Les versions précédentes sont concernées.
- Applications de bureau et Android : quand vous saisissez l'adresse d'un serveur sans `https://` et que l'application
  refuse le certificat du serveur, par exemple parce qu'il a expiré, elle le dit désormais et n'essaie plus en HTTP sans
  chiffrement. Dans les versions précédentes, elle le faisait et avertissait seulement que le serveur n'utilise pas
  HTTPS : quelqu'un placé sur le chemin du réseau pouvait ainsi vous amener à une connexion non chiffrée. Pour ouvrir
  quand même un serveur en HTTP sans chiffrement, par exemple un serveur à la maison dont l'application ne connaît pas
  le certificat, écrivez `http://` devant son adresse (docs/DESKTOP.md).
- Applications de bureau et Android : quand l'adresse que vous saisissez mène à un autre hôte, l'application montre
  désormais l'adresse de cet hôte et ne l'enregistre qu'au deuxième appui. Dans les versions précédentes, elle
  enregistrait et ouvrait aussitôt l'autre serveur s'il utilisait HTTPS : quelqu'un placé sur le chemin d'une connexion
  non chiffrée pouvait ainsi vous mener à son propre serveur. L'application Android ne nomme pas l'autre hôte quand le
  certificat de celui-ci vient d'une autorité de certification que l'application ne connaît pas (docs/DESKTOP.md).
- Après une connexion par authentification unique, vous arrivez toujours sur une page de votre propre serveur. Dans les
  versions précédentes, un lien vers votre serveur créé par quelqu'un d'autre pouvait lancer la connexion puis mener à
  un autre site, par exemple un site qui ressemble à Whispmind et demande votre mot de passe.

### Notes de Nootion pour sa 6.2.0 (2026-12-22), telles qu'elles ont été écrites

#### Added

- Clavier façon tableur dans les tableaux (#125) : les flèches passent d'une cellule à l'autre (Ctrl/Cmd + flèche
  jusqu'au bord), Début et Fin le long de la ligne, Entrée ou F2 modifie, Entrée enregistre et Échap annule sans quitter
  la cellule. Taper une lettre commence à modifier la cellule avec elle, ou cherche dans les options d'une cellule
  sélection, multi-sélection ou statut. Espace ou Entrée coche une case et appuie sur un bouton. Le tableau est un seul
  arrêt de tabulation : Tab avance le long de la ligne, puis passe à la suivante.
- Recopier une cellule en tirant sa poignée : une petite poignée bleue en bas à droite d'une cellule recopie sa valeur
  dans les cellules sur lesquelles on la tire, vers le haut ou le bas de la colonne, comme dans un tableur. Les cellules
  à remplir sont encadrées, Échap annule. Toutes les colonnes où l'on peut saisir en ont une, pas les colonnes calculées.
- Rechercher dans une vue (#126) : une loupe dans la barre d'outils de chaque vue de base filtre ses lignes au fil de la
  frappe, en plus des filtres et du tri de la vue, dans toutes les dispositions et sur téléphone. Elle cherche dans le
  titre, les colonnes texte, URL, e-mail et téléphone et le nom des options choisies ; chaque mot doit être trouvé,
  sans tenir compte des majuscules ni des accents. La recherche n'est pas enregistrée dans la vue.
- Réordonner les options d'une colonne sélection, multi-sélection ou statut (#123) : des flèches monter et descendre et
  une poignée dans les réglages de la colonne, et sur ordinateur une poignée sur chaque option du menu d'une cellule.
  Le nouvel ordre se retrouve partout (menus des cellules, groupes du Kanban, filtres) et les cellules gardent leur
  option. Une option de statut glissée dans une autre catégorie y passe.

- Appli Android : un bouton **Changer de serveur**, dans la barre latérale, sur la page de connexion et dans la palette
  de commandes, ramène à la liste des serveurs. Avant, seul le bouton retour du système le faisait. Le choix du serveur
  de l'appli Android ne parle plus que de serveurs.

#### Changed

- Déplacer une colonne d'un tableau est fluide : toute la colonne se soulève et suit la souris, les autres s'écartent
  pour montrer où elle va se poser, et elle glisse à sa place au relâchement. Le tableau défile près de ses bords et
  Échap remet la colonne à sa place. Rien ne bouge quand le système demande de réduire les animations. Une colonne peut
  maintenant être posée à la dernière place.
- Menus des cellules sélection, multi-sélection et statut (#122) : les options déjà choisies sont en tête, les flèches
  parcourent les options jusqu'à « Créer », et Entrée coche celle en surbrillance ou crée ce qu'on a tapé. Le champ de
  recherche n'a plus de correcteur ni de correction automatique.
- Le champ de recherche du menu d'une cellule reste contre la cellule quand le menu s'ouvre au-dessus, sur les
  dernières lignes (#124).
- L'administration a une page par section (#121), chacune avec son adresse (`/admin/sso`, `/admin/backups`…) à mettre
  en favori ou à envoyer. `/admin` s'ouvre sur les utilisateurs, et les anciens liens (`/admin#sso`) mènent à la
  nouvelle page.

#### Fixed

- Appli Android : la page ne passe plus sous la barre d'état ni sous la barre de navigation (#127). Depuis Android 15,
  l'en-tête se retrouvait sous l'heure et le bas des pages sous les boutons de navigation.
- Visionneuse d'images sur écran tactile : pincer une image loin de son centre garde l'endroit pincé entre les doigts, au
  lieu de faire glisser l'image (#120).

#### Security

- Plusieurs contrôles d'accès du serveur ont été renforcés, autour des invités et des jetons d'API, de la
  synchronisation de l'application de bureau, de l'édition en direct, de la première installation et de la connexion
  unique. La mise à jour est recommandée.
- La connexion unique (SSO) retrouve et crée les comptes à partir de la revendication `email` seulement, plus à partir
  des identifiants de connexion comme `preferred_username` ou `upn`. Un fournisseur qui n'envoie pas d'`email` connecte
  toujours les comptes déjà liés, mais n'en crée plus de nouveaux.
- Une application connectée (un assistant IA, par exemple) qui ne fait rien pendant 90 jours doit être autorisée de
  nouveau.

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

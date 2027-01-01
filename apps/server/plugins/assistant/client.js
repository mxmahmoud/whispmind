// "assistant" plugin, browser side: entries in the menu of a selection (summarise, translate, improve, continue, ask),
// a panel under the passage where the answer is written as it comes, to accept, insert below or discard, and the chat of
// the round button: conversations about a page or about everything, kept on the server with a history to open, rename and
// delete, answers written as Markdown, and a choice of thinking effort. There is one way to ask: the assistant looks into
// pages and databases by itself, and on the web once the person has said yes, and shows what it looks into. The cards of
// what an answer changed are the app's (whispmind.ui.ai), and so are the card of an answer that an earlier version worked
// out in steps, the voice chat, the voice command and the button that reads an answer aloud.

export const TEXTS = {
  en: {
    menu: "AI",
    summarize: "Summarise",
    translate: "Translate to…",
    improve: "Improve the writing",
    continue: "Continue",
    ask: "Ask…",
    titles: { summarize: "Summary", translate: "Translation", improve: "Improved writing", continue: "Continuation", ask: "Answer" },
    sentTo: "The selected text is sent to {name} ({model}).",
    sentToLocal: "The selected text is sent to the model at {host} ({model}).",
    notConfigured: "Not set up yet: an administrator has to give a key in Administration › Plugins.",
    usage: "{used} of {limit} requests used today.",
    language: "Language",
    languageHint: "English, Deutsch, 日本語…",
    question: "Your question about the selection",
    questionHint: "What are the dates mentioned? Is the tone too formal?…",
    send: "Send",
    sendTranslate: "Translate",
    writing: "Writing…",
    thinking: "Thinking…",
    stop: "Stop",
    replace: "Replace",
    insertBelow: "Insert below",
    insert: "Insert",
    retry: "Try again",
    discard: "Discard",
    close: "Close",
    stopped: "Stopped.",
    stopping: "Stopping…",
    stoppingLater: "Stopping as soon as the connection is back…",
    stoppedLate: "Stop came too late: the answer was already finished.",
    empty: "The model gave no answer.",
    escape: "Esc to close",
    chat: "AI assistant",
    chatHello: "Ask anything about this page: a summary, what is left to do, a draft to add…",
    chatHint: "Ask about this page…",
    chatSent: "This page is sent to {name} ({model}) with each question.",
    chatSentLocal: "This page is sent to the model at {host} ({model}) with each question.",
    chatCut: "Only the beginning of the page is sent ({max} characters).",
    noteAbout: "What is sent, and where",
    insertPage: "Insert in the page",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "The browser did not allow copying. Select the text and copy it yourself.",
    newChat: "New conversation",
    you: "You",
    s1: "Summarise this page",
    s2: "What is left to do?",
    s3: "Suggest a plan for this page",
    s4: "Write a conclusion",
    scopePage: "This page",
    scopeAll: "Everything",
    scopeLabel: "Ask about",
    askHello: "Ask anything about the pages you can read: the assistant looks for the passages that answer it and cites the pages.",
    askHint: "Ask about your pages…",
    askSent: "Only the passages that answer it are sent to {name} ({model}) with each question.",
    askSentLocal: "Only the passages that answer it are sent to the model at {host} ({model}) with each question.",
    indexWords: "{n} pages indexed, searched by words.",
    indexMeaning: "{n} pages indexed, searched by words and by meaning.",
    indexing: "{n} pages, being indexed by meaning…",
    indexError: "Search by meaning: {error}",
    sources: "Sources",
    a1: "Which tasks are still open?",
    a2: "What was decided at the last meetings?",
    a3: "Which pages talk about the budget?",
    history: "History",
    historyTitle: "Conversations",
    historyHere: "About this page",
    historyOther: "Other conversations",
    historyEmpty: "No saved conversations yet.",
    historyOff: "Conversations aren't saved on this server any more. You can still read and delete the ones that are left.",
    historyNone: "Conversations aren't saved on this server.",
    historyDays: "Conversations with no new message for {days} days are deleted.",
    back: "Back",
    rename: "Rename",
    renamePrompt: "Name of the conversation",
    delete: "Delete",
    deleteConfirm: "Delete this conversation and its answers?",
    deleteAll: "Delete all",
    deleteAllConfirm: "Delete all your conversations with the assistant, about every page? This can't be undone.",
    untitled: "Untitled conversation",
    untitledPage: "Untitled page",
    effortLabel: "Effort",
    effortDefault: "Standard",
    effortFast: "Fast",
    effortThorough: "Thorough",
    effortMax: "Maximum",
    effortNote: "Effort: {level}",
    webError: "Search service {host}: {error}",
    searchErrors: {
      bad_address: "its address can't be read. It starts with https:// or http://.",
      bad_answer: "its answer can't be used.",
      engines: "none of its search engines answered ({detail}).",
      json_off: 'it refused the search. Its settings.yml must list "json" under search.formats.',
      key: "it asks for a key, or refused the one it was given.",
      limiter: "it takes no more searches for the moment. If this stays, its limiter.toml must let this server through (pass_ip).",
      no_address: "it has no address yet.",
      no_key: "it has no key yet.",
      password_address: "its address holds a user name or a password. A key has its own setting.",
      plan: "the plan of its key doesn't include this search.",
      private_address: "it is on the local network, which its settings don't allow.",
      quota: "the searches of its account are used up.",
      rate_limited: "it takes no more searches for the moment.",
      redirected: "it sends requests on to another address ({detail}). Give that one.",
      refused: "it refused the search ({detail}).",
      timeout: "it took too long to answer.",
      unavailable: "it is unavailable ({detail}).",
      unreachable: "it can't be reached ({detail}).",
    },
    runWorking: "Working in steps…",
    runNew: "New answer",
    newsIn: "There is a new answer in another conversation: {title}",
    newsOpen: "Open",
    wait: "Time to wait: {time}.",
    levelOff: "Off",
    levelLow: "Low",
    levelMedium: "Medium",
    levelHigh: "High",
    levelMax: "Maximum",
    effortHint: "The selection menu (summarise, translate…) now uses the thinking effort the model chooses itself. For the quicker answers it gave before, set “Thinking effort: selection menu” to Low in the plugin's settings.",
    gotIt: "Got it",
    noScope: "Open a page with text to ask about it. Questions about everything aren't turned on.",
    notKept: "This conversation is not saved: it is lost when the app is closed.",
    readOnly: "Conversations are not saved on this server any more: you can read this one, but not continue it.",
    chatFull: "This conversation is full ({max} messages). Start a new conversation to go on.",
    questionLong: "A question can have at most {max} characters. Shorten it, or send it in parts.",
    busyNote: "An answer is still being written in this conversation…",
    helpFrom: "From the help of the app: {titles}",
    gone: "No longer available to you",
    loading: "Loading…",
    changing: "Preparing the change…",
    changingMany: "Preparing the changes, {n} so far…",
    settings: "Settings",
    connectionLost: "The connection broke. Checking whether it was done…",
    nothingDone: "The connection broke before the answer was there. Nothing was changed.",
    changesStay: "The connection broke before the answer was there. What was changed before that stays.",
    cutOff: "The connection broke.",
    stillWriting: "Still working on the answer…",
    restarted: "The server was restarted before the answer was finished. Nothing was changed.",
    restartedChanged: "The server was restarted before the answer was finished. What was changed before that stays.",
    lookAgain: "Look again",
    writingAnswer: "Writing the answer…",
    stoppedChanged: "Stopped. What was changed before stays, and can be undone.",
    lookFind: "Searching your pages: «{words}»",
    lookRead: "Reading «{title}»",
    lookTable: "Reading the database «{title}»",
    lookDays: "Reading the rows of {from} to {to}",
    lookDay: "Reading the rows of {day}",
    lookWeb: "Searching the web: «{words}»",
    lookPage: "Reading {host}",
    lookHelp: "Looking in the help",
    lookStopped: "stopped",
    lookedWeb: "Looked up on the web: {hosts}",
    lookedWebNone: "Looked up on the web",
    lookedPages: "Looked into your pages: {n} read",
    lookedRows: "Looked into your databases",
    lookedNone: "Looked into your pages: nothing found",
    lookedHelp: "Looked in the help",
    lookedTried: "Tried to look it up",
    seconds: "{n} s",
    lookFailedWeb: "The web search didn't work: {reason}",
    lookFailedWebOnly: "The web search didn't work",
    lookNothingWeb: "Nothing found on the web for «{words}»",
    lookNothingFind: "Nothing found in your pages for «{words}»",
    lookPageFailed: "{host}: {reason}",
    lookRefused: "Not looked up on the web: you said no",
    lookFailed: "{what}: {reason}",
    lookWhy: {
      web_off: "the web is turned off on this server",
      no_service: "no search service is set up",
      failed: "it didn't work",
      nothing: "nothing found",
      limit: "too many lookups for now",
      unknown: "there is no such thing to look into",
      refused: "not within what may be read here",
    },
    pageWhy: {
      refused: "refused by the site",
      gone: "not found on the site",
      slow: "took too long",
      notWeb: "not a web page",
      notAllowed: "outside the allowed websites",
      empty: "no text to read",
      unreadable: "couldn't be read",
    },
    inPart: "read in part",
    alsoFound: "Also found:",
    rowsRead: "Rows: {n}",
    notLooked: "Not looked up on the web.",
    leaveAsk: "Open this address in a new tab?\n\n{url}",
    consentTitle: "Look this up on the web?",
    consentSearch: "Search for: {words}",
    consentPages: "Read: {hosts}",
    consentGoes: "These words go to the search service {host}.",
    consentGoesAny: "These words go to the search service.",
    consentWorded: "The assistant words its searches itself, after reading what you asked about.",
    consentCovers: "Yes counts for this conversation. Always: for all; the chat's settings take it back.",
    yes: "Yes",
    always: "Always",
    no: "No",
    alwaysOffer: "Look things up on the web without asking from now on?",
    keepAsking: "Keep asking",
    consentGone: "The assistant no longer waits for this answer.",
    changedStays: "What was changed stays. Ask again only for what is missing.",
    askAgain: "Ask again",
    askHelloLooks: "Ask anything: the assistant looks into your pages and databases.",
    askHelloWeb: "Ask anything: the assistant looks into your pages and databases, and on the web when you allow it.",
    w1: "Look up a pancake recipe on the web",
    lookedSent: "What it looks up for an answer (pages and rows) is sent too.",
    lookedSentWeb: "What it looks up for an answer (pages, rows, web pages) is sent too.",
    searchSent: "Web searches go to {host}.",
    webSetting: "Looking things up on the web",
    webAsk: "Ask first",
    webAlways: "Always allow",
    webHere: "Allowed in this conversation",
    takeBack: "Take back",
  },
  fr: {
    menu: "IA",
    summarize: "Résumer",
    translate: "Traduire en…",
    improve: "Améliorer le style",
    continue: "Continuer",
    ask: "Demander…",
    titles: { summarize: "Résumé", translate: "Traduction", improve: "Style amélioré", continue: "Suite", ask: "Réponse" },
    sentTo: "Le texte sélectionné est envoyé à {name} ({model}).",
    sentToLocal: "Le texte sélectionné est envoyé au modèle de {host} ({model}).",
    notConfigured: "Pas encore configuré : un administrateur doit saisir une clé dans Administration › Plugins.",
    usage: "{used} demandes sur {limit} utilisées aujourd'hui.",
    language: "Langue",
    languageHint: "English, Deutsch, 日本語…",
    question: "Votre question sur la sélection",
    questionHint: "Quelles dates sont citées ? Le ton est-il trop formel ?…",
    send: "Envoyer",
    sendTranslate: "Traduire",
    writing: "Rédaction…",
    thinking: "Réflexion…",
    stop: "Arrêter",
    replace: "Remplacer",
    insertBelow: "Insérer en dessous",
    insert: "Insérer",
    retry: "Réessayer",
    discard: "Ignorer",
    close: "Fermer",
    stopped: "Arrêté.",
    stopping: "Arrêt en cours…",
    stoppingLater: "Arrêt dès que la connexion sera rétablie…",
    stoppedLate: "Arrêté trop tard : la réponse était déjà terminée.",
    empty: "Le modèle n'a rien répondu.",
    escape: "Échap pour fermer",
    chat: "Assistant IA",
    chatHello: "Posez une question sur cette page : un résumé, ce qui reste à faire, un brouillon à ajouter…",
    chatHint: "Une question sur cette page…",
    chatSent: "Cette page est envoyée à {name} ({model}) avec chaque question.",
    chatSentLocal: "Cette page est envoyée au modèle de {host} ({model}) avec chaque question.",
    chatCut: "Seul le début de la page est envoyé ({max} caractères).",
    noteAbout: "Ce qui est envoyé, et où",
    insertPage: "Insérer dans la page",
    copy: "Copier",
    copied: "Copié",
    copyFailed: "Le navigateur n'a pas permis la copie. Sélectionnez le texte et copiez-le vous-même.",
    newChat: "Nouvelle conversation",
    you: "Vous",
    s1: "Résume cette page",
    s2: "Que reste-t-il à faire ?",
    s3: "Propose un plan pour cette page",
    s4: "Écris une conclusion",
    scopePage: "Cette page",
    scopeAll: "Tout l'espace",
    scopeLabel: "Questions sur",
    askHello: "Posez une question sur les pages que vous pouvez lire : l'assistant cherche les passages qui y répondent et cite les pages.",
    askHint: "Une question sur vos pages…",
    askSent: "Seuls les passages qui y répondent sont envoyés à {name} ({model}) avec chaque question.",
    askSentLocal: "Seuls les passages qui y répondent sont envoyés au modèle de {host} ({model}) avec chaque question.",
    indexWords: "{n} pages indexées, recherche par les mots.",
    indexMeaning: "{n} pages indexées, recherche par les mots et par le sens.",
    indexing: "{n} pages, indexation par le sens en cours…",
    indexError: "Recherche par le sens : {error}",
    sources: "Sources",
    a1: "Quelles tâches restent à faire ?",
    a2: "Qu'a-t-on décidé aux dernières réunions ?",
    a3: "Quelles pages parlent du budget ?",
    history: "Historique",
    historyTitle: "Conversations",
    historyHere: "Sur cette page",
    historyOther: "Autres conversations",
    historyEmpty: "Aucune conversation enregistrée pour l'instant.",
    historyOff: "Les conversations ne sont plus enregistrées sur ce serveur. Vous pouvez encore lire et supprimer celles qui restent.",
    historyNone: "Les conversations ne sont pas enregistrées sur ce serveur.",
    historyDays: "Les conversations sans nouveau message depuis {days} jours sont supprimées.",
    back: "Retour",
    rename: "Renommer",
    renamePrompt: "Nom de la conversation",
    delete: "Supprimer",
    deleteConfirm: "Supprimer cette conversation et ses réponses ?",
    deleteAll: "Tout supprimer",
    deleteAllConfirm: "Supprimer toutes vos conversations avec l'assistant, sur toutes les pages ? Cette action est irréversible.",
    untitled: "Conversation sans titre",
    untitledPage: "Page sans titre",
    effortLabel: "Effort",
    effortDefault: "Standard",
    effortFast: "Rapide",
    effortThorough: "Approfondi",
    effortMax: "Maximum",
    effortNote: "Effort : {level}",
    webError: "Service de recherche {host} : {error}",
    searchErrors: {
      bad_address: "son adresse est illisible. Elle commence par https:// ou http://.",
      bad_answer: "sa réponse est inutilisable.",
      engines: "aucun de ses moteurs de recherche n'a répondu ({detail}).",
      json_off: "il a refusé la recherche. Son settings.yml doit indiquer « json » sous search.formats.",
      key: "il demande une clé, ou a refusé celle qui lui a été donnée.",
      limiter: "il n'accepte plus de recherches pour le moment. Si cela persiste, son limiter.toml doit laisser passer ce serveur (pass_ip).",
      no_address: "il n'a pas encore d'adresse.",
      no_key: "il n'a pas encore de clé.",
      password_address: "son adresse contient un nom d'utilisateur ou un mot de passe. Une clé a son propre réglage.",
      plan: "la formule de sa clé ne comprend pas cette recherche.",
      private_address: "il se trouve sur le réseau local, ce que ses réglages n'autorisent pas.",
      quota: "les recherches de son compte sont épuisées.",
      rate_limited: "il n'accepte plus de recherches pour le moment.",
      redirected: "il renvoie les demandes vers une autre adresse ({detail}). Indiquez celle-ci.",
      refused: "il a refusé la recherche ({detail}).",
      timeout: "il a mis trop de temps à répondre.",
      unavailable: "il est indisponible ({detail}).",
      unreachable: "il est injoignable ({detail}).",
    },
    runWorking: "Traitement par étapes…",
    runNew: "Nouvelle réponse",
    newsIn: "Il y a une nouvelle réponse dans une autre conversation : {title}",
    newsOpen: "Ouvrir",
    wait: "Temps d'attente : {time}.",
    levelOff: "Désactivé",
    levelLow: "Faible",
    levelMedium: "Moyen",
    levelHigh: "Élevé",
    levelMax: "Maximum",
    effortHint: "Le menu de la sélection (résumer, traduire…) utilise désormais l'effort de réflexion que le modèle choisit lui-même. Pour retrouver les réponses plus rapides d'avant, réglez « Effort de réflexion : menu de la sélection » sur Faible dans les réglages du plugin.",
    gotIt: "Compris",
    noScope: "Ouvrez une page avec du texte pour poser une question à son sujet. Les questions sur tout l'espace ne sont pas activées.",
    notKept: "Cette conversation n'est pas enregistrée : elle est perdue à la fermeture de l'application.",
    readOnly: "Les conversations ne sont plus enregistrées sur ce serveur : vous pouvez lire celle-ci, mais pas la poursuivre.",
    chatFull: "Cette conversation est pleine ({max} messages). Commencez une nouvelle conversation pour continuer.",
    questionLong: "Une question ne peut pas dépasser {max} caractères. Raccourcissez-la ou envoyez-la en plusieurs fois.",
    busyNote: "Une réponse est encore en cours d'écriture dans cette conversation…",
    helpFrom: "Tiré de l'aide de l'application : {titles}",
    gone: "Vous n'y avez plus accès",
    loading: "Chargement…",
    changing: "Préparation de la modification…",
    changingMany: "Préparation des modifications, {n} jusqu'ici…",
    settings: "Réglages",
    connectionLost: "La connexion a été coupée. Vérification de ce qui a été fait…",
    nothingDone: "La connexion a été coupée avant l'arrivée de la réponse. Rien n'a été modifié.",
    changesStay: "La connexion a été coupée avant l'arrivée de la réponse. Ce qui a été modifié avant reste.",
    cutOff: "La connexion a été coupée.",
    stillWriting: "La réponse est encore en préparation…",
    restarted: "Le serveur a redémarré avant que la réponse soit terminée. Rien n'a été modifié.",
    restartedChanged: "Le serveur a redémarré avant que la réponse soit terminée. Ce qui a été modifié avant reste.",
    lookAgain: "Chercher à nouveau",
    writingAnswer: "Rédaction de la réponse…",
    stoppedChanged: "Arrêté. Ce qui a été modifié avant reste, et peut être annulé.",
    lookFind: "Recherche dans vos pages : « {words} »",
    lookRead: "Lecture de « {title} »",
    lookTable: "Lecture de la base de données « {title} »",
    lookDays: "Lecture des lignes du {from} au {to}",
    lookDay: "Lecture des lignes du {day}",
    lookWeb: "Recherche sur le web : « {words} »",
    lookPage: "Lecture de {host}",
    lookHelp: "Consultation de l'aide",
    lookStopped: "arrêté",
    lookedWeb: "Recherché sur le web : {hosts}",
    lookedWebNone: "Recherché sur le web",
    lookedPages: "Recherché dans vos pages (lues : {n})",
    lookedRows: "Recherché dans vos bases de données",
    lookedNone: "Recherché dans vos pages : aucun résultat",
    lookedHelp: "Aide consultée",
    lookedTried: "Recherche tentée",
    seconds: "{n} s",
    lookFailedWeb: "La recherche sur le web a échoué : {reason}",
    lookFailedWebOnly: "La recherche sur le web a échoué",
    lookNothingWeb: "Aucun résultat sur le web pour « {words} »",
    lookNothingFind: "Aucun résultat dans vos pages pour « {words} »",
    lookPageFailed: "{host} : {reason}",
    lookRefused: "Pas de recherche sur le web : vous avez dit non",
    lookFailed: "{what} : {reason}",
    lookWhy: {
      web_off: "le web est désactivé sur ce serveur",
      no_service: "aucun service de recherche n'est configuré",
      failed: "cela n'a pas fonctionné",
      nothing: "aucun résultat",
      limit: "trop de recherches pour le moment",
      unknown: "cela n'existe pas ici",
      refused: "cela ne peut pas être lu ici",
    },
    pageWhy: {
      refused: "refusée par le site",
      gone: "introuvable sur le site",
      slow: "réponse trop lente",
      notWeb: "pas une page web",
      notAllowed: "hors des sites web autorisés",
      empty: "aucun texte à lire",
      unreadable: "illisible",
    },
    inPart: "lue en partie",
    alsoFound: "Également trouvé :",
    rowsRead: "Lignes : {n}",
    notLooked: "Pas de recherche sur le web.",
    leaveAsk: "Ouvrir cette adresse dans un nouvel onglet ?\n\n{url}",
    consentTitle: "Chercher cela sur le web ?",
    consentSearch: "Rechercher : {words}",
    consentPages: "Lire : {hosts}",
    consentGoes: "Ces mots sont envoyés au service de recherche {host}.",
    consentGoesAny: "Ces mots sont envoyés au service de recherche.",
    consentWorded: "L'assistant formule lui-même ses recherches, après avoir lu ce dont il s'agit.",
    consentCovers: "« Oui » vaut pour cette conversation, « Toujours » pour toutes. Vous pouvez revenir dessus dans les réglages du chat.",
    yes: "Oui",
    always: "Toujours",
    no: "Non",
    alwaysOffer: "Chercher désormais sur le web sans demander ?",
    keepAsking: "Toujours me demander",
    consentGone: "L'assistant n'attend plus cette réponse.",
    changedStays: "Ce qui a été modifié reste. Ne redemandez que ce qui manque.",
    askAgain: "Reposer la question",
    askHelloLooks: "Posez n'importe quelle question : l'assistant cherche dans vos pages et vos bases de données.",
    askHelloWeb: "Posez n'importe quelle question : l'assistant cherche dans vos pages et vos bases de données, et sur le web si vous l'y autorisez.",
    w1: "Cherche sur le web une recette de crêpes",
    lookedSent: "Ce qu'il consulte pour une réponse (pages et lignes) est envoyé aussi.",
    lookedSentWeb: "Ce qu'il consulte pour une réponse (pages, lignes, pages web) est envoyé aussi.",
    searchSent: "Les recherches sur le web sont envoyées à {host}.",
    webSetting: "Recherches sur le web",
    webAsk: "Demander d'abord",
    webAlways: "Toujours autoriser",
    webHere: "Autorisé dans cette conversation",
    takeBack: "Retirer",
  },
  de: {
    menu: "KI",
    summarize: "Zusammenfassen",
    translate: "Übersetzen in…",
    improve: "Stil verbessern",
    continue: "Fortsetzen",
    ask: "Fragen…",
    titles: { summarize: "Zusammenfassung", translate: "Übersetzung", improve: "Verbesserter Stil", continue: "Fortsetzung", ask: "Antwort" },
    sentTo: "Der ausgewählte Text wird an {name} gesendet ({model}).",
    sentToLocal: "Der ausgewählte Text wird an das Modell unter {host} gesendet ({model}).",
    notConfigured: "Noch nicht eingerichtet: Unter Administration › Plugins muss ein Schlüssel eingegeben werden.",
    usage: "{used} von {limit} Anfragen heute verbraucht.",
    language: "Sprache",
    languageHint: "English, Français, 日本語…",
    question: "Deine Frage zur Auswahl",
    questionHint: "Welche Daten werden genannt? Ist der Ton zu förmlich?…",
    send: "Senden",
    sendTranslate: "Übersetzen",
    writing: "Schreibt…",
    thinking: "Denkt nach…",
    stop: "Stoppen",
    replace: "Ersetzen",
    insertBelow: "Darunter einfügen",
    insert: "Einfügen",
    retry: "Erneut versuchen",
    discard: "Verwerfen",
    close: "Schließen",
    stopped: "Gestoppt.",
    stopping: "Wird gestoppt…",
    stoppingLater: "Wird gestoppt, sobald die Verbindung wieder da ist…",
    stoppedLate: "Zu spät gestoppt: Die Antwort war schon fertig.",
    empty: "Das Modell hat nichts geantwortet.",
    escape: "Esc zum Schließen",
    chat: "KI-Assistent",
    chatHello: "Frag etwas zu dieser Seite: eine Zusammenfassung, was noch zu tun ist, einen Entwurf zum Einfügen…",
    chatHint: "Eine Frage zu dieser Seite…",
    chatSent: "Diese Seite wird mit jeder Frage an {name} gesendet ({model}).",
    chatSentLocal: "Diese Seite wird mit jeder Frage an das Modell unter {host} gesendet ({model}).",
    chatCut: "Nur der Anfang der Seite wird gesendet ({max} Zeichen).",
    noteAbout: "Was wohin gesendet wird",
    insertPage: "In die Seite einfügen",
    copy: "Kopieren",
    copied: "Kopiert",
    copyFailed: "Der Browser hat das Kopieren nicht erlaubt. Markiere den Text und kopiere ihn selbst.",
    newChat: "Neuer Chat",
    you: "Du",
    s1: "Fasse diese Seite zusammen",
    s2: "Was ist noch zu tun?",
    s3: "Schlage eine Gliederung für diese Seite vor",
    s4: "Schreibe ein Fazit",
    scopePage: "Diese Seite",
    scopeAll: "Alles",
    scopeLabel: "Fragen zu",
    askHello: "Frag etwas zu den Seiten, die du lesen darfst: Der Assistent sucht die Abschnitte, die es beantworten, und nennt die Seiten.",
    askHint: "Eine Frage zu deinen Seiten…",
    askSent: "Nur die passenden Abschnitte werden mit jeder Frage an {name} gesendet ({model}).",
    askSentLocal: "Nur die passenden Abschnitte werden mit jeder Frage an das Modell unter {host} gesendet ({model}).",
    indexWords: "{n} Seiten indexiert, Suche nach Wörtern.",
    indexMeaning: "{n} Seiten indexiert, Suche nach Wörtern und Bedeutung.",
    indexing: "{n} Seiten, Indexierung nach Bedeutung läuft…",
    indexError: "Suche nach Bedeutung: {error}",
    sources: "Quellen",
    a1: "Welche Aufgaben sind noch offen?",
    a2: "Was wurde in den letzten Besprechungen entschieden?",
    a3: "Auf welchen Seiten geht es um das Budget?",
    history: "Verlauf",
    historyTitle: "Chats",
    historyHere: "Zu dieser Seite",
    historyOther: "Weitere Chats",
    historyEmpty: "Noch keine gespeicherten Chats.",
    historyOff: "Chats werden auf diesem Server nicht mehr gespeichert. Die vorhandenen kannst du noch lesen und löschen.",
    historyNone: "Chats werden auf diesem Server nicht gespeichert.",
    historyDays: "Chats ohne neue Nachricht seit {days} Tagen werden gelöscht.",
    back: "Zurück",
    rename: "Umbenennen",
    renamePrompt: "Name des Chats",
    delete: "Löschen",
    deleteConfirm: "Diesen Chat und seine Antworten löschen?",
    deleteAll: "Alle löschen",
    deleteAllConfirm: "Alle deine Chats mit dem Assistenten zu allen Seiten löschen? Das lässt sich nicht rückgängig machen.",
    untitled: "Chat ohne Titel",
    untitledPage: "Seite ohne Titel",
    effortLabel: "Aufwand",
    effortDefault: "Standard",
    effortFast: "Schnell",
    effortThorough: "Gründlich",
    effortMax: "Maximal",
    effortNote: "Aufwand: {level}",
    webError: "Suchdienst {host}: {error}",
    searchErrors: {
      bad_address: "Seine Adresse ist ungültig. Sie muss mit https:// oder http:// beginnen.",
      bad_answer: "Er hat keine brauchbare Antwort gegeben.",
      engines: "Keine seiner Suchmaschinen hat geantwortet ({detail}).",
      json_off: "Er hat die Suche abgelehnt. In seiner settings.yml muss „json“ unter search.formats stehen.",
      key: "Er verlangt einen Schlüssel oder hat den angegebenen abgelehnt.",
      limiter: "Er nimmt gerade keine Suchanfragen mehr an. Bleibt das so, muss seine limiter.toml diesen Server durchlassen (pass_ip).",
      no_address: "Er hat noch keine Adresse.",
      no_key: "Er hat noch keinen Schlüssel.",
      password_address: "Seine Adresse enthält einen Benutzernamen oder ein Passwort. Für einen Schlüssel gibt es eine eigene Einstellung.",
      plan: "Der Tarif seines Schlüssels enthält diese Suche nicht.",
      private_address: "Er liegt im lokalen Netzwerk, und das ist in seinen Einstellungen nicht erlaubt.",
      quota: "Das Suchkontingent seines Kontos ist aufgebraucht.",
      rate_limited: "Er nimmt gerade keine Suchanfragen mehr an.",
      redirected: "Er leitet Anfragen an eine andere Adresse weiter ({detail}). Gib diese an.",
      refused: "Er hat die Suche abgelehnt ({detail}).",
      timeout: "Er hat zu lange für die Antwort gebraucht.",
      unavailable: "Er ist nicht verfügbar ({detail}).",
      unreachable: "Er ist nicht erreichbar ({detail}).",
    },
    runWorking: "Arbeitet in Schritten…",
    runNew: "Neue Antwort",
    newsIn: "In einem anderen Chat gibt es eine neue Antwort: {title}",
    newsOpen: "Öffnen",
    wait: "Wartezeit: {time}.",
    levelOff: "Aus",
    levelLow: "Niedrig",
    levelMedium: "Mittel",
    levelHigh: "Hoch",
    levelMax: "Maximal",
    effortHint: "Das Menü der Auswahl (Zusammenfassen, Übersetzen…) nutzt jetzt den Denkaufwand, den das Modell selbst wählt. Möchtest du schnellere Antworten wie früher, stelle in den Einstellungen des Plugins „Denkaufwand: Menü der Auswahl“ auf „Niedrig“.",
    gotIt: "Verstanden",
    noScope: "Öffne eine Seite mit Text, um etwas dazu zu fragen. Fragen zu allem sind nicht eingeschaltet.",
    notKept: "Dieser Chat wird nicht gespeichert: Er geht verloren, wenn du die App schließt.",
    readOnly: "Chats werden auf diesem Server nicht mehr gespeichert: Du kannst diesen lesen, aber nicht fortsetzen.",
    chatFull: "Dieser Chat ist voll ({max} Nachrichten). Beginne einen neuen, um weiterzumachen.",
    questionLong: "Eine Frage darf höchstens {max} Zeichen lang sein. Kürze sie oder sende sie in Teilen.",
    busyNote: "In diesem Chat wird noch eine Antwort geschrieben…",
    helpFrom: "Aus der Hilfe der App: {titles}",
    gone: "Für dich nicht mehr verfügbar",
    loading: "Wird geladen…",
    changing: "Bereitet die Änderung vor…",
    changingMany: "Bereitet die Änderungen vor, bisher {n}…",
    settings: "Einstellungen",
    connectionLost: "Die Verbindung wurde unterbrochen. Es wird geprüft, ob es geklappt hat…",
    nothingDone: "Die Verbindung wurde unterbrochen, bevor die Antwort da war. Es wurde nichts geändert.",
    changesStay: "Die Verbindung wurde unterbrochen, bevor die Antwort da war. Was davor geändert wurde, bleibt.",
    cutOff: "Die Verbindung wurde unterbrochen.",
    stillWriting: "Die Antwort ist noch in Arbeit…",
    restarted: "Der Server wurde neu gestartet, bevor die Antwort fertig war. Es wurde nichts geändert.",
    restartedChanged: "Der Server wurde neu gestartet, bevor die Antwort fertig war. Was davor geändert wurde, bleibt.",
    lookAgain: "Noch einmal nachsehen",
    writingAnswer: "Schreibt die Antwort…",
    stoppedChanged: "Gestoppt. Was davor geändert wurde, bleibt und lässt sich rückgängig machen.",
    lookFind: "Durchsucht deine Seiten: „{words}“",
    lookRead: "Liest „{title}“",
    lookTable: "Liest die Datenbank „{title}“",
    lookDays: "Liest die Zeilen vom {from} bis {to}",
    lookDay: "Liest die Zeilen vom {day}",
    lookWeb: "Sucht im Web: „{words}“",
    lookPage: "Liest {host}",
    lookHelp: "Sieht in der Hilfe nach",
    lookStopped: "gestoppt",
    lookedWeb: "Im Web nachgesehen: {hosts}",
    lookedWebNone: "Im Web nachgesehen",
    lookedPages: "Auf deinen Seiten nachgesehen: {n} gelesen",
    lookedRows: "In deinen Datenbanken nachgesehen",
    lookedNone: "Auf deinen Seiten nachgesehen: nichts gefunden",
    lookedHelp: "In der Hilfe nachgesehen",
    lookedTried: "Nachsehen versucht",
    seconds: "{n} s",
    lookFailedWeb: "Die Websuche hat nicht funktioniert: {reason}",
    lookFailedWebOnly: "Die Websuche hat nicht funktioniert",
    lookNothingWeb: "Im Web nichts gefunden zu „{words}“",
    lookNothingFind: "Auf deinen Seiten nichts gefunden zu „{words}“",
    lookPageFailed: "{host}: {reason}",
    lookRefused: "Nicht im Web nachgesehen: Du hast Nein gesagt",
    lookFailed: "{what}: {reason}",
    lookWhy: {
      web_off: "das Web ist auf diesem Server ausgeschaltet",
      no_service: "es ist kein Suchdienst eingerichtet",
      failed: "es hat nicht funktioniert",
      nothing: "nichts gefunden",
      limit: "gerade zu viele Anfragen",
      unknown: "das gibt es hier nicht",
      refused: "das darf hier nicht gelesen werden",
    },
    pageWhy: {
      refused: "von der Website abgelehnt",
      gone: "auf der Website nicht gefunden",
      slow: "hat zu lange gedauert",
      notWeb: "keine Webseite",
      notAllowed: "außerhalb der erlaubten Websites",
      empty: "kein lesbarer Text",
      unreadable: "konnte nicht gelesen werden",
    },
    inPart: "nur teilweise gelesen",
    alsoFound: "Außerdem gefunden:",
    rowsRead: "Zeilen: {n}",
    notLooked: "Nicht im Web nachgesehen.",
    leaveAsk: "Diese Adresse in einem neuen Tab öffnen?\n\n{url}",
    consentTitle: "Im Web nachsehen?",
    consentSearch: "Suchen nach: {words}",
    consentPages: "Lesen: {hosts}",
    consentGoes: "Diese Suchbegriffe gehen an den Suchdienst {host}.",
    consentGoesAny: "Diese Suchbegriffe gehen an den Suchdienst.",
    consentWorded: "Der Assistent formuliert seine Suchen selbst, nachdem er gelesen hat, worum es geht.",
    consentCovers: "„Ja“ gilt für diesen Chat, „Immer“ für alle. In den Einstellungen des Chats kannst du es zurücknehmen.",
    yes: "Ja",
    always: "Immer",
    no: "Nein",
    alwaysOffer: "Künftig ohne Nachfrage im Web nachsehen?",
    keepAsking: "Weiterhin nachfragen",
    consentGone: "Der Assistent wartet nicht mehr auf diese Antwort.",
    changedStays: "Was geändert wurde, bleibt. Frag nur noch nach dem, was fehlt.",
    askAgain: "Noch einmal fragen",
    askHelloLooks: "Frag, was du willst: Der Assistent sieht auf deinen Seiten und in deinen Datenbanken nach.",
    askHelloWeb: "Frag, was du willst: Der Assistent sieht auf deinen Seiten, in deinen Datenbanken und, wenn du es erlaubst, im Web nach.",
    w1: "Such im Web ein Rezept für Pfannkuchen",
    lookedSent: "Was der Assistent für eine Antwort nachschlägt (Seiten und Zeilen), wird ebenfalls gesendet.",
    lookedSentWeb: "Was der Assistent für eine Antwort nachschlägt (Seiten, Zeilen, Webseiten), wird ebenfalls gesendet.",
    searchSent: "Websuchen gehen an {host}.",
    webSetting: "Im Web nachsehen",
    webAsk: "Zuerst fragen",
    webAlways: "Immer erlauben",
    webHere: "In diesem Chat erlaubt",
    takeBack: "Zurücknehmen",
  },
  es: {
    menu: "IA",
    summarize: "Resumir",
    translate: "Traducir al…",
    improve: "Mejorar la redacción",
    continue: "Continuar",
    ask: "Preguntar…",
    titles: { summarize: "Resumen", translate: "Traducción", improve: "Redacción mejorada", continue: "Continuación", ask: "Respuesta" },
    sentTo: "El texto seleccionado se envía a {name} ({model}).",
    sentToLocal: "El texto seleccionado se envía al modelo de {host} ({model}).",
    notConfigured: "Aún no configurado: un administrador debe introducir una clave en Administración › Plugins.",
    usage: "{used} de {limit} solicitudes usadas hoy.",
    language: "Idioma",
    languageHint: "English, Deutsch, 日本語…",
    question: "Tu pregunta sobre la selección",
    questionHint: "¿Qué fechas se mencionan? ¿Es el tono demasiado formal?…",
    send: "Enviar",
    sendTranslate: "Traducir",
    writing: "Escribiendo…",
    thinking: "Pensando…",
    stop: "Detener",
    replace: "Reemplazar",
    insertBelow: "Insertar debajo",
    insert: "Insertar",
    retry: "Reintentar",
    discard: "Descartar",
    close: "Cerrar",
    stopped: "Detenido.",
    stopping: "Deteniendo…",
    stoppingLater: "Se detendrá en cuanto vuelva la conexión…",
    stoppedLate: "Se pulsó Detener demasiado tarde: la respuesta ya estaba terminada.",
    empty: "El modelo no respondió nada.",
    escape: "Esc para cerrar",
    chat: "Asistente de IA",
    chatHello: "Pregunta lo que quieras sobre esta página: un resumen, lo que queda por hacer, un borrador para añadir…",
    chatHint: "Sobre esta página…",
    chatSent: "Esta página se envía a {name} ({model}) con cada pregunta.",
    chatSentLocal: "Esta página se envía al modelo de {host} ({model}) con cada pregunta.",
    chatCut: "Solo se envía el principio de la página ({max} caracteres).",
    noteAbout: "Qué se envía y adónde",
    insertPage: "Insertar en la página",
    copy: "Copiar",
    copied: "Copiado",
    copyFailed: "El navegador no ha permitido copiar. Selecciona el texto y cópialo a mano.",
    newChat: "Nueva conversación",
    you: "Tú",
    s1: "Resume esta página",
    s2: "¿Qué queda por hacer?",
    s3: "Propón un esquema para esta página",
    s4: "Escribe una conclusión",
    scopePage: "Esta página",
    scopeAll: "Todo",
    scopeLabel: "Preguntas sobre",
    askHello: "Pregunta lo que quieras sobre las páginas que puedes leer: el asistente busca los pasajes que responden y cita las páginas.",
    askHint: "Una pregunta sobre tus páginas…",
    askSent: "Solo los pasajes que responden se envían a {name} ({model}) con cada pregunta.",
    askSentLocal: "Solo los pasajes que responden se envían al modelo de {host} ({model}) con cada pregunta.",
    indexWords: "{n} páginas indexadas, búsqueda por palabras.",
    indexMeaning: "{n} páginas indexadas, búsqueda por palabras y por significado.",
    indexing: "{n} páginas, indexación por significado en curso…",
    indexError: "Búsqueda por significado: {error}",
    sources: "Fuentes",
    a1: "¿Qué tareas siguen pendientes?",
    a2: "¿Qué se decidió en las últimas reuniones?",
    a3: "¿Qué páginas hablan del presupuesto?",
    history: "Historial",
    historyTitle: "Conversaciones",
    historyHere: "Sobre esta página",
    historyOther: "Otras conversaciones",
    historyEmpty: "Aún no hay conversaciones guardadas.",
    historyOff: "Las conversaciones ya no se guardan en este servidor. Aún puedes leer y eliminar las que quedan.",
    historyNone: "Las conversaciones no se guardan en este servidor.",
    historyDays: "Las conversaciones sin mensajes nuevos desde hace {days} días se eliminan.",
    back: "Atrás",
    rename: "Renombrar",
    renamePrompt: "Nombre de la conversación",
    delete: "Eliminar",
    deleteConfirm: "¿Eliminar esta conversación y sus respuestas?",
    deleteAll: "Eliminar todas",
    deleteAllConfirm: "¿Eliminar todas tus conversaciones con el asistente, de todas las páginas? No se puede deshacer.",
    untitled: "Conversación sin título",
    untitledPage: "Página sin título",
    effortLabel: "Esfuerzo",
    effortDefault: "Estándar",
    effortFast: "Rápido",
    effortThorough: "A fondo",
    effortMax: "Máximo",
    effortNote: "Esfuerzo: {level}",
    webError: "Servicio de búsqueda {host}: {error}",
    searchErrors: {
      bad_address: "su dirección no se puede leer. Empieza por https:// o http://.",
      bad_answer: "su respuesta no se puede usar.",
      engines: "ninguno de sus motores de búsqueda respondió ({detail}).",
      json_off: "rechazó la búsqueda. Su settings.yml debe incluir «json» en search.formats.",
      key: "pide una clave, o rechazó la que se le dio.",
      limiter: "por el momento no acepta más búsquedas. Si sigue así, su limiter.toml debe dejar pasar a este servidor (pass_ip).",
      no_address: "todavía no tiene dirección.",
      no_key: "todavía no tiene clave.",
      password_address: "su dirección contiene un nombre de usuario o una contraseña. Una clave tiene su propio ajuste.",
      plan: "el plan de su clave no incluye esta búsqueda.",
      private_address: "está en la red local, algo que sus ajustes no permiten.",
      quota: "las búsquedas de su cuenta están agotadas.",
      rate_limited: "por el momento no acepta más búsquedas.",
      redirected: "reenvía las solicitudes a otra dirección ({detail}). Indica esa.",
      refused: "rechazó la búsqueda ({detail}).",
      timeout: "tardó demasiado en responder.",
      unavailable: "no está disponible ({detail}).",
      unreachable: "no se puede contactar con él ({detail}).",
    },
    runWorking: "Trabajando por pasos…",
    runNew: "Respuesta nueva",
    newsIn: "Hay una respuesta nueva en otra conversación: {title}",
    newsOpen: "Abrir",
    wait: "Tiempo de espera: {time}.",
    levelOff: "Desactivado",
    levelLow: "Bajo",
    levelMedium: "Medio",
    levelHigh: "Alto",
    levelMax: "Máximo",
    effortHint: "El menú de la selección (resumir, traducir…) usa ahora el esfuerzo de razonamiento que elige el propio modelo. Para recuperar las respuestas más rápidas de antes, pon «Esfuerzo de razonamiento: menú de la selección» en Bajo en los ajustes del plugin.",
    gotIt: "Entendido",
    noScope: "Abre una página con texto para preguntar sobre ella. Las preguntas sobre todo no están activadas.",
    notKept: "Esta conversación no se guarda: se pierde al cerrar la aplicación.",
    readOnly: "Las conversaciones ya no se guardan en este servidor: puedes leer esta, pero no continuarla.",
    chatFull: "Esta conversación está llena ({max} mensajes). Empieza una conversación nueva para continuar.",
    questionLong: "Una pregunta puede tener como máximo {max} caracteres. Acórtala o envíala por partes.",
    busyNote: "Todavía se está escribiendo una respuesta en esta conversación…",
    helpFrom: "De la ayuda de la aplicación: {titles}",
    gone: "Ya no está disponible para ti",
    loading: "Cargando…",
    changing: "Preparando el cambio…",
    changingMany: "Preparando los cambios, {n} hasta ahora…",
    settings: "Ajustes",
    connectionLost: "Se ha cortado la conexión. Comprobando si se hizo…",
    nothingDone: "Se cortó la conexión antes de que llegara la respuesta. No se ha cambiado nada.",
    changesStay: "Se cortó la conexión antes de que llegara la respuesta. Lo que se cambió antes se mantiene.",
    cutOff: "Se ha cortado la conexión.",
    stillWriting: "Todavía se está preparando la respuesta…",
    restarted: "El servidor se reinició antes de terminar la respuesta. No se ha cambiado nada.",
    restartedChanged: "El servidor se reinició antes de terminar la respuesta. Lo que se cambió antes se mantiene.",
    lookAgain: "Volver a buscar",
    writingAnswer: "Escribiendo la respuesta…",
    stoppedChanged: "Detenido. Lo que se cambió antes se mantiene, y se puede deshacer.",
    lookFind: "Buscando en tus páginas: «{words}»",
    lookRead: "Leyendo «{title}»",
    lookTable: "Leyendo la base de datos «{title}»",
    lookDays: "Leyendo las filas del {from} al {to}",
    lookDay: "Leyendo las filas del {day}",
    lookWeb: "Buscando en la web: «{words}»",
    lookPage: "Leyendo {host}",
    lookHelp: "Consultando la ayuda",
    lookStopped: "detenido",
    lookedWeb: "Consultado en la web: {hosts}",
    lookedWebNone: "Consultado en la web",
    lookedPages: "Consultado en tus páginas (leídas: {n})",
    lookedRows: "Consultado en tus bases de datos",
    lookedNone: "Consultado en tus páginas: no se encontró nada",
    lookedHelp: "Ayuda consultada",
    lookedTried: "Se intentó consultar",
    seconds: "{n} s",
    lookFailedWeb: "La búsqueda en la web no funcionó: {reason}",
    lookFailedWebOnly: "La búsqueda en la web no funcionó",
    lookNothingWeb: "No se encontró nada en la web sobre «{words}»",
    lookNothingFind: "No se encontró nada en tus páginas sobre «{words}»",
    lookPageFailed: "{host}: {reason}",
    lookRefused: "No se consultó la web: dijiste que no",
    lookFailed: "{what}: {reason}",
    lookWhy: {
      web_off: "la web está desactivada en este servidor",
      no_service: "no hay ningún servicio de búsqueda configurado",
      failed: "no funcionó",
      nothing: "no se encontró nada",
      limit: "demasiadas consultas por ahora",
      unknown: "eso no existe aquí",
      refused: "eso no se puede leer aquí",
    },
    pageWhy: {
      refused: "rechazada por el sitio",
      gone: "no se encontró en el sitio",
      slow: "tardó demasiado",
      notWeb: "no es una página web",
      notAllowed: "fuera de los sitios web permitidos",
      empty: "sin texto que leer",
      unreadable: "no se pudo leer",
    },
    inPart: "leída en parte",
    alsoFound: "También se encontró:",
    rowsRead: "Filas: {n}",
    notLooked: "No se consultó la web.",
    leaveAsk: "¿Abrir esta dirección en una pestaña nueva?\n\n{url}",
    consentTitle: "¿Buscar esto en la web?",
    consentSearch: "Buscar: {words}",
    consentPages: "Leer: {hosts}",
    consentGoes: "Estas palabras se envían al servicio de búsqueda {host}.",
    consentGoesAny: "Estas palabras se envían al servicio de búsqueda.",
    consentWorded: "El asistente redacta él mismo sus búsquedas, después de leer de qué se trata.",
    consentCovers: "«Sí» vale para esta conversación y «Siempre», para todas. Puedes retirarlo en los ajustes del chat.",
    yes: "Sí",
    always: "Siempre",
    no: "No",
    alwaysOffer: "¿Buscar en la web sin preguntar a partir de ahora?",
    keepAsking: "Seguir preguntándome",
    consentGone: "El asistente ya no espera esta respuesta.",
    changedStays: "Lo que se cambió se mantiene. Vuelve a pedir solo lo que falta.",
    askAgain: "Preguntar de nuevo",
    askHelloLooks: "Pregunta lo que quieras: el asistente busca en tus páginas y bases de datos.",
    askHelloWeb: "Pregunta lo que quieras: el asistente busca en tus páginas y bases de datos, y en la web si se lo permites.",
    w1: "Busca en la web una receta de tortitas",
    lookedSent: "Lo que consulta para una respuesta (páginas y filas) también se envía.",
    lookedSentWeb: "Lo que consulta para una respuesta (páginas, filas, páginas web) también se envía.",
    searchSent: "Las búsquedas en la web se envían a {host}.",
    webSetting: "Consultas en la web",
    webAsk: "Preguntar antes",
    webAlways: "Permitir siempre",
    webHere: "Permitido en esta conversación",
    takeBack: "Retirar",
  },
  it: {
    menu: "IA",
    summarize: "Riassumi",
    translate: "Traduci in…",
    improve: "Migliora lo stile",
    continue: "Continua",
    ask: "Chiedi…",
    titles: { summarize: "Riassunto", translate: "Traduzione", improve: "Stile migliorato", continue: "Seguito", ask: "Risposta" },
    sentTo: "Il testo selezionato viene inviato a {name} ({model}).",
    sentToLocal: "Il testo selezionato viene inviato al modello su {host} ({model}).",
    notConfigured: "Non ancora configurato: un amministratore deve inserire una chiave in Amministrazione › Plugin.",
    usage: "{used} richieste su {limit} usate oggi.",
    language: "Lingua",
    languageHint: "English, Deutsch, 日本語…",
    question: "La tua domanda sulla selezione",
    questionHint: "Quali date sono citate? Il tono è troppo formale?…",
    send: "Invia",
    sendTranslate: "Traduci",
    writing: "Sta scrivendo…",
    thinking: "Sta pensando…",
    stop: "Ferma",
    replace: "Sostituisci",
    insertBelow: "Inserisci sotto",
    insert: "Inserisci",
    retry: "Riprova",
    discard: "Scarta",
    close: "Chiudi",
    stopped: "Fermato.",
    stopping: "Arresto in corso…",
    stoppingLater: "Arresto appena torna la connessione…",
    stoppedLate: "Fermato troppo tardi: la risposta era già terminata.",
    empty: "Il modello non ha risposto nulla.",
    escape: "Esc per chiudere",
    chat: "Assistente IA",
    chatHello: "Chiedi qualsiasi cosa su questa pagina: un riassunto, cosa resta da fare, una bozza da aggiungere…",
    chatHint: "Una domanda su questa pagina…",
    chatSent: "Questa pagina viene inviata a {name} ({model}) con ogni domanda.",
    chatSentLocal: "Questa pagina viene inviata al modello su {host} ({model}) con ogni domanda.",
    chatCut: "Viene inviato solo l'inizio della pagina ({max} caratteri).",
    noteAbout: "Cosa viene inviato, e dove",
    insertPage: "Inserisci nella pagina",
    copy: "Copia",
    copied: "Copiato",
    copyFailed: "Il browser non ha consentito la copia. Seleziona il testo e copialo a mano.",
    newChat: "Nuova conversazione",
    you: "Tu",
    s1: "Riassumi questa pagina",
    s2: "Cosa resta da fare?",
    s3: "Proponi una struttura per questa pagina",
    s4: "Scrivi una conclusione",
    scopePage: "Questa pagina",
    scopeAll: "Tutto",
    scopeLabel: "Domande su",
    askHello: "Chiedi qualsiasi cosa sulle pagine che puoi leggere: l'assistente cerca i passaggi che rispondono e cita le pagine.",
    askHint: "Una domanda sulle tue pagine…",
    askSent: "Solo i passaggi che rispondono vengono inviati a {name} ({model}) con ogni domanda.",
    askSentLocal: "Solo i passaggi che rispondono vengono inviati al modello di {host} ({model}) con ogni domanda.",
    indexWords: "{n} pagine indicizzate, ricerca per parole.",
    indexMeaning: "{n} pagine indicizzate, ricerca per parole e per significato.",
    indexing: "{n} pagine, indicizzazione per significato in corso…",
    indexError: "Ricerca per significato: {error}",
    sources: "Fonti",
    a1: "Quali attività sono ancora da fare?",
    a2: "Cosa si è deciso nelle ultime riunioni?",
    a3: "Quali pagine parlano del budget?",
    history: "Cronologia",
    historyTitle: "Conversazioni",
    historyHere: "Su questa pagina",
    historyOther: "Altre conversazioni",
    historyEmpty: "Ancora nessuna conversazione salvata.",
    historyOff: "Le conversazioni non vengono più salvate su questo server. Puoi ancora leggere ed eliminare quelle rimaste.",
    historyNone: "Le conversazioni non vengono salvate su questo server.",
    historyDays: "Le conversazioni senza nuovi messaggi da {days} giorni vengono eliminate.",
    back: "Indietro",
    rename: "Rinomina",
    renamePrompt: "Nome della conversazione",
    delete: "Elimina",
    deleteConfirm: "Eliminare questa conversazione e le sue risposte?",
    deleteAll: "Elimina tutte",
    deleteAllConfirm: "Eliminare tutte le tue conversazioni con l'assistente, su tutte le pagine? Non si può annullare.",
    untitled: "Conversazione senza titolo",
    untitledPage: "Pagina senza titolo",
    effortLabel: "Impegno",
    effortDefault: "Standard",
    effortFast: "Veloce",
    effortThorough: "A fondo",
    effortMax: "Massimo",
    effortNote: "Impegno: {level}",
    webError: "Servizio di ricerca {host}: {error}",
    searchErrors: {
      bad_address: "il suo indirizzo non è leggibile. Inizia con https:// o http://.",
      bad_answer: "la sua risposta non è utilizzabile.",
      engines: "nessuno dei suoi motori di ricerca ha risposto ({detail}).",
      json_off: "ha rifiutato la ricerca. Il suo settings.yml deve indicare «json» in search.formats.",
      key: "chiede una chiave, o ha rifiutato quella fornita.",
      limiter: "per il momento non accetta altre ricerche. Se continua, il suo limiter.toml deve lasciar passare questo server (pass_ip).",
      no_address: "non ha ancora un indirizzo.",
      no_key: "non ha ancora una chiave.",
      password_address: "il suo indirizzo contiene un nome utente o una password. Una chiave ha una sua impostazione.",
      plan: "il piano della sua chiave non comprende questa ricerca.",
      private_address: "si trova sulla rete locale, cosa che le sue impostazioni non consentono.",
      quota: "le ricerche del suo account sono esaurite.",
      rate_limited: "per il momento non accetta altre ricerche.",
      redirected: "inoltra le richieste a un altro indirizzo ({detail}). Indica quello.",
      refused: "ha rifiutato la ricerca ({detail}).",
      timeout: "ha impiegato troppo tempo a rispondere.",
      unavailable: "non è disponibile ({detail}).",
      unreachable: "non è raggiungibile ({detail}).",
    },
    runWorking: "Lavoro passo per passo…",
    runNew: "Nuova risposta",
    newsIn: "C'è una nuova risposta in un'altra conversazione: {title}",
    newsOpen: "Apri",
    wait: "Tempo di attesa: {time}.",
    levelOff: "Disattivato",
    levelLow: "Basso",
    levelMedium: "Medio",
    levelHigh: "Alto",
    levelMax: "Massimo",
    effortHint: "Il menu della selezione (riassumi, traduci…) usa ora l'impegno di ragionamento scelto dal modello stesso. Per riavere le risposte più veloci di prima, imposta «Impegno di ragionamento: menu della selezione» su Basso nelle impostazioni del plugin.",
    gotIt: "Capito",
    noScope: "Apri una pagina con del testo per fare una domanda su di essa. Le domande su tutto non sono attivate.",
    notKept: "Questa conversazione non viene salvata: va persa alla chiusura dell'app.",
    readOnly: "Le conversazioni non vengono più salvate su questo server: puoi leggere questa, ma non continuarla.",
    chatFull: "Questa conversazione è piena ({max} messaggi). Inizia una nuova conversazione per continuare.",
    questionLong: "Una domanda può avere al massimo {max} caratteri. Accorciala o inviala in più parti.",
    busyNote: "In questa conversazione si sta ancora scrivendo una risposta…",
    helpFrom: "Dalla guida dell'app: {titles}",
    gone: "Non più disponibile per te",
    loading: "Caricamento…",
    changing: "Preparazione della modifica…",
    changingMany: "Preparazione delle modifiche, {n} finora…",
    settings: "Impostazioni",
    connectionLost: "La connessione si è interrotta. Verifico se è stato fatto…",
    nothingDone: "La connessione si è interrotta prima che arrivasse la risposta. Non è stato modificato nulla.",
    changesStay: "La connessione si è interrotta prima che arrivasse la risposta. Ciò che è stato modificato prima resta.",
    cutOff: "La connessione si è interrotta.",
    stillWriting: "La risposta è ancora in preparazione…",
    restarted: "Il server è stato riavviato prima che la risposta fosse finita. Non è stato modificato nulla.",
    restartedChanged: "Il server è stato riavviato prima che la risposta fosse finita. Ciò che è stato modificato prima resta.",
    lookAgain: "Cerca di nuovo",
    writingAnswer: "Sta scrivendo la risposta…",
    stoppedChanged: "Fermato. Ciò che è stato modificato prima resta, e si può annullare.",
    lookFind: "Ricerca nelle tue pagine: «{words}»",
    lookRead: "Lettura di «{title}»",
    lookTable: "Lettura del database «{title}»",
    lookDays: "Lettura delle righe dal {from} al {to}",
    lookDay: "Lettura delle righe del {day}",
    lookWeb: "Ricerca sul web: «{words}»",
    lookPage: "Lettura di {host}",
    lookHelp: "Consultazione della guida",
    lookStopped: "fermato",
    lookedWeb: "Cercato sul web: {hosts}",
    lookedWebNone: "Cercato sul web",
    lookedPages: "Cercato nelle tue pagine (lette: {n})",
    lookedRows: "Cercato nei tuoi database",
    lookedNone: "Cercato nelle tue pagine: nessun risultato",
    lookedHelp: "Guida consultata",
    lookedTried: "Ricerca tentata",
    seconds: "{n} s",
    lookFailedWeb: "La ricerca sul web non ha funzionato: {reason}",
    lookFailedWebOnly: "La ricerca sul web non ha funzionato",
    lookNothingWeb: "Nessun risultato sul web per «{words}»",
    lookNothingFind: "Nessun risultato nelle tue pagine per «{words}»",
    lookPageFailed: "{host}: {reason}",
    lookRefused: "Nessuna ricerca sul web: hai detto di no",
    lookFailed: "{what}: {reason}",
    lookWhy: {
      web_off: "il web è disattivato su questo server",
      no_service: "nessun servizio di ricerca è configurato",
      failed: "non ha funzionato",
      nothing: "nessun risultato",
      limit: "troppe ricerche per ora",
      unknown: "qui non esiste",
      refused: "questo non si può leggere qui",
    },
    pageWhy: {
      refused: "rifiutata dal sito",
      gone: "non trovata sul sito",
      slow: "ha impiegato troppo tempo",
      notWeb: "non è una pagina web",
      notAllowed: "fuori dai siti web consentiti",
      empty: "nessun testo da leggere",
      unreadable: "non leggibile",
    },
    inPart: "letta in parte",
    alsoFound: "Trovato anche:",
    rowsRead: "Righe: {n}",
    notLooked: "Nessuna ricerca sul web.",
    leaveAsk: "Aprire questo indirizzo in una nuova scheda?\n\n{url}",
    consentTitle: "Cercare sul web?",
    consentSearch: "Cercare: {words}",
    consentPages: "Leggere: {hosts}",
    consentGoes: "Queste parole vengono inviate al servizio di ricerca {host}.",
    consentGoesAny: "Queste parole vengono inviate al servizio di ricerca.",
    consentWorded: "L'assistente formula da sé le sue ricerche, dopo aver letto di che cosa si tratta.",
    consentCovers: "«Sì» vale per questa conversazione, «Sempre» per tutte. Puoi revocarlo nelle impostazioni della chat.",
    yes: "Sì",
    always: "Sempre",
    no: "No",
    alwaysOffer: "Vuoi che d'ora in poi cerchi sul web senza chiedere?",
    keepAsking: "Continua a chiedermelo",
    consentGone: "L'assistente non aspetta più questa risposta.",
    changedStays: "Ciò che è stato modificato resta. Chiedi di nuovo solo quello che manca.",
    askAgain: "Chiedi di nuovo",
    askHelloLooks: "Chiedi qualsiasi cosa: l'assistente cerca nelle tue pagine e nei tuoi database.",
    askHelloWeb: "Chiedi qualsiasi cosa: l'assistente cerca nelle tue pagine e nei tuoi database, e sul web se glielo permetti.",
    w1: "Cerca sul web una ricetta per i pancake",
    lookedSent: "Anche ciò che consulta per una risposta (pagine e righe) viene inviato.",
    lookedSentWeb: "Anche ciò che consulta per una risposta (pagine, righe, pagine web) viene inviato.",
    searchSent: "Le ricerche sul web vengono inviate a {host}.",
    webSetting: "Ricerche sul web",
    webAsk: "Chiedi prima",
    webAlways: "Consenti sempre",
    webHere: "Consentito in questa conversazione",
    takeBack: "Revoca",
  },
  tr: {
    menu: "Yapay zekâ",
    summarize: "Özetle",
    translate: "Şu dile çevir…",
    improve: "Metni iyileştir",
    continue: "Devamını yaz",
    ask: "Sor…",
    titles: { summarize: "Özet", translate: "Çeviri", improve: "İyileştirilmiş metin", continue: "Devamı", ask: "Yanıt" },
    sentTo: "Seçilen metin şu hizmete gönderilir: {name} ({model}).",
    sentToLocal: "Seçilen metin {host} adresindeki modele gönderilir ({model}).",
    notConfigured: "Henüz ayarlanmadı: Bir yöneticinin Yönetim › Eklentiler bölümünden bir anahtar girmesi gerekiyor.",
    usage: "Bugün {limit} istekten {used} tanesi kullanıldı.",
    language: "Dil",
    languageHint: "English, Deutsch, 日本語…",
    question: "Seçimle ilgili sorunuz",
    questionHint: "Hangi tarihler geçiyor? Üslup fazla mı resmî?…",
    send: "Gönder",
    sendTranslate: "Çevir",
    writing: "Yazıyor…",
    thinking: "Düşünüyor…",
    stop: "Durdur",
    replace: "Değiştir",
    insertBelow: "Altına ekle",
    insert: "Ekle",
    retry: "Tekrar dene",
    discard: "Vazgeç",
    close: "Kapat",
    stopped: "Durduruldu.",
    stopping: "Durduruluyor…",
    stoppingLater: "Bağlantı geri gelir gelmez durdurulacak…",
    stoppedLate: "Durdurma geç kaldı: Yanıt çoktan bitmişti.",
    empty: "Model yanıt vermedi.",
    escape: "Kapatmak için Esc",
    chat: "Yapay zekâ asistanı",
    chatHello: "Bu sayfayla ilgili istediğinizi sorun: bir özet, yapılacak kalanlar, eklenecek bir taslak…",
    chatHint: "Bu sayfa hakkında sorun…",
    chatSent: "Bu sayfa her soruyla birlikte şu hizmete gönderilir: {name} ({model}).",
    chatSentLocal: "Bu sayfa her soruyla birlikte {host} adresindeki modele gönderilir ({model}).",
    chatCut: "Sayfanın yalnızca başı gönderilir ({max} karakter).",
    noteAbout: "Neler nereye gönderiliyor?",
    insertPage: "Sayfaya ekle",
    copy: "Kopyala",
    copied: "Kopyalandı",
    copyFailed: "Tarayıcı kopyalamaya izin vermedi. Metni seçip kendiniz kopyalayın.",
    newChat: "Yeni sohbet",
    you: "Siz",
    s1: "Bu sayfayı özetle",
    s2: "Yapılacak neler kaldı?",
    s3: "Bu sayfa için bir plan öner",
    s4: "Bir sonuç bölümü yaz",
    scopePage: "Bu sayfa",
    scopeAll: "Her şey",
    scopeLabel: "Sorunun konusu",
    askHello: "Okuyabildiğiniz sayfalarla ilgili istediğinizi sorun: Asistan yanıtı içeren bölümleri arar ve sayfaları kaynak gösterir.",
    askHint: "Sayfalarınız hakkında sorun…",
    askSent: "Her soruyla birlikte yalnızca yanıtı içeren bölümler şu hizmete gönderilir: {name} ({model}).",
    askSentLocal: "Her soruyla birlikte yalnızca yanıtı içeren bölümler {host} adresindeki modele gönderilir ({model}).",
    indexWords: "{n} sayfa dizinde, sözcüklere göre aranıyor.",
    indexMeaning: "{n} sayfa dizinde, sözcüklere ve anlama göre aranıyor.",
    indexing: "{n} sayfa, anlama göre dizine ekleniyor…",
    indexError: "Anlama göre arama: {error}",
    sources: "Kaynaklar",
    a1: "Hangi görevler hâlâ açık?",
    a2: "Son toplantılarda neler kararlaştırıldı?",
    a3: "Hangi sayfalarda bütçeden söz ediliyor?",
    history: "Geçmiş",
    historyTitle: "Sohbetler",
    historyHere: "Bu sayfa hakkında",
    historyOther: "Diğer sohbetler",
    historyEmpty: "Henüz kayıtlı sohbet yok.",
    historyOff: "Bu sunucuda sohbetler artık kaydedilmiyor. Kalanları okuyabilir ve silebilirsiniz.",
    historyNone: "Bu sunucuda sohbetler kaydedilmiyor.",
    historyDays: "{days} gün boyunca yeni ileti gelmeyen sohbetler silinir.",
    back: "Geri",
    rename: "Yeniden adlandır",
    renamePrompt: "Sohbetin adı",
    delete: "Sil",
    deleteConfirm: "Bu sohbet ve yanıtları silinsin mi?",
    deleteAll: "Tümünü sil",
    deleteAllConfirm: "Asistanla yaptığınız, tüm sayfalarla ilgili bütün sohbetler silinsin mi? Bu işlem geri alınamaz.",
    untitled: "Adsız sohbet",
    untitledPage: "Adsız sayfa",
    effortLabel: "Düşünme",
    effortDefault: "Standart",
    effortFast: "Hızlı",
    effortThorough: "Ayrıntılı",
    effortMax: "En yüksek",
    effortNote: "Düşünme düzeyi: {level}",
    webError: "Arama hizmeti {host}: {error}",
    searchErrors: {
      bad_address: "adresi okunamıyor. Adres https:// veya http:// ile başlar.",
      bad_answer: "yanıtı kullanılamıyor.",
      engines: "arama motorlarının hiçbiri yanıt vermedi ({detail}).",
      json_off: "aramayı reddetti. settings.yml dosyasında search.formats altında “json” yer almalı.",
      key: "bir anahtar istiyor veya verilen anahtarı reddetti.",
      limiter: "şimdilik yeni arama kabul etmiyor. Bu durum sürerse limiter.toml dosyası bu sunucuya izin vermeli (pass_ip).",
      no_address: "henüz adresi yok.",
      no_key: "henüz anahtarı yok.",
      password_address: "adresinde bir kullanıcı adı veya parola var. Anahtarın ayrı bir ayarı var.",
      plan: "anahtarının planı bu aramayı kapsamıyor.",
      private_address: "yerel ağda bulunuyor; ayarları buna izin vermiyor.",
      quota: "hesabının arama hakkı tükendi.",
      rate_limited: "şimdilik yeni arama kabul etmiyor.",
      redirected: "istekleri başka bir adrese ({detail}) yönlendiriyor. O adresi girin.",
      refused: "aramayı reddetti ({detail}).",
      timeout: "yanıt vermesi çok uzun sürdü.",
      unavailable: "kullanılamıyor ({detail}).",
      unreachable: "erişilemiyor ({detail}).",
    },
    runWorking: "Adım adım çalışıyor…",
    runNew: "Yeni yanıt",
    newsIn: "Başka bir sohbette yeni bir yanıt var: {title}",
    newsOpen: "Aç",
    wait: "Bekleme süresi: {time}.",
    levelOff: "Kapalı",
    levelLow: "Düşük",
    levelMedium: "Orta",
    levelHigh: "Yüksek",
    levelMax: "En yüksek",
    effortHint: "Seçim menüsü (özetle, çevir…) artık modelin kendi seçtiği düşünme düzeyini kullanıyor. Önceki daha hızlı yanıtlar için eklentinin ayarlarında “Düşünme düzeyi: seçim menüsü” ayarını Düşük yapın.",
    gotIt: "Anladım",
    noScope: "Soru sormak için metin içeren bir sayfa açın. Her şeyle ilgili sorular açık değil.",
    notKept: "Bu sohbet kaydedilmiyor: Uygulama kapanınca silinir.",
    readOnly: "Bu sunucuda sohbetler artık kaydedilmiyor: Bu sohbeti okuyabilir ama sürdüremezsiniz.",
    chatFull: "Bu sohbet doldu ({max} ileti). Devam etmek için yeni bir sohbet başlatın.",
    questionLong: "Bir soru en fazla {max} karakter olabilir. Kısaltın veya parça parça gönderin.",
    busyNote: "Bu sohbette hâlâ bir yanıt yazılıyor…",
    helpFrom: "Uygulamanın yardımından: {titles}",
    gone: "Artık erişiminiz yok",
    loading: "Yükleniyor…",
    changing: "Değişiklik hazırlanıyor…",
    changingMany: "Değişiklikler hazırlanıyor, şimdiye kadar {n}…",
    settings: "Ayarlar",
    connectionLost: "Bağlantı koptu. İşlemin yapılıp yapılmadığı kontrol ediliyor…",
    nothingDone: "Bağlantı, yanıt gelmeden koptu. Hiçbir şey değiştirilmedi.",
    changesStay: "Bağlantı, yanıt gelmeden koptu. Öncesinde yapılan değişiklikler duruyor.",
    cutOff: "Bağlantı koptu.",
    stillWriting: "Yanıt üzerinde hâlâ çalışılıyor…",
    restarted: "Sunucu, yanıt bitmeden yeniden başlatıldı. Hiçbir şey değiştirilmedi.",
    restartedChanged: "Sunucu, yanıt bitmeden yeniden başlatıldı. Öncesinde yapılan değişiklikler duruyor.",
    lookAgain: "Tekrar bak",
    writingAnswer: "Yanıt yazılıyor…",
    stoppedChanged: "Durduruldu. Öncesinde yapılan değişiklikler duruyor ve geri alınabilir.",
    lookFind: "Sayfalarınızda aranıyor: “{words}”",
    lookRead: "Okunuyor: “{title}”",
    lookTable: "Veritabanı okunuyor: “{title}”",
    lookDays: "Satırlar okunuyor: {from} – {to}",
    lookDay: "Günün satırları okunuyor: {day}",
    lookWeb: "Webde aranıyor: “{words}”",
    lookPage: "Okunuyor: {host}",
    lookHelp: "Yardıma bakılıyor",
    lookStopped: "durduruldu",
    lookedWeb: "Webde bakıldı: {hosts}",
    lookedWebNone: "Webde bakıldı",
    lookedPages: "Sayfalarınıza bakıldı: {n} okundu",
    lookedRows: "Veritabanlarınıza bakıldı",
    lookedNone: "Sayfalarınıza bakıldı: Hiçbir şey bulunamadı",
    lookedHelp: "Yardıma bakıldı",
    lookedTried: "Aramayı denedi",
    seconds: "{n} sn",
    lookFailedWeb: "Web araması yapılamadı: {reason}",
    lookFailedWebOnly: "Web araması yapılamadı",
    lookNothingWeb: "Webde “{words}” için hiçbir şey bulunamadı",
    lookNothingFind: "Sayfalarınızda “{words}” için hiçbir şey bulunamadı",
    lookPageFailed: "{host}: {reason}",
    lookRefused: "Webde bakılmadı: Hayır dediniz",
    lookFailed: "{what}: {reason}",
    lookWhy: {
      web_off: "bu sunucuda web kapalı",
      no_service: "ayarlanmış bir arama hizmeti yok",
      failed: "işe yaramadı",
      nothing: "hiçbir şey bulunamadı",
      limit: "şimdilik çok fazla arama yapıldı",
      unknown: "bakılacak böyle bir şey yok",
      refused: "burada okunabilecekler arasında değil",
    },
    pageWhy: {
      refused: "site reddetti",
      gone: "sitede bulunamadı",
      slow: "çok uzun sürdü",
      notWeb: "web sayfası değil",
      notAllowed: "izin verilen web sitelerinin dışında",
      empty: "okunacak metin yok",
      unreadable: "okunamadı",
    },
    inPart: "bir kısmı okundu",
    alsoFound: "Ayrıca bulundu:",
    rowsRead: "Satır: {n}",
    notLooked: "Webde bakılmadı.",
    leaveAsk: "Bu adres yeni bir sekmede açılsın mı?\n\n{url}",
    consentTitle: "Buna webde bakılsın mı?",
    consentSearch: "Aranacak: {words}",
    consentPages: "Okunacak: {hosts}",
    consentGoes: "Bu sözcükler arama hizmetine gider: {host}.",
    consentGoesAny: "Bu sözcükler arama hizmetine gider.",
    consentWorded: "Asistan, sorduğunuz şeyi okuduktan sonra arama sözcüklerini kendisi seçer.",
    consentCovers: "“Evet” bu sohbet için, “Her zaman” tüm sohbetler için geçerlidir. Sohbetin ayarlarından geri alabilirsiniz.",
    yes: "Evet",
    always: "Her zaman",
    no: "Hayır",
    alwaysOffer: "Bundan sonra sormadan webde bakılsın mı?",
    keepAsking: "Sormaya devam et",
    consentGone: "Asistan artık bu yanıtı beklemiyor.",
    changedStays: "Yapılan değişiklikler duruyor. Yalnızca eksik kalanı yeniden isteyin.",
    askAgain: "Tekrar sor",
    askHelloLooks: "İstediğinizi sorun: Asistan sayfalarınıza ve veritabanlarınıza bakar.",
    askHelloWeb: "İstediğinizi sorun: Asistan sayfalarınıza ve veritabanlarınıza, izin verdiğinizde de webe bakar.",
    w1: "Webde bir krep tarifi bul",
    lookedSent: "Yanıt için baktıkları (sayfalar ve satırlar) da gönderilir.",
    lookedSentWeb: "Yanıt için baktıkları (sayfalar, satırlar, web sayfaları) da gönderilir.",
    searchSent: "Web aramaları şu hizmete gider: {host}.",
    webSetting: "Web aramaları",
    webAsk: "Önce sor",
    webAlways: "Her zaman izin ver",
    webHere: "Bu sohbette izin verildi",
    takeBack: "İzni geri al",
  },
  ar: {
    menu: "الذكاء الاصطناعي",
    summarize: "تلخيص",
    translate: "ترجمة إلى…",
    improve: "تحسين الصياغة",
    continue: "متابعة الكتابة",
    ask: "سؤال…",
    titles: { summarize: "الملخص", translate: "الترجمة", improve: "النص المحسّن", continue: "التتمة", ask: "الإجابة" },
    sentTo: "يُرسل النص المحدد إلى {name} ({model}).",
    sentToLocal: "يُرسل النص المحدد إلى النموذج في {host} ({model}).",
    notConfigured: "لم يُعدّ بعد: يجب أن يضيف مسؤول مفتاحًا في الإدارة › المكوّنات الإضافية.",
    usage: "استُخدم اليوم {used} من أصل {limit} من الطلبات.",
    language: "اللغة",
    languageHint: "English, Deutsch, 日本語…",
    question: "سؤالك عن النص المحدد",
    questionHint: "ما التواريخ المذكورة؟ هل الأسلوب رسمي أكثر من اللازم؟…",
    send: "إرسال",
    sendTranslate: "ترجمة",
    writing: "جارٍ الكتابة…",
    thinking: "جارٍ التفكير…",
    stop: "إيقاف",
    replace: "استبدال",
    insertBelow: "إدراج في الأسفل",
    insert: "إدراج",
    retry: "إعادة المحاولة",
    discard: "تجاهل",
    close: "إغلاق",
    stopped: "توقّف.",
    stopping: "جارٍ الإيقاف…",
    stoppingLater: "سيتوقف فور عودة الاتصال…",
    stoppedLate: "جاء الإيقاف متأخرًا: كانت الإجابة قد اكتملت.",
    empty: "لم يقدّم النموذج إجابة.",
    escape: "Esc للإغلاق",
    chat: "مساعد الذكاء الاصطناعي",
    chatHello: "اسأل ما تشاء عن هذه الصفحة: ملخص، أو ما بقي من مهام، أو مسودة لإضافتها…",
    chatHint: "اسأل عن هذه الصفحة…",
    chatSent: "تُرسل هذه الصفحة إلى {name} ({model}) مع كل سؤال.",
    chatSentLocal: "تُرسل هذه الصفحة إلى النموذج في {host} ({model}) مع كل سؤال.",
    chatCut: "لا يُرسل إلا أول الصفحة ({max} حرف).",
    noteAbout: "ما الذي يُرسل، وإلى أين",
    insertPage: "إدراج في الصفحة",
    copy: "نسخ",
    copied: "تم النسخ",
    copyFailed: "لم يسمح المتصفح بالنسخ. حدّد النص وانسخه بنفسك.",
    newChat: "محادثة جديدة",
    you: "أنت",
    s1: "لخّص هذه الصفحة",
    s2: "ما الذي بقي للتنفيذ؟",
    s3: "اقترح خطة لهذه الصفحة",
    s4: "اكتب خاتمة",
    scopePage: "هذه الصفحة",
    scopeAll: "كل شيء",
    scopeLabel: "السؤال عن",
    askHello: "اسأل ما تشاء عن الصفحات التي يمكنك قراءتها: يبحث المساعد عن المقاطع التي تجيب عن سؤالك ويذكر الصفحات مصدرًا.",
    askHint: "اسأل عن صفحاتك…",
    askSent: "لا تُرسل إلى {name} ({model}) مع كل سؤال إلا المقاطع التي تجيب عنه.",
    askSentLocal: "لا تُرسل إلى النموذج في {host} ({model}) مع كل سؤال إلا المقاطع التي تجيب عنه.",
    indexWords: "عدد الصفحات المفهرسة: {n}، والبحث بالكلمات.",
    indexMeaning: "عدد الصفحات المفهرسة: {n}، والبحث بالكلمات وبالمعنى.",
    indexing: "عدد الصفحات: {n}، جارٍ فهرستها بالمعنى…",
    indexError: "البحث بالمعنى: {error}",
    sources: "المصادر",
    a1: "ما المهام التي لم تُنجز بعد؟",
    a2: "ما الذي تقرر في الاجتماعات الأخيرة؟",
    a3: "أي الصفحات تتحدث عن الميزانية؟",
    history: "السجل",
    historyTitle: "المحادثات",
    historyHere: "عن هذه الصفحة",
    historyOther: "محادثات أخرى",
    historyEmpty: "لا محادثات محفوظة بعد.",
    historyOff: "لم تعد المحادثات تُحفظ على هذا الخادم. لا يزال بإمكانك قراءة ما تبقى منها وحذفه.",
    historyNone: "لا تُحفظ المحادثات على هذا الخادم.",
    historyDays: "تُحذف المحادثات التي لا تصلها رسالة جديدة خلال هذه المدة (بالأيام): {days}.",
    back: "رجوع",
    rename: "إعادة تسمية",
    renamePrompt: "اسم المحادثة",
    delete: "حذف",
    deleteConfirm: "هل تريد حذف هذه المحادثة وإجاباتها؟",
    deleteAll: "حذف الكل",
    deleteAllConfirm: "هل تريد حذف كل محادثاتك مع المساعد، عن كل الصفحات؟ لا يمكن التراجع عن ذلك.",
    untitled: "محادثة بلا عنوان",
    untitledPage: "صفحة بلا عنوان",
    effortLabel: "مستوى الجهد",
    effortDefault: "قياسي",
    effortFast: "سريع",
    effortThorough: "متعمّق",
    effortMax: "أقصى",
    effortNote: "مستوى الجهد: {level}",
    webError: "خدمة البحث {host}: {error}",
    searchErrors: {
      bad_address: "تتعذّر قراءة عنوانها. يبدأ العنوان بـ https://\u200e أو http://\u200e.",
      bad_answer: "لا يمكن استخدام ردها.",
      engines: "لم يُجب أي من محركات البحث فيها ({detail}).",
      json_off: 'رفضت البحث. يجب أن يدرج ملفها settings.yml الصيغة "json" ضمن search.formats.',
      key: "تطلب مفتاحًا، أو رفضت المفتاح المقدَّم.",
      limiter: "لا تقبل مزيدًا من عمليات البحث حاليًا. إن استمر ذلك، فيجب أن يسمح ملفها limiter.toml بمرور هذا الخادم (pass_ip).",
      no_address: "ليس لها عنوان بعد.",
      no_key: "ليس لها مفتاح بعد.",
      password_address: "يتضمن عنوانها اسم مستخدم أو كلمة مرور. للمفتاح إعداد خاص به.",
      plan: "خطة مفتاحها لا تشمل هذا البحث.",
      private_address: "إنها على الشبكة المحلية، ولا تسمح إعداداتها بذلك.",
      quota: "استُنفدت عمليات البحث في حسابها.",
      rate_limited: "لا تقبل مزيدًا من عمليات البحث حاليًا.",
      redirected: "تحوّل الطلبات إلى عنوان آخر ({detail}). أدخل ذلك العنوان.",
      refused: "رفضت البحث ({detail}).",
      timeout: "استغرق ردها وقتًا أطول من اللازم.",
      unavailable: "الخدمة غير متاحة ({detail}).",
      unreachable: "يتعذّر الوصول إليها ({detail}).",
    },
    runWorking: "يعمل على خطوات…",
    runNew: "إجابة جديدة",
    newsIn: "توجد إجابة جديدة في محادثة أخرى: {title}",
    newsOpen: "فتح",
    wait: "مدة الانتظار: {time}.",
    levelOff: "غير مفعّل",
    levelLow: "منخفض",
    levelMedium: "متوسط",
    levelHigh: "عالٍ",
    levelMax: "أقصى",
    effortHint: "تستخدم قائمة النص المحدد (تلخيص، ترجمة…) الآن جهد التفكير الذي يختاره النموذج بنفسه. للحصول على الإجابات الأسرع كما كانت من قبل، اضبط «جهد التفكير: قائمة النص المحدد» على «منخفض» في إعدادات المكوّن الإضافي.",
    gotIt: "فهمت",
    noScope: "افتح صفحة فيها نص لتسأل عنها. الأسئلة عن كل شيء غير مفعّلة.",
    notKept: "هذه المحادثة لا تُحفظ: تضيع عند إغلاق التطبيق.",
    readOnly: "لم تعد المحادثات تُحفظ على هذا الخادم: يمكنك قراءة هذه المحادثة، لكن لا يمكنك متابعتها.",
    chatFull: "هذه المحادثة ممتلئة (الحد {max} رسالة). ابدأ محادثة جديدة للمتابعة.",
    questionLong: "لا يمكن أن يزيد السؤال على {max} حرف. اختصره أو أرسله على أجزاء.",
    busyNote: "لا تزال إجابة قيد الكتابة في هذه المحادثة…",
    helpFrom: "من دليل التطبيق: {titles}",
    gone: "لم يعد متاحًا لك",
    loading: "جارٍ التحميل…",
    changing: "جارٍ تحضير التغيير…",
    changingMany: "جارٍ تحضير التغييرات، {n} حتى الآن…",
    settings: "الإعدادات",
    connectionLost: "انقطع الاتصال. جارٍ التحقق مما إذا كان قد نُفّذ…",
    nothingDone: "انقطع الاتصال قبل وصول الإجابة. لم يتغيّر شيء.",
    changesStay: "انقطع الاتصال قبل وصول الإجابة. ما تغيّر قبل ذلك باقٍ.",
    cutOff: "انقطع الاتصال.",
    stillWriting: "لا يزال العمل على الإجابة جاريًا…",
    restarted: "أُعيد تشغيل الخادم قبل اكتمال الإجابة. لم يتغيّر شيء.",
    restartedChanged: "أُعيد تشغيل الخادم قبل اكتمال الإجابة. ما تغيّر قبل ذلك باقٍ.",
    lookAgain: "البحث مجددًا",
    writingAnswer: "جارٍ كتابة الإجابة…",
    stoppedChanged: "توقّف. ما تغيّر قبل ذلك باقٍ، ويمكن التراجع عنه.",
    lookFind: "جارٍ البحث في صفحاتك: «{words}»",
    lookRead: "جارٍ قراءة «{title}»",
    lookTable: "جارٍ قراءة قاعدة البيانات «{title}»",
    lookDays: "جارٍ قراءة الصفوف من {from} إلى {to}",
    lookDay: "جارٍ قراءة صفوف يوم {day}",
    lookWeb: "جارٍ البحث في الويب: «{words}»",
    lookPage: "جارٍ قراءة {host}",
    lookHelp: "جارٍ البحث في الدليل",
    lookStopped: "توقّف",
    lookedWeb: "بحث في الويب: {hosts}",
    lookedWebNone: "بحث في الويب",
    lookedPages: "بحث في صفحاتك، المقروء منها: {n}",
    lookedRows: "بحث في قواعد بياناتك",
    lookedNone: "بحث في صفحاتك: لم يُعثر على شيء",
    lookedHelp: "بحث في الدليل",
    lookedTried: "حاول البحث عن ذلك",
    seconds: "{n} ث",
    lookFailedWeb: "فشل البحث في الويب: {reason}",
    lookFailedWebOnly: "فشل البحث في الويب",
    lookNothingWeb: "لم يُعثر في الويب على شيء عن «{words}»",
    lookNothingFind: "لم يُعثر في صفحاتك على شيء عن «{words}»",
    lookPageFailed: "{host}: {reason}",
    lookRefused: "لم يُبحث في الويب: أجبت بلا",
    lookFailed: "{what}: {reason}",
    lookWhy: {
      web_off: "الويب معطّل على هذا الخادم",
      no_service: "لم تُعدّ أي خدمة بحث",
      failed: "لم ينجح ذلك",
      nothing: "لم يُعثر على شيء",
      limit: "عمليات بحث كثيرة جدًا حاليًا",
      unknown: "لا يوجد شيء كهذا للبحث فيه",
      refused: "ليس ضمن ما تجوز قراءته هنا",
    },
    pageWhy: {
      refused: "رفض الموقع ذلك",
      gone: "غير موجودة في الموقع",
      slow: "استغرقت وقتًا طويلًا",
      notWeb: "ليست صفحة ويب",
      notAllowed: "خارج المواقع المسموح بها",
      empty: "لا نص فيها للقراءة",
      unreadable: "تعذّرت قراءتها",
    },
    inPart: "قُرئ جزء منها",
    alsoFound: "وُجد أيضًا:",
    rowsRead: "الصفوف: {n}",
    notLooked: "لم يُبحث في الويب.",
    leaveAsk: "هل تريد فتح هذا العنوان في علامة تبويب جديدة؟\n\n{url}",
    consentTitle: "هل تريد البحث عن ذلك في الويب؟",
    consentSearch: "البحث عن: {words}",
    consentPages: "قراءة: {hosts}",
    consentGoes: "تُرسل هذه الكلمات إلى خدمة البحث {host}.",
    consentGoesAny: "تُرسل هذه الكلمات إلى خدمة البحث.",
    consentWorded: "يصوغ المساعد كلمات البحث بنفسه، بعد قراءة ما سألت عنه.",
    consentCovers: "«نعم» لهذه المحادثة. «دائمًا» لكل المحادثات، ويمكنك التراجع عنها في إعدادات المحادثة.",
    yes: "نعم",
    always: "دائمًا",
    no: "لا",
    alwaysOffer: "هل تريد البحث في الويب من الآن فصاعدًا دون سؤالك؟",
    keepAsking: "الاستمرار في السؤال",
    consentGone: "لم يعد المساعد ينتظر هذه الإجابة.",
    changedStays: "ما تغيّر باقٍ. اطلب مجددًا ما ينقص فقط.",
    askAgain: "السؤال مجددًا",
    askHelloLooks: "اسأل ما تشاء: يبحث المساعد في صفحاتك وقواعد بياناتك.",
    askHelloWeb: "اسأل ما تشاء: يبحث المساعد في صفحاتك وقواعد بياناتك، وفي الويب عندما تسمح بذلك.",
    w1: "ابحث في الويب عن وصفة فطائر محلاة",
    lookedSent: "يُرسل أيضًا ما يبحث فيه من أجل الإجابة (صفحات وصفوف).",
    lookedSentWeb: "يُرسل أيضًا ما يبحث فيه من أجل الإجابة (صفحات وصفوف وصفحات ويب).",
    searchSent: "تُرسل عمليات البحث في الويب إلى {host}.",
    webSetting: "البحث في الويب",
    webAsk: "السؤال أولًا",
    webAlways: "السماح دائمًا",
    webHere: "مسموح به في هذه المحادثة",
    takeBack: "سحب الإذن",
  },
};

/** Languages offered for a translation (any other may be typed). */
const LANGUAGES = ["en", "fr", "de", "es", "it", "pt", "nl", "pl", "sv", "da", "ro", "el", "tr", "ru", "uk", "ar", "he", "hi", "zh", "ja", "ko"];
const ERROR_MARK = "\u0000";
/** Right after ERROR_MARK: what came of the answer is dropped (the model declined after it had begun to write). */
const DROP_MARK = "\u0003";
/** Sent while the model thinks and nothing of the answer is written yet (at its first sign, then every 10 s). */
export const THINK_MARK = "\u0004";
/**
 * The answer and the error that ended it, from what the server sent, without the marks of a model that thinks;
 * `thinking` when one came and nothing is written yet.
 */
export const ended = (sent) => {
  const marked = sent.includes(THINK_MARK);
  const body = marked ? sent.split(THINK_MARK).join("") : sent;
  const cut = body.indexOf(ERROR_MARK);
  if (cut < 0) return { text: body, error: null, thinking: marked && !body };
  const error = body.slice(cut + 1);
  return error.startsWith(DROP_MARK) ? { text: "", error: error.slice(1), thinking: false } : { text: body.slice(0, cut), error, thinking: false };
};
/** Longest page sent with a question (characters), as the server allows. */
const MAX_PAGE = 30000;
/** Starts an answer about everything: the pages cited, as JSON on one line. */
const SOURCES_MARK = "\u0002";
/** Starts what comes after the text of a quick answer: an event, as JSON on a line of its own. */
const EVENT_MARK = "\u0005";
/**
 * The text of a quick answer and what came after it: `written` once the text is whole, `sources` and `help` where they take
 * the place of the head's (pages found while it was made), `changing` while its changes are being written, `answer` and
 * `changes` (what it changed or would change, also what "undo that" took back, or had to leave), `note` (what the server says
 * under them: that some were left out), `steps` when it needs work in steps, `asks` when it asks back.
 */
const quickAnswer = (body) => {
  const at = body.indexOf(EVENT_MARK);
  if (at < 0) return { way: "quick", text: body };
  const now = { way: "quick", text: body.slice(0, at), written: true };
  for (const line of body.slice(at).split("\n")) {
    if (!line.startsWith(EVENT_MARK)) continue;
    let event;
    try {
      event = JSON.parse(line.slice(1));
    } catch {
      // The rest of the line is on its way.
      continue;
    }
    if (["changes", "undone", "redone", "stays"].includes(event?.type) && typeof event.answer === "string" && Array.isArray(event.changes)) {
      now.answer = event.answer;
      now.changes = event.changes;
      if (typeof event.note === "string" && event.note) now.note = event.note;
    } else if (event?.type === "sources") {
      if (Array.isArray(event.sources)) now.sources = event.sources;
      if (Array.isArray(event.help)) now.help = event.help;
    } else if (event?.type === "changing") now.changing = true;
    else if (event?.type === "steps") now.steps = true;
    else if (event?.type === "asks") now.asks = true;
  }
  return now;
};
/** What an answer may look into; a row of any other kind is left out. */
const LOOK_KINDS = ["find", "read", "table", "days", "web", "page", "help"];
/** The most rows of lookups kept for one answer, and the most pages or results shown of one lookup. */
const MOST_ROWS = 30;
const MOST_SHOWN = 10;
/** An address on the web, or null: nothing else is ever opened, whoever wrote it. */
const webAddress = (url) => (typeof url === "string" && /^https?:\/\/[^\s]+$/i.test(url) ? url : null);
const textOf = (value, most) => (typeof value === "string" ? value.slice(0, most) : "");
/** What a lookup may show of what it read: pages by their titles, the results of a web search, a number of rows. Never their text. */
const shownOf = (shown) => {
  if (!shown || typeof shown !== "object") return null;
  const some = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x === "object").slice(0, MOST_SHOWN) : []);
  const pages = some(shown.pages).map((p) => ({
    ...(Number.isInteger(p.n) ? { n: p.n } : {}),
    ...(typeof p.id === "string" && /^[\w-]+$/.test(p.id) ? { id: p.id } : {}),
    ...(webAddress(p.url) ? { url: p.url } : {}),
    title: textOf(p.title, 200),
    ...(typeof p.error === "string" && p.error ? { error: p.error.slice(0, 60) } : {}),
    ...(Number.isInteger(p.status) ? { status: p.status } : {}),
    ...(p.inPart ? { inPart: true } : {}),
    ...(p.gone ? { gone: true } : {}),
  }));
  const results = some(shown.results).flatMap((r) => (webAddress(r.url) ? [{ url: r.url, title: textOf(r.title, 200) }] : []));
  const told = { ...(pages.length ? { pages } : {}), ...(results.length ? { results } : {}), ...(Number.isInteger(shown.rows) && shown.rows >= 0 ? { rows: shown.rows } : {}) };
  return Object.keys(told).length ? told : null;
};
/**
 * A row of what an answer looked into, as the chat keeps it: `state` is "running" until its result came, then "done" or
 * "failed"; "stopped" for one whose result never came. A sentence the assistant wrote before looking is a row of kind
 * "note". Null for what is no row.
 */
const rowOf = (entry, state) => {
  if (!entry || typeof entry !== "object") return null;
  if (entry.kind === "note") return textOf(entry.label, 200).trim() ? { kind: "note", label: textOf(entry.label, 200).trim() } : null;
  if (typeof entry.id !== "string" || !entry.id || !LOOK_KINDS.includes(entry.kind)) return null;
  const shown = shownOf(entry.shown);
  return {
    id: entry.id,
    kind: entry.kind,
    label: textOf(entry.label, 200),
    state,
    ...(shown ? { shown } : {}),
    ...(typeof entry.code === "string" && entry.code ? { code: entry.code.slice(0, 40) } : {}),
  };
};
/** The rows a kept answer has: each over, as it ended. */
const keptRows = (list) =>
  (Array.isArray(list) ? list : []).flatMap((entry) => rowOf(entry, entry?.ok === true ? "done" : entry?.ok === false ? "failed" : "stopped") ?? []).slice(0, MOST_ROWS);
/** The question an answer stopped with: whether it may look something up on the web. Null for anything else. */
const consentOf = (consent) => {
  if (!consent || typeof consent !== "object" || consent.kind !== "web" || typeof consent.of !== "string" || !consent.of) return null;
  const texts = (list, most) => (Array.isArray(list) ? list.filter((x) => typeof x === "string" && x.trim()).slice(0, 8).map((x) => x.trim().slice(0, most)) : []);
  return { kind: "web", host: typeof consent.host === "string" && consent.host ? consent.host.slice(0, 200) : null, queries: texts(consent.queries, 200), pages: texts(consent.pages, 200), of: consent.of };
};
/** The changes of earlier answers that one without any says wait: each by the id of its answer and its own. "Apply it" is about them then. */
const speaksOfIn = (list) => (Array.isArray(list) ? list.filter((one) => typeof one?.answer === "string" && typeof one.change === "string").map(({ answer, change }) => ({ answer, change })) : []);
/** A lookup whose result has not come. */
const isRunning = (row) => row.state === "running";

/**
 * What came of an answer whose head says `v: 2`: text, marks of thinking and events in any order, read anew from all that
 * came each time something comes. The text before an event and the text after it are one text, which only grows; an
 * event is read once its line is whole, and until then nothing of it shows. `final` gives the text as it is kept, in
 * place of what was written, and `unsaid` the text without the words that were taken back, which goes on from there. An event
 * this version doesn't know is passed over.
 *
 * Besides what `quickAnswer` tells: `activity`, the rows of what was looked into (see `rowOf`); `consent`, the question
 * the answer stopped with; `ms`, how long the lookups took; and `phase`, what is going on where the text ends:
 * "thinking" before anything came, "looking" while a lookup runs, "writing" once all are over and no text has come
 * since, null while text comes or nothing more will. `many`: how many changes of a longer list are written by now. `written` says
 * that the changes, the sources or the end have come: never a lookup, after which the text goes on. `whole` says that the end has come.
 */
const loopAnswer = (sent) => {
  const body = sent.split(THINK_MARK).join("");
  const cut = body.indexOf(ERROR_MARK);
  const whole = cut < 0 ? body : body.slice(0, cut);
  const failure = cut < 0 ? null : body.slice(cut + 1);
  const dropped = !!failure?.startsWith(DROP_MARK);
  const now = { way: "quick", v: 2, text: "", error: dropped ? failure.slice(1) : failure };
  const activity = [];
  // Whether anything was looked into, whether text came after the last sign of it, and whether the end has come.
  let looked = false;
  let since = false;
  let over = false;
  let closed = false;
  for (let at = 0; at < whole.length; ) {
    const mark = whole.indexOf(EVENT_MARK, at);
    const text = whole.slice(at, mark < 0 ? whole.length : mark);
    now.text += text;
    if (text.trim()) {
      since = true;
      // A change list ends its reply: text after it is that of a later one.
      delete now.changing;
    }
    if (mark < 0) break;
    const end = whole.indexOf("\n", mark);
    // The rest of the line is on its way.
    if (end < 0) break;
    at = end + 1;
    let event;
    try {
      event = JSON.parse(whole.slice(mark + 1, end));
    } catch {
      continue;
    }
    if (!event || typeof event !== "object") continue;
    if (event.type === "tools" && Array.isArray(event.calls)) {
      const note = rowOf({ kind: "note", label: event.note });
      if (note) activity.push(note);
      for (const call of event.calls) {
        const row = rowOf(call, "running");
        if (row && !activity.some((a) => a.id === row.id)) activity.push(row);
      }
      looked = true;
      since = false;
      delete now.changing;
    } else if (event.type === "tool" && typeof event.id === "string") {
      const i = activity.findIndex((a) => a.id === event.id);
      if (i < 0) continue;
      activity[i] = rowOf({ id: event.id, kind: activity[i].kind, label: activity[i].label, shown: event.shown, code: event.code }, event.ok === true ? "done" : "failed");
      since = false;
    } else if (["changes", "undone", "redone", "stays"].includes(event.type) && typeof event.answer === "string" && Array.isArray(event.changes)) {
      now.answer = event.answer;
      now.changes = event.changes;
      if (typeof event.note === "string" && event.note) now.note = event.note;
      delete now.changing;
      now.written = true;
    } else if (event.type === "changing") {
      now.changing = true;
      if (Number.isInteger(event.count) && event.count > 1) now.many = event.count;
      if (event.unsure === true) now.unsure = true;
      now.written = true;
    } else if (event.type === "unsaid" && typeof event.text === "string") {
      // Nothing came of what these words said is to change: the server says what is true in their place.
      now.text = event.text;
      since = false;
      delete now.changing;
    } else if (event.type === "speaksOf") {
      now.speaksOf = speaksOfIn(event.changes);
    } else if (event.type === "asks") {
      // One that asks back is whole: what was being written beside the question is dropped.
      now.asks = true;
      delete now.changing;
    } else if (event.type === "sources") {
      if (Array.isArray(event.sources)) now.sources = event.sources;
      if (Array.isArray(event.help)) now.help = event.help;
      now.written = closed = true;
    } else if (event.type === "consent") {
      const consent = consentOf(event.consent);
      if (consent) now.consent = consent;
    } else if (event.type === "final" && typeof event.text === "string") {
      now.text = event.text;
      now.written = over = closed = true;
    } else if (event.type === "timing") {
      if (Number.isFinite(event.ms) && event.ms >= 0) now.ms = event.ms;
      now.written = over = closed = true;
    }
  }
  if (dropped) now.text = "";
  // The answer came to its end: its text is the one the server keeps.
  if (closed) now.whole = true;
  now.activity = activity.slice(0, MOST_ROWS);
  const quiet = over || now.error !== null || !!now.consent || !!now.asks || !!now.changing;
  now.phase = quiet ? null : activity.some(isRunning) ? "looking" : looked && !since ? "writing" : !looked && !now.text && !now.written ? "thinking" : null;
  return now;
};

/**
 * What the chat shows of what the server sent so far: with `withSources` (a question on everything, or in a conversation
 * kept on the server), the head first, on a line of its own (null until that line is whole): the pages cited (`sources`),
 * the sections of the app's help cited (`help`) and the conversation as it is now (`chat`); then the answer as `ended`
 * reads it. Only the head says that the answer is a quick one, with events after its text (see `quickAnswer`), or one
 * that looks things up by itself, with events anywhere (`v: 2`, see `loopAnswer`): never what was asked for. `resumed`
 * names the answer that had stopped with a question, when this one goes on in its place.
 */
export const chatAnswer = (raw, withSources) => {
  if (!withSources || !raw.startsWith(SOURCES_MARK)) return ended(raw);
  const nl = raw.indexOf("\n");
  if (nl < 0) return null;
  let head;
  try {
    head = JSON.parse(raw.slice(1, nl));
  } catch {
    head = {};
  }
  if (!head || typeof head !== "object") head = {};
  const loop = head.way === "quick" && head.v === 2;
  const said = loop ? loopAnswer(raw.slice(nl + 1)) : ended(raw.slice(nl + 1));
  return {
    ...(loop ? {} : said),
    sources: Array.isArray(head.sources) ? head.sources : [],
    ...(Array.isArray(head.help) ? { help: head.help } : {}),
    // After the head's: what a quick answer found on its way counts.
    ...(loop ? said : head.way === "quick" ? quickAnswer(said.text) : {}),
    ...(head.chat && typeof head.chat === "object" ? { chat: head.chat } : {}),
    ...(loop && typeof head.resumed?.of === "string" && head.resumed.of ? { resumed: head.resumed.of } : {}),
  };
};
/** A time waited, as 0:42. */
const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const SCOPE = "whispmind-assistant-scope";
const LAST_LANGUAGE = "whispmind-assistant-language";
/** The question of a kept conversation that is being answered, by its ids: the app finds its answer when it is opened again. */
const ASKING = "whispmind-assistant-asking";
/** The waits before the server is asked again what the assistant is here, while it has never said so (ms). */
const INFO_AGAIN = [5000, 15_000, 60_000];
/** How long the app comes back to it (ms). */
const BACK_WITHIN = 3_600_000;
/** Whether the administrator has dismissed the note on the effort setting. */
const HINT = "whispmind-assistant-effort-hint";
/** Set once a question was asked from this browser: the note on what is sent where is then behind its button. */
const ASKED = "whispmind-assistant-asked";
/** Set once the offer to look things up on the web without asking was answered on this device. */
const WEB_OFFERED = "whispmind-assistant-web-offered";
const hasAsked = () => {
  try {
    return localStorage.getItem(ASKED) !== null;
  } catch {
    return false;
  }
};
/** The width the styles call a phone, where what to ask about moves down to the field. */
const PHONE = "(max-width: 640px)";
const isPhone = () => typeof window !== "undefined" && !!window.matchMedia?.(PHONE).matches;
const watchPhone = (changed) => {
  const query = window.matchMedia?.(PHONE);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
};
/** The same keys as saved under the product's former name (Nootion): moved once to the keys above. */
const LEGACY_KEYS = [
  ["nootion-assistant-scope", SCOPE],
  ["nootion-assistant-language", LAST_LANGUAGE],
];

/** Once held the effort chosen last, for every new conversation: whoever had chosen "Maximum" one day waited for each answer from then on. */
const LAST_EFFORT = "whispmind-assistant-effort";

/** Moves each key saved under the former name to its new key (unless the new one is already set), then removes it. */
function migrateStorage() {
  try {
    localStorage.removeItem(LAST_EFFORT);
  } catch {
    // No storage: nothing is kept.
  }
  for (const [legacy, key] of LEGACY_KEYS) {
    try {
      const value = localStorage.getItem(legacy);
      if (value === null) continue;
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      localStorage.removeItem(legacy);
    } catch {
      // No storage: nothing to move.
    }
  }
}

/** What the chat of the round button holds, by what a person may ask about: effort values it knows. */
const KNOWN_EFFORTS = ["default", "fast", "thorough", "max"];
/** How long after a stop a question may find its conversation still busy (the server keeps the stopped answer first), ms. */
const SETTLE = 8000;
/** The app's event after a run was looked at (which the watch of the runs reads again on). */
const AI_SEEN = "whispmind:ai-seen";
/** What the model is given of an answer that stopped to ask about the web, as the server says it for a conversation it keeps (chats.js). */
const ASKED_WEB = "(The assistant asked whether it may look this up on the web.)";
/** The same of one that had written changes and then broke off. */
const BROKE_OFF = "(The changes for this were written. Then the answer broke off.)";
/** How often a conversation another tab, or an earlier visit, is writing an answer in is looked at again, ms. */
const WATCH_EVERY = 3000;
/** The waits between two looks at what became of a question whose answer broke off, ms: the last one for as long as it takes. */
const LOOKS = [1000, 1000, 2000, 3000, 5000];
/** Those after a stop, which the server mostly hears of at once. */
const LOOKS_STOPPED = [200, 300, 500, ...LOOKS];

/** One of the efforts the person may choose now (what the server offers), else the standard one. */
export const effortValue = (offered, wanted) => (Array.isArray(offered) && KNOWN_EFFORTS.includes(wanted) && offered.includes(wanted) ? wanted : "default");

/**
 * Whether a key is the input method's: the Enter that ends a word typed in Japanese or Chinese. Safari and the macOS app say so
 * only with the keyCode (lib/focus.ts in the app).
 */
const forInputMethod = (e) => (e.nativeEvent ?? e).isComposing || e.keyCode === 229;

/** What went wrong, from an error of the server, in the words the chat acts on. */
export const failureKind = (error) => {
  switch (error?.code) {
    case "chat_busy":
      return "busy";
    case "chat_full":
      return "full";
    case "chat_storage_full":
      return "storage";
    case "too_many_chats":
      return "tooMany";
    case "not_enabled":
      return "off";
    case "not_found":
    case "wrong_scope":
      return "gone";
    case "not_configured":
      return "setup";
    default:
      return "error";
  }
};
/**
 * Whether a refusal has a code of the server's own; what a proxy, or a server that is going down, answers has none ("error"
 * stands for that).
 */
const isServers = (error) => error?.code !== "error" && /^[a-z][a-z0-9_]*$/.test(error?.code ?? "");
/**
 * Whether nobody knows what became of a request: it was never answered, its answer broke off, or something in front of the
 * server gave up waiting while the server may well go on (each has numbers of its own for that: 502 to 504, or 520 to 530).
 */
export const brokeOff = (error) => error?.status === 0 || error?.code === "offline" || (error?.status >= 500 && !isServers(error));
/** Whether something in front of the server answered that it knows no such address, as some do while the server starts anew. */
const notThere = (error) => error?.status === 404 && !isServers(error);
/** The next piece of an answer. One that breaks off fails in the browser's own words, which tell nobody anything. */
const nextPiece = (reader) =>
  reader.read().catch((e) => {
    throw Object.assign(new Error("broken off", { cause: e }), { status: 0, code: "offline", brokeOff: true });
  });
/** A page in place of an answer: something in between wrote it, such as the sign-in of a proxy. */
const refusePage = (res) => {
  if (res.headers?.get("content-type")?.includes("text/html")) throw Object.assign(new Error("a page instead"), { status: 0, code: "offline", brokeOff: true });
};
/** An id for a question, by which the server works it once, however often it is sent. (Only pages over HTTPS have randomUUID.) */
const newAskId = () =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
/** The longest question (characters): the server refuses a longer one (server.js, MAX_MESSAGE). */
const MAX_QUESTION = 8000;
/** Characters of what was said with a yes or a no that the server takes. */
const MAX_WORDS = 300;
/** Failures after which nothing of the question is kept on the server. */
const NOTHING_KEPT = new Set(["busy", "full", "storage", "tooMany", "off", "gone", "setup"]);
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/** How long the server says to wait before asking again, from its error (seconds); 0 when it doesn't say. */
export const waitOf = (error) => {
  const seconds = Number(error?.details?.retryAfter);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
};
/** A time to wait in words of the language ("20 seconds"): in minutes, then in hours, once it is long. */
export function waitText(seconds, locale) {
  const [n, unit] = seconds < 120 ? [seconds, "second"] : seconds < 7200 ? [Math.ceil(seconds / 60), "minute"] : [Math.ceil(seconds / 3600), "hour"];
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(n);
}

/** Whether something that an answer changed is there now, by its changes: as the server says it (someMade in chats.js). */
export const someMade = (changes) => changes.some(({ proposal }) => proposal.undo === "ready" || proposal.undo === "redone");
/** The same of a message: by its changes where they came with it, else as the server said when the message was read (`made`). */
const hasMade = (m) => (m.changes ? someMade(m.changes) : m.made === true);

/** The messages of a conversation as the chat shows them. `texts`: what to say of an answer that the server was stopped in the middle of (see `createEngine`). */
export const mapMessages = (list, texts = null) =>
  (Array.isArray(list) ? list : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant"))
    .map((m) => ({
      ...(typeof m.id === "string" ? { id: m.id } : {}),
      role: m.role,
      content: typeof m.content === "string" ? m.content : "",
      ...(Array.isArray(m.sources) && m.sources.length ? { sources: m.sources } : {}),
      ...(Array.isArray(m.help) && m.help.length ? { help: m.help } : {}),
      ...(typeof m.error === "string" && m.error ? { error: m.error } : m.cut && texts ? { error: m.made ? texts.restartedChanged : texts.restarted } : {}),
      ...(m.stopped ? { stopped: true } : {}),
      // An answer worked out in steps: its text, steps and changes are the run's.
      ...(typeof m.runId === "string" && m.runId ? { runId: m.runId } : {}),
      // A quick one: the changes themselves are asked for by its id.
      ...(m.way === "quick" ? { way: "quick" } : {}),
      ...(typeof m.answer === "string" && m.answer ? { answer: m.answer } : {}),
      // Whether something of them is there, where the answer broke off or waits.
      ...(typeof m.made === "boolean" ? { made: m.made } : {}),
      // The question under which that is kept: asked again, it goes on with it.
      ...(typeof m.answerOf === "string" && m.answerOf ? { answerOf: m.answerOf } : {}),
      ...(typeof m.note === "string" && m.note ? { note: m.note } : {}),
      ...(m.steps ? { steps: true } : {}),
      ...(m.asks ? { asks: true } : {}),
      ...(speaksOfIn(m.speaksOf).length ? { speaksOf: speaksOfIn(m.speaksOf) } : {}),
      // One that looked things up by itself: what it looked into, how long that took, whether anything of it came from
      // the web, and the question it stopped with, while that waits for the person. Once another question has followed,
      // the server keeps only that it had asked: the message then says that nothing was looked up.
      ...(m.v === 2 ? { v: 2 } : {}),
      ...(keptRows(m.activity).length ? { activity: keptRows(m.activity) } : {}),
      ...(Number.isFinite(m.ms) && m.ms >= 0 ? { ms: m.ms } : {}),
      ...(m.web === true ? { web: true } : {}),
      ...(consentOf(m.consent) ? { consent: consentOf(m.consent) } : {}),
      ...(m.asked === "web" && !consentOf(m.consent) ? { unasked: true } : {}),
      // Asked by voice: it names no source in its text, so that its sources are found another way.
      ...(m.spoken === true ? { spoken: true } : {}),
    }));

/**
 * The answer of a run for the page it is inserted in: its references to pages and web pages as links (`origin`: the
 * address of the app), those to anything else (the app's help) left out.
 */
export function withRunLinks(text, sources, origin = "") {
  const link = (x) => {
    const href =
      x.type === "page" && typeof x.id === "string" && /^[\w-]+$/.test(x.id)
        ? `${origin}/page/${x.id}`
        : x.type === "web" && typeof x.url === "string" && /^https?:\/\//i.test(x.url)
          ? x.url.replace(/[()<>\s]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()}`)
          : null;
    return href ? `[${String(x.title || "…").replace(/[[\]]/g, "")}](${href})` : null;
  };
  return String(text ?? "").replace(/( ?)\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g, (all, space, list) => {
    const found = list.split(/\s*,\s*/).map((n) => (sources ?? []).find((x) => x.n === Number(n)));
    if (!found.every(Boolean)) return all;
    const links = found.map(link).filter(Boolean);
    return links.length ? space + links.join(", ") : "";
  });
}

/**
 * The conversations of the history in two groups, the most recent first: those about what the chat shows now (this page,
 * or everything), then the others. One nothing was written in (a failed first question) is left out, unless it is open.
 */
export function groupChats(list, { scope, pageId, current = null }) {
  const sorted = (Array.isArray(list) ? list : [])
    .filter((c) => c && (c.count > 0 || c.id === current))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || (b.createdAt ?? 0) - (a.createdAt ?? 0));
  const here = sorted.filter((c) => (scope === "all" ? c.scope === "all" : c.scope === "page" && c.pageId === pageId));
  return { here, others: sorted.filter((c) => !here.includes(c)) };
}

/** The conversation of the history to go to once one is deleted: the one after it, else the one before; null when it was alone. */
export function besideChat({ here, others }, id) {
  const ids = [...here, ...others].map((c) => c.id);
  const at = ids.indexOf(id);
  return at < 0 ? null : (ids[at + 1] ?? ids[at - 1] ?? null);
}

/**
 * Whether the focus fell out of the chat: `held`, the control that had it, is gone or turned off, and nothing else (`now`:
 * the page's active element) took it.
 */
export const focusLost = (held, now, body) => !!held && (!held.isConnected || !!held.disabled) && (!now || now === body || now === held);

/**
 * The conversation with a new answer to point at from the one the chat is on (`S`, null when there is nothing to ask
 * about): the latest of `answers` (see `unseen` of the engine), else the one of a run not looked at (`run`). Null when
 * that is the one the chat is on, also under the history, or the one an empty chat about the same thing is about to show
 * (see `resume`).
 */
export function newsElsewhere(answers, run, S) {
  const shown = (c) => !!S && (c.session === S || (!!c.id && c.id === S.chatId));
  const answer = [...answers].reverse().find((c) => !shown(c));
  if (answer) return answer;
  if (!run || shown(run)) return null;
  const same = !!S && !S.fresh && !S.messages.length && run.scope === S.scope && (S.scope === "all" || run.pageId === S.pageId);
  return same ? null : run;
}

/** A time, short: the hour for today, the day for this year, the day and year before. */
export function whenText(at, now, locale) {
  const date = new Date(at);
  const today = new Date(now);
  try {
    if (date.toDateString() === today.toDateString()) return date.toLocaleTimeString(locale, { hour: ["en", "ar"].includes(locale) ? "numeric" : "2-digit", minute: "2-digit" });
    const sameYear = date.getFullYear() === today.getFullYear();
    return date.toLocaleDateString(locale, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}

/**
 * The conversations of the chat, apart from the screen that shows them: one "session" for what is being asked about
 * (a page, or everything), each with the messages on show, the conversation kept on the server for it (`chatId`) when
 * conversations are kept, and the answer being written. A session goes on writing when the chat is closed.
 *
 * `api(path, init)` and `stream(path, init)` call the plugin's routes (the second hands the answer over as it comes);
 * `info()` is what /info said; `onEnd(session)` is called when an answer is over; `texts.empty` says the model gave
 * no answer, `texts.nothingDone` that the connection broke and nothing was changed, `texts.changesStay` that it broke and
 * that what was changed before stays, `texts.consentGone` that a question of
 * the assistant is no longer asked, `texts.restarted` and `texts.restartedChanged` that the server was started anew in the
 * middle of the answer, and that nothing was changed, or that what was stays; `describe(error)` puts an error in words;
 * `asking` keeps which question is being answered for the next time the app is
 * opened (`get()`, `set(value)`, null for none); `wait(ms)` is for tests.
 */
export function createEngine({ api, stream, info, refresh = () => {}, onEnd = () => {}, texts, describe = messageOf, asking = { get: () => null, set: () => {} }, wait }) {
  const pause = wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  /** Those who wait to look again at an answer, to be called when that is worth it at once (see `wake`). */
  const sleepers = new Set();
  /** Waits for this long, or until `wake`: says whether it was that. */
  const rest = (ms) => {
    let up;
    const woken = new Promise((resolve) => sleepers.add((up = () => resolve(true))));
    return Promise.race([pause(ms).then(() => false), woken]).finally(() => sleepers.delete(up));
  };
  const wakeAll = () => {
    for (const up of [...sleepers]) up();
  };
  const sessions = new Map();
  const listeners = new Set();
  let version = 0;
  const bump = () => {
    version++;
    for (const l of [...listeners]) l();
  };
  const noticeOf = (error) => ({ kind: failureKind(error), text: describe(error) });
  // The session on screen (null while the chat is closed, or shows the history), and those whose answer came while they
  // were not, the latest last.
  let onScreen = null;
  const unseen = new Set();
  const sameChat = (a, b) => !!a && !!b && (a === b || (!!a.chatId && a.chatId === b.chatId));
  /** Counts what came in a session, or in another one of the same conversation, as seen. Says whether something was new. */
  const seen = (S) => {
    let some = false;
    for (const other of [...unseen]) if (sameChat(other, S)) some = unseen.delete(other) || some;
    if (some) bump();
    return some;
  };
  /** An answer is over. One nobody sees come is kept in mind, unless its conversation can't be shown any more. */
  const ended = (S) => {
    if (!sameChat(S, onScreen) && !S.forgotten && (S.chatId || !S.dead)) {
      seen(S);
      unseen.add(S);
      bump();
    }
    onEnd(S);
  };
  const keeping = () => info()?.chats?.keep === true;
  const maxMessages = () => info()?.chats?.maxMessages ?? 200;
  /** Whether the server gives answers that look things up by themselves, in the form `loopAnswer` reads. */
  const loops = () => info()?.loop?.v === 2;
  /** Whether an answer goes on on the server when this browser leaves it: it is then ended by /stop alone. */
  const stays = () => info()?.loop?.stays === true;
  /** Stops an answer on the server, by the id of its question or in a conversation. One that can't be told now is told again (see `findOut`). */
  const halt = (which) => api("/stop", { method: "POST", body: which }).catch(() => {});
  /** The search service of the web lookups: a yes to the web holds for the one it was given for. */
  const searchHost = () => info()?.loop?.searchHost ?? null;
  /** What the server says of a conversation's yes to the web, where it says anything. */
  const hearWeb = (S, chat) => {
    if (chat && typeof chat === "object" && "web" in chat) S.web = chat.web ? { host: typeof chat.web === "object" ? (chat.web.host ?? null) : searchHost() } : null;
  };
  /** What a message that stopped with a question does not take along when its answer goes on: that comes anew. What it changed before stays. */
  const ANEW = ["speaksOf", "consent", "error", "stopped", "late", "loose", "written", "ms", "sources", "help", "broke", "lost", "there", "unsent", "unasked", "byWords", "spoken"];
  const goingOn = (paused, fields) => ({ ...Object.fromEntries(Object.entries(paused).filter(([name]) => !ANEW.includes(name))), ...fields, activity: [] });
  /** A message whose question to the person is no longer asked. */
  const unasked = ({ consent: _, ...m }) => ({ ...m, unasked: true });
  /** A message whose answer is over: a lookup whose result never came was stopped. */
  const still = (m) => (m.activity?.some(isRunning) ? { ...m, activity: m.activity.map((row) => (isRunning(row) ? { ...row, state: "stopped" } : row)) } : m);

  const blank = (key, scope, pageId) => ({
    key,
    scope,
    pageId: scope === "page" ? pageId : null,
    chatId: null,
    title: "",
    // Each conversation has its own. `effortChosen`: the person chose it in this very one, so that it counts for spoken questions too.
    effort: "default",
    effortChosen: false,
    messages: [],
    running: false,
    loading: false,
    // Another window, or an earlier visit, is still writing an answer in the conversation; or the connection broke, and
    // what became of the question is being asked.
    busy: false,
    // The server refused a question for want of room in the conversation.
    full: false,
    // Begun anew on purpose: not filled with a conversation whose work is under way.
    fresh: false,
    // The person's yes to looking things up on the web in this conversation, as far as the browser knows of it:
    // { host }, the search service it was given for. Null without one.
    web: null,
    notice: null,
    controller: null,
    making: null,
    // Stops the answer whose connection broke, while it is asked what became of it (see `findOut`).
    halt: null,
    // The look at the conversation that is to come, while another window writes in it.
    watch: null,
    settleUntil: 0,
    dead: false,
    // Its conversation was deleted.
    forgotten: false,
    timer: null,
  });
  const retire = (S) => {
    S.dead = true;
    clearTimeout(S.timer);
  };
  /** The session of a key, made when it is new. */
  const session = (key, scope, pageId) => {
    let S = sessions.get(key);
    if (!S) sessions.set(key, (S = blank(key, scope, pageId)));
    return S;
  };
  /** Whether no question fits in the conversation any more. */
  const isFull = (S) => S.full || (keeping() && !!S.chatId && S.messages.length + 2 > maxMessages());
  /** A conversation kept earlier, still readable now that the administrator no longer keeps conversations. */
  const isReadOnly = (S) => !keeping() && !!S.chatId;

  /** A new, empty conversation in place of the one of the key (what is being written in the old one is kept). */
  function fresh(key) {
    const old = sessions.get(key);
    if (!old) return null;
    retire(old);
    const S = { ...blank(key, old.scope, old.pageId), fresh: true };
    sessions.set(key, S);
    bump();
    return S;
  }

  /**
   * Opens a conversation kept on the server in a session, in place of what it had. A conversation that this chat is
   * writing an answer in (or loading, or watching) is not read again: its session, with its Stop, is the one shown.
   */
  async function open(key, scope, pageId, id) {
    const old = sessions.get(key);
    if (old && !old.dead && old.chatId === id && (old.running || old.loading || old.busy)) return old;
    // The same conversation, being written in under another key: its session moves to this key.
    for (const [k, other] of sessions) {
      if (k === key || other.dead || other.chatId !== id || !other.running) continue;
      sessions.delete(k);
      other.key = key;
      other.scope = scope;
      other.pageId = scope === "page" ? pageId : null;
      if (old) retire(old);
      sessions.set(key, other);
      bump();
      return other;
    }
    if (old) retire(old);
    const S = blank(key, scope, pageId);
    sessions.set(key, S);
    S.loading = true;
    bump();
    try {
      const r = await api(`/chats/${encodeURIComponent(id)}`);
      S.chatId = r.chat.id;
      S.title = r.chat.title || "";
      S.effort = effortValue(info()?.efforts, r.chat.effort);
      S.effortChosen = S.effort !== "default" && r.chat.effortChosen === true;
      S.messages = mapMessages(r.messages, texts);
      hearWeb(S, r.chat);
      S.busy = !!r.chat.busy;
      if (S.busy) watch(S, 0);
    } catch (e) {
      S.notice = noticeOf(e);
    } finally {
      S.loading = false;
      bump();
    }
    return S;
  }

  /** Looks again, now and then, until nobody is writing an answer in the conversation. `wait`: how long until the next look. */
  function watch(S, tries, wait = WATCH_EVERY) {
    clearTimeout(S.timer);
    if (S.dead || tries > 400) return;
    const turn = (S.watch = {});
    S.timer = setTimeout(async () => {
      // One that was begun since has taken its place.
      const over = () => S.dead || S.watch !== turn;
      if (over() || !S.chatId) return;
      try {
        const r = await api(`/chats/${encodeURIComponent(S.chatId)}`);
        if (over()) return;
        S.messages = mapMessages(r.messages, texts);
        S.title = r.chat.title || S.title;
        hearWeb(S, r.chat);
        S.busy = !!r.chat.busy;
        bump();
        if (S.busy) return watch(S, tries + 1);
        S.watch = null;
        // That it was busy, as a question was told that came meanwhile, is over.
        if (S.notice?.kind === "busy") S.notice = null;
        await answerThere(S);
      } catch (e) {
        if (over()) return;
        // Away for a moment: the answer is still to come.
        if (brokeOff(e) || notThere(e)) return watch(S, tries);
        S.busy = false;
        S.watch = null;
        S.notice = noticeOf(e);
        bump();
      }
    }, wait);
  }

  /**
   * Nobody writes an answer in a conversation any more that this chat didn't read itself. When it is the question noted for the
   * next start of the app, that is done with; and where it has no answer, as the server was stopped in the middle, what became of
   * it is asked for, and said under it. Where the conversation ends with an answer, that may be an earlier one: the noted question
   * may never have reached the server.
   */
  async function answerThere(S) {
    const noted = asking.get();
    if (noted && noted.chatId === S.chatId) {
      if (S.messages[S.messages.length - 1]?.role === "user") {
        asking.set(null);
        S.messages = [...S.messages, { role: "assistant", askId: noted.askId, content: "", pending: true }];
        await findOut(S, noted.askId);
      } else {
        let is = null;
        let error = null;
        try {
          is = await api(`/asks/${encodeURIComponent(noted.askId)}`);
        } catch (e) {
          error = e;
        }
        // Another question was asked here meanwhile, and is noted now.
        if (asking.get()?.askId !== noted.askId) return bump();
        // It is only being made ready: the answer is still to come.
        if (is?.state === "writing") {
          S.busy = true;
          bump();
          return watch(S, 0);
        }
        // Not known for sure: looked for once more at the next start.
        if (error && (error.status !== 404 || notThere(error))) return bump();
        asking.set(null);
        if (error) {
          S.notice = { kind: "error", text: texts.nothingDone };
          return bump();
        }
      }
    }
    bump();
    ended(S);
  }

  /**
   * The app was closed or loaded anew while an answer was being written, less than an hour ago: opens its conversation where it was
   * asked, and waits for the answer if it is still to come. Nothing is said of one that can't be opened (any more): nobody asked for it now.
   */
  async function comeBack() {
    const noted = asking.get();
    if (!noted) return;
    if (!keeping() || !(Date.now() - noted.at < BACK_WITHIN)) return void asking.set(null);
    const { key, scope, pageId, chatId } = noted;
    if (sessions.get(key)?.messages.length || sessions.get(key)?.running) return;
    const S = await open(key, scope, pageId, chatId);
    if (S.notice) {
      if (["gone", "off"].includes(S.notice.kind)) asking.set(null);
      retire(S);
      if (sessions.get(key) === S) sessions.delete(key);
      bump();
    } else if (!S.busy) await answerThere(S);
  }

  /**
   * Opens, in a session with nothing in it, the conversation of what it is about whose work in steps is under way or has
   * a new answer (a run that an earlier version started goes on while the app is closed).
   */
  async function resume(key, scope, pageId) {
    const S = session(key, scope, pageId);
    const untouched = () => sessions.get(key) === S && !S.fresh && !S.chatId && !S.messages.length && !S.running && !S.loading;
    if (!keeping() || !untouched()) return;
    let list;
    try {
      list = (await api("/chats")).chats;
    } catch {
      return;
    }
    // The most recent first.
    const found = (Array.isArray(list) ? list : []).find((c) => c.run && (scope === "all" ? c.scope === "all" : c.scope === "page" && c.pageId === pageId));
    if (found && untouched()) await open(key, scope, pageId, found.id);
  }

  /** Makes the conversation a session asks in, on the server. */
  async function create(S, data) {
    const body = { scope: S.scope, effort: S.effort, ...(S.effortChosen ? { effortChosen: true } : {}), ...(S.scope === "page" ? { pageId: S.pageId, pageTitle: data.title ?? "" } : {}) };
    const { chat } = await api("/chats", { method: "POST", body });
    S.chatId = chat.id;
    S.title = chat.title || "";
  }
  /** A conversation made for a question nothing was kept of: not left empty in the history. */
  function discard(S) {
    const id = S.chatId;
    if (!id) return;
    S.chatId = null;
    S.title = "";
    void api(`/chats/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
  }

  /**
   * The connection broke before the answer to a question was over, and the server may have gone on with it. Asks what became
   * of it until the server says so, however long it is away: then the answer is shown as it would have been, or that nothing
   * was changed. Until then the message is `lost` (`broke` stays, unless the answer came whole after all), and the conversation
   * takes no other question. Where the server goes on with an answer that was left, it is `lost` for as long as that is written,
   * and `there` while the server says so: only then is it known to be worked on.
   * `stop`: the person stopped it, which may have come too late: the message is `stopping` until that is known, and what was
   * made is shown. They may do so while it is looked for as well (`S.halt`): it is a stop like any other from then on. While the
   * server can't be reached it is `away`: it is told of the stop as soon as it can.
   * `instead`: the message to show again when the server never got the request (the one that waits for a
   * yes or a no, for a request that answered it). `before`: the messages to show again then, when the question came after
   * one that waits so: on the server that one still waits.
   *
   * What was changed before the question, or before the person was asked something, stays on show, and is never denied.
   */
  async function findOut(S, askId, { stop = false, instead = null, before = null } = {}) {
    const put = (fields, over = {}) => {
      const last = S.messages[S.messages.length - 1];
      // No lookup goes on for this browser any more, whatever the server does, unless it is said to work on.
      const rows = fields.lost && stays() ? (m) => m : still;
      S.messages = [...S.messages.slice(0, -1), rows({ ...(over.anew ? { role: "assistant", askId, content: "", ...(last.answerOf ? { answerOf: last.answerOf } : {}) } : last), ...(stop ? {} : { broke: true }), ...fields, phase: null })];
      bump();
    };
    // What was written by then stays. Of an answer that looked things up, the text is the one the server kept, which holds
    // no link but to what was read; while it can't be had, the message is `loose` (see `keptText`).
    const stopped = (kept) => {
      const last = S.messages[S.messages.length - 1];
      const text = last.v === 2 && last.content.trim() ? (typeof kept?.content === "string" ? { content: kept.content } : { loose: true }) : {};
      put({ pending: false, thinking: 0, lost: false, stopping: false, error: null, stopped: true, ...text });
    };
    /** What the message shows of changes that were made before: those stay. */
    const { answer: had, changes, note, made } = S.messages[S.messages.length - 1];
    const shown = had ? { answer: had, ...(changes ? { changes } : {}), ...(made === undefined ? {} : { made }), ...(note ? { note } : {}) } : {};
    /** Whether something of them is there: a change that only waits on its card is none. Not denied where nobody has said it. */
    const hadMade = !!had && (hasMade({ changes, made }) || (!changes && made === undefined));
    S.running = false;
    S.controller = null;
    S.busy = true;
    let looks = 0;
    S.halt = () => {
      stop = true;
      looks = 0;
      put({ stopping: true, away: false, lost: false, there: false, broke: false });
      // Between two networks it doesn't arrive: said again before each look.
      void halt({ askId }).then(wakeAll);
    };
    put(stop ? { stopping: true } : { lost: true, there: false });
    /** How often the server said that it never got the question: once may be too early. */
    let missing = 0;
    // Nobody can come back to a conversation that was deleted, or to one that isn't kept and was replaced.
    for (; !S.forgotten && (S.chatId || !S.dead); looks++) {
      // Said again for as long as it is being written: the first word of it may have been lost, or have come too early.
      if (stop && looks) await halt({ askId });
      try {
        const is = await api(`/asks/${encodeURIComponent(askId)}`);
        if (is.state !== "writing") {
          // Why it was cut short is said below.
          const [answer] = mapMessages([is.message]);
          const { stopped: cut, error, ...rest } = answer ?? {};
          const told = rest.answer ? { ...rest, made: !!is.changed } : rest;
          // A question the answer stopped with is an answer: it waits for the person.
          const nothing = is.state !== "done" || !(told.content?.trim() || told.answer || told.steps || told.runId || told.consent || error);
          const changed = is.changed || hadMade;
          const broke = is.interrupted ? (changed ? texts.restartedChanged : texts.restarted) : changed ? texts.changesStay : texts.nothingDone;
          // Not ended by the broken connection: somebody stopped it, here or in another window.
          const halted = !!cut && stays() && !is.left;
          // Nothing came of the answer to the card, and the card still waits.
          if (is.state === "nothing" && told.consent) put({ ...shown, ...told, pending: false, lost: false, stopping: false, error: stop ? null : broke }, { anew: true });
          else if (stop && nothing) stopped(answer);
          // Over before the stop came, it says that the stop came too late; stopped after it had changed something, that this stays.
          else if (stop) put({ ...told, pending: false, error: error ?? null, ...(told.answer ? { stopped: true, ...(cut || is.interrupted ? {} : { late: true }) } : {}) }, { anew: true });
          // Nothing broke off where it was stopped, nor where it went on and failed by itself.
          else if (halted || (error && stays())) put({ ...(nothing ? shown : {}), ...told, broke: false, pending: false, lost: false, error: error ?? null, ...(halted ? { stopped: true } : {}) }, { anew: true });
          else {
            // Of one that the server was stopped in the middle of, only what it had changed is left.
            const cutShort = nothing || !!is.interrupted;
            put({ ...(nothing ? shown : {}), ...told, broke: cutShort, pending: false, lost: false, error: cutShort ? [broke, error].filter(Boolean).join(" ") : (error ?? null), ...(cut && told.answer && !cutShort ? { stopped: true } : {}) }, { anew: true });
          }
          break;
        }
        // Reached again: it is being written, which the conversation says.
        put({ lost: !stop && stays(), there: true, ...(stop ? { stopping: true, away: false } : {}) });
      } catch (e) {
        if (e?.status === 404 && !notThere(e) && ++missing > 1) {
          // What it had changed shows that it did reach the server, and was deleted there with its conversation since.
          if (before && !had) {
            S.messages = before;
            S.busy = false;
            S.halt = null;
            S.notice = stop ? null : { kind: "error", text: texts.nothingDone };
            return { ok: false, restore: true };
          }
          if (instead) put({ ...instead, ...shown, pending: false, lost: false, stopping: false, ...(stop ? {} : { error: hadMade ? texts.changesStay : texts.nothingDone }) }, { anew: true });
          else if (stop) stopped();
          else put({ ...shown, pending: false, lost: false, ...(had ? {} : { unsent: true }), error: hadMade ? texts.changesStay : texts.nothingDone }, { anew: true });
          break;
        }
        // A stop goes on being one, also while nobody hears of it; where leaving the answer was the stop, nobody knows what became of it.
        if (stop && stays()) put({ stopping: true, away: brokeOff(e) || notThere(e) });
        else if (!stop || brokeOff(e) || notThere(e)) put({ lost: true, there: false, stopping: false });
      }
      const waits = stop ? LOOKS_STOPPED : LOOKS;
      if (await rest(waits[Math.min(looks, waits.length - 1)])) looks = 0;
    }
    S.busy = false;
    S.halt = null;
    // An answer to the card may have been taken all the same, and a yes with it: that is to be seen, and can be taken back.
    if (S.chatId && (!S.title || instead) && !S.forgotten) {
      try {
        const { chat } = await api(`/chats/${encodeURIComponent(S.chatId)}`);
        S.title = chat.title || S.title || "";
        hearWeb(S, chat);
      } catch {
        // The next answer brings it.
      }
    }
    return { ok: true };
  }

  /**
   * An answer that looked things up broke off with an error: what stands on screen is what was written, not what the
   * server keeps of it, which holds no link but to what was read. Takes the kept text in its place. While that can't be
   * had, the message is `loose`: it is not offered for a page.
   */
  async function keptText(S, askId) {
    const mine = () => S.messages[S.messages.length - 1]?.askId === askId;
    for (const wait of [0, 300, 1000]) {
      if (wait) await pause(wait);
      try {
        const is = await api(`/asks/${encodeURIComponent(askId)}`);
        // Still being kept: in a moment.
        if (is.state === "writing") continue;
        if (typeof is.message?.content === "string" && mine()) patch(S, { content: is.message.content, loose: false });
        return;
      } catch {
        return;
      }
    }
  }

  /**
   * What a quick question says besides the question: how it was asked, the day it is there, what "undo that" is about, and that
   * this chat finds its answer also when the connection closes (`stays`).
   * `answerOf`: the question whose answer it goes on with, when it is asked again after that one stopped to ask
   * something and is no longer asked, or failed after it had changed something: what was changed then is found again,
   * and not made twice.
   */
  function quickBody(S, { spoken, openPageId, answerOf }, kept) {
    const answers = kept ? [] : S.messages.filter((m) => m.role === "assistant").reverse();
    const last = answers.find((m) => m.answer);
    // "Add it anyway" is about the newest one alone: the server is told whether that is the same.
    const newest = answers.find((m) => m.answer || !unanswered(m));
    return {
      way: "quick",
      ...(loops() ? { v: 2, stays: true } : {}),
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      // What the app itself says in the answer is read aloud as well: in the language spoken last.
      ...(spoken ? { spoken: true, ...(S.spokenIn ? { spokenIn: S.spokenIn } : {}) } : {}),
      ...(S.scope === "all" && openPageId ? { openPageId } : {}),
      ...(last ? { lastAnswer: last.answer } : {}),
      ...(newest?.answer ? { newestAnswer: newest.answer } : {}),
      ...(loops() && typeof answerOf === "string" && answerOf ? { answerOf } : {}),
      // Where conversations aren't kept, the browser is the one to remember the person's yes to the web, and for which
      // search service it was: the server knows the one of today.
      ...(!kept && loops() && S.web && S.web.host === searchHost() ? { webOk: { host: S.web.host } } : {}),
    };
  }

  /** What a request for this session carries, in a kept conversation or not. */
  function bodyOf(S, question, askId, data, history, kept) {
    // A spoken question is answered at the fast effort, unless the person chose another one in this very conversation.
    const more = { askId, effort: S.effort, ...(S.effortChosen ? { effortChosen: true } : {}), ...(data.way === "quick" ? quickBody(S, data, kept) : {}) };
    if (kept) {
      return { chatId: S.chatId, question, ...more, ...(S.scope === "page" ? { title: data.title ?? "", text: data.text ?? "" } : {}) };
    }
    const messages = history.map(({ role, content }) => ({ role, content }));
    return S.scope === "all" ? { messages, ...more } : { pageId: S.pageId, title: data.title ?? "", text: data.text ?? "", messages, ...more };
  }

  /** Changes the newest message of a session. */
  const patch = (S, fields) => {
    const last = S.messages.length - 1;
    S.messages = S.messages.map((m, i) => (i === last ? { ...m, ...fields } : m));
    bump();
  };
  /** A question was refused as another window, or an answer that was left, has the conversation: it is watched, and can be stopped (see `stopThere`). */
  const busyThere = (S) => {
    if (S.notice?.kind !== "busy" || !S.chatId || !stays()) return;
    S.busy = true;
    watch(S, 0);
  };
  /** An answer is over, whatever became of it. */
  const settle = (S, result) => {
    S.running = false;
    S.controller = null;
    bump();
    // The usage count and the index state of /info come with the answer: draw again once they are known.
    void Promise.resolve(refresh())
      .catch(() => {})
      .then(bump);
    ended(S);
    return result;
  };
  /**
   * What the model is given again when conversations are not kept: the questions that were answered (one asked again after an
   * error or a stop is sent once). An answer that stopped with a question has no text: that it asked is said in its place. One
   * that had changed something and then broke off says so: what follows may go on from there.
   */
  const answered = (list) => list.filter((m, i) => !unanswered(m) && !unanswered(list[i + 1])).map(said);
  const cutShort = (m) => !!m.answer && (!!m.error || (!!m.stopped && !m.content.trim()));
  const said = (m) => (cutShort(m) ? { ...m, content: [m.content.trim(), BROKE_OFF].filter(Boolean).join("\n\n") } : m.content.trim() || !(m.consent || m.unasked) ? m : { ...m, content: ASKED_WEB });
  const unanswered = (m) => m?.role === "assistant" && ((m.error && !cutShort(m)) || !said(m).content.trim());

  /**
   * Sends a request whose answer comes as it is written, and reads it into the newest message of the session (`askId`:
   * the id of the request), until it is over or the person stops it. `quick`: the answer may change things, so that what
   * became of one that broke off is asked for. `refused(e)`: what to do with a refusal of the server; it resolves what
   * the caller gives back. `begun()`: the server took the request. `inPlace`: the newest message is one that goes on, with
   * no question before it that was just added; `instead`: that message as it was, `before`: the messages as they were (see
   * `findOut`).
   */
  async function follow(S, c, { path, body, askId, quick, withHead, refused, begun, inPlace = false, instead = null, before = null }) {
    // For the app when it is opened again before the answer is over: only a kept conversation can be come back to.
    if (quick && S.chatId && keeping()) asking.set({ askId, chatId: S.chatId, key: S.key, scope: S.scope, pageId: S.pageId, at: Date.now() });
    try {
      return await followed(S, c, { path, body, askId, quick, withHead, refused, begun, inPlace, instead, before });
    } finally {
      if (asking.get()?.askId === askId) asking.set(null);
    }
  }
  async function followed(S, c, { path, body, askId, quick, withHead, refused, begun, inPlace, instead, before }) {
    try {
      let res;
      for (let tries = 0; ; tries++) {
        try {
          res = await stream(path, { method: "POST", body, signal: c.signal });
          break;
        } catch (e) {
          // Just after a stop, the server may still be keeping the answer that was stopped: ask again in a moment.
          if (e?.code === "chat_busy" && Date.now() < S.settleUntil && tries < 16 && !c.signal.aborted) {
            await pause(500);
            if (!c.signal.aborted) continue;
          }
          throw e;
        }
      }
      refusePage(res);
      begun?.();
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let raw = "";
      let placed = inPlace;
      /** Whether the head of the answer was read: what it says of the yes to the web is of then, and may be taken back since. */
      let headed = false;
      /** What came besides the text. */
      const beside = (now) => {
        const fields = {};
        for (const name of ["way", "v", "written", "changing", "unsure", "answer", "changes", "note", "steps", "asks", "speaksOf", "consent", "ms"]) if (now[name]) fields[name] = now[name];
        if (now.sources?.length) fields.sources = now.sources;
        if (now.help?.length) fields.help = now.help;
        // What an answer that looks things up is doing changes back and forth; any other is thought about until something of it comes.
        if (now.v === 2) Object.assign(fields, { phase: now.phase, activity: now.activity, changing: !!now.changing, many: now.many ?? 0 });
        else fields.phase = now.text || now.written || now.error ? null : "thinking";
        return fields;
      };
      const show = (now) => {
        if (now.chat?.title) S.title = now.chat.title;
        if (!headed && now.chat) {
          headed = true;
          hearWeb(S, now.chat);
        }
        // The server took the words for the answer to what an earlier message asked: that one goes on, and the question
        // and the answer added for the words go, as they are not kept either.
        if (now.resumed && !placed) {
          placed = true;
          const at = S.messages.length - 3;
          if (S.messages[at]?.role === "assistant" && S.messages[at + 1]?.role === "user") S.messages = [...S.messages.slice(0, at), goingOn(S.messages[at], { ...S.messages[at + 2], answerOf: now.resumed })];
        }
        patch(S, { content: now.text, ...beside(now) });
      };
      for (;;) {
        const { value, done } = await nextPiece(reader);
        if (done) break;
        raw += decoder.decode(value, { stream: true });
        const now = chatAnswer(raw, withHead);
        if (now) show(now);
      }
      raw += decoder.decode();
      const end = chatAnswer(raw, withHead) ?? { text: "", error: null };
      // Closed by something in between as if all were well: a quick answer has a head, and says what became of its changes. One
      // that asks back is whole: what was being written beside the question is dropped. One that looks things up says that it
      // has come to its end, and none ends in the middle of a lookup.
      const cut = end.v === 2 ? !end.whole || end.changing || end.activity.some(isRunning) : end.changing && !end.changes;
      if (quick && (end.way !== "quick" || (cut && !end.asks && !end.consent && !end.error))) return settle(S, await findOut(S, askId, { instead, before }));
      show(end);
      // An answer that broke off was not read through by the server before it was sent: see `keptText`.
      const loose = end.v === 2 && !end.whole && !end.consent && !!end.text.trim();
      patch(
        S,
        still({
          ...S.messages[S.messages.length - 1],
          pending: false,
          thinking: 0,
          phase: null,
          // A question it stopped with is an answer.
          error: end.error ?? (end.text.trim() || end.changes?.length || end.steps || end.consent ? null : texts.empty),
          ...(loose ? { loose: true } : {}),
        }),
      );
      if (loose) await keptText(S, askId);
      return settle(S, { ok: true });
    } catch (e) {
      if (c.signal.aborted) {
        S.settleUntil = Date.now() + SETTLE;
        // Its changes may be made by now, or be under way: "stopped" is said once the server says so.
        if (quick) return settle(S, await findOut(S, askId, { stop: true, instead, before }));
        patch(S, { pending: false, thinking: 0, phase: null, error: null, stopped: true });
        return settle(S, { ok: true });
      }
      if (brokeOff(e) || e?.code === "ask_writing") return settle(S, await findOut(S, askId, { instead, before }));
      return settle(S, await refused(e));
    }
  }

  /**
   * Asks a question in the session: `data` is the page's { title, text } for a question about a page, and for a quick answer
   * also `way` "quick", `spoken` and `openPageId` (the page that is open, for a question about everything). `data.askId`: that
   * of the question when it is asked again (the one its answer has); `data.answerOf`: the question whose answer it goes on with
   * (see `quickBody`). Resolves { ok } and, when the question was refused and left
   * no trace, `restore` (put it back in the text box). When the connection breaks, it resolves once it is known what became of
   * the question.
   */
  async function send(S, question, data = {}) {
    const q = String(question ?? "").trim();
    if (!q || S.running || S.loading || S.busy || isFull(S) || isReadOnly(S)) return { ok: false };
    S.notice = null;
    S.running = true;
    bump();
    const kept = keeping();
    const askId = data.askId ?? newAskId();
    const answerOf = loops() && data.answerOf ? data.answerOf : null;
    const last = S.messages[S.messages.length - 1];
    // One that never arrived is only here: asked again, it takes its own place.
    const before = last?.unsent && last.askId === askId ? S.messages.slice(0, -2) : S.messages;
    let created = false;
    const c = new AbortController();
    const fail = (e) => {
      S.notice = noticeOf(e);
      if (S.notice.kind === "full") S.full = true;
      busyThere(S);
      // From the field it would go out as a new question, which knows nothing of what the earlier answer changed.
      if (answerOf && ["error", "busy"].includes(S.notice.kind)) {
        S.notice = { kind: "again", text: S.notice.text, question: q, answerOf };
        return { ok: false };
      }
      return { ok: false, restore: true };
    };
    if (kept && !S.chatId) {
      // Stopped meanwhile, the question is never sent.
      S.making = c;
      try {
        await create(S, data);
        created = true;
      } catch (e) {
        return settle(S, fail(e));
      } finally {
        S.making = null;
      }
      if (c.signal.aborted) {
        discard(S);
        return settle(S, { ok: false, restore: true });
      }
    }
    S.controller = c;
    const history = [...answered(before), { role: "user", content: q }];
    // The time the question was sent is the browser's own: the wait is told from the first second, whatever the server
    // tells of it. `spoken`: answered without numbers, so that its sources are found another way. `answerOf`: the question
    // under which what the answer changes is kept, when that is another than its own.
    const pending = { role: "assistant", askId, content: "", pending: true, phase: "thinking", thinking: Date.now(), ...(data.spoken ? { spoken: true } : {}), ...(answerOf ? { answerOf } : {}) };
    // Another question follows the one an answer stopped with: that one is no longer asked, and says so.
    S.messages = [...before.map((m) => (m.consent ? unasked(m) : m)), { role: "user", content: q }, pending];
    bump();
    return follow(S, c, {
      path: S.scope === "all" ? "/ask" : "/chat",
      body: bodyOf(S, q, askId, data, history, kept),
      askId,
      quick: data.way === "quick",
      withHead: kept || S.scope === "all" || data.way === "quick",
      before: before[before.length - 1]?.consent ? before : null,
      async refused(e) {
        // Whether the server kept the question (and the error as its answer) is read from the server.
        if (S.chatId && !NOTHING_KEPT.has(failureKind(e))) {
          try {
            const r = await api(`/chats/${encodeURIComponent(S.chatId)}`);
            if (r.messages.length > before.length) {
              S.messages = mapMessages(r.messages, texts);
              // The time to wait is in the error only: the answer kept has the server's words.
              const last = S.messages[S.messages.length - 1];
              if (last.error && waitOf(e)) last.error = describe(e);
              if (last.error && answerOf) last.answerOf = answerOf;
              S.title = r.chat.title || S.title;
              return { ok: true };
            }
          } catch {
            // Not reachable now: the server's own error is shown as the answer.
            patch(S, { pending: false, thinking: 0, phase: null, error: describe(e) });
            return { ok: true };
          }
        }
        S.messages = failureKind(e) === "gone" ? [] : before;
        if (failureKind(e) === "gone") {
          S.chatId = null;
          S.title = "";
        } else if (created) discard(S);
        return fail(e);
      },
    });
  }

  /**
   * Answers the question the newest message stopped with, whether the assistant may look this up on the web: `grant` is
   * "chat" (yes, for this conversation), "always" (for every conversation; kept by the server for the person) or "no".
   * The answer then goes on in that message, with no question added: in a conversation kept on the server by a request
   * of its own, otherwise by asking the question again, with the answer to it. `data` is what a question carries about
   * the page and how it was asked; `data.byWords`: the yes was typed or said, not pressed. The answer to a spoken question
   * goes on as one, unless `data.spoken` says otherwise. `data.words`: what the person said with it, when that may be more
   * than the yes or the no. Resolves { ok }.
   */
  async function consent(S, grant, data = {}) {
    const paused = S.messages[S.messages.length - 1];
    const asked = paused?.consent;
    const question = S.messages[S.messages.length - 2];
    const kept = keeping() && !!S.chatId;
    if (!asked || !["chat", "always", "no"].includes(grant) || S.running || S.loading || S.busy || isReadOnly(S)) return { ok: false };
    // Without the conversation on the server, the question is what is sent again.
    if (!kept && question?.role !== "user") return { ok: false };
    S.notice = null;
    S.running = true;
    const askId = newAskId();
    const before = S.messages;
    const c = new AbortController();
    S.controller = c;
    const spoken = data.spoken ?? paused.spoken === true;
    const marks = { ...(data.byWords && grant === "chat" ? { byWords: true } : {}), ...(spoken ? { spoken: true } : {}) };
    S.messages = [...before.slice(0, -1), goingOn(paused, { ...marks, askId, answerOf: asked.of, content: "", pending: true, phase: "thinking", thinking: Date.now() })];
    bump();
    const more = { ...data, spoken, way: "quick" };
    const words = data.words ? { words: data.words.slice(0, MAX_WORDS) } : {};
    const { question: _q, ...again } = kept ? bodyOf(S, "", askId, more, [], true) : {};
    return follow(S, c, {
      path: kept ? "/consent" : S.scope === "all" ? "/ask" : "/chat",
      body: kept
        ? { ...again, v: 2, of: asked.of, grant, ...words }
        : { ...bodyOf(S, question.content, askId, more, [...answered(before.slice(0, -2)), { role: "user", content: question.content }], false), v: 2, consentOf: asked.of, grant, ...words },
      askId,
      quick: true,
      withHead: true,
      inPlace: true,
      instead: paused,
      // A yes for the conversation holds for the search service it was given for. ("Always" is the person's choice, which
      // the server keeps, and "no" allows nothing.)
      begun: () => void (S.web = grant === "chat" ? { host: asked.host } : S.web),
      async refused(e) {
        const gone = failureKind(e) === "gone";
        S.messages = gone ? [] : before;
        if (gone) {
          S.chatId = null;
          S.title = "";
        }
        S.notice = noticeOf(e);
        busyThere(S);
        const again = { kind: "again", text: texts.consentGone ?? describe(e), question: question?.content, answerOf: asked.of };
        // Not kept on the server, the conversation is here alone: the card can't be answered any more, and is taken off.
        if (!kept && e?.code === "consent_gone") {
          S.messages = [...before.slice(0, -1), unasked(paused)];
          S.notice = again;
        }
        if (gone || !kept) return { ok: false };
        // What the conversation holds now is read from the server: another window may have answered meanwhile, or have
        // asked something else, and an error may be kept as the answer.
        try {
          const r = await api(`/chats/${encodeURIComponent(S.chatId)}`);
          if (!Array.isArray(r?.messages)) return { ok: false };
          S.messages = mapMessages(r.messages, texts);
          S.title = r.chat?.title || S.title;
          hearWeb(S, r.chat);
          const now = S.messages[before.length - 1];
          const done = now?.role === "assistant" && !now.consent && !!(now.content.trim() || now.error);
          if (e?.code !== "consent_gone") {
            // The error stands as the answer, with the time to wait where the server gave one.
            if (now?.error) S.notice = null;
            if (now?.error && waitOf(e)) now.error = describe(e);
            if (now?.error) now.answerOf = asked.of;
          } else if (done) S.notice = null;
          // No longer asked: the question can be asked again, as one that goes on with the answer that had asked.
          else if (question?.role === "user") S.notice = again;
        } catch {
          // Not reachable now: as it was, with the server's words.
        }
        return { ok: false };
      },
    });
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    version: () => version,
    touch: bump,
    session,
    peek: (key) => sessions.get(key) ?? null,
    /**
     * Says which session is on screen now (null: the chat is closed, or shows the history). Returns whether it had an
     * answer not seen yet.
     */
    show(S) {
      onScreen = S;
      return !!S && seen(S);
    },
    seen,
    /**
     * The conversations with an answer nobody has seen, the latest last: `id` is null for one that is not kept; `live`
     * says the chat still has it under its key, so that it need not be read from the server.
     */
    unseen: () =>
      [...unseen].map((S) => ({
        session: S,
        id: S.chatId,
        scope: S.scope,
        pageId: S.pageId,
        title: S.title || S.messages.find((m) => m.role === "user")?.content || "",
        live: sessions.get(S.key) === S,
      })),
    isFull,
    isReadOnly,
    send,
    consent,
    open,
    resume,
    fresh,
    comeBack,
    /**
     * Stops the answer being read. Closing the connection doesn't end it on a server that goes on (see `stays`): that is told so. One
     * whose connection broke is stopped as well, while it is looked for.
     */
    stop(S) {
      if (S.halt) return S.halt();
      const { askId } = S.messages[S.messages.length - 1] ?? {};
      if (S.controller && askId) void halt({ askId });
      (S.making ?? S.controller)?.abort();
    },
    /** Stops the answer being written in a conversation that this chat isn't reading: another window's, or its own since the connection broke. */
    async stopThere(S) {
      if (S.halt) return S.halt();
      if (!S.busy || !S.chatId) return;
      try {
        await api("/stop", { method: "POST", body: { chatId: S.chatId } });
      } catch (e) {
        S.notice = noticeOf(e);
        return bump();
      }
      // What is kept of it is there in a moment.
      watch(S, 0, 300);
    },
    /** The browser is online again, or the app in sight: whoever waits to look for an answer looks now. */
    wake() {
      wakeAll();
      for (const S of sessions.values()) if (S.watch && S.busy && !S.dead) watch(S, 0, 0);
    },
    /** Takes back the person's yes to the web in this conversation: the assistant asks again before it looks something up there. */
    async forbidWeb(S) {
      if (!S.web) return;
      if (S.chatId && keeping()) {
        try {
          await api(`/chats/${encodeURIComponent(S.chatId)}`, { method: "PATCH", body: { web: false } });
        } catch (e) {
          S.notice = noticeOf(e);
          bump();
          return;
        }
      }
      S.web = null;
      bump();
    },
    /** Another effort for the next questions; kept with the conversation when it is kept on the server. */
    async setEffort(S, value) {
      if (!KNOWN_EFFORTS.includes(value)) return;
      S.effort = value;
      S.effortChosen = value !== "default";
      bump();
      if (!S.chatId) return;
      try {
        await api(`/chats/${encodeURIComponent(S.chatId)}`, { method: "PATCH", body: { effort: value } });
      } catch (e) {
        S.notice = noticeOf(e);
        bump();
      }
    },
    /** A conversation was renamed. */
    retitle(id, title) {
      for (const S of sessions.values()) if (S.chatId === id) S.title = title;
      bump();
    },
    /** Conversations were deleted (`ids`, or all of them with null): those on show start again, empty. */
    forget(ids) {
      const gone = (S) => !!S.chatId && (!ids || ids.has(S.chatId));
      for (const S of [...unseen]) if (gone(S)) unseen.delete(S);
      for (const [key, S] of [...sessions]) {
        if (!gone(S)) continue;
        S.forgotten = true;
        S.controller?.abort();
        retire(S);
        sessions.set(key, blank(key, S.scope, S.pageId));
      }
      bump();
    },
  };
}

/** Left out of sight, and still read out. */
const UNSEEN = "position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;";
export const CSS = `
:root { --ai-grey: #737373; }
.dark { --ai-grey: #a3a3a3; }
.ai-panel { outline: none; }
.ai-head { display: flex; align-items: center; gap: 6px; font-weight: 600; margin-bottom: 6px; }
.ai-head .ai-state { font-weight: 400; color: var(--ai-grey); font-size: 12px; }
.ai-state .ai-clock { font-variant-numeric: tabular-nums; }
.ai-sr { ${UNSEEN} }
.ai-answer { word-break: break-word; max-height: 50vh; overflow: auto; font-size: 15px; line-height: 1.6; }
.ai-error { color: #b91c1c; margin: 4px 0; }
.dark .ai-error { color: #f87171; }
.ai-cards-note { color: #b45309; font-size: 13px; margin: 4px 0; }
.dark .ai-cards-note { color: #fbbf24; }
.ai-form { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.ai-form label { font-size: 12px; color: var(--ai-grey); width: 100%; }
.ai-input { flex: 1; min-width: 180px; border: 1px solid rgba(128,128,128,.35); border-radius: 6px; padding: 5px 8px; font: inherit; background: transparent; color: inherit; }
.ai-input:focus { outline: 2px solid #8b5cf6; outline-offset: -1px; }
.ai-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
.ai-btn { border: 1px solid rgba(128,128,128,.35); background: transparent; color: inherit; border-radius: 6px; padding: 4px 10px; font: inherit; font-size: 13px; cursor: pointer; }
.ai-btn:hover { background: rgba(128,128,128,.12); }
.ai-btn:disabled { opacity: .5; cursor: default; }
.ai-btn.ai-primary { background: #7c3aed; border-color: #7c3aed; color: #fff; }
.ai-btn.ai-primary:hover { background: #6d28d9; }
.ai-note { margin-top: 8px; font-size: 12px; color: var(--ai-grey); display: flex; gap: 8px; justify-content: space-between; flex-wrap: wrap; }
@keyframes ai-blink { 50% { opacity: 0; } }
.ai-cursor { display: inline-block; width: 7px; height: 1em; vertical-align: text-bottom; background: #8b5cf6; animation: ai-blink 1s steps(1) infinite; margin-inline-start: 1px; }
@media (max-width: 640px) { .ai-btn { padding: 8px 12px; font-size: 14px; } .ai-answer { font-size: 16px; } }
.ai-chat { display: flex; flex-direction: column; height: 100%; font-size: 14px; outline: none; }
.ai-chat-list { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 14px; }
.ai-chat-inner { display: flex; flex-direction: column; gap: 10px; max-width: 860px; margin: 0 auto; }
.ai-msg-user { align-self: flex-end; max-width: 85%; background: #7c3aed; color: #fff; border-radius: 14px; border-end-end-radius: 4px; padding: 6px 11px; white-space: pre-wrap; word-break: break-word; }
.ai-msg-bot { align-self: flex-start; max-width: 100%; }
.ai-msg-run { align-self: stretch; }
.ai-msg-bot .ai-answer { font-size: 14px; max-height: none; overflow: visible; }
.ai-msg-bot .ai-state { color: var(--ai-grey); font-size: 12px; }
.ai-msg-tools { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.ai-msg-tools .ai-btn { font-size: 12px; padding: 2px 8px; }
.ai-hello { color: var(--ai-grey); margin-bottom: 4px; }
.ai-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.ai-chip { border: 1px solid rgba(124,58,237,.35); color: inherit; background: rgba(124,58,237,.06); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 13px; cursor: pointer; }
.ai-chip:hover:not(:disabled) { background: rgba(124,58,237,.14); }
.ai-chip:disabled { opacity: .5; cursor: default; }
.ai-panel-wrap { display: flex; flex-direction: column; height: 100%; }
.ai-scope { display: flex; align-items: center; gap: 8px; padding: 8px 14px 0; font-size: 12px; color: var(--ai-grey); }
.ai-scope-tabs { display: inline-flex; border: 1px solid rgba(128,128,128,.35); border-radius: 8px; padding: 2px; gap: 2px; }
.ai-scope-tabs button { border: 0; background: transparent; color: inherit; font: inherit; font-size: 13px; padding: 3px 10px; border-radius: 6px; cursor: pointer; }
.ai-scope-tabs button[aria-pressed="true"] { background: #7c3aed; color: #fff; }
.ai-scope-tabs button[aria-pressed="false"]:hover { background: rgba(128,128,128,.12); }
.ai-panel-wrap .ai-chat { min-height: 0; flex: 1; }
.ai-cite { display: inline-block; min-width: 1.4em; padding: 0 4px; margin: 0 1px; border-radius: 6px; font-size: 11px; line-height: 1.5; text-align: center; vertical-align: 1px; background: rgba(124,58,237,.12); color: #6d28d9; text-decoration: none; font-weight: 600; }
.dark .ai-cite { color: #c4b5fd; background: rgba(167,139,250,.18); }
.ai-cite:hover { background: rgba(124,58,237,.25); }
.ai-sources { margin-top: 6px; display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
.ai-sources-title { font-size: 12px; color: var(--ai-grey); font-weight: 600; }
.ai-source { display: flex; gap: 6px; align-items: baseline; color: inherit; text-decoration: none; border-radius: 6px; padding: 2px 4px; margin-inline-start: -4px; }
.ai-source:hover { background: rgba(128,128,128,.12); }
.ai-source .ai-cite { flex: none; }
.ai-source span:not(.ai-cite) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-source .ai-source-in { flex: none; max-width: 45%; color: var(--ai-grey); font-size: 12px; }
.ai-chat-foot { border-top: 1px solid rgba(128,128,128,.2); padding: 8px 12px 10px; }
.ai-chat-foot > * { max-width: 860px; margin-left: auto; margin-right: auto; }
.ai-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 12px; border-bottom: 1px solid rgba(128,128,128,.2); container-type: inline-size; }
.ai-bar-icon { display: none; }
@container (max-width: 519px) { .ai-bar-menu .ai-bar-icon { display: block; } .ai-bar-menu .ai-bar-label { display: none; } }
.ai-bar-title { flex: 1; min-width: 80px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; font-size: 13px; }
.ai-bar-effort { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; }
.ai-select { border: 1px solid rgba(128,128,128,.35); border-radius: 6px; padding: 3px 6px; font: inherit; font-size: 13px; background: transparent; color: inherit; max-width: 130px; }
.ai-select option { color: #171717; }
.ai-small { font-size: 12px; padding: 2px 8px; }
.ai-notice { display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; margin: 0 0 8px; padding: 6px 10px; border-radius: 8px; background: rgba(185,28,28,.08); color: #b91c1c; font-size: 13px; }
.dark .ai-notice { color: #f87171; }
.ai-notice.ai-hint { margin: 8px 12px 0; background: rgba(124,58,237,.08); color: inherit; }
.ai-news { flex: 1; min-width: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.ai-history { display: flex; flex-direction: column; height: 100%; }
.ai-panel-wrap .ai-history { min-height: 0; flex: 1; }
.ai-hbody { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 14px; }
.ai-hhead { font-size: 12px; font-weight: 600; color: var(--ai-grey); margin: 10px 0 4px; }
.ai-hlist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.ai-hrow { display: flex; gap: 4px; align-items: center; }
.ai-hmain { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; text-align: start; border: 0; background: transparent; color: inherit; font: inherit; border-radius: 6px; padding: 5px 6px; cursor: pointer; }
.ai-hmain:hover:not(:disabled) { background: rgba(128,128,128,.12); }
.ai-hmain:disabled { opacity: .6; cursor: default; }
.ai-htitle { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
.ai-hsub { display: flex; max-width: 100%; font-size: 12px; color: var(--ai-grey); }
.ai-hwhere { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-hwhen { flex-shrink: 0; white-space: pre; }
.ai-help-from { margin-top: 4px; font-size: 12px; color: var(--ai-grey); }
.ai-cite.ai-gone, .ai-source-gone { opacity: .6; cursor: default; }
/* A source on the web is a button, which asks before it opens: it looks as the links to pages do. */
button.ai-cite { border: 0; font-family: inherit; cursor: pointer; }
button.ai-cite:disabled { cursor: default; }
button.ai-source { border: 0; background: transparent; font: inherit; font-size: 13px; text-align: start; cursor: pointer; }
.ai-link { border: 0; padding: 0; background: transparent; font: inherit; color: #6d28d9; text-decoration: underline; text-underline-offset: 2px; text-align: start; cursor: pointer; overflow-wrap: anywhere; }
.dark .ai-link { color: #c4b5fd; }
.ai-looks { margin-bottom: 4px; font-size: 13px; color: var(--ai-grey); }
.ai-look { display: flex; gap: 6px; align-items: baseline; min-width: 0; }
.ai-look-mark { flex: none; width: 1em; text-align: center; }
.ai-look-run { animation: ai-blink 1s steps(1) infinite; }
/* While it works, a row is one line, however long the words of a search are. */
.ai-look-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ai-look-more { padding-inline-start: calc(1em + 6px); }
.ai-look-warn { color: #b45309; }
.dark .ai-look-warn { color: #fbbf24; }
.ai-look-fold { display: flex; gap: 6px; align-items: center; width: 100%; min-height: 44px; border: 0; border-radius: 6px; padding: 0; background: transparent; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.ai-look-fold:hover { background: rgba(128,128,128,.12); }
.ai-look-list { list-style: none; margin: 0 0 6px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.ai-look-list .ai-look-text { overflow: visible; white-space: normal; overflow-wrap: anywhere; }
.ai-look-pages { list-style: none; margin: 2px 0 0; padding: 0; padding-inline-start: calc(1em + 6px); display: flex; flex-direction: column; gap: 2px; }
.ai-consent { display: flex; flex-direction: column; gap: 6px; max-width: 520px; margin-top: 6px; padding: 10px 12px; border: 1px solid rgba(124,58,237,.35); border-radius: 10px; background: rgba(124,58,237,.06); overflow-wrap: anywhere; }
.ai-consent-title { font-weight: 600; }
.ai-consent-note { font-size: 12px; color: var(--ai-grey); }
/* Yes, Always and No stand in one row, also on a phone. */
.ai-consent-buttons { display: flex; gap: 8px; }
.ai-consent-buttons .ai-btn { flex: 1; min-width: 0; min-height: 44px; }
.ai-web-setting { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin: 10px 0; font-size: 13px; }
.ai-web-title { font-weight: 600; }
.ai-web-here { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: var(--ai-grey); }
.ai-offer { display: flex; flex-direction: column; gap: 4px; max-width: 520px; margin-top: 6px; padding: 8px 10px; border-radius: 8px; background: rgba(124,58,237,.08); font-size: 13px; }
.ai-chat-form { display: flex; gap: 6px; align-items: flex-end; }
.ai-chat-scope { margin-bottom: 6px; }
.ai-chat-scope .ai-scope { padding: 0; }
.ai-chat-form textarea { flex: 1; resize: none; min-width: 100px; max-height: 140px; min-height: 38px; }
/* What to ask is one line, also where it is cut: a second one would show only its upper half. */
.ai-chat-form textarea:placeholder-shown { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ai-chat-form { container-type: inline-size; }
.ai-chat-form > .ai-btn { min-height: 38px; }
/* While a command is spoken the field has a line of its own: a long text is read as it comes. The buttons stay where they were. */
.ai-spoken { flex-wrap: wrap; }
.ai-spoken textarea { order: -1; flex-basis: 100%; }
.ai-spoken [data-voice-discard] { margin-inline-start: auto; }
.ai-voice { flex: none; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 38px; height: 38px; white-space: nowrap; }
/* Where the words would leave the field no room, the microphone says it, and the name is still read out. */
@container (max-width: 339px) { .ai-voice span { display: none; } }
/* What was said stands in the field: what comes next is this button. */
.ai-ready { outline: 3px solid rgba(124,58,237,.45); outline-offset: 2px; }
.ai-listen { display: inline-flex; align-items: center; justify-content: center; }
/* However many spaces it lists, the conversation and the field keep their room. */
.ai-settings { flex: none; max-height: 50%; overflow-y: auto; padding: 10px 14px; border-bottom: 1px solid rgba(128,128,128,.2); }
.ai-chat-foot .ai-note { margin-top: 6px; }
@media (hover: none) and (pointer: coarse) {
  .ai-panel-wrap .ai-btn { min-width: 44px; min-height: 44px; }
  .ai-chip, .ai-hmain, .ai-scope-tabs button, .ai-bar .ai-select { min-height: 44px; }
  .ai-scope-tabs button { min-width: 44px; }
  /* Names as tall as that would take two rows of a narrow window. */
  @container (max-width: 519px) { .ai-bar .ai-bar-icon { display: block; } .ai-bar .ai-bar-label { display: none; } .ai-bar-name { ${UNSEEN} } }
  .ai-chat-form > .ai-btn { min-width: 44px; min-height: 44px; }
  .ai-chat-form textarea { min-height: 44px; padding-top: 10px; padding-bottom: 10px; }
  .ai-msg-tools .ai-btn { min-width: 44px; min-height: 44px; }
}
.ai-about { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 32px; height: 38px; padding: 0 6px; }
.ai-about[aria-expanded="true"] { background: rgba(128,128,128,.12); }
@media (max-width: 640px) {
  .ai-chat { font-size: 16px; }
  .ai-select { font-size: 14px; }
  /* The header is one row: the title gives way, the controls keep their size. */
  .ai-bar { flex-wrap: nowrap; padding: 4px 8px; }
  .ai-bar > * { flex: none; }
  .ai-bar > .ai-bar-title { flex: 1; min-width: 0; }
  .ai-bar .ai-btn { display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; white-space: nowrap; }
  .ai-bar .ai-select { min-height: 44px; max-width: 112px; }
  /* The title says which conversation this is: the buttons are icons, whose names are read out. */
  .ai-bar .ai-bar-icon { display: block; }
  .ai-bar .ai-bar-label { display: none; }
  .ai-bar-name { ${UNSEEN} }
  /* What to ask about stands at the field, where the thumb is. */
  .ai-chat-scope button { min-height: 44px; }
  /* Up to five lines; 16 px text, or a phone zooms in on the field. One line is as tall as the send button. */
  .ai-chat-form textarea { min-width: 0; font-size: 16px; line-height: 1.5; padding: 9px 10px; min-height: 44px; max-height: calc(5 * 1.5em + 20px); }
  .ai-chat-form > .ai-btn { min-width: 44px; min-height: 44px; }
}
`;

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

export async function activate(whispmind) {
  migrateStorage();
  const { React } = whispmind;
  const h = React.createElement;
  /**
   * The app's pieces for the assistant (the cards of changes, the card of a run, the voice); without them, the chat only
   * answers directly: it changes nothing and looks nothing up.
   */
  const ai = whispmind.ui?.ai ?? null;
  const T = TEXTS[whispmind.locale] ?? TEXTS.en;
  /** From right to left: a list has the comma of Arabic, and an address in it keeps to itself. */
  const RTL = whispmind.locale === "ar";
  const COMMA = RTL ? "، " : ", ";
  const inRow = (names) => (RTL ? names.map((name) => `\u2068${name}\u2069`) : names).join(COMMA);
  let info = null;
  /**
   * Asks the server what the assistant is here. While it has never answered, as the network was away for a moment when the app
   * was opened, it is asked again (INFO_AGAIN, and once the browser is online or in sight): `known` is called at its first answer.
   */
  let known = () => {};
  let failures = 0;
  let nextTry;
  const refresh = () =>
    whispmind
      .api("/info")
      .then((i) => {
        const first = !info;
        info = i;
        clearTimeout(nextTry);
        if (first) known();
      })
      .catch(() => {
        if (info || failures >= INFO_AGAIN.length) return;
        clearTimeout(nextTry);
        nextTry = setTimeout(() => void refresh(), INFO_AGAIN[failures++]);
      });
  await refresh();

  if (!document.getElementById("whispmind-assistant-css")) {
    const style = document.createElement("style");
    style.id = "whispmind-assistant-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  /** An error in words: the server's, with the time to wait when it gives one; one of the browser's in the person's language. */
  const describe = (error) => {
    if (error?.brokeOff) return T.cutOff;
    const wait = waitOf(error);
    return wait ? `${messageOf(error)} ${fill(T.wait, { time: waitText(wait, whispmind.locale) })}` : messageOf(error);
  };

  /** Where the text goes, said before anything is sent. */
  const destination = () => {
    if (!info) return null;
    if (!info.configured) return T.notConfigured;
    const where = fill(info.local ? T.sentToLocal : T.sentTo, { name: info.provider, host: info.host, model: info.model });
    return info.limit ? `${where} ${fill(T.usage, { used: info.used, limit: info.limit })}` : where;
  };

  /** What is wrong with the search service, as Administration words it; in the plugin's own words for a code without a text here. */
  const searchNote = ({ service, host, error, reason }) => {
    const text = Object.hasOwn(T.searchErrors, reason?.code) ? fill(T.searchErrors[reason.code], { detail: reason.detail ?? "" }) : error;
    // A service of one's own without an address has no host yet.
    return fill(T.webError, { host: host || (service === "searx" ? "SearXNG" : service), error: text });
  };

  const shown = (n) => {
    try {
      return new Intl.DisplayNames([whispmind.locale], { type: "language" }).of(n) ?? n;
    } catch {
      return n;
    }
  };
  const defaultLanguage = () => {
    try {
      const last = localStorage.getItem(LAST_LANGUAGE);
      if (last) return last;
    } catch {
      // No storage: the default below.
    }
    return shown(whispmind.locale === "en" ? "fr" : "en");
  };

  /**
   * Reads the streamed answer; calls onText with all the text so far, onThinking while the model thinks and nothing
   * is written yet, and returns { text, error }.
   */
  async function stream(body, signal, onText, onThinking) {
    const res = await whispmind.fetch("/run", { method: "POST", body, signal });
    refusePage(res);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let all = "";
    for (;;) {
      const { value, done } = await nextPiece(reader);
      if (done) break;
      all += decoder.decode(value, { stream: true });
      const now = ended(all);
      if (now.thinking) onThinking();
      onText(now.text);
    }
    all += decoder.decode();
    return ended(all);
  }

  /**
   * "Thinking… 0:42" (the time since the question was sent) while the model thinks and nothing is written yet. Screen
   * readers are told "Thinking…" once, not each second. `label`: other words for what goes on. `after`: how long the
   * wait is before anything is said of it (ms): most answers begin within a second, and a word that comes and goes at
   * once tells nobody anything.
   */
  function Thinking({ since, label = T.thinking, after = 0 }) {
    const [now, setNow] = React.useState(() => Date.now());
    React.useEffect(() => {
      const tick = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(tick);
    }, []);
    // A timer of a second may come a little before the second is over.
    if (now - since < after - 100) return null;
    return h(
      React.Fragment,
      null,
      h("span", { "aria-hidden": true }, `${label} `, h("span", { className: "ai-clock" }, clock(now - since))),
      h("span", { className: "ai-sr" }, label),
    );
  }

  function Suggestion({ ctx, panel, action }) {
    const needs = action === "translate" ? "language" : action === "ask" ? "question" : null;
    const [phase, setPhase] = React.useState(needs ? "input" : "running");
    const [value, setValue] = React.useState(needs === "language" ? defaultLanguage() : "");
    const [answer, setAnswer] = React.useState("");
    const [error, setError] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    // When the request was sent, once the model is known to think (0 otherwise).
    const [thinking, setThinking] = React.useState(0);
    const controller = React.useRef(null);
    const root = React.useRef(null);
    const input = React.useRef(null);

    const run = React.useCallback(
      async (extra) => {
        controller.current?.abort();
        const c = new AbortController();
        controller.current = c;
        setPhase("running");
        setAnswer("");
        setError(null);
        setThinking(0);
        const sent = Date.now();
        try {
          const result = await stream({ action, text: ctx.text, pageId: ctx.pageId, ...extra }, c.signal, setAnswer, () =>
            setThinking((since) => since || sent),
          );
          if (c.signal.aborted) return;
          setAnswer(result.text);
          setError(result.error ?? (result.text.trim() ? null : T.empty));
        } catch (e) {
          if (c.signal.aborted) return;
          setError(describe(e));
        } finally {
          if (controller.current === c) controller.current = null;
          void refresh();
        }
        setPhase("done");
      },
      [action, ctx],
    );
    const extra = () => (needs === "language" ? { language: value.trim() } : needs === "question" ? { question: value.trim() } : {});

    React.useEffect(() => {
      if (!needs) void run({});
      (input.current ?? root.current)?.focus({ preventScroll: true });
      return () => controller.current?.abort();
    }, []);
    // Once written, the main button takes the keyboard (Enter accepts, Esc discards).
    React.useEffect(() => {
      if (phase === "done") root.current?.querySelector(".ai-primary")?.focus({ preventScroll: true });
    }, [phase]);

    const submit = (e) => {
      e?.preventDefault();
      if (!value.trim()) return;
      if (needs === "language") {
        try {
          localStorage.setItem(LAST_LANGUAGE, value.trim());
        } catch {
          // Not remembered: no matter.
        }
      }
      void run(extra());
    };
    const stop = () => {
      controller.current?.abort();
      controller.current = null;
      setError(answer.trim() ? null : T.stopped);
      setPhase("done");
    };
    /** Puts the answer in the page, as blocks (lists, headings…) when the server can read its Markdown. */
    const put = async (how) => {
      setBusy(true);
      let content = answer.trim();
      try {
        const res = await whispmind.api("/content", { method: "POST", body: { text: content } });
        if (Array.isArray(res.content) && res.content.length) content = res.content;
      } catch {
        // Plain text then.
      }
      if (panel.open) panel[how](content);
    };

    const title = T.titles[action] + (action === "translate" && phase !== "input" && value.trim() ? ` · ${value.trim()}` : "");
    const head = h(
      "div",
      { className: "ai-head" },
      h("span", { "aria-hidden": true }, "✨"),
      h("span", null, title),
      phase === "running" && h("span", { className: "ai-state", role: "status" }, thinking && !answer ? h(Thinking, { since: thinking }) : T.writing),
    );

    let bodyPart;
    if (phase === "input") {
      bodyPart = h(
        "form",
        { className: "ai-form", onSubmit: submit },
        h("label", { htmlFor: "ai-input" }, needs === "language" ? T.language : T.question),
        needs === "language"
          ? h(
              React.Fragment,
              null,
              h("input", {
                id: "ai-input",
                ref: input,
                className: "ai-input",
                list: "ai-languages",
                value,
                placeholder: T.languageHint,
                onChange: (e) => setValue(e.target.value),
                onFocus: (e) => e.target.select(),
                autoComplete: "off",
              }),
              h(
                "datalist",
                { id: "ai-languages" },
                LANGUAGES.map((l) => h("option", { key: l, value: shown(l) })),
              ),
            )
          : h("input", {
              id: "ai-input",
              ref: input,
              className: "ai-input",
              value,
              placeholder: T.questionHint,
              onChange: (e) => setValue(e.target.value),
              autoComplete: "off",
            }),
        h("button", { type: "submit", className: "ai-btn ai-primary", disabled: !value.trim() }, needs === "language" ? T.sendTranslate : T.send),
        h("button", { type: "button", className: "ai-btn", onClick: () => panel.close() }, T.close),
      );
    } else {
      const answerBox = h(
        "div",
        { className: "ai-answer", "aria-live": "polite" },
        answer && h(whispmind.ui.Markdown, { text: answer }),
        phase === "running" && h("span", { className: "ai-cursor", "aria-hidden": true }),
      );
      const ok = phase === "done" && answer.trim() && !busy;
      const buttons =
        phase === "running"
          ? [h("button", { key: "stop", type: "button", className: "ai-btn", onClick: stop }, T.stop)]
          : action === "continue"
            ? [
                h("button", { key: "insert", type: "button", className: "ai-btn ai-primary", disabled: !ok, onClick: () => put("insertAfter") }, T.insert),
                h("button", { key: "retry", type: "button", className: "ai-btn", onClick: () => run(extra()) }, T.retry),
                h("button", { key: "discard", type: "button", className: "ai-btn", onClick: () => panel.close() }, T.discard),
              ]
            : action === "improve" || action === "translate"
              ? [
                  h("button", { key: "replace", type: "button", className: "ai-btn ai-primary", disabled: !ok, onClick: () => put("replace") }, T.replace),
                  h("button", { key: "below", type: "button", className: "ai-btn", disabled: !ok, onClick: () => put("insertBelow") }, T.insertBelow),
                  h("button", { key: "retry", type: "button", className: "ai-btn", onClick: () => run(extra()) }, T.retry),
                  h("button", { key: "discard", type: "button", className: "ai-btn", onClick: () => panel.close() }, T.discard),
                ]
              : [
                  h(
                    "button",
                    { key: "below", type: "button", className: "ai-btn ai-primary", disabled: !ok, onClick: () => put("insertBelow") },
                    T.insertBelow,
                  ),
                  h("button", { key: "replace", type: "button", className: "ai-btn", disabled: !ok, onClick: () => put("replace") }, T.replace),
                  h("button", { key: "retry", type: "button", className: "ai-btn", onClick: () => run(extra()) }, T.retry),
                  h("button", { key: "discard", type: "button", className: "ai-btn", onClick: () => panel.close() }, T.discard),
                ];
      bodyPart = h(
        React.Fragment,
        null,
        (answer || phase === "running") && answerBox,
        error && h("div", { className: "ai-error", role: "alert" }, error),
        h("div", { className: "ai-actions" }, buttons),
      );
    }
    return h(
      "div",
      { className: "ai-panel", ref: root, tabIndex: -1, "data-assistant": action },
      head,
      bodyPart,
      h("div", { className: "ai-note" }, h("span", null, destination()), h("span", null, T.escape)),
    );
  }

  /** Goes to a page of the app without reloading it (the router follows the history). */
  const goTo = (id) => {
    window.history.pushState(null, "", `/page/${id}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  /** Opens a page of the app without reloading it, for a click on a link (other clicks keep their usual meaning). */
  const openPage = (e, id) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    goTo(id);
  };
  /** The host of an address on the web, which is shown beside every link to it. */
  const hostOf = (url) => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  };
  /**
   * Opens an address on the web in a new tab, after the app's question, which names it in full. Never by a link with the
   * address in it: a middle click, or "open in a new tab", would skip the question.
   */
  const openWeb = async (url) => {
    if (!webAddress(url)) return;
    if (await whispmind.ui.confirm(fill(T.leaveAsk, { url }), { confirmLabel: T.newsOpen })) window.open(url, "_blank", "noopener,noreferrer");
  };
  /** Whether a source is a page of this app that can be opened. */
  const isPage = (source) => typeof source.id === "string" && /^[\w-]+$/.test(source.id);
  /**
   * The number of a source, as the way to it: a page of the app, or a page on the web, which opens after a question.
   * `live` false: the answer is still being written, and nothing of it leads out of the app yet.
   */
  const citeLink = (source, key, label, live = true) =>
    source.gone
      ? h("span", { key, className: "ai-cite ai-gone", title: T.gone }, label ?? source.n)
      : webAddress(source.url)
        ? h("button", { key, type: "button", className: "ai-cite", title: `${source.title || "…"} (${hostOf(source.url)})`, disabled: !live, onClick: () => void openWeb(source.url) }, label ?? source.n)
        : isPage(source)
          ? h("a", { key, className: "ai-cite", href: `/page/${source.id}`, title: source.title || "…", onClick: (e) => openPage(e, source.id) }, label ?? source.n)
          : h("span", { key, className: "ai-cite", title: source.title || "…" }, label ?? source.n);

  /**
   * The sources an answer cites, in order: those whose number stands in its text, or that the server says it rests on.
   * When it cites none, all those sent; under a spoken answer, which has no numbers, only what was read on the web for it.
   */
  const cited = (m) => {
    if (!m.sources?.length) return [];
    const used = new Set();
    for (const [, list] of m.content.matchAll(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g)) for (const n of list.split(/\s*,\s*/)) used.add(Number(n));
    const shown = m.sources.filter((x) => used.has(x.n) || x.cited === true);
    if (shown.length) return shown;
    return m.spoken ? m.sources.filter((x) => webAddress(x.url)) : m.sources;
  };

  /**
   * The answer's citations as links, for the page it is inserted in: [2] → [Title](address), the address being that of
   * the page in this app, or the one on the web that was read.
   */
  const withLinks = (text, sources) => {
    const address = (x) =>
      webAddress(x.url) ? x.url.replace(/[()<>\s]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0").toUpperCase()}`) : isPage(x) ? `${window.location.origin}/page/${x.id}` : null;
    return sources?.length
      ? text.replace(/\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\]/g, (all, list) => {
          const found = list.split(/\s*,\s*/).map((n) => sources.find((x) => x.n === Number(n)));
          if (!found.every((x) => x && !x.gone && address(x))) return all;
          return found.map((x) => `[${(x.title || "…").replace(/[[\]]/g, "")}](${address(x)})`).join(", ");
        })
      : text;
  };

  const EFFORT_NAMES = { default: T.effortDefault, fast: T.effortFast, thorough: T.effortThorough, max: T.effortMax };
  const LEVEL_NAMES = { default: T.effortDefault, off: T.levelOff, low: T.levelLow, medium: T.levelMedium, high: T.levelHigh, max: T.levelMax };

  // What the chat is about when it can be about a page or about everything (remembered, and kept from page to page).
  let scope = "page";
  try {
    if (localStorage.getItem(SCOPE) === "all") scope = "all";
  } catch {
    // No storage: the page.
  }
  /** Until when the chat follows a change of page (it was opened on a conversation about another one), and to which page. */
  let followUntil = 0;
  let followTo = null;
  /** What the chat was about when it was last drawn (page, all or null): the panel stays open from page to page for "all". */
  let lastAbout = null;
  let panelHandle = null;
  /**
   * Whether a run of a conversation is at work, or is over and not looked at yet (for the dot on the round button), and
   * the conversation of the latest one not looked at, when it is known.
   */
  let activity = { working: false, unseen: false, chat: null };

  const engine = createEngine({
    api: (path, init) => whispmind.api(path, init),
    stream: (path, init) => whispmind.fetch(path, init),
    info: () => info,
    refresh,
    texts: { empty: T.empty, nothingDone: T.nothingDone, changesStay: T.changesStay, restarted: T.restarted, restartedChanged: T.restartedChanged, consentGone: T.consentGone },
    // In the browser's storage, as the tab may be gone by the time the answer is there. Ids alone, and nothing of what was asked.
    asking: {
      get: () => {
        try {
          const noted = JSON.parse(localStorage.getItem(ASKING) ?? "null");
          return noted && typeof noted === "object" && [noted.askId, noted.chatId, noted.key].every((id) => typeof id === "string" && id) ? noted : null;
        } catch {
          return null;
        }
      },
      set: (value) => {
        try {
          if (value) localStorage.setItem(ASKING, JSON.stringify(value));
          else localStorage.removeItem(ASKING);
        } catch {
          // The answer is found in the history.
        }
      },
    },
    describe,
    // An answer that came while its conversation was not on screen: a dot on the round button until it is.
    onEnd: () => panelHandle?.refresh(),
  });
  const useEngine = () => React.useSyncExternalStore(engine.subscribe, engine.version, engine.version);
  /** Conversations went, and their runs with them, which no live event tells of. */
  const runsDeleted = () => {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(AI_SEEN));
  };

  const setScope = (next) => {
    scope = next;
    try {
      localStorage.setItem(SCOPE, next);
    } catch {
      // Kept until the app is reloaded.
    }
    engine.touch();
    // The state of the index comes with /info: draw again when it has answered.
    if (next === "all") void Promise.resolve(refresh()).then(engine.touch);
  };

  /** A day as people write dates here, from the way the server writes it (2027-07-01). */
  const dayText = (iso) => {
    const [year, month, day] = iso.split("-").map(Number);
    try {
      return new Date(year, month - 1, day).toLocaleDateString(whispmind.locale, { day: "numeric", month: "short", year: "numeric" });
    } catch {
      return iso;
    }
  };
  /** What a lookup does, in a line. */
  const lookText = (row) => {
    switch (row.kind) {
      case "find":
        return fill(T.lookFind, { words: row.label });
      case "read":
        return fill(T.lookRead, { title: row.label || "…" });
      case "table":
        return fill(T.lookTable, { title: row.label || "…" });
      case "days": {
        const days = row.label.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
        return days.length > 1 && days[0] !== days[1] ? fill(T.lookDays, { from: dayText(days[0]), to: dayText(days[1]) }) : fill(T.lookDay, { day: days.length ? dayText(days[0]) : row.label });
      }
      case "web":
        return fill(T.lookWeb, { words: row.label });
      case "page":
        return fill(T.lookPage, { host: row.label });
      case "help":
        return T.lookHelp;
      default:
        // A sentence of the assistant's own.
        return row.label;
    }
  };
  /** Why a page on the web could not be read, in words its reader can act on; null when it was read. */
  const pageWhy = (page) => {
    if (!page?.error) return null;
    const { error, status } = page;
    const sent = error === "http_status";
    if (error === "refused" || (sent && (!status || [401, 403, 429].includes(status)))) return T.pageWhy.refused;
    if (error === "gone" || (sent && (status === 404 || status === 410))) return T.pageWhy.gone;
    if (error === "timeout" || error === "busy") return T.pageWhy.slow;
    if (error === "unsupported_type") return T.pageWhy.notWeb;
    if (error === "host_not_allowed") return T.pageWhy.notAllowed;
    if (error === "unreadable") return T.pageWhy.empty;
    return T.pageWhy.unreadable;
  };
  const WEB_LOOKS = ["web", "page"];
  const OWN_LOOKS = ["find", "read", "table", "days"];
  /** Why a lookup failed, in a line that stands by itself. Where nothing more is known than that it did, that is said once. */
  const failText = (row) => {
    // On the web it is the person's own no; anywhere else, what the server lets nobody read here.
    if (row.code === "refused" && WEB_LOOKS.includes(row.kind)) return T.lookRefused;
    const code = Object.hasOwn(T.lookWhy, row.code ?? "") ? row.code : "failed";
    const why = T.lookWhy[code];
    if (row.kind === "web") return code === "nothing" ? fill(T.lookNothingWeb, { words: row.label }) : code === "failed" ? T.lookFailedWebOnly : fill(T.lookFailedWeb, { reason: why });
    if (row.kind === "page") return fill(T.lookPageFailed, { host: row.label, reason: pageWhy(row.shown?.pages?.[0]) ?? why });
    if (row.kind === "find" && row.code === "nothing") return fill(T.lookNothingFind, { words: row.label });
    return fill(T.lookFailed, { what: lookText(row), reason: why });
  };
  /** A failed lookup that is said also while the rows are folded. That the person's own pages hold nothing is no failure. */
  const warns = (row) => row.state === "failed" && (WEB_LOOKS.includes(row.kind) || row.code !== "nothing");
  /**
   * Whether a lookup on the web failed for a reason that is mostly over a minute later: the site was slow, busy or away, or the
   * search service was. Not where a page refused it, isn't there or can't be read, nor where nothing was found or no more may be looked up.
   */
  const passes = ({ error, status }) => !error || ["timeout", "busy", "unreachable"].includes(error) || (error === "http_status" && status >= 500);
  const mayWorkAgain = (row) => row.state === "failed" && row.code === "failed" && WEB_LOOKS.includes(row.kind) && (row.shown?.pages ?? []).every(passes);
  /** What an answer looked into, in one line: the person's pages, the help, the sites of the web, and how long it took. */
  const lookedText = (rows, ms) => {
    const done = rows.filter((row) => row.state === "done");
    const parts = [];
    const own = done.filter((row) => OWN_LOOKS.includes(row.kind));
    if (own.length) {
      const pages = new Set(own.flatMap((row) => (row.shown?.pages ?? []).map((p) => p.id ?? `${p.n}:${p.title}`)));
      parts.push(pages.size ? fill(T.lookedPages, { n: pages.size }) : own.some((row) => row.shown?.rows) ? T.lookedRows : T.lookedNone);
    }
    if (done.some((row) => row.kind === "help")) parts.push(T.lookedHelp);
    const web = done.filter((row) => WEB_LOOKS.includes(row.kind));
    if (web.length) {
      // The sites that were read; when none was, those that were found. A page that was read may come without its address.
      const read = web.flatMap((row) => (row.shown?.pages ?? []).filter((p) => !p.error));
      const named = read.length ? read.filter((p) => p.url) : web.flatMap((row) => row.shown?.results ?? []);
      const hosts = [...new Set(named.map((p) => hostOf(p.url)))];
      parts.push(hosts.length ? fill(T.lookedWeb, { hosts: inRow(hosts.slice(0, 2)) + (hosts.length > 2 ? ` +${hosts.length - 2}` : "") }) : T.lookedWebNone);
    }
    const line = parts.length ? parts.join(" · ") : T.lookedTried;
    return ms >= 500 ? `${line} · ${fill(T.seconds, { n: Math.round(ms / 1000) })}` : line;
  };
  const LOOK_MARKS = { running: "●", done: "✓", failed: "!", stopped: "■" };
  /** A link to a page on the web: a button that asks before it opens, with the site beside it where the label is a title. */
  const webLink = (url, label, withHost) =>
    h(
      React.Fragment,
      null,
      h("button", { type: "button", className: "ai-link", title: url, onClick: () => void openWeb(url) }, label),
      withHost && h("span", { className: "ai-source-in" }, ` (${hostOf(url)})`),
    );

  /**
   * What an answer looks into, above its text. While it works: the two newest rows, each on one line, and how many more
   * there are. Once it is over: one line that says what was looked into and opens the rows, each with the pages it read
   * and why one could not be read; a lookup that failed stays in sight with its reason. The block is not read out as it
   * changes, which the list around it would do for every row: only what failed is, and so stands beside it.
   */
  function Lookups({ m }) {
    const [open, setOpen] = React.useState(false);
    const id = React.useId();
    const looks = (m.activity ?? []).filter((row) => row.kind !== "note");
    // A sentence the assistant wrote before it looked is only for the wait.
    const rows = m.pending ? (m.activity ?? []) : looks;
    if (!rows.length) return null;
    const line = (row, key) => {
      const text = row.kind === "note" ? row.label : (row.state === "failed" ? failText(row) : lookText(row)) + (row.state === "stopped" ? ` · ${T.lookStopped}` : "");
      return h(
        "div",
        { key, className: `ai-look${row.state === "failed" ? " ai-look-warn" : ""}`, "data-look": row.kind, "data-look-state": row.state },
        h("span", { className: `ai-look-mark${row.state === "running" ? " ai-look-run" : ""}`, "aria-hidden": true }, LOOK_MARKS[row.state] ?? ""),
        h("span", { className: "ai-look-text", title: text }, text),
      );
    };
    if (m.pending) {
      return h(
        "div",
        { className: "ai-looks", "aria-live": "off", "data-assistant-looks": "working" },
        rows.slice(-2).map((row, i) => line(row, row.id ?? `note-${i}`)),
        rows.length > 2 && h("div", { className: "ai-look-more" }, `+${rows.length - 2}`),
      );
    }
    const details = (row) => {
      const pages = row.shown?.pages ?? [];
      const read = new Set(pages.map((p) => p.url).filter(Boolean));
      const also = (row.shown?.results ?? []).filter((r) => !read.has(r.url));
      if (!pages.length && !also.length && !row.shown?.rows) return null;
      return h(
        "ul",
        { className: "ai-look-pages" },
        pages.map((p, i) =>
          h(
            "li",
            { key: i },
            webAddress(p.url)
              ? webLink(p.url, p.title || hostOf(p.url), !!p.title && p.title !== hostOf(p.url))
              : isPage(p) && !p.gone
                ? h("a", { className: "ai-link", href: `/page/${p.id}`, onClick: (e) => openPage(e, p.id) }, p.title || "…")
                : h("span", { className: p.gone ? "ai-source-gone" : undefined, title: p.gone ? T.gone : undefined }, p.title || "…"),
            pageWhy(p) ? h("span", { className: "ai-look-warn" }, ` ${pageWhy(p)}`) : p.inPart ? h("span", null, ` ${T.inPart}`) : null,
          ),
        ),
        row.shown?.rows > 0 && h("li", { key: "rows" }, fill(T.rowsRead, { n: row.shown.rows.toLocaleString(whispmind.locale) })),
        also.length > 0 &&
          h(
            "li",
            { key: "also" },
            `${T.alsoFound} `,
            also.map((r, i) => h(React.Fragment, { key: r.url }, i ? COMMA : "", webLink(r.url, hostOf(r.url), false))),
          ),
      );
    };
    const warnings = [...new Set(looks.filter(warns).map(failText))];
    return h(
      React.Fragment,
      null,
      h(
        "div",
        { className: "ai-looks", "aria-live": "off", "data-assistant-looks": "done" },
        h(
          "button",
          { type: "button", className: "ai-look-fold", "aria-expanded": open, "aria-controls": open ? id : undefined, onClick: () => setOpen((now) => !now) },
          h("span", { className: "ai-look-mark", "aria-hidden": true }, open ? "▾" : RTL ? "◂" : "▸"),
          h("span", { className: "ai-look-text" }, lookedText(looks, m.ms)),
        ),
        open &&
          h(
            "ul",
            { id, className: "ai-look-list" },
            looks.map((row) => h("li", { key: row.id }, line(row), details(row))),
          ),
      ),
      !open &&
        warnings.length > 0 &&
        h(
          "div",
          { className: "ai-looks" },
          warnings.map((text) => h("div", { key: text, className: "ai-look ai-look-warn", "data-look-warning": "" }, h("span", { className: "ai-look-mark", "aria-hidden": true }, LOOK_MARKS.failed), h("span", null, text))),
        ),
    );
  }

  /** Words to search for, in the quotation marks of the language. */
  const QUOTED = { fr: "« {words} »", de: "„{words}“", tr: "“{words}”" };

  /**
   * The question an answer stopped with: whether the assistant may look this up on the web. It shows the words of the
   * searches, which leave this server, and the sites of addresses to read; the assistant's own sentence is not shown
   * beside it. Yes counts for the conversation, Always for every one, No for this answer.
   */
  function ConsentCard({ consent, disabled, onGrant }) {
    const quoted = inRow(consent.queries.map((words) => fill(QUOTED[whispmind.locale] ?? "«{words}»", { words })));
    const goes = consent.queries.length ? (consent.host ? fill(T.consentGoes, { host: consent.host }) : T.consentGoesAny) : "";
    const button = (grant, label, primary) => h("button", { type: "button", className: `ai-btn${primary ? " ai-primary" : ""}`, disabled, "data-consent": grant, onClick: () => onGrant(grant) }, label);
    return h(
      "div",
      { className: "ai-consent", role: "group", "aria-label": T.consentTitle, "data-assistant-consent": "" },
      h("div", { className: "ai-consent-title" }, T.consentTitle),
      quoted && h("div", null, fill(T.consentSearch, { words: quoted })),
      consent.pages.length > 0 && h("div", null, fill(T.consentPages, { hosts: inRow(consent.pages) })),
      h("div", { className: "ai-consent-note" }, [goes, T.consentWorded].filter(Boolean).join(" ")),
      h("div", { className: "ai-consent-buttons" }, button("chat", T.yes, true), button("always", T.always), button("no", T.no)),
      h("div", { className: "ai-consent-note" }, T.consentCovers),
    );
  }

  /**
   * After a yes that was typed or said: offers once to look things up on the web without asking, which a word can't
   * give. Whoever has answered on this device isn't asked again.
   */
  function AlwaysOffer() {
    const [asks, setAsks] = React.useState(() => {
      try {
        return localStorage.getItem(WEB_OFFERED) === null;
      } catch {
        return false;
      }
    });
    const [error, setError] = React.useState(null);
    if (!asks || !info?.loop?.web || info.prefs?.web === "always") return null;
    const answered = () => {
      setAsks(false);
      try {
        localStorage.setItem(WEB_OFFERED, "1");
      } catch {
        // Not remembered: asked again another time.
      }
    };
    const always = async () => {
      try {
        await whispmind.api("/prefs", { method: "PUT", body: { web: "always" } });
        answered();
        await refresh();
        engine.touch();
      } catch (e) {
        setError(describe(e));
      }
    };
    return h(
      "div",
      { className: "ai-offer", "data-assistant-web-offer": "" },
      h("div", null, T.alwaysOffer),
      h(
        "div",
        { className: "ai-msg-tools" },
        h("button", { type: "button", className: "ai-btn", onClick: always }, T.always),
        h("button", { type: "button", className: "ai-btn", onClick: answered }, T.keepAsking),
      ),
      error && h("div", { className: "ai-error", role: "alert" }, error),
    );
  }

  /**
   * The person's choice for looking things up on the web: asked first each time (a yes then counts for the conversation),
   * or always allowed. The choice is kept by the server for the person. Where the conversation on screen has their yes,
   * that is said too, and can be taken back.
   */
  function WebSetting({ S }) {
    const [error, setError] = React.useState(null);
    const level = info?.prefs?.web === "always" ? "always" : "ask";
    const choose = async (web) => {
      try {
        const kept = await whispmind.api("/prefs", { method: "PUT", body: { web } });
        if (info) info.prefs = { ...info.prefs, web: kept?.web === "always" ? "always" : "ask" };
        setError(null);
      } catch (e) {
        setError(describe(e));
      }
      engine.touch();
    };
    // A yes holds for the search service it was given for.
    const here = !!S.web && S.web.host === (info?.loop?.searchHost ?? null);
    return h(
      "div",
      { className: "ai-web-setting", role: "group", "aria-label": T.webSetting, "data-assistant-web-setting": "" },
      h("div", { className: "ai-web-title" }, T.webSetting),
      h(
        "div",
        { className: "ai-scope-tabs", role: "group", "aria-label": T.webSetting },
        h("button", { type: "button", "aria-pressed": String(level === "ask"), onClick: () => void choose("ask") }, T.webAsk),
        h("button", { type: "button", "aria-pressed": String(level === "always"), onClick: () => void choose("always") }, T.webAlways),
      ),
      here && h("div", { className: "ai-web-here" }, h("span", null, T.webHere), h("button", { type: "button", className: "ai-btn ai-small", onClick: () => void engine.forbidWeb(S) }, T.takeBack)),
      error && h("div", { className: "ai-error", role: "alert" }, error),
    );
  }

  /**
   * The question under which what an answer changed is kept: tried again, the answer goes on with that one, and makes no
   * change twice. Null when nobody knows it any more, as in a conversation opened again.
   */
  const changedUnder = (m) => (info?.loop?.v === 2 ? (m.answerOf ?? m.askId ?? null) : null);

  /**
   * Whether the changes of a message are shown further down: its answer broke off, and one that was asked again went on with
   * them. They are shown once, where they are told of last.
   */
  const shownLater = (list, i) => !!list[i].answer && !!(list[i].error || list[i].stopped || list[i].unasked) && list.slice(i + 1).some((m) => m.answer === list[i].answer);

  /**
   * One message of the conversation. `listen` draws the button that reads a text aloud, where something can.
   * `canAnswer`: whether the conversation takes an answer to the assistant's question now. `moved`: see `shownLater`.
   * `onLookAgain` asks the same question anew, where the conversation takes one now.
   */
  function Message({ m, index, last, moved, ctx, onRetry, onLookAgain, copied, tools, listen, canAnswer }) {
    if (m.role === "user") return h("div", { className: "ai-msg-user", "aria-label": T.you }, h("div", { dir: "auto" }, m.content));
    // Worked out in steps by an earlier version: the app's card shows the run, and says itself what changes (the list
    // around it must not). No run is started from the chat any more, so the card has no way to try again.
    if (m.runId)
      return h(
        "div",
        { className: "ai-msg-bot ai-msg-run", "aria-live": "off" },
        ai &&
          h(ai.RunCard, {
            runId: m.runId,
            actions: (result) => [
              ctx.canEdit &&
                ctx.insert &&
                h(
                  "button",
                  { key: "insert", type: "button", className: "ai-btn", onClick: () => tools.insert({ id: m.id, runId: m.runId, content: withRunLinks(result.text, result.sources, window.location.origin) }) },
                  T.insertPage,
                ),
              h("button", { key: "copy", type: "button", className: "ai-btn", onClick: () => tools.copy({ content: result.text }, index) }, copied === index ? T.copied : T.copy),
              listen(result.text),
            ],
          }),
      );
    const sources = m.pending ? [] : cited(m);
    const quiet = m.lost || m.stopping;
    // The wait is the browser's own to tell: before anything came, and again between the last lookup and the next word,
    // where the words will come: under what is written already.
    const waiting =
      m.pending &&
      !!m.thinking &&
      (m.phase === "thinking" || m.phase === "writing") &&
      !quiet &&
      h("div", { className: "ai-state" }, h(Thinking, { since: m.thinking, label: m.phase === "writing" ? T.writingAnswer : T.thinking, after: 1000 }));
    const typing = m.pending && !m.phase && !quiet && (m.v === 2 ? !m.changing : !m.written);
    // The question it stopped with waits only as long as nothing follows it.
    const asks = !m.pending && !!m.consent && last;
    // Asked, and never answered: another question came first. (A kept answer without a word and without a change was one.)
    const unasked = m.unasked || (!!m.consent && !last) || (!m.content.trim() && !m.answer && !m.error && !m.stopped && !m.asks && !m.consent && !m.broke);
    return h(
      "div",
      { className: "ai-msg-bot" },
      h(Lookups, { m }),
      !m.content && waiting,
      (m.content || typing) &&
        h(
          "div",
          { className: "ai-answer" },
          h(whispmind.ui.Markdown, {
            text: m.content,
            cite: (n, key) => {
              const source = m.sources?.find((x) => x.n === n);
              return source ? citeLink(source, key, undefined, !m.pending) : null;
            },
            // While it is being written, nothing in an answer leads to another site: what stands there may not stay.
            ...(m.pending ? { onExternalLink: () => {} } : {}),
          }),
          typing && h("span", { className: "ai-cursor", "aria-hidden": true }),
        ),
      !!m.content && waiting,
      m.lost && h("div", { className: "ai-state", role: "status", "data-assistant-lost": "" }, m.there ? T.stillWriting : T.connectionLost),
      m.stopping && h("div", { className: "ai-state", role: "status", "data-assistant-stopping": "" }, m.away ? T.stoppingLater : T.stopping),
      m.pending && m.changing && !quiet && (m.v === 2 || (!m.changes && !m.steps && !m.asks)) && h("div", { className: "ai-state" }, m.many ? fill(T.changingMany, { n: m.many }) : T.changing),
      // While the assistant asks something itself, the cards ask nothing beside it: one question at a time.
      m.answer && !moved && ai?.ChangeCards && h(ai.ChangeCards, { answer: m.answer, changes: m.changes, ...(asks ? { asking: true } : {}) }),
      // The server's own words, as text: that some of the changes were left out, or what an undo came to.
      m.note && !moved && h("div", { className: "ai-cards-note", role: "status", "data-assistant-note": "" }, m.note),
      asks && h(ConsentCard, { consent: m.consent, disabled: !canAnswer, onGrant: tools.consent }),
      !m.pending && m.v === 2 && unasked && h("div", { className: "ai-state", "data-assistant-unasked": "" }, T.notLooked),
      sources.length > 0 &&
        h(
          "div",
          { className: "ai-sources" },
          h("div", { className: "ai-sources-title" }, T.sources),
          sources.map((x, j) =>
            x.gone
              ? h(
                  "span",
                  { key: `${x.n}-${j}`, className: "ai-source ai-source-gone", title: T.gone },
                  h("span", { className: "ai-cite ai-gone" }, x.n),
                  h("span", null, x.title || "…"),
                )
              : webAddress(x.url)
                ? h(
                    "button",
                    { key: `${x.n}-${j}`, type: "button", className: "ai-source", title: x.url, onClick: () => void openWeb(x.url) },
                    h("span", { className: "ai-cite" }, x.n),
                    h("span", null, x.title || hostOf(x.url)),
                    // Where a link to another site goes is always in sight.
                    h("span", { className: "ai-source-in" }, hostOf(x.url)),
                  )
                : isPage(x)
                  ? h(
                      "a",
                      { key: x.id, className: "ai-source", href: `/page/${x.id}`, onClick: (e) => openPage(e, x.id) },
                      h("span", { className: "ai-cite" }, x.n),
                      h("span", null, `${x.icon && !/^(https?:|\/)/.test(x.icon) ? `${x.icon} ` : ""}${x.title || "…"}`),
                      // The database a row is in, the page a sub-page is under: tells apart pages of the same name.
                      x.in && h("span", { className: "ai-source-in" }, x.in),
                    )
                  : h("span", { key: `${x.n}-${j}`, className: "ai-source" }, h("span", { className: "ai-cite" }, x.n), h("span", null, x.title || "…")),
          ),
        ),
      !m.pending && m.help?.length > 0 && h("div", { className: "ai-help-from" }, fill(T.helpFrom, { titles: m.help.map((x) => x.title).join(whispmind.locale === "ar" ? "، " : ", ") })),
      // What it changed before the stop stays, where it did change something; one that was over by then is not stopped at all.
      m.stopped && h("div", { className: "ai-state" }, m.answer && m.late ? T.stoppedLate : m.answer && hasMade(m) ? T.stoppedChanged : T.stopped),
      m.error && h("div", { className: "ai-error", role: "alert" }, m.error),
      m.error && last && m.answer && hasMade(m) && !changedUnder(m) && h("div", { className: "ai-state", "data-assistant-changed-stays": "" }, T.changedStays),
      !m.pending && m.byWords && last && !m.error && h(AlwaysOffer),
      !m.pending &&
        h(
          "div",
          { className: "ai-msg-tools" },
          // A text that broke off, and that the server has not handed over as it keeps it, is not for a page.
          m.content.trim() && !m.loose && ctx.canEdit && ctx.insert && h("button", { type: "button", className: "ai-btn", onClick: () => tools.insert(m) }, T.insertPage),
          m.content.trim() && h("button", { type: "button", className: "ai-btn", onClick: () => tools.copy(m, index) }, copied === index ? T.copied : T.copy),
          m.content.trim() && listen(m.content),
          last && m.error && !m.consent && (!m.answer || !!changedUnder(m)) && h("button", { type: "button", className: "ai-btn", onClick: onRetry }, T.retry),
          last && onLookAgain && !m.error && !m.consent && m.v === 2 && m.activity?.some(mayWorkAgain) && h("button", { type: "button", className: "ai-btn", "data-assistant-look-again": "", onClick: onLookAgain }, T.lookAgain),
        ),
    );
  }

  /** What the person has said about the conversations: renamed, deleted, one opened. */
  function History({ S, about, canAll, onBack, onOpen }) {
    const [state, setState] = React.useState({ loading: true, list: [], error: null, keep: !!info?.chats?.keep });
    React.useEffect(() => {
      let alive = true;
      whispmind
        .api("/chats")
        .then((r) => alive && setState({ loading: false, list: r.chats, error: null, keep: r.keep }))
        .catch((e) => alive && setState({ loading: false, list: [], error: e instanceof Error ? e.message : String(e), keep: false }));
      return () => {
        alive = false;
      };
    }, []);
    const { here, others } = groupChats(state.list, { scope: about, pageId: S.pageId, current: S.chatId });
    /** Changes the list. After a delete, `next(list)` names the conversation that takes the focus (null: Back does). */
    const inList = (fn, next) => setState((s) => ({ ...s, list: fn(s.list), next: next?.(s.list) }));
    const root = React.useRef(null);
    const back = React.useRef(null);
    // The button that opened the history is gone: Back takes the focus.
    React.useEffect(() => back.current?.focus({ preventScroll: true }), []);
    // A conversation deleted takes its button away, and the focus with it, unless the person has gone on elsewhere.
    React.useLayoutEffect(() => {
      if (state.next === undefined || (document.activeElement && document.activeElement !== document.body)) return;
      const row = [...root.current.querySelectorAll("[data-chat]")].find((el) => el.dataset.chat === state.next);
      (row?.querySelector("button:not(:disabled)") ?? back.current)?.focus();
    }, [state]);
    const problem = (e) => whispmind.ui.alert(e instanceof Error ? e.message : String(e));
    const rename = async (c) => {
      const name = await whispmind.ui.prompt(T.renamePrompt, { initial: c.title, confirmLabel: T.rename });
      if (name === null || !name.trim()) return;
      try {
        const r = await whispmind.api(`/chats/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { title: name.trim() } });
        inList((list) => list.map((x) => (x.id === c.id ? r.chat : x)));
        engine.retitle(c.id, r.chat.title);
      } catch (e) {
        await problem(e);
      }
    };
    const remove = async (c) => {
      if (!(await whispmind.ui.confirm(T.deleteConfirm, { confirmLabel: T.delete, danger: true }))) return;
      try {
        await whispmind.api(`/chats/${encodeURIComponent(c.id)}`, { method: "DELETE" });
        inList(
          (list) => list.filter((x) => x.id !== c.id),
          (list) => besideChat(groupChats(list, { scope: about, pageId: S.pageId, current: S.chatId }), c.id),
        );
        engine.forget(new Set([c.id]));
        runsDeleted();
      } catch (e) {
        await problem(e);
      }
    };
    const removeAll = async () => {
      if (!(await whispmind.ui.confirm(T.deleteAllConfirm, { confirmLabel: T.deleteAll, danger: true }))) return;
      try {
        await whispmind.api("/chats", { method: "DELETE" });
        inList(
          () => [],
          () => null,
        );
        engine.forget(null);
        runsDeleted();
      } catch (e) {
        await problem(e);
      }
    };
    // Also an answer that came since the list was read, or in the conversation under the history.
    const answered = new Set(engine.unseen().map((c) => c.id));
    const row = (c) => {
      const where = c.scope === "all" ? T.scopeAll : c.pageTitle || T.untitledPage;
      // Conversations kept before the administrator turned keeping off can still be read.
      const openable = c.scope === "page" || canAll;
      return h(
        "li",
        { key: c.id, className: "ai-hrow", "data-chat": c.id },
        h(
          "button",
          { type: "button", className: "ai-hmain", disabled: !openable, onClick: () => onOpen(c) },
          h("span", { className: "ai-htitle", dir: "auto" }, c.title || T.untitled),
          h(
            "span",
            { className: "ai-hsub" },
            // Of the line, the name of the page gives way, at its own end.
            h("span", { className: "ai-hwhere", dir: "auto" }, where),
            h(
              "span",
              { className: "ai-hwhen" },
              ["", whenText(c.updatedAt, Date.now(), whispmind.locale), c.run === "working" ? T.runWorking : c.run === "unseen" || answered.has(c.id) ? T.runNew : c.busy ? T.writing : null]
                .filter((x) => x !== null)
                .join(" · "),
            ),
          ),
        ),
        h("button", { type: "button", className: "ai-btn ai-small", "aria-label": `${T.rename}: ${c.title || T.untitled}`, onClick: () => rename(c) }, T.rename),
        h("button", { type: "button", className: "ai-btn ai-small", "aria-label": `${T.delete}: ${c.title || T.untitled}`, onClick: () => remove(c) }, T.delete),
      );
    };
    const group = (title, list) => list.length > 0 && h("section", { key: title, className: "ai-hgroup" }, h("h3", { className: "ai-hhead" }, title), h("ul", { className: "ai-hlist" }, list.map(row)));
    return h(
      "div",
      { ref: root, className: "ai-history", role: "region", "aria-label": T.historyTitle, "data-panel-stays": "" },
      h(
        "div",
        { className: "ai-bar" },
        h("button", { ref: back, type: "button", className: "ai-btn", onClick: onBack }, T.back),
        h("span", { className: "ai-bar-title" }, T.historyTitle),
        state.list.length > 0 && h("button", { type: "button", className: "ai-btn", onClick: removeAll }, T.deleteAll),
      ),
      h(
        "div",
        { className: "ai-hbody" },
        state.loading && h("div", { className: "ai-hello", role: "status" }, T.loading),
        state.error && h("div", { className: "ai-error", role: "alert" }, state.error),
        !state.loading && !state.error && !state.keep && h("div", { className: "ai-hello" }, state.list.length ? T.historyOff : T.historyNone),
        !state.loading && !state.error && state.keep && !state.list.length && h("div", { className: "ai-hello" }, T.historyEmpty),
        group(about === "all" ? T.scopeAll : T.historyHere, here),
        group(T.historyOther, others),
        info?.chats?.days > 0 && state.keep && h("div", { className: "ai-note" }, fill(T.historyDays, { days: info.chats.days })),
      ),
    );
  }

  /**
   * The chat of the round button: questions about the page open (answers to insert in it), or, with `about` "all", about
   * all the pages one can read, the pages cited under each answer. `S` is the conversation (see createEngine). `view`
   * says whether it is shown ("chat"), or the history in its place ("history"); `onView` asks for the other.
   */
  function Chat({ S, ctx, about, canAll, view, onView, onOpenChat, scopeRow }) {
    useEngine();
    const [draft, setDraft] = React.useState("");
    const [copied, setCopied] = React.useState(-1);
    const list = React.useRef(null);
    const box = React.useRef(null);
    const root = React.useRef(null);
    // The control of the chat that has the focus.
    const held = React.useRef(null);
    const stick = React.useRef(true);
    const [hint, setHint] = React.useState(() => {
      try {
        return localStorage.getItem(HINT) === null;
      } catch {
        return true;
      }
    });
    const [asked, setAsked] = React.useState(hasAsked);
    // The voice chat and the voice command, where the server and this browser offer them (the pieces are the app's), and
    // answers read aloud, which need a voice but no microphone. `ai` never changes: the hook is called always or never.
    const voice = ai?.voice?.canVoice(info?.voice) ? ai.voice : null;
    const canListen = ai?.voice?.useCanRead ? ai.voice.useCanRead(info?.voice) : false;
    const byWord = ai?.useByWord ? ai.useByWord(S.messages) : null;
    const [talking, setTalking] = React.useState(false);
    const [voiceProblem, setVoiceProblem] = React.useState(null);
    // What the voice command is doing, and whether what was said waits in the field to be looked over.
    const [command, setCommand] = React.useState("off");
    /** Nothing stood in the field when the command under way began: the button behind the microphone's stays the voice chat's until it is over. */
    const [fromNothing, setFromNothing] = React.useState(false);
    const [ending, setEnding] = React.useState(null);
    const [toCheck, setToCheck] = React.useState(false);
    const [said, setSaid] = React.useState(0);
    const meter = React.useRef(null);
    React.useEffect(() => {
      if (!said || !box.current) return;
      // To be corrected, or gone on with, right away.
      box.current.focus({ preventScroll: true });
      box.current.setSelectionRange(box.current.value.length, box.current.value.length);
      box.current.scrollTop = box.current.scrollHeight;
    }, [said]);
    React.useEffect(() => {
      // While a command is spoken, the last words are in sight, unless somebody writes in the field.
      if (command !== "off" && box.current && document.activeElement !== box.current) box.current.scrollTop = box.current.scrollHeight;
    }, [draft, command]);
    const [settingsOpen, setSettingsOpen] = React.useState(false);
    const settingsId = React.useId();
    // Another conversation, or the history in its place: the microphone doesn't come along.
    React.useEffect(() => setTalking(false), [view, S]);
    const [noteOpen, setNoteOpen] = React.useState(false);
    const noteId = React.useId();
    const markAsked = () => {
      setAsked(true);
      try {
        localStorage.setItem(ASKED, "1");
      } catch {
        // The note is shown in full again after a reload: no matter.
      }
    };

    const toEnd = () => {
      if (stick.current) list.current?.scrollTo({ top: list.current.scrollHeight });
    };
    // The newest text is in view, unless the reader has scrolled up to read.
    React.useEffect(toEnd);
    // Also when what stands below takes some of its room, as the voice chat does with words that wait: nothing is drawn anew for that here.
    React.useEffect(() => {
      if (typeof ResizeObserver === "undefined" || !list.current) return;
      const watch = new ResizeObserver(toEnd);
      watch.observe(list.current);
      return () => watch.disconnect();
    }, []);
    React.useEffect(() => {
      if (view === "chat") box.current?.focus({ preventScroll: true });
    }, [view, S]);
    // Many controls go, or are turned off, once they are used (a suggestion, Send, "Try again", a notice's button): the
    // chat itself takes the focus then, or it would fall out of the panel, which Escape could no longer close. It is not
    // given to the text box, which would bring up the keyboard of a phone over the answer.
    React.useLayoutEffect(() => {
      if (!focusLost(held.current, document.activeElement, document.body)) return;
      held.current = null;
      root.current?.focus({ preventScroll: true });
    });
    // The text box is as tall as what is in it (the styles set the most), whoever put it there or took it out.
    React.useLayoutEffect(() => {
      if (!box.current) return;
      box.current.style.height = "auto";
      if (draft) box.current.style.height = `${box.current.scrollHeight}px`;
      // `command`: the field is wider while one is spoken.
    }, [draft, view, command === "off"]);

    const full = engine.isFull(S);
    const readOnly = engine.isReadOnly(S);
    // The answer to the assistant's question adds none: it needs no room for another.
    const canAnswer = !!info?.configured && !S.running && !S.loading && !S.busy && !readOnly;
    const blocked = !canAnswer || full;
    /** What words say to the assistant's question, while one waits: "yes" or "no", else null. */
    const answerIn = (words) => (canAnswer && S.messages[S.messages.length - 1]?.consent ? (ai?.consentWords?.(words.trim()) ?? null) : null);
    /** Whether typed words say that what the newest answer suggests is to be applied, "apply all": the app does that itself, and asks no model. */
    const applyIn = (words) => !S.running && !S.loading && !S.busy && !!byWord?.takes(words);
    // The one way to ask, where the server knows it and the app has the cards for what an answer changes: the assistant
    // looks things up by itself, and changes what it is asked to. Otherwise a direct answer, which does neither.
    const quickOn = !!info?.configured && !!info.quick && !!ai?.ChangeCards;
    /** What a question about a page carries of it: the page as it is now. */
    const ofPage = () => (about === "page" ? { title: ctx.title(), text: (ctx.text?.() ?? "").slice(0, MAX_PAGE) } : {});
    /**
     * Sends a question. `spoken`: asked by voice, and answered in few words. `askId`: that of the question, when it is
     * asked again; `answerOf`: the question whose answer it goes on with, when that one is no longer asked or failed.
     * `typed`: the text field is what it came from, or goes back to when it is refused. Says whether it was taken, once the answer is
     * over.
     */
    const ask = async (question, spoken = false, askId = undefined, answerOf = undefined, typed = !spoken) => {
      const q = question.trim();
      if (!q || blocked) return false;
      markAsked();
      // What was said was never in the text box: what stands there stays, such as a question that was refused before.
      if (typed) setDraft("");
      setToCheck(false);
      stick.current = true;
      const result = await engine.send(S, q, {
        ...(askId ? { askId } : {}),
        ...ofPage(),
        ...(quickOn ? { way: "quick", spoken, openPageId: ctx.pageId, ...(answerOf ? { answerOf } : {}) } : {}),
      });
      if (result.restore && typed) setDraft((now) => now || q);
      return result.ok;
    };
    /**
     * Sends what is typed, suggested or said. While the assistant waits to hear whether it may look something up on the
     * web, a yes or a no is the answer to that, in whatever language it is said: it is sent as a press on the card would
     * be, and no question is added to the conversation. What is said with it goes along, unless the app knows that it was
     * nothing more than the yes or the no. A yes by words counts for the conversation, never for good. `early`: it was said before
     * the assistant had asked, and is no answer to that, whatever its words are. What applies the suggested changes is no question
     * either; the voice chat sees to that itself.
     */
    const submit = async (question, spoken = false, early = false) => {
      if (!spoken && applyIn(question)) {
        setDraft("");
        setToCheck(false);
        stick.current = true;
        await byWord.apply();
        return true;
      }
      const said = early ? null : answerIn(question);
      if (!said) return ask(question, spoken);
      const words = question.trim();
      if (!spoken) setDraft("");
      setToCheck(false);
      stick.current = true;
      const result = await engine.consent(S, said === "yes" ? "chat" : "no", { ...ofPage(), openPageId: ctx.pageId, spoken, byWords: true, ...(ai.plainConsent?.(words) ? {} : { words }) });
      return result.ok;
    };
    const retry = () => {
      const q = [...S.messages].reverse().find((m) => m.role === "user")?.content;
      const failed = S.messages[S.messages.length - 1];
      if (!q) return;
      // Asked by voice, it is answered in few words again, at the effort of a spoken one.
      const spoken = failed.spoken === true;
      // It had changed something: under its own id the server would only give the same answer again, so it is asked anew,
      // as one that goes on with that.
      if (failed.answer) void ask(q, spoken, undefined, changedUnder(failed), true);
      // The same question: should the server have done it after all, it isn't done twice.
      else void ask(q, spoken, failed.askId, failed.answerOf, true);
    };
    /** Asks the question of an answer anew, one of whose lookups failed for the moment. What that one changed is found under its id, and not made twice. */
    const lookAgain = () => {
      const q = [...S.messages].reverse().find((m) => m.role === "user")?.content;
      if (q) void ask(q, false, undefined, changedUnder(S.messages[S.messages.length - 1]) ?? undefined);
    };
    const tools = {
      insert: async (m) => {
        let content = withLinks(m.content, m.sources).trim();
        try {
          const res = await whispmind.api("/content", { method: "POST", body: { text: content } });
          if (Array.isArray(res.content) && res.content.length) content = res.content;
        } catch {
          // Plain text then.
        }
        ctx.insert?.(content);
        // Where the answer rests on something from outside, the server remembers that of the page.
        const { id: messageId, runId, askId } = m;
        const which = Object.entries({ chatId: S.chatId, messageId, runId, askId }).filter(([, id]) => id);
        void whispmind.api("/placed", { method: "POST", body: { pageId: ctx.pageId, ...Object.fromEntries(which) } }).catch(() => {});
      },
      copy: async (m, i) => {
        if (!(await whispmind.ui.copyText(m.content))) {
          await whispmind.ui.alert(T.copyFailed);
          return;
        }
        setCopied(i);
        setTimeout(() => setCopied(-1), 1500);
      },
      /** A press on the card of the assistant's question: yes, always or no. In the voice chat, what goes on is read aloud. */
      consent: (grant) => {
        stick.current = true;
        void engine.consent(S, grant, { ...ofPage(), openPageId: ctx.pageId, ...(talking ? { spoken: true } : {}) });
      },
    };

    if (view === "history") {
      return h(History, {
        S,
        about,
        canAll,
        onBack: () => onView("chat"),
        onOpen: onOpenChat,
      });
    }

    const efforts = Array.isArray(info?.efforts) ? info.efforts.filter((e) => EFFORT_NAMES[e]) : [];
    // An answer that looks things up is given the effort of the chat; the quick answer of an older server had one of its own.
    const level = S.effort !== "default" ? EFFORT_NAMES[S.effort] : LEVEL_NAMES[quickOn && !info.loop ? info.effort?.fast : info?.effort?.chat] ?? T.effortDefault;
    // A spoken question is answered fast, unless another effort was chosen here, or thinking is turned off for the chat.
    const spokenLevel = S.effortChosen ? EFFORT_NAMES[S.effort] : info?.effort?.chat === "off" ? T.levelOff : T.effortFast;
    /** Words that were said and not taken: in the text field, as typed ones stay there, to be sent again. */
    const toField = (words) => setDraft((now) => (now.includes(words) ? now : [now, words].filter(Boolean).join("\n")));
    const ws = info?.workspace;
    // What an answer looks up goes to the AI service like the rest; the words of a web search go to the search service.
    const searches = info?.loop?.web && info.loop.search && info.loop.searchHost ? ` ${fill(T.searchSent, { host: info.loop.searchHost })}` : "";
    const looked = quickOn && info.loop ? ` ${info.loop.web ? T.lookedSentWeb : T.lookedSent}${searches}` : "";
    const where = !info?.configured
      ? T.notConfigured
      : about === "all"
        ? fill(info.local ? T.askSentLocal : T.askSent, { name: info.provider, host: info.host, model: info.model }) +
          looked +
          (ws ? ` ${fill(!ws.meaning ? T.indexWords : ws.ready ? T.indexMeaning : T.indexing, { n: ws.pages.toLocaleString(whispmind.locale) })}` : "")
        : fill(info.local ? T.chatSentLocal : T.chatSent, { name: info.provider, host: info.host, model: info.model }) +
          looked +
          ((ctx.text?.() ?? "").length > MAX_PAGE ? ` ${fill(T.chatCut, { max: MAX_PAGE.toLocaleString(whispmind.locale) })}` : "");
    const byVoice = (voice || canListen) && info?.configured ? ai.voice.whereTo(info.voice) : "";
    const note =
      where +
      (byVoice && ` ${byVoice}`) +
      (info?.configured && info.limit ? ` ${fill(T.usage, { used: info.used, limit: info.limit })}` : "") +
      (info?.configured && info.thinking ? ` ${fill(T.effortNote, { level })}` : "");
    // What failed, or will be lost, is said without being asked for: none of it folds away with the note.
    const warnings = info?.configured
      ? [
          about === "all" && ws?.error ? fill(T.indexError, { error: ws.error }) : "",
          // The search service of AI runs can't be used, or failed: told to administrators, who alone get it.
          info.web?.error ? searchNote(info.web) : "",
          !info.chats?.keep && !S.chatId && S.messages.length ? T.notKept : "",
        ]
          .filter(Boolean)
          .join(" ")
      : "";

    // Shown in full until a first question; what keeps the chat from working is always said.
    const folded = asked && !!info?.configured;
    /** The button that reads an answer aloud: not while the microphone is open, which would hear it. */
    const listen = (text) =>
      canListen &&
      h(ai.voice.ListenButton, {
        key: "listen",
        voice: info.voice,
        request: (path, init) => whispmind.fetch(path, init),
        describe,
        text,
        onProblem: setVoiceProblem,
        disabled: talking || command !== "off",
        className: "ai-btn ai-listen",
      });
    // What the person may set for the chat itself: whether what they ask for is changed at once, whether the assistant asks
    // before it looks something up on the web, and what they wrote about themselves.
    const withAtOnce = quickOn && !!info.quick.changes && !!ai.ApplyAtOnce;
    // Whether an answer looks things up by itself, and whether it may do so on the web (never for a guest).
    const looks = quickOn && !!info.loop;
    const withWeb = looks && !!info.loop.web;
    const withSettings = withAtOnce || withWeb || !!ai?.AboutMeLink;
    // A long voice command may get there. Nothing of it is left out unsaid.
    const long = draft.trim().length > MAX_QUESTION;
    const toSend = !!draft.trim() && !long && (!blocked || !!answerIn(draft) || applyIn(draft));
    /** What is in the field, unless it is too long, or more words are on their way to it. */
    const sendDraft = () => void (command === "off" && !long && submit(draft));

    const started = S.messages.length > 0 || S.loading;
    const newest = S.messages[S.messages.length - 1];
    // What is typed stays in the text box: it may be the question a full conversation had no room for.
    const startOver = () => engine.fresh(S.key);
    /** A button of the bar: its name, or an icon where that has no room: on a phone, in a narrow window for fingers, beside the effort. */
    const barButton = (label, path, props) =>
      h(
        "button",
        { type: "button", className: "ai-btn", "aria-label": label, title: label, ...props },
        h(
          "svg",
          { className: "ai-bar-icon", width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
          h("path", { d: path }),
        ),
        h("span", { className: "ai-bar-label" }, label),
      );
    return h(
      "div",
      {
        ref: root,
        className: "ai-chat",
        tabIndex: -1,
        "data-assistant-chat": "",
        onFocus: (e) => (held.current = e.target),
        onBlur: () => (held.current = null),
      },
      h(
        "div",
        { className: `ai-bar${efforts.length > 1 ? " ai-bar-menu" : ""}` },
        h("span", { className: "ai-bar-title", dir: "auto", title: S.title }, S.title || ""),
        efforts.length > 1 &&
          h(
            "label",
            { className: "ai-bar-effort" },
            h("span", { className: "ai-bar-name" }, T.effortLabel),
            h(
              "select",
              {
                className: "ai-select",
                title: T.effortLabel,
                value: S.effort,
                onChange: (e) => void engine.setEffort(S, e.target.value),
              },
              efforts.map((e) => h("option", { key: e, value: e }, EFFORT_NAMES[e])),
            ),
          ),
        barButton(T.history, "M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5", { "data-assistant-history": "", onClick: () => onView("history") }),
        barButton(T.newChat, "M12 5v14M5 12h14", { "data-assistant-new": "", disabled: S.running || (!S.messages.length && !S.chatId), onClick: startOver }),
        withSettings &&
          barButton(T.settings, "M4 8h8M18 8h2M4 16h2M12 16h8M12 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0M6 16a3 3 0 1 0 6 0 3 3 0 1 0-6 0", {
            "data-assistant-settings": "",
            "aria-expanded": settingsOpen,
            "aria-controls": settingsOpen ? settingsId : undefined,
            onClick: () => setSettingsOpen((open) => !open),
          }),
      ),
      withSettings &&
        settingsOpen &&
        h("div", { id: settingsId, className: "ai-settings", role: "group", "aria-label": T.settings }, withAtOnce && h(ai.ApplyAtOnce), withWeb && h(WebSetting, { S }), ai.AboutMeLink && h(ai.AboutMeLink)),
      info?.effortHint &&
        hint &&
        h(
          "div",
          { className: "ai-notice ai-hint", role: "note" },
          h("span", null, T.effortHint),
          h(
            "button",
            {
              type: "button",
              className: "ai-btn",
              onClick: () => {
                setHint(false);
                try {
                  localStorage.setItem(HINT, "1");
                } catch {
                  // Shown again after a reload: no matter.
                }
              },
            },
            T.gotIt,
          ),
        ),
      h(
        "div",
        {
          className: "ai-chat-list",
          ref: list,
          // Read aloud by the voice chat, an answer is not read by a screen reader at the same time.
          "aria-live": talking ? "off" : "polite",
          onScroll: (e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          },
        },
        h(
          "div",
          { className: "ai-chat-inner" },
          !started &&
            h(
              React.Fragment,
              null,
              h("div", { className: "ai-hello" }, about === "all" ? (!looks ? T.askHello : withWeb ? T.askHelloWeb : T.askHelloLooks) : T.chatHello),
              h(
                "div",
                { className: "ai-chips" },
                // The last one shows that the assistant can look something up on the web: it names the web, and so needs no further yes.
                [...(about === "all" ? [T.a1, T.a2, T.a3] : [T.s1, T.s2, T.s3, T.s4]), ...(withWeb && info.loop.search ? [T.w1] : [])].map((s) =>
                  h("button", { key: s, type: "button", className: "ai-chip", disabled: blocked, onClick: () => submit(s) }, s),
                ),
              ),
            ),
          S.loading && h("div", { className: "ai-hello", role: "status" }, T.loading),
          S.messages.map((m, i) => h(Message, { key: m.id ?? i, m, index: i, last: i === S.messages.length - 1, moved: shownLater(S.messages, i), ctx, onRetry: retry, onLookAgain: blocked ? null : lookAgain, copied, tools, listen, canAnswer })),
          S.busy && !newest?.lost && !newest?.stopping && h("div", { className: "ai-state", role: "status" }, T.busyNote),
          // Nobody reads that answer here, so the button of the field doesn't stop it.
          S.busy &&
            !newest?.stopping &&
            !!info?.loop?.stays &&
            h("div", { className: "ai-msg-tools" }, h("button", { type: "button", className: "ai-btn", "data-assistant-stop-there": "", onClick: () => void engine.stopThere(S) }, T.stop)),
        ),
      ),
      h(
        "div",
        { className: "ai-chat-foot" },
        full &&
          h(
            "div",
            { className: "ai-notice", role: "alert" },
            h("span", null, fill(T.chatFull, { max: (info?.chats?.maxMessages ?? 200).toLocaleString(whispmind.locale) })),
            h("button", { type: "button", className: "ai-btn ai-primary", onClick: startOver }, T.newChat),
          ),
        readOnly &&
          h(
            "div",
            { className: "ai-notice", role: "note" },
            h("span", null, T.readOnly),
            h("button", { type: "button", className: "ai-btn ai-primary", onClick: startOver }, T.newChat),
          ),
        // That the conversation is full is said above.
        S.notice &&
          S.notice.kind !== "full" &&
          h(
            "div",
            { className: "ai-notice", role: "alert" },
            h("span", null, S.notice.text),
            (S.notice.kind === "gone" || S.notice.kind === "off") && h("button", { type: "button", className: "ai-btn", onClick: startOver }, T.newChat),
            // What the assistant had asked is no longer asked: the question it was about can be asked anew.
            S.notice.kind === "again" &&
              h("button", { type: "button", className: "ai-btn", "data-assistant-again": "", onClick: () => void ask(S.notice.question, false, undefined, S.notice.answerOf) }, T.askAgain),
            (S.notice.kind === "storage" || S.notice.kind === "tooMany") && h("button", { type: "button", className: "ai-btn", onClick: () => onView("history") }, T.history),
          ),
        // Why something stayed open that was to be applied by a word.
        byWord?.note && !talking && h("div", { className: "ai-notice ai-hint", role: "alert", style: { margin: "0 0 8px" }, "data-assistant-by-word": "" }, h("span", null, byWord.note)),
        voiceProblem && !talking && h("div", { className: "ai-notice", role: "alert", "data-assistant-voice-problem": "" }, h("span", null, voiceProblem)),
        long && !talking && h("div", { className: "ai-notice", role: "alert", "data-assistant-long": "" }, h("span", null, fill(T.questionLong, { max: MAX_QUESTION.toLocaleString(whispmind.locale) }))),
        // Everything said is sent the way a typed question is, and everything answered is a message above. A yes or a no
        // to the assistant's own question, whether it may look something up on the web, is taken from what is said. "Apply it" is dealt
        // with by the voice chat, and never comes here where something waits.
        voice &&
          talking &&
          h(voice.VoiceChat, {
            voice: info.voice,
            request: (path, init) => whispmind.fetch(path, init),
            describe,
            messages: S.messages,
            // No card stands beside the conversation any more: what the assistant asks is in its message.
            asks: false,
            effort: info.thinking ? fill(T.effortNote, { level: spokenLevel }) : undefined,
            free: () => !S.running && !S.loading && !S.busy,
            onAsk: async (question, early, language) => {
              S.spokenIn = language;
              if (await submit(question, true, early)) return true;
              // Something is still written in this conversation, here or in another window: the voice chat has the words wait.
              if (S.running || S.loading || S.busy || S.notice?.kind === "busy") return { busy: true };
              toField(question);
              return { why: S.notice?.text ?? (engine.isFull(S) ? fill(T.chatFull, { max: (info.chats?.maxMessages ?? 200).toLocaleString(whispmind.locale) }) : engine.isReadOnly(S) ? T.readOnly : undefined) };
            },
            onLeft: toField,
            onStop: () => engine.stop(S),
            onEnd: () => setTalking(false),
          }),
        !talking && scopeRow && h("div", { className: "ai-chat-scope" }, scopeRow),
        !talking && voice?.CommandLine && h(voice.CommandLine, { voice: info.voice, state: command, ending, said: toCheck && !!draft.trim(), meter }),
        !talking &&
        h(
          "form",
          {
            className: `ai-chat-form${command === "off" ? "" : " ai-spoken"}`,
            onSubmit: (e) => {
              e.preventDefault();
              sendDraft();
            },
          },
          folded &&
            h(
              "button",
              {
                type: "button",
                className: "ai-btn ai-about",
                "aria-label": T.noteAbout,
                title: T.noteAbout,
                "aria-expanded": noteOpen,
                "aria-controls": noteOpen ? noteId : undefined,
                "data-assistant-about": "",
                onClick: () => setNoteOpen((open) => !open),
              },
              h(
                "svg",
                { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true },
                h("path", { d: "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 16v-4M12 8h.01" }),
              ),
            ),
          h("textarea", {
            ref: box,
            className: "ai-input",
            rows: 1,
            value: draft,
            placeholder: about === "all" ? T.askHint : T.chatHint,
            "aria-label": about === "all" ? T.askHint : T.chatHint,
            onChange: (e) => {
              setDraft(e.target.value);
              if (!e.target.value.trim()) setToCheck(false);
            },
            onKeyDown: (e) => {
              if (e.key === "Enter" && !e.shiftKey && !forInputMethod(e)) {
                e.preventDefault();
                sendDraft();
              }
            },
          }),
          voice &&
            h(voice.DictateButton, {
              voice: info.voice,
              request: (path, init) => whispmind.fetch(path, init),
              describe,
              value: draft,
              onChange: setDraft,
              onProblem: setVoiceProblem,
              onState: (state) => {
                setCommand(state);
                if (state !== "starting") return;
                setToCheck(false);
                setFromNothing(!draft.trim());
              },
              onEnding: setEnding,
              onLevel: (level) => meter.current?.style.setProperty("--voice-level", level.toFixed(2)),
              // Nothing is sent by itself: the field gets the cursor, and Send stands out.
              onSaid: () => {
                setToCheck(true);
                setSaid((n) => n + 1);
              },
              disabled: !info.configured || readOnly,
              className: "ai-btn ai-voice",
            }),
          S.running
            ? h(
                "button",
                {
                  type: "button",
                  className: "ai-btn",
                  onClick: () => {
                    engine.stop(S);
                    // This button becomes Send: the next question is typed first.
                    box.current?.focus({ preventScroll: true });
                  },
                },
                T.stop,
              )
            : voice && !blocked && (command === "off" ? !draft.trim() : fromNothing)
              ? // With nothing typed there is nothing to send: the voice chat has the place. It keeps it while a command is spoken, also once words
                // come: Send is narrower, and "Discard" would move to where the microphone was pressed, and is pressed again to be done.
                h(voice.VoiceButton, {
                  voice: info.voice,
                  disabled: command !== "off",
                  className: "ai-btn ai-primary ai-voice",
                  onStart: () => {
                    setVoiceProblem(null);
                    setTalking(true);
                  },
                })
              : // Not while a command is spoken: more words are on their way to the field.
                h("button", { type: "submit", className: `ai-btn ai-primary${toCheck && toSend && command === "off" ? " ai-ready" : ""}`, disabled: !toSend || command !== "off" }, T.send),
        ),
        // The voice chat says itself where what is said goes.
        !talking && (!folded || noteOpen) && h("div", { className: "ai-note", id: noteId }, h("span", null, note)),
        warnings && h("div", { className: "ai-note", "data-assistant-warning": "" }, h("span", null, warnings)),
      ),
    );
  }

  function Panel({ ctx }) {
    useEngine();
    const canPage = !!ctx.pageId && !!ctx.text;
    const canAll = !!info?.workspace;
    const about = canPage && canAll ? scope : canPage ? "page" : canAll ? "all" : null;
    lastAbout = about;
    const key = about === "all" ? "all" : `page:${ctx.pageId}`;
    // A run at work, or one not looked at: a chat with nothing in it shows its conversation.
    const pending = activity.working || activity.unseen;
    React.useEffect(() => {
      if (about && pending) void engine.resume(key, about, ctx.pageId);
    }, [key, pending]);
    const S = about ? engine.session(key, about, ctx.pageId) : null;
    // The key the history is open over: about another page, or about everything, the chat itself is shown.
    const [historyOver, setHistoryOver] = React.useState(null);
    const view = historyOver === key ? "history" : "chat";
    const setView = (next) => setHistoryOver(next === "history" ? key : null);
    React.useEffect(() => setHistoryOver(null), [key]);
    // An answer that came meanwhile is seen once its conversation is the one shown: not under the history, not when the
    // chat opens on another, and not in passing, on the way to the page of another.
    React.useEffect(() => {
      if (followTo === ctx.pageId || Date.now() >= followUntil) followTo = null;
      if (engine.show(view === "chat" && !followTo ? S : null)) panelHandle?.refresh();
    });
    React.useEffect(() => () => void engine.show(null), []);
    /**
     * Opens a conversation of the history, or one with a new answer: here, or on its own page, which the person is taken
     * to. One the chat still has (`live`) is shown as it is. The history, if it is open, makes way for it.
     */
    const openChat = (c) => {
      setView("chat");
      if (c.scope === "all") {
        if (!c.live) void engine.open("all", "all", null, c.id);
        setScope("all");
        return;
      }
      if (!c.live) void engine.open(`page:${c.pageId}`, "page", c.pageId, c.id);
      setScope("page");
      if (c.pageId !== ctx.pageId || !canPage) {
        // The chat goes with the person: it stays open on the other page, which shows the conversation.
        followUntil = Date.now() + 5000;
        followTo = c.pageId;
        goTo(c.pageId);
      }
    };
    const news = newsElsewhere(engine.unseen(), activity.chat, S);
    const phone = React.useSyncExternalStore(watchPhone, isPhone, isPhone);
    // On a phone the choice of what to ask about is down at the field; the history has none, so it stays on top there.
    const atField = phone && view === "chat";
    const scopeRow =
      canPage &&
      canAll &&
      h(
        "div",
        { className: "ai-scope" },
        h("span", null, T.scopeLabel),
        h(
          "div",
          { className: "ai-scope-tabs", role: "group", "aria-label": T.scopeLabel },
          h("button", { type: "button", "aria-pressed": String(about === "page"), onClick: () => setScope("page") }, T.scopePage),
          h("button", { type: "button", "aria-pressed": String(about === "all"), "data-assistant-scope": "all", onClick: () => setScope("all") }, T.scopeAll),
        ),
      );
    return h(
      "div",
      { className: "ai-panel-wrap" },
      !atField && scopeRow,
      news &&
        h(
          "div",
          { className: "ai-notice ai-hint", role: "status", "data-assistant-news": "", "data-panel-stays": "" },
          h("span", { className: "ai-news" }, fill(T.newsIn, { title: news.title || T.untitled })),
          h(
            "button",
            {
              type: "button",
              className: "ai-btn",
              onClick: () => {
                // Seen, also when its page can no longer be opened.
                if (news.session) engine.seen(news.session);
                openChat(news);
              },
            },
            T.newsOpen,
          ),
        ),
      S ? h(Chat, { key, S, ctx, about, canAll, view, onView: setView, onOpenChat: openChat, scopeRow: atField && scopeRow }) : h("div", { className: "ai-hello", style: { padding: 14 } }, T.noScope),
    );
  }

  panelHandle = whispmind.registerPagePanel({
    label: T.chat,
    icon: "✨",
    scope: "app",
    resizable: true,
    visible: () => !!info?.available,
    ready: () => !!info,
    // An answer that came while its conversation was not on screen, or a run with an answer not looked at, or at work.
    badge: () => engine.unseen().length > 0 || activity.unseen || (activity.working && "working"),
    // Questions on everything go on while one opens the pages cited, and a conversation chosen in the history goes to its page.
    keepOpen: () => lastAbout === "all" || Date.now() < followUntil,
    render: (ctx) => h(Panel, { ctx }),
  });

  // Runs go on while the chat is closed, and across visits.
  const watchRuns = () => {
    let said = { working: false, unseen: false };
    let looks = 0;
    let timer;
    // The app counts every run not looked at, also one of a conversation that is hidden (its page in the trash or no
    // longer shared) or can't be opened (questions on everything turned off), whose dot would never go: the
    // conversations are asked for a new answer the person can get to.
    const look = async () => {
      const turn = ++looks;
      let { working, unseen } = said;
      let chat = null;
      if (unseen) {
        try {
          const { chats } = await whispmind.api("/chats");
          chat = chats.find((c) => c.run === "unseen" && (c.scope === "page" || !!info?.workspace)) ?? null;
          unseen = !!chat;
        } catch {
          // Not reachable: as the app says.
        }
      }
      // A later look has the newer answer.
      if (turn !== looks) return;
      activity = { working, unseen, chat };
      panelHandle?.refresh();
    };
    ai.watchRuns((now) => {
      said = now;
      void look();
    });
    // Looking at a run, or deleting one, may leave only runs that don't count, which the app tells nothing new of.
    if (typeof window !== "undefined") {
      window.addEventListener(AI_SEEN, () => {
        clearTimeout(timer);
        if (said.unseen) timer = setTimeout(() => void look(), 200);
      });
    }
  };
  known = () => {
    // The round button, and the entries of the menu.
    panelHandle?.refresh();
    if (!info?.available) return;
    if (ai) watchRuns();
    // An answer that was being written when the app was closed.
    void engine.comeBack();
  };
  if (info) known();
  if (typeof window !== "undefined") {
    const back = () => {
      if (!info) void refresh();
      engine.wake();
    };
    window.addEventListener("online", back);
    if (typeof document.addEventListener === "function") document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && back());
  }

  const entry = (id, icon) => ({
    id,
    icon,
    label: T[id],
    run: (ctx) => {
      ctx.showPanel((panel) => h(Suggestion, { ctx, panel, action: id }));
    },
  });

  whispmind.registerSelectionMenu({
    label: T.menu,
    icon: "✨",
    visible: () => !!info?.available,
    note: destination,
    actions: [entry("summarize", "📝"), entry("translate", "🌐"), entry("improve", "✍️"), entry("continue", RTL ? "⬅️" : "➡️"), entry("ask", "💬")],
  });
}

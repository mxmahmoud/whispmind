import type { Part } from "./types.js";

// What the server answers when a routine can't be saved, turned on, run, tried or applied: error.routine.<code of the
// answer>, and two more for a code that has more than one reason (manualNoRow, resultNowhere).
const en = {
  "error.routine.access_token": "Who may change a routine, and whether it asks first, is set by its owner in the app: not with an API token, nor by a guest.",
  "error.routine.ai_in_title": "The title of a new page can't come from the AI, as other people see it in their lists. Write it yourself, for example with the date.",
  "error.routine.ai_text_to_others": "What the AI wrote is only sent to you. Write the text for other people yourself.",
  "error.routine.ask_needs_ai": "Only the result of an AI step can wait for your OK, and not when the routine is about a removed row.",
  "error.routine.ask_required": "This routine reads everything you can read, and its result goes further than to you: it has to ask you first.",
  "error.routine.changed": "The routine or its result has changed in the meantime. Look at it again before you apply it.",
  "error.routine.decided": "This result has already been applied or dismissed.",
  "error.routine.expired": "This result waited too long and can't be applied any more.",
  "error.routine.incomplete": "Something is still missing: check what sets the routine off and where its steps write or send to, then turn it on.",
  "error.routine.manualNoRow": "A routine started by hand has no row: it can't change or read one, and only weather conditions can be checked.",
  "error.routine.needs_database":
    "A routine of your own has no database, and so no row and no current page: run it on a schedule or by hand, and choose the page, the database or the people in its steps.",
  "error.routine.no_row": "There is no row to try this routine with: add one first.",
  "error.routine.no_trial": "This routine can't be tried out: run it by hand instead.",
  "error.routine.not_author": "This routine runs in someone else's name: only they can run it by hand.",
  "error.routine.not_owner": "This routine runs in someone else's name: only they can turn it on.",
  "error.routine.not_owner_access": "Only the person in whose name this routine runs decides who may change it and whether it asks first.",
  "error.routine.not_scheduled": "Only a routine on a schedule, or one started by hand, can be run now.",
  "error.routine.resultNowhere":
    "This routine writes nothing that other people could be told about: write their text yourself, or let a step before it write to a page or a database.",
  "error.routine.too_many": "You have {max} routines, the most a person can have. Delete one you no longer need first.",
  "error.routine.unknown_person": "One of the chosen people isn't in your directory. Take them out, or choose someone else.",
} as const;

export const rt08 = {
  en,
  de: {
    "error.routine.access_token":
      "Wer eine Routine ändern darf und ob sie erst fragt, legt ihr Besitzer in der App fest: nicht mit einem API-Token und nicht als Gast.",
    "error.routine.ai_in_title":
      "Der Titel einer neuen Seite kann nicht von der KI kommen, weil andere ihn in ihren Listen sehen. Schreibe ihn selbst, zum Beispiel mit dem Datum.",
    "error.routine.ai_text_to_others": "Was die KI geschrieben hat, wird nur an dich geschickt. Schreibe den Text für andere Personen selbst.",
    "error.routine.ask_needs_ai": "Nur das Ergebnis eines KI-Schritts kann auf dein OK warten, und nicht, wenn es um eine entfernte Zeile geht.",
    "error.routine.ask_required": "Diese Routine liest alles, was du lesen kannst, und ihr Ergebnis geht nicht nur an dich: Sie muss dich erst fragen.",
    "error.routine.changed": "Die Routine oder ihr Ergebnis hat sich inzwischen geändert. Sieh es dir noch einmal an, bevor du es übernimmst.",
    "error.routine.decided": "Dieses Ergebnis wurde schon übernommen oder verworfen.",
    "error.routine.expired": "Dieses Ergebnis hat zu lange gewartet und kann nicht mehr übernommen werden.",
    "error.routine.incomplete": "Es fehlt noch etwas: Prüfe, was die Routine auslöst und wohin ihre Schritte schreiben oder senden, und schalte sie dann ein.",
    "error.routine.manualNoRow":
      "Eine von Hand gestartete Routine hat keine Zeile: Sie kann keine ändern oder lesen, und nur Wetterbedingungen können geprüft werden.",
    "error.routine.needs_database":
      "Eine eigene Routine hat keine Datenbank, also auch keine Zeile und keine aktuelle Seite: Lass sie nach Zeitplan oder von Hand laufen und wähle die Seite, die Datenbank oder die Personen in ihren Schritten aus.",
    "error.routine.no_row": "Es gibt keine Zeile, mit der du diese Routine ausprobieren kannst: Füge erst eine hinzu.",
    "error.routine.no_trial": "Diese Routine lässt sich nicht ausprobieren: Führe sie stattdessen von Hand aus.",
    "error.routine.not_author": "Diese Routine läuft im Namen einer anderen Person: Nur sie kann sie von Hand ausführen.",
    "error.routine.not_owner": "Diese Routine läuft im Namen einer anderen Person: Nur sie kann sie einschalten.",
    "error.routine.not_owner_access": "Nur die Person, in deren Namen diese Routine läuft, legt fest, wer sie ändern darf und ob sie erst fragt.",
    "error.routine.not_scheduled": "Nur eine Routine mit Zeitplan oder eine von Hand gestartete kann jetzt ausgeführt werden.",
    "error.routine.resultNowhere":
      "Diese Routine schreibt nichts, worüber andere Personen benachrichtigt werden könnten: Schreibe ihren Text selbst oder lass einen Schritt davor in eine Seite oder Datenbank schreiben.",
    "error.routine.too_many": "Du hast {max} Routinen, mehr kann eine Person nicht haben. Lösche erst eine, die du nicht mehr brauchst.",
    "error.routine.unknown_person": "Eine der ausgewählten Personen ist nicht in deinem Verzeichnis. Nimm sie heraus oder wähle eine andere.",
  },
  fr: {
    "error.routine.access_token":
      "Qui peut modifier une routine, et si elle demande d'abord, se règle dans l'application par son propriétaire : ni avec un jeton d'API, ni par un invité.",
    "error.routine.ai_in_title":
      "Le titre d'une nouvelle page ne peut pas venir de l'IA, car d'autres personnes le voient dans leurs listes. Écrivez-le vous-même, par exemple avec la date.",
    "error.routine.ai_text_to_others": "Ce que l'IA a écrit n'est envoyé qu'à vous. Écrivez vous-même le texte destiné aux autres.",
    "error.routine.ask_needs_ai": "Seul le résultat d'une étape d'IA peut attendre votre accord, et pas quand il s'agit d'une ligne supprimée.",
    "error.routine.ask_required": "Cette routine lit tout ce que vous pouvez lire, et son résultat ne va pas qu'à vous : elle doit d'abord vous demander.",
    "error.routine.changed": "La routine ou son résultat a changé entre-temps. Regardez-le à nouveau avant de l'appliquer.",
    "error.routine.decided": "Ce résultat a déjà été appliqué ou ignoré.",
    "error.routine.expired": "Ce résultat a attendu trop longtemps et ne peut plus être appliqué.",
    "error.routine.incomplete":
      "Il manque encore quelque chose : vérifiez ce qui déclenche la routine et où ses étapes écrivent ou envoient, puis activez-la.",
    "error.routine.manualNoRow":
      "Une routine lancée à la main n'a pas de ligne : elle ne peut ni en modifier ni en lire une, et seules les conditions météo peuvent être vérifiées.",
    "error.routine.needs_database":
      "Une routine à vous n'a pas de base de données, donc ni ligne ni page actuelle : lancez-la selon un calendrier ou à la main, et choisissez la page, la base ou les personnes dans ses étapes.",
    "error.routine.no_row": "Il n'y a pas de ligne pour essayer cette routine : ajoutez-en d'abord une.",
    "error.routine.no_trial": "Cette routine ne peut pas être essayée : lancez-la plutôt à la main.",
    "error.routine.not_author": "Cette routine s'exécute au nom de quelqu'un d'autre : seule cette personne peut la lancer à la main.",
    "error.routine.not_owner": "Cette routine s'exécute au nom de quelqu'un d'autre : seule cette personne peut l'activer.",
    "error.routine.not_owner_access":
      "Seule la personne au nom de laquelle cette routine s'exécute décide qui peut la modifier et si elle demande d'abord.",
    "error.routine.not_scheduled": "Seule une routine selon un calendrier, ou lancée à la main, peut être lancée maintenant.",
    "error.routine.resultNowhere":
      "Cette routine n'écrit rien dont d'autres personnes pourraient être prévenues : écrivez leur texte vous-même, ou faites écrire une étape précédente dans une page ou une base.",
    "error.routine.too_many": "Vous avez {max} routines, le maximum pour une personne. Supprimez d'abord celle dont vous n'avez plus besoin.",
    "error.routine.unknown_person": "L'une des personnes choisies n'est pas dans votre annuaire. Retirez-la ou choisissez quelqu'un d'autre.",
  },
  es: {
    "error.routine.access_token":
      "Quién puede cambiar una rutina, y si pregunta antes, lo decide su propietario en la aplicación: no con un token de API ni como invitado.",
    "error.routine.ai_in_title":
      "El título de una página nueva no puede venir de la IA, porque otras personas lo ven en sus listas. Escríbelo tú, por ejemplo con la fecha.",
    "error.routine.ai_text_to_others": "Lo que escribió la IA solo se te envía a ti. Escribe tú el texto para las demás personas.",
    "error.routine.ask_needs_ai": "Solo el resultado de un paso de IA puede esperar tu visto bueno, y no cuando se trata de una fila eliminada.",
    "error.routine.ask_required": "Esta rutina lee todo lo que tú puedes leer, y su resultado no es solo para ti: tiene que preguntarte antes.",
    "error.routine.changed": "La rutina o su resultado ha cambiado mientras tanto. Míralo otra vez antes de aplicarlo.",
    "error.routine.decided": "Este resultado ya se aplicó o se descartó.",
    "error.routine.expired": "Este resultado esperó demasiado y ya no se puede aplicar.",
    "error.routine.incomplete": "Todavía falta algo: revisa qué activa la rutina y dónde escriben o envían sus pasos, y después actívala.",
    "error.routine.manualNoRow":
      "Una rutina iniciada a mano no tiene fila: no puede cambiar ni leer ninguna, y solo se pueden comprobar condiciones del tiempo.",
    "error.routine.needs_database":
      "Una rutina propia no tiene base de datos, así que tampoco fila ni página actual: haz que se ejecute según una programación o a mano, y elige la página, la base de datos o las personas en sus pasos.",
    "error.routine.no_row": "No hay ninguna fila con la que probar esta rutina: añade una primero.",
    "error.routine.no_trial": "Esta rutina no se puede probar: ejecútala a mano.",
    "error.routine.not_author": "Esta rutina se ejecuta en nombre de otra persona: solo ella puede ejecutarla a mano.",
    "error.routine.not_owner": "Esta rutina se ejecuta en nombre de otra persona: solo ella puede activarla.",
    "error.routine.not_owner_access": "Solo la persona en cuyo nombre se ejecuta esta rutina decide quién puede cambiarla y si pregunta antes.",
    "error.routine.not_scheduled": "Solo una rutina con programación, o iniciada a mano, se puede ejecutar ahora.",
    "error.routine.resultNowhere":
      "Esta rutina no escribe nada de lo que se pueda avisar a otras personas: escribe tú su texto, o haz que un paso anterior escriba en una página o una base de datos.",
    "error.routine.too_many": "Tienes {max} rutinas, el máximo por persona. Elimina primero una que ya no necesites.",
    "error.routine.unknown_person": "Una de las personas elegidas no está en tu directorio. Quítala o elige a otra.",
  },
  it: {
    "error.routine.access_token":
      "Chi può modificare una routine, e se chiede prima, lo stabilisce il suo proprietario nell'app: non con un token API, né come ospite.",
    "error.routine.ai_in_title":
      "Il titolo di una nuova pagina non può venire dall'IA, perché altre persone lo vedono nei loro elenchi. Scrivilo tu, per esempio con la data.",
    "error.routine.ai_text_to_others": "Quello che ha scritto l'IA viene inviato solo a te. Scrivi tu il testo per le altre persone.",
    "error.routine.ask_needs_ai": "Solo il risultato di un passaggio IA può attendere il tuo OK, e non quando si tratta di una riga rimossa.",
    "error.routine.ask_required": "Questa routine legge tutto quello che puoi leggere tu, e il suo risultato non va solo a te: deve prima chiederti.",
    "error.routine.changed": "Nel frattempo la routine o il suo risultato è cambiato. Guardalo di nuovo prima di applicarlo.",
    "error.routine.decided": "Questo risultato è già stato applicato o ignorato.",
    "error.routine.expired": "Questo risultato ha atteso troppo e non può più essere applicato.",
    "error.routine.incomplete": "Manca ancora qualcosa: controlla che cosa avvia la routine e dove scrivono o inviano i suoi passaggi, poi attivala.",
    "error.routine.manualNoRow":
      "Una routine avviata a mano non ha una riga: non può cambiarne né leggerne, e si possono verificare solo condizioni meteo.",
    "error.routine.needs_database":
      "Una routine tua non ha un database, quindi nemmeno una riga o una pagina attuale: falla eseguire secondo una pianificazione o a mano, e scegli la pagina, il database o le persone nei suoi passaggi.",
    "error.routine.no_row": "Non c'è nessuna riga con cui provare questa routine: aggiungine prima una.",
    "error.routine.no_trial": "Questa routine non si può provare: eseguila a mano.",
    "error.routine.not_author": "Questa routine viene eseguita a nome di un'altra persona: solo lei può eseguirla a mano.",
    "error.routine.not_owner": "Questa routine viene eseguita a nome di un'altra persona: solo lei può attivarla.",
    "error.routine.not_owner_access": "Solo la persona a nome della quale viene eseguita questa routine decide chi può modificarla e se chiede prima.",
    "error.routine.not_scheduled": "Solo una routine con pianificazione, o avviata a mano, può essere eseguita ora.",
    "error.routine.resultNowhere":
      "Questa routine non scrive nulla di cui si possano avvisare altre persone: scrivi tu il loro testo, oppure fai scrivere un passaggio precedente in una pagina o in un database.",
    "error.routine.too_many": "Hai {max} routine, il massimo per una persona. Elimina prima una che non ti serve più.",
    "error.routine.unknown_person": "Una delle persone scelte non è nella tua rubrica. Toglila o scegline un'altra.",
  },
} satisfies Part<typeof en>;

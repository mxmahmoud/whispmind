import type { Part } from "./types.js";

// What the engine writes into notices: what a run did, named by its place ({{result}}; where there is no one place to name,
// the counts of `routine.line.` say it), and what to do about a routine that needs a look.
const en = {
  "routine.result.rows": { one: "{count} new row in {place}", other: "{count} new rows in {place}" },
  "routine.result.page": "new page {place}",
  "routine.result.appended": "text added to {place}",
  "routine.look.title": "“{name}” needs a look",
  "routine.look.budget": "Its last runs were skipped because the AI budget is used up: let it run less often, or ask an administrator to raise the limit.",
  "routine.look.ai_off": "Its last runs were skipped because AI steps are turned off: ask an administrator to turn them on again, or turn this routine off.",
  "routine.look.weather_unavailable": "Its last runs were skipped because there was no weather forecast: ask an administrator whether the weather is still turned on.",
  "routine.look.provider_unavailable": "Its last runs were skipped because the AI service was not available: ask an administrator to check its settings.",
  "routine.look.owner": "The person it runs as can no longer run it: save it yourself to take it over, or delete it.",
  "routine.look.ownerOnly": "The person it runs as can no longer run it, and nobody else can change it: delete it, and set it up again if you still need it.",
} as const;

export const rt09 = {
  en,
  de: {
    "routine.result.rows": { one: "{count} neue Zeile in {place}", other: "{count} neue Zeilen in {place}" },
    "routine.result.page": "neue Seite {place}",
    "routine.result.appended": "Text an {place} angefügt",
    "routine.look.title": "„{name}“ braucht deine Aufmerksamkeit",
    "routine.look.budget":
      "Die letzten Ausführungen wurden übersprungen, weil das KI-Budget aufgebraucht ist: Lass sie seltener laufen oder bitte die Administration, das Limit zu erhöhen.",
    "routine.look.ai_off":
      "Die letzten Ausführungen wurden übersprungen, weil KI-Schritte ausgeschaltet sind: Bitte die Administration, sie wieder einzuschalten, oder schalte diese Routine aus.",
    "routine.look.weather_unavailable":
      "Die letzten Ausführungen wurden übersprungen, weil keine Wettervorhersage vorlag: Frag die Administration, ob das Wetter noch eingeschaltet ist.",
    "routine.look.provider_unavailable":
      "Die letzten Ausführungen wurden übersprungen, weil der KI-Dienst nicht erreichbar war: Bitte die Administration, seine Einstellungen zu prüfen.",
    "routine.look.owner": "Die Person, als die sie läuft, kann sie nicht mehr ausführen: Speichere sie selbst, um sie zu übernehmen, oder lösche sie.",
    "routine.look.ownerOnly":
      "Die Person, als die sie läuft, kann sie nicht mehr ausführen, und niemand sonst kann sie ändern: Lösche sie und richte sie neu ein, falls du sie noch brauchst.",
  },
  fr: {
    "routine.result.rows": { one: "{count} nouvelle ligne dans {place}", other: "{count} nouvelles lignes dans {place}" },
    "routine.result.page": "nouvelle page {place}",
    "routine.result.appended": "texte ajouté à {place}",
    "routine.look.title": "« {name} » demande votre attention",
    "routine.look.budget":
      "Ses dernières exécutions ont été ignorées car le budget d'IA est épuisé : espacez-les, ou demandez à un administrateur d'augmenter la limite.",
    "routine.look.ai_off":
      "Ses dernières exécutions ont été ignorées car les étapes d'IA sont désactivées : demandez à un administrateur de les réactiver, ou désactivez cette routine.",
    "routine.look.weather_unavailable":
      "Ses dernières exécutions ont été ignorées faute de prévisions météo : demandez à un administrateur si la météo est toujours activée.",
    "routine.look.provider_unavailable":
      "Ses dernières exécutions ont été ignorées car le service d'IA n'était pas disponible : demandez à un administrateur de vérifier ses réglages.",
    "routine.look.owner": "La personne au nom de laquelle elle s'exécute ne peut plus l'exécuter : enregistrez-la vous-même pour la reprendre, ou supprimez-la.",
    "routine.look.ownerOnly":
      "La personne au nom de laquelle elle s'exécute ne peut plus l'exécuter, et personne d'autre ne peut la modifier : supprimez-la, puis recréez-la si vous en avez encore besoin.",
  },
  es: {
    "routine.result.rows": { one: "{count} fila nueva en {place}", other: "{count} filas nuevas en {place}" },
    "routine.result.page": "página nueva {place}",
    "routine.result.appended": "texto añadido a {place}",
    "routine.look.title": "«{name}» necesita tu atención",
    "routine.look.budget":
      "Sus últimas ejecuciones se omitieron porque el presupuesto de IA está agotado: haz que se ejecute menos a menudo o pide a un administrador que suba el límite.",
    "routine.look.ai_off":
      "Sus últimas ejecuciones se omitieron porque los pasos de IA están desactivados: pide a un administrador que los vuelva a activar o desactiva esta rutina.",
    "routine.look.weather_unavailable":
      "Sus últimas ejecuciones se omitieron porque no había previsión del tiempo: pregunta a un administrador si el tiempo sigue activado.",
    "routine.look.provider_unavailable":
      "Sus últimas ejecuciones se omitieron porque el servicio de IA no estaba disponible: pide a un administrador que revise su configuración.",
    "routine.look.owner": "La persona en cuyo nombre se ejecuta ya no puede ejecutarla: guárdala tú para hacerte cargo de ella o elimínala.",
    "routine.look.ownerOnly":
      "La persona en cuyo nombre se ejecuta ya no puede ejecutarla y nadie más puede cambiarla: elimínala y vuelve a crearla si todavía la necesitas.",
  },
  it: {
    "routine.result.rows": { one: "{count} nuova riga in {place}", other: "{count} nuove righe in {place}" },
    "routine.result.page": "nuova pagina {place}",
    "routine.result.appended": "testo aggiunto a {place}",
    "routine.look.title": "«{name}» richiede la tua attenzione",
    "routine.look.budget":
      "Le ultime esecuzioni sono state saltate perché il budget dell'IA è esaurito: falla eseguire meno spesso o chiedi a un amministratore di alzare il limite.",
    "routine.look.ai_off":
      "Le ultime esecuzioni sono state saltate perché i passaggi IA sono disattivati: chiedi a un amministratore di riattivarli o disattiva questa routine.",
    "routine.look.weather_unavailable":
      "Le ultime esecuzioni sono state saltate perché mancavano le previsioni del tempo: chiedi a un amministratore se il meteo è ancora attivo.",
    "routine.look.provider_unavailable":
      "Le ultime esecuzioni sono state saltate perché il servizio di IA non era disponibile: chiedi a un amministratore di controllarne le impostazioni.",
    "routine.look.owner": "La persona per conto della quale viene eseguita non può più eseguirla: salvala tu per prenderla in carico o eliminala.",
    "routine.look.ownerOnly":
      "La persona per conto della quale viene eseguita non può più eseguirla e nessun altro può modificarla: eliminala e ricreala se ti serve ancora.",
  },
} satisfies Part<typeof en>;

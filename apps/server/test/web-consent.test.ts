import { describe, expect, it } from "vitest";
import { consentWords, namesTheWeb, plainConsent } from "@whispmind/shared";

// A person's own words about looking something up on the web: their yes or no to the assistant's question, and a question
// that asks for the web itself. Read without a model, in the five languages of the app at once.

/** The lines that a reading takes for something else than expected: a failure names them all. */
const misread = <T>(read: (line: string) => T, expected: T, lines: string[]) => lines.filter((line) => read(line) !== expected).map((line) => [line, read(line)]);

/** Messages that are a yes and nothing more. */
const YES: Record<string, string[]> = {
  German: ["Ja", "ja!", "JA.", "Jo", "Jep", "Klar", "na klar", "aber sicher", "Gern", "Gerne", "In Ordnung", "Einverstanden", "Gut", "Passt", "Bitte ja", "Oh ja", "Ja, mach das bitte", "mach", "mach nur", "tu das", "Schlag nach", "such", "nur zu", "ja ja, mach das"],
  English: ["yes", "Yes, please", "yeah", "yep", "Sure", "ok", "Okay", "Hm, okay", "fine", "alright", "of course", "go ahead", "do it", "please do it", "Please do", "look it up", "Yes, thank you", "OK 👍"],
  French: ["Oui", "oui, merci", "mais oui", "D'accord", "d’accord", "bien", "bien sûr", "s'il vous plaît, oui", "vas-y", "Allez-y", "fais-le"],
  Spanish: ["Sí", "si", "si, por favor", "Vale", "claro", "de acuerdo", "hazlo", "Adelante, gracias", "búscalo"],
  Italian: ["Sì", "va bene", "certo", "D'accordo", "per favore sì", "fallo", "vai pure", "Sì grazie"],
  "the button for good": ["Immer", "Always", "Toujours", "Siempre", "Sempre"],
};

/** Sentences that begin with a yes and say more. */
const YES_AND_MORE = [
  "ja das würde ich eben gerne haben wollen dass du das nachschlägst bitte",
  "Ja, schlag das bitte für mich nach",
  "Klar, das wäre toll",
  "gerne, sieh dort nach",
  "yes, that would be great, please look it up",
  "Sure, find the opening hours",
  "Oui, je voudrais que tu cherches",
  "Sí, quiero que lo busques",
  "Si, quiero que lo busques",
  "Sì, cercalo per me",
  "Ja, und trag es dann in die Einkaufsliste ein",
  "yes and then add it to my shopping list",
];

/** Messages that are a no and nothing more. */
const NO: Record<string, string[]> = {
  German: ["Nein", "nein danke", "Nö", "nee, lass mal", "aber nein", "lieber nicht", "bitte nicht", "Besser nicht", "auf keinen Fall", "Nicht jetzt", "Lass es", "Vergiss es", "kein Internet"],
  English: ["No", "no thanks", "nope", "oh no", "don't", "Do not do that", "not now", "never", "Never mind.", "Stop"],
  French: ["Non", "non merci", "plutôt pas", "pas maintenant", "jamais", "laisse tomber"],
  Spanish: ["no, gracias", "mejor no", "ahora no", "nunca", "Déjalo"],
  Italian: ["No, grazie", "meglio di no", "mai", "Lascia stare"],
};

/** Neither: a yes taken back, limited or put off, a question, a no that goes on, and what only sounds like one of them. */
const NEITHER: Record<string, string[]> = {
  "a yes that is called off": ["ok stop", "Okay, stopp", "ok, forget it", "Ok, vergiss es", "okay vergiss es", "okay, lass es", "okay, cancel", "ok, abbrechen", "fine, skip it", "bien, laisse tomber", "vale, déjalo", "Bueno, olvídalo", "va bene, lascia stare", "Va bene, lascia perdere", "ja, vergiss es", "yes, forget it", "oui, laisse tomber", "sí, olvídalo", "sì, lascia stare", "sure, never mind", "Okay, undo that", "Ja, mach das rückgängig", "No worries, forget it"],
  "a yes that is limited or taken back": ["ok, aber nicht im Internet", "ja, aber nicht im Internet", "ja, aber nur in meinen Seiten", "ja, aber nur dieses eine Mal", "yes, but only this once", "yes but ask me first", "ok but ask before each search", "yes search my notes instead", "ok, aber ohne Google", "oui, mais pas maintenant", "oui, sauf sur Google", "sí, pero no ahora", "sí, solo en mis páginas", "sì, ma non adesso", "sì, solo nelle mie pagine", "ja nein", "doch lieber in meinen Seiten", "Sure, but first tell me what time it is"],
  "a yes that is put off": ["ja Moment", "ja warte mal", "Ja, später", "gern später", "Okay, later", "do it later", "Okay wait", "Si tu veux, mais plus tard"],
  "a question": ["Ja? Was meinst du?", "Ja?", "Okay?", "sicher?", "yes or no?", "Okay, aber warum?", "ok, what would you search for?", "Okay, what is on my list today?", "gut und wie spät ist es", "ja und wie spät ist es", "yes and what time is it", "oui et quelle heure est-il", "sí y qué hora es", "si, y que hora es", "sì e che ore sono", "Gut, und was steht morgen an?", "Sure? Is that safe?", "Sicher, dass das stimmt?", "Passt das Schwimmbad in meinen Plan?", "Si llueve mañana, ¿qué hago?", "Ok, andere Frage: wann ist mein Zahnarzttermin?"],
  "an if": ["Si puedes, mira en mis páginas", "si tu veux", "si vuoi"],
  "a sentence that begins with a word that can agree": ["genau das wollte ich vermeiden", "gut zu wissen", "mach es aus", "passt schon, danke", "Alright, thanks anyway", "ok, delete the row Milk afterwards", "Fine, I'll look myself", "Fine, I'll do it myself", "Gut, dann zeig mir meine Aufgaben", "OK Google", "Immer wenn ich frage", "always ask me first", "mach eine Liste", "na ja"],
  "a no that goes on": ["Nein, ich meinte das Freibad", "No, search for the outdoor pool instead", "nicht das Hallenbad, das Freibad", "Nicht vergessen: Milch auf die Einkaufsliste", "No, just add milk to the shopping list", "Not sure, what would you search for?", "Never mind, what is on my list today?", "Halt, ich meinte nächste Woche", "No, undo that", "nein, mach das rückgängig", "Non, annule ça", "No, deshaz eso", "No, annulla tutto", "Nein, schau in meiner Seite Urlaub nach", "Non, regarde plutôt dans mes pages", "Stop the timer on my page", "Mai 2027 bitte"],
  "what agrees with the words of a no": ["no problem", "no problem, I'll do it myself", "No. Problem solved.", "Kein Problem, ich mach das selbst", "Kein Problem, lass es", "Kein Problem mehr, hat sich erledigt", "No hay problema", "Non c'è problema", "pas de problème", "Lass uns nachsehen", "lass mal schauen", "lass hören", "nichts dagegen", "kein Thema", "don't worry, go ahead", "not bad, do it", "No doubt", "why not in my pages"],
  "words of another script": ["不 ok", "不OK", "не ok", "OKではない", "Όχι ok", "לא ok", "لا ok", "ja не", "no 不"],
  "a sign that turns down": ["👎 ok", "ok ❌", "ja 🚫"],
  "nothing of the kind": ["Das ist ja interessant", "I said yes yesterday", "what does okay mean", "Was ist mit morgen?", "bitte", "please", "danke", "hm", "", "   ", "?", "Jacke kaufen", "yesterday", "oktober", "sicherheit", "sinon", "jaø"],
};

describe("a yes or a no to looking something up on the web", () => {
  it.each(Object.entries(YES))("takes a yes that is all of the message: %s", (_language, lines) => {
    expect(misread(consentWords, "yes", lines)).toEqual([]);
    expect(misread(plainConsent, true, lines)).toEqual([]);
  });

  it("takes a sentence that begins with a plain yes, and tells that it says more", () => {
    expect(misread(consentWords, "yes", YES_AND_MORE)).toEqual([]);
    expect(misread(plainConsent, false, YES_AND_MORE)).toEqual([]);
  });

  it.each(Object.entries(NO))("takes a no that is all of the message: %s", (_language, lines) => {
    expect(misread(consentWords, "no", lines)).toEqual([]);
    expect(misread(plainConsent, true, lines)).toEqual([]);
  });

  it.each(Object.entries(NEITHER))("takes for neither: %s", (_kind, lines) => {
    expect(misread(consentWords, null, lines)).toEqual([]);
    expect(misread(plainConsent, false, lines)).toEqual([]);
  });

  it("reads no yes into a long sentence", () => {
    const sentence = "ja, und wenn du schon dabei bist, sieh bitte auch gleich nach dem Schwimmbad und den Karten";
    expect(consentWords(sentence)).toBe("yes");
    expect(consentWords(`${sentence} und dem Parkplatz`)).toBeNull();
    // Said over and over, it is still nothing but a yes.
    expect(consentWords("ja ".repeat(60))).toBe("yes");
  });
});

describe("a question that names the web", () => {
  it("knows the web by its names, as whole words, in every language of the app", () => {
    for (const asked of [
      "Search the web for the opening hours of the swimming pool",
      "look that up on the internet please",
      "Is there anything online about it?",
      "google the opening hours",
      "Can you google that?",
      "Such im Internet nach den Öffnungszeiten",
      "Was steht dazu im Netz?",
      "Mach bitte eine Websuche",
      "kannst du das googeln",
      "Hast du das gegoogelt?",
      "eine Internetrecherche zum Schwimmbad",
      "cherche sur internet les horaires de la piscine",
      "regarde en ligne",
      "busca en internet el horario de la piscina",
      "míralo en línea",
      "cerca su internet gli orari della piscina",
      "guarda in rete",
      "What does www.example.org say?",
    ])
      expect(namesTheWeb(asked), asked).toBe(true);
  });

  it("finds none in a question that only looks like it", () => {
    for (const asked of ["When does the swimming pool open?", "Wann ist das Webinar?", "a cobweb in the corner", "Das Stromnetz der Stadt", "die Vernetzung", "Was kostet die Karte?", "Look that up please", "kannst du das nachschlagen"])
      expect(namesTheWeb(asked), asked).toBe(false);
    expect(namesTheWeb("")).toBe(false);
  });

  it("allows nothing when the sentence that names the web says not to", () => {
    for (const asked of ["Don't search the web for this", "Such bitte nicht im Internet", "ohne Internet, nur in meinen Seiten", "ne cherche pas sur internet", "no busques en internet", "non cercare su internet", "Answer without going online"])
      expect(namesTheWeb(asked), asked).toBe(false);
    // Another sentence may say no to something else.
    expect(namesTheWeb("I can't find it in my notes. Search the web.")).toBe(true);
    expect(namesTheWeb("Das steht nicht in meinen Seiten.\nSuch im Internet")).toBe(true);
    // An address keeps its dots, and is one sentence with what stands around it.
    expect(namesTheWeb("Don't read example.org/internet for me")).toBe(false);
  });
});

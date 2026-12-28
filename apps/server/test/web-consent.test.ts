import { describe, expect, it } from "vitest";
import { consentWords, namesTheWeb } from "@whispmind/shared";

// A person's own words about looking something up on the web: their yes or no to the assistant's question, and a question
// that names the web itself. Read without a model, in the five languages of the app at once.

describe("a yes or a no to looking something up on the web", () => {
  it("takes a yes that begins a short message, in every language of the app", () => {
    for (const said of ["Ja", "ja!", "JA.", "Jo", "Klar", "Gerne", "na klar", "aber sicher", "In Ordnung", "Okay", "ok", "yes", "Yes, please", "yeah", "Sure", "of course", "go ahead", "Oui", "oui, merci", "D'accord", "d’accord", "bien sûr", "Sí", "si, por favor", "Vale", "claro", "Sì", "va bene", "certo", "D'accordo"])
      expect(consentWords(said), said).toBe("yes");
    // What people really say, typed or heard by a microphone: a whole sentence that begins with the yes.
    expect(consentWords("ja das würde ich eben gerne haben wollen dass du das nachschlägst bitte")).toBe("yes");
    expect(consentWords("yes, that is what I would like, please look it up")).toBe("yes");
    expect(consentWords("Ja, mach das bitte")).toBe("yes");
    // Politeness and a sound before it change nothing.
    for (const said of ["Bitte ja", "please do it", "Oh ja", "Hm, okay", "s'il vous plaît, oui", "per favore sì"]) expect(consentWords(said), said).toBe("yes");
  });

  it("takes no yes that is taken back in the same breath, and none from the middle of a sentence", () => {
    for (const said of ["ja, aber nicht im Internet", "yes, but not on the web", "ok, aber ohne Google", "oui, mais pas maintenant", "sí, pero no ahora", "sì, ma non adesso", "yes or no?", "ja nein", "sure, never mind"])
      expect(consentWords(said), said).toBeNull();
    for (const said of ["Das ist ja interessant", "I said yes yesterday", "what does okay mean", "Was ist mit morgen?", "bitte", "please", "", "   ", "?"]) expect(consentWords(said), said).toBeNull();
    // A word that only begins like a yes is none.
    for (const said of ["Jacke kaufen", "yesterday", "oktober", "sicherheit", "sinon"]) expect(consentWords(said), said).toBeNull();
  });

  it("takes a no that begins the message, also one that only turns it down", () => {
    for (const said of ["Nein", "nein danke", "Nö", "nee, lass mal", "No", "no thanks", "nope", "Non", "non merci", "no, gracias", "No, grazie", "Nicht jetzt", "bitte nicht", "lieber nicht", "auf keinen Fall", "kein Internet", "don't", "Do not do that", "not now", "never", "pas maintenant", "jamais", "nunca", "mai", "Stop", "aber nein", "oh no"])
      expect(consentWords(said), said).toBe("no");
  });

  it("knows the ways to agree that sound like a no", () => {
    for (const said of ["Why not", "sure, why not", "Warum nicht", "ja, warum nicht", "pourquoi pas", "¿por qué no?", "perché no", "No problem", "Kein Problem, mach das", "pas de problème"]) expect(consentWords(said), said).toBe("yes");
    // Further on in a sentence, "why not" asks something.
    expect(consentWords("ja, aber warum nicht in meinen Seiten")).toBeNull();
    expect(consentWords("why not in my pages")).toBeNull();
  });

  it("takes some words as a yes only when nothing else is said", () => {
    for (const said of ["Immer", "always", "toujours", "siempre", "sempre", "mach"]) expect(consentWords(said), said).toBe("yes");
    for (const said of ["Immer wenn ich frage", "always ask me first", "mach eine Liste"]) expect(consentWords(said), said).toBeNull();
  });

  it("reads nothing into a long message", () => {
    const long = "ja, und wenn du schon dabei bist, sieh bitte auch gleich nach, wann das Schwimmbad am Sonntag öffnet";
    expect(long.length).toBeGreaterThan(80);
    expect(consentWords(long)).toBeNull();
    expect(consentWords(`  ${"ja ".repeat(26)} `)).toBe("yes");
    expect(consentWords("no ".repeat(28))).toBeNull();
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

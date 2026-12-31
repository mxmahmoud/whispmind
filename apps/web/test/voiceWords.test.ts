import { describe, expect, it } from "vitest";
import { actsOnAnswer, cancelWords, consentWords, LOCALES, tIn } from "@whispmind/shared";

/** What is said to the voice chat itself while the assistant works or reads aloud: whole messages of a closed list. */

describe("words that end what the assistant does", () => {
  it("are the name of the button in every language, and the word that the voice itself names", () => {
    for (const language of LOCALES) {
      expect(cancelWords(tIn(language, "common.cancel")), language).toBe("cancel");
      const named = /[«“„]\s?([^»”“]+?)\s?[»”“]/.exec(tIn(language, "ai.voice.stillAtIt"))![1]!;
      expect([language, named, cancelWords(named)]).toEqual([language, named, "cancel"]);
    }
  });

  it("tell the end of the work from silence, and from \"stop\", which may be either", () => {
    const said: Record<"cancel" | "stop" | "quiet", string[]> = {
      cancel: [
        "Cancel", "cancel that, please", "Okay, cancel.", "No, cancel", "Never mind!", "Stop working on it", "stop what you're doing",
        "Abbrechen", "Brich das bitte ab", "Nein, abbrechen!", "Halt, brich das ab", "vergiss es", "Hör auf damit", "Mach das nicht", "Doch nicht",
        "Annuler", "Annule ça", "Laisse tomber", "Ne fais pas ça, s'il te plaît",
        "Cancela", "Cancélalo, por favor", "Olvídalo", "Déjalo",
        "Annulla", "Lascia perdere", "Interrompi",
        "İptal", "iptal et lütfen", "Vazgeç", "Boş ver",
        "إلغاء", "ألغِ ذلك", "انسَ الأمر", "لا، إلغاء",
      ],
      stop: ["Stop", "stop, stop, stop!", "Stopp", "Halt", "Hör auf", "Das reicht", "Arrête", "Ça suffit", "Para", "Basta", "Ya basta", "Fermati", "Dur", "Yeter", "توقف", "كفى"],
      quiet: ["Quiet", "Stop reading", "Sei still", "Ruhe bitte", "Hör auf vorzulesen", "Tais-toi", "Silencio", "Zitto", "Sus", "Okumayı durdur", "اسكت", "توقف عن القراءة"],
    };
    for (const [what, all] of Object.entries(said)) for (const words of all) expect([words, cancelWords(words)]).toEqual([words, what]);
  });

  it("are whole messages only: anything beside them is a task or a question", () => {
    for (const words of [
      "Cancel the dentist on Monday", "Cancel my subscription", "Can you cancel?", "Don't cancel", "Stop the timer", "Never mind the milk, add eggs", "Leave it as it is and add eggs",
      "Sag den Termin am Montag ab", "Brich den Termin ab", "Abbrechen?", "Nicht abbrechen", "Hör auf Anna", "Lass das Datum so", "Vergiss die Milch nicht",
      "Annule le rendez-vous de lundi", "N'annule pas", "Arrête la musique",
      "Cancela la cita del lunes", "No cancelar", "Para mañana", "No lo canceles",
      "Annulla l'appuntamento", "Non annullare",
      "Pazartesi randevusunu iptal et", "iptal etme", "Durum ne?",
      "ألغ موعد الاثنين", "لا تلغ", "هل تتوقف؟",
      "", "   ", "?", "cancel ".repeat(30),
    ])
      expect([words, cancelWords(words)]).toEqual([words, null]);
  });
});

describe("words that act on the newest answer", () => {
  it("are those the voice asks for, undo and redo, and what would be a press on a card", () => {
    for (const language of LOCALES)
      for (const key of ["ai.voice.undo", "ai.voice.there"] as const) {
        const named = /[«“„]\s?([^»”“]+?)\s?[»”“]/.exec(tIn(language, key))![1]!;
        expect([language, named, actsOnAnswer(named)]).toEqual([language, named, true]);
      }
    for (const language of LOCALES) expect([language, actsOnAnswer(tIn(language, "ai.changes.apply"))]).toEqual([language, true]);
    for (const words of ["Undo that, please", "Redo", "Mach das rückgängig", "Trotzdem hinzufügen", "Übernimm alle", "Apply them all", "Applique-les", "Uygula", "طبّق الكل"]) expect([words, actsOnAnswer(words)]).toEqual([words, true]);
  });

  it("are whole messages only, and no yes and no no", () => {
    for (const words of ["Apply for the job by Friday", "Undo the plan for Monday and write a new one", "Add it to the list", "Füge Milch hinzu", "Yes", "Nein", "Apply?", "Übernimm Milch in die Liste"]) expect([words, actsOnAnswer(words)]).toEqual([words, false]);
    expect(consentWords("Apply")).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { actsOnAnswer, agreeWords, applyWords, cancelWords, CATALOGUES, consentWords, echoes, heardOver, LOCALES, tIn, type Locale, type MessageKey } from "@whispmind/shared";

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

describe("words heard while the voice reads", () => {
  const reading = "Morgen um zehn kommt der Maler. Sag „abbrechen“, um mich zu stoppen.";
  it("are for the assistant, but for those of somebody who only listens", () => {
    for (const heard of ["Und wer gießt den Garten?", "Nein, erst am Freitag.", "Stopp!", "Abbrechen, bitte alles", "Übernehmen", "Rückgängig", "Ja, und schreib das auf."]) expect(heardOver(heard, "Die Handtücher sind da.")).toBe(heard);
    for (const heard of ["", "...", "Mhm.", "Ja.", "Okay", "Genau!", "Ach so.", "I see.", "Right.", "D'accord.", "Ah bon", "Vale.", "Ya veo.", "Capito.", "Va bene", "Tamam.", "Hı hı", "فهمت", "نعم"]) expect([heard, heardOver(heard, "Die Handtücher sind da.")]).toEqual([heard, ""]);
    // Asked, they want to know something.
    for (const heard of ["Ja?", "Okay?", "حقا؟"]) expect(heardOver(heard, "Die Handtücher sind da.")).toBe(heard);
  });

  it("are none where they are a part of what is being read, and only what follows that where it is a word for the app", () => {
    for (const heard of ["kommt der Maler", "zehn", "Maler. Sag abbrechen"]) expect([heard, heardOver(heard, reading)]).toEqual([heard, ""]);
    expect(heardOver("kommt der Maler. Stopp!", reading)).toBe("Stopp!");
    expect(heardOver("der Maler. Rückgängig!", reading)).toBe("Rückgängig!");
    // What else they say with words of it stays whole.
    for (const heard of ["Der Maler, nein, der Gärtner", "kommt der Maler auch am Freitag", "zehn Uhr passt mir nicht"]) expect(heardOver(heard, reading)).toBe(heard);
    expect(heardOver("kommt der Maler?", reading)).toBe("kommt der Maler?");
  });

  it("are the voice's own also where the microphone heard it cut off in the middle of a word, or some of it wrongly", () => {
    const tasks = "Two tasks are left. The first is due today. The second can wait.";
    for (const heard of ["Asks are left. The fir", "Tasks our left.", "Is due tuday. The secand.", "tasks are leftt, the first"]) expect([heard, heardOver(heard, tasks)]).toEqual([heard, ""]);
    for (const heard of ["orgen um zehn kommt", "kommt der Mahler. Sag ab", "zehn kommt der Mala"]) expect([heard, heardOver(heard, reading)]).toEqual([heard, ""]);
    // With a word in it that wasn't read, it is theirs.
    for (const heard of ["Delete the first.", "Move the first to Friday.", "The first is not due today.", "The first is done.", "Not the second.", "No, the second can't wait."]) expect([heard, heardOver(heard, tasks)]).toEqual([heard, heard]);
    for (const heard of ["Morgen um elf.", "Nein, morgen um zehn nicht.", "Kommt der Maler nicht", "Nein."]) expect([heard, heardOver(heard, reading)]).toEqual([heard, heard]);
    // And what stops it needs no second try, however much it is like a word that was read.
    for (const heard of ["Stopp!", "Halt", "Cancel."]) expect([heard, heardOver(heard, "Die Stoppuhr läuft. Halte sie an. Cancelled.")]).toEqual([heard, heard]);
  });

  it("are no question of theirs where it is the one that is being read, and nothing that acts where it is a piece of a word", () => {
    for (const language of LOCALES) {
      const question = tIn(language, "ai.voice.shallI");
      expect([question, heardOver(question, question)]).toEqual([question, ""]);
    }
    expect(heardOver("Do it like that?", "I can add that. Shall I do it like that?")).toBe("");
    expect(heardOver("Which list?", "I can add that. Shall I do it like that?")).toBe("Which list?");
    for (const heard of ["Apply.", "Apply these."]) expect([heard, heardOver(heard, "I am applying these changes.")]).toEqual([heard, ""]);
    expect(actsOnAnswer(heardOver("I am. Apply these.", "I am applying these changes."))).toBe(false);
    expect(heardOver("Apply.", "The towels are here.")).toBe("Apply.");
    expect(heardOver("do it like that. No!", "Shall I do it like that?")).toBe("No!");
  });

  it("are none where a model makes them of a noise: thanks, or what stands under the last picture of a film", () => {
    for (const heard of ["Thank you.", "Thanks for watching!", "Vielen Dank.", "Untertitel der Amara.org-Community", "Untertitelung des ZDF, 2020", "Merci.", "Sous-titres réalisés par la communauté d'Amara.org", "¡Gracias!", "Sottotitoli creati dalla comunità Amara.org", "Altyazı M.K.", "شكرا"])
      expect([heard, heardOver(heard, "Die Handtücher sind da."), heardOver(heard, "Die Handtücher sind da.", "other")]).toEqual([heard, "", ""]);
    // With anything beside them they are theirs.
    for (const heard of ["Danke, das reicht.", "Thank you, and who waters the garden", "Untertitel zum Film hinzufügen"]) expect(heardOver(heard, "Die Handtücher sind da.")).toBe(heard);
  });

  it("count in the language that was heard, where that is found out", () => {
    expect([heardOver("Süre.", "", "tr"), heardOver("Sure.", "", "en"), heardOver("Genau.", "", "de")]).toEqual(["Süre.", "", ""]);
    // A "mhm" is in no language, and a model that has to name one names any.
    for (const language of ["other", "en", "tr"] as const) expect([heardOver("Mhm.", "", language), heardOver("Aha", "", language)]).toEqual(["", ""]);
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

describe("words that apply what the assistant suggested", () => {
  const APPLIES = {
    en: ["Apply", "Apply it.", "Apply them all, please", "Yes, apply it", "Okay, apply everything", "You can apply that now", "Accept the changes", "I confirm", "Can you apply it?", "Apply changes", "Accept all changes", "Apply both", "Just apply it, thanks", "Go ahead and apply them"],
    de: ["Übernehmen", "Ja, übernehmen", "Alles übernehmen!", "Bitte alles übernehmen", "Übernimm alle", "Übernimm es so", "Du kannst das so übernehmen", "Das kannst du gerne übernehmen", "Kannst du das übernehmen?", "Gut, übernimm die Änderungen", "Bestätigen", "Änderungen anwenden", "Alle bestätigen", "Dann übernimm das mal", "Übernehmen, danke", "Kannst du das alles übernehmen?"],
    fr: ["Appliquer", "Applique-les", "Oui, applique tout", "Vous pouvez tout appliquer", "Peux-tu l'appliquer ?", "D'accord, appliquez les modifications", "Je valide", "Appliquer les modifications", "Accepter la modification", "Vas-y, applique"],
    es: ["Aplicar", "Sí, aplícalo", "Aplícalos todos", "Aplica los cambios, por favor", "Puedes aplicarlo", "¿Puedes aplicarlo?", "Confirmo", "Aplicar los cambios", "Aplíquelo", "si, aplícalo", "si aplicalo"],
    it: ["Applica", "Sì, applicale", "Applica tutto", "Va bene, applica le modifiche", "Puoi applicarle", "Puoi applicarlo?", "Confermo", "Applicare le modifiche", "Conferma la modifica", "Applica pure"],
    tr: ["Uygula", "Evet, uygula", "Hepsini uygula", "Tamam, değişiklikleri uygula", "Bunu uygulayabilirsin", "Uygular mısın?", "Onaylıyorum", "Değişiklikleri kabul et", "İkisini de uygula", "Bunu uygulayabilir misin?"],
    ar: ["تطبيق", "نعم، طبّقها", "طبّق الكل", "حسنًا، طبق التغييرات من فضلك", "يمكنك اعتماد ذلك", "يمكنك تطبيقها", "هل يمكنك تطبيقها؟", "أؤكد ذلك", "تطبيق التغييرات", "اقبل جميع التغييرات", "طبّقيها"],
  };
  const TASKS = {
    en: ["Apply for the job by Friday", "Apply?", "Don't apply it", "No, apply it to the other list", "Apply the paint on Monday", "Accept the invitation from Anna", "Confirm the booking", "Yes", "Do it", "Apply nothing", "Apply them later"],
    de: ["Übernimm den Termin in den Kalender", "Übernimm Milch in die Liste", "Nicht übernehmen", "Übernehmen?", "Nein, übernehmen", "Übernimm es, aber ohne den Salat", "Bestätige den Termin am Montag", "Wer kann das übernehmen?", "Ja", "Mach das", "Übernimm nicht alle", "Nichts übernehmen", "Alle Termine bestätigen"],
    fr: ["Applique la peinture lundi", "N'applique pas", "Ne les applique pas", "Appliquer ?", "Valide le rendez-vous de lundi", "Oui", "Si tu peux l'appliquer", "Si vous pouvez l'appliquer"],
    es: ["Aplica la pintura el lunes", "No lo apliques", "No aplicar", "¿Aplicar?", "Acepta la invitación", "Sí", "Si puedes aplicarlo", "Vale, si puedes aplicarlo", "si aplica", "Si lo confirmo"],
    it: ["Applica la vernice lunedì", "Non applicare", "Applica?", "Conferma l'appuntamento", "Sì", "Si puoi applicarlo", "Si applica", "Si accetta"],
    tr: ["Uygulama", "Uygulama listesine ekle", "Bunu uygulama", "Uygula?", "Boyayı pazartesi uygula", "Evet"],
    ar: ["طبق الطلاء يوم الاثنين", "لا تطبق", "تطبيق؟", "أكد الموعد", "نعم"],
  };

  it("are whole messages, in every language: what holds more is a task or a question", () => {
    for (const language of LOCALES) {
      for (const words of APPLIES[language]) expect([words, applyWords(words), actsOnAnswer(words), agreeWords(words)]).toEqual([words, true, true, true]);
      for (const words of TASKS[language]) expect([words, applyWords(words)]).toEqual([words, false]);
      // The name of the button, and of the one for all of them.
      expect([language, applyWords(tIn(language, "ai.changes.apply"))]).toEqual([language, true]);
    }
    for (const words of ["", " ", "?", "apply ".repeat(30)]) expect([words, applyWords(words)]).toEqual([words, false]);
  });

  it("may be a plain yes where the app has just asked, and nothing that says more or means something else", () => {
    const yes = ["Yes", "Yes, please", "Sure, go ahead", "Okay", "Do that", "Ja", "Ja, bitte", "Ja, mach das so", "Klar", "Gerne", "Passt so", "Oui", "D'accord", "Vas-y", "Oui, faites-le", "Sí", "Vale, hazlo", "Claro que sí", "Sì", "Va bene", "Certo, fallo", "Evet", "Tamam, yap", "Olur", "نعم", "أجل", "حسنًا، افعل ذلك", "تمام"];
    // What people say to that very question, and a yes with a thanks.
    yes.push("Yes, do it like that", "Yes, thanks", "Yes, that's fine", "Both of them", "Sounds great", "Ja, so machen", "Ja, das passt so", "Ja, danke", "Ja, ist gut so", "Ja, kannst du machen", "Das kannst du so machen", "Klingt gut", "Ja, beide", "Ja, trag das ein");
    yes.push("Oui, comme ça", "Oui, merci", "Oui, tu peux le faire", "Oui, les deux", "Sí, así", "Sí, gracias", "Puedes hacerlo", "Acepto", "Sì, fai così", "Sì, grazie", "Puoi farlo", "Tutte", "Evet, böyle yap", "Evet, teşekkürler", "Böyle olsun", "Kabul", "نعم، هكذا", "نعم، شكرًا", "أوافق", "نعم، نفّذها");
    for (const words of yes) expect([words, agreeWords(words), applyWords(words)]).toEqual([words, true, false]);
    const other = ["Yes?", "No", "Nein, mach das", "Nein", "Yes, but on Friday", "Ja, aber erst morgen", "Search the web", "Such danach", "Google it", "Not now", "Oui, mais demain", "Sí, pero mañana", "Hayır", "أجّل", "لا", "Milk", "Undo", "Cancel"];
    // Enough, no need, "if you can", and the end of the question itself.
    other.push("Gut jetzt", "¡Ya vale!", "Vale ya", "Gut, danke", "Passt, danke", "Fine, thanks", "That's fine", "C'est bon", "Va bene così", "Schon gut", "Si puedes", "Si puoi farlo", "Do it like that", "So machen", "Así", "Mach das nicht", "Böyle yapma", "Ja, such im Internet", "Yes, look it up");
    for (const words of other) expect([words, agreeWords(words)]).toEqual([words, false]);
  });

  it("stand in no sentence that the voice says, and its question ends in none that would answer it", () => {
    const WHY: MessageKey[] = ["ai.waits.shared", "ai.waits.others", "ai.waits.trash", "ai.waits.template", "ai.waits.there", "ai.quick.there"];
    const small = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}'’]+/gu, " ").trim().split(" ");
    for (const language of LOCALES) {
      const said = Object.entries(CATALOGUES[language]).filter(([key]) => (key.startsWith("ai.voice.") && !key.startsWith("ai.voice.error.")) || WHY.includes(key as MessageKey));
      expect(said.length).toBeGreaterThan(60);
      for (const [key, text] of said)
        for (const form of typeof text === "string" ? [text] : Object.values(text as Record<string, string>)) {
          const words = small(form);
          const held = words.flatMap((_, from) => words.slice(from, from + 6).map((_, i) => words.slice(from, from + i + 1).join(" "))).filter((some) => applyWords(some));
          expect([language, key, held]).toEqual([language, key, []]);
        }
      const question = small(tIn(language, "ai.voice.shallI"));
      for (const i of question.keys()) expect([question.slice(i).join(" "), agreeWords(question.slice(i).join(" "))]).toEqual([question.slice(i).join(" "), false]);
    }
  });

  it("are an echo only where they are the very end of what was said", () => {
    expect(echoes("Übernehmen", "Soll ich das übernehmen?")).toBe(true);
    expect(echoes("das übernehmen.", "Soll ich das übernehmen?")).toBe(true);
    expect(echoes("Übernehmen", "Soll ich das übernehmen oder lassen?")).toBe(false);
    expect(echoes("nehmen", "Soll ich das übernehmen?")).toBe(false);
    expect(echoes("Ja, übernehmen", "Soll ich das übernehmen?")).toBe(false);
    for (const [heard, said] of [["", "Apply"], ["Apply", ""], ["?", "?"]] as const) expect(echoes(heard, said)).toBe(false);
  });

  describe("heard in a language that was found out", () => {
    it("count in that language as before", () => {
      for (const language of LOCALES)
        for (const words of APPLIES[language]) {
          expect([words, applyWords(words, language), agreeWords(words, language), actsOnAnswer(words, language)]).toEqual([words, true, true, true]);
          expect([words, applyWords(words, "other"), agreeWords(words, "other"), actsOnAnswer(words, "other")]).toEqual([words, false, false, false]);
        }
      const plain = { en: ["Yes", "Sure, go ahead", "Okay", "No", "Cancel", "Undo"], de: ["Ja, mach das", "Passt", "Okay", "Nein", "Abbrechen", "Mach das rückgängig"], fr: ["Oui, vas-y", "D'accord", "Ok", "Non", "Annule", "Annule ça"], es: ["Sí, hazlo", "Vale", "Ok", "No", "Cancela", "Deshacer"], it: ["Sì, fallo", "Va bene", "Ok", "No", "Interrompi", "Annulla"], tr: ["Evet, yap", "Tamam", "Ok", "Hayır", "Vazgeç", "Geri al"], ar: ["نعم", "طيب", "Ok", "لا", "إلغاء", "تراجع"] };
      for (const language of LOCALES) {
        const [yes, fine, okay, no, cancel, undo] = plain[language] as [string, string, string, string, string, string];
        for (const words of [yes, fine, okay]) expect([language, words, agreeWords(words, language)]).toEqual([language, words, true]);
        expect([language, consentWords(yes, language), consentWords(no, language), cancelWords(cancel, language), actsOnAnswer(undo, language)]).toEqual([language, "yes", "no", "cancel", true]);
      }
      expect(cancelWords("Stop", "tr")).toBe("stop");
    });

    it("are none where another language only writes them alike", () => {
      // "A while", "the end", "money", "hard", "tall" and "what": a yes, a stop or a no elsewhere.
      const alike = [["Süre", "tr", "Sure"], ["Fine", "it", "Fine"], ["Para", "tr", "Para"], ["Dur", "fr", "Dur"], ["Alto", "it", "Alto"], ["Ne", "tr", "Ne"]] as const;
      const says = (words: string, language?: Locale | "other") => [agreeWords(words, language), consentWords(words, language), cancelWords(words, language)];
      const nothing = [false, null, null];
      for (const [words, language, theirs] of alike) {
        // It counts as long as nobody knows in which language it was said.
        expect([theirs, says(theirs)]).not.toEqual([theirs, nothing]);
        expect([words, language, says(words, language)]).toEqual([words, language, nothing]);
      }
      // Dutch, Portuguese: the app knows no yes of them.
      for (const words of ["Ja", "Ja, doe maar", "Sim", "Ok", "Stop", "Nee"]) expect([words, says(words, "other"), actsOnAnswer(words, "other")]).toEqual([words, nothing, false]);
      // Where nobody could tell, it is taken for the language of before, which doesn't write that letter: Turkish, Portuguese, Hungarian.
      for (const [words, before] of [["Süre.", "en"], ["Já.", "de"], ["Jó.", "de"], ["Dür", "fr"], ["Pára", "it"]] as const) expect([words, says(words, before)]).toEqual([words, nothing]);
      expect([says("Sí", "es"), says("Sì", "it"), says("Tabii, olur", "tr"), says("ÜBERNEHMEN", "de"), says("Ok", "ar")].map(([yes]) => yes)).toEqual([true, true, true, true, true]);
      // Words of two languages are a yes in neither.
      expect(agreeWords("Ja, do it", "de")).toBe(false);
    });
  });
});

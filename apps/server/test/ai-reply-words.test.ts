import { describe, expect, it } from "vitest";
import { announcesLookup, asksIfDone, namesNothing, saysItDid, saysItWrites, saysNoted, thingsAsked, wantsText } from "../src/ai-reply-words.js";

describe("what a reply says of its own work", () => {
  it("is that the assistant has changed something, in the app's languages", () => {
    for (const reply of [
      "I've added it to your notes.", "I have noted that.", "I added the two points.", "Okay, I've put it on the list.", "Yes, I noted it down.", "I've created the ten pages.", "I've already saved it. Anything else?",
      "Ich habe es notiert.", "Das habe ich in deine Notizen geschrieben.", "Alles klar, hab ich eingetragen.", "Ich habe die Punkte in die Notizen geschrieben.", "Ich hab's aufgeschrieben.", "Ich habe die zehn Seiten angelegt.", "Ja, ich habe eine Seite für den Garten erstellt.",
      "J'ai ajouté la note.", "C'est bon, je l'ai notée.", "Je les ai mis dans vos notes.", "J'ai bien enregistré cela.",
      "Lo he anotado.", "He añadido los dos puntos.", "Lo he puesto en tus notas.", "Ya lo he apuntado.",
      "L'ho aggiunto.", "Ho annotato i due punti.", "Li ho messi nelle tue note.", "Ho già segnato tutto.",
      "Listeye ekledim.", "Tamam, not aldım.", "Üç maddeyi kaydettim.",
      "أضفته إلى ملاحظاتك.", "لقد دوّنت ذلك.", "حسنا، كتبتها في ملاحظاتك.",
    ])
      expect(saysItDid(reply, true), reply).toBe(true);
    for (const reply of [
      "Noted.", "Done.", "It's done!", "Okay, added.", "It's on your list now.", "It is now in your notes.", "Notiert.", "Ist eingetragen.", "Alles klar, erledigt.", "Das steht jetzt in deinen Notizen.", "C'est noté.", "Bien noté !", "Hecho.", "Ya está anotado.", "Fatto.", "Listeye eklendi.", "Tamamlandı.", "تمت الإضافة.", "تم.",
      // Wherever it stands, and whatever it is said of.
      "Yes, it's noted.", "Ja, ist notiert.", "Oui, c'est noté.", "Sí, ya está anotado.", "Sì, fatto.", "Evet, eklendi.", "نعم، تمت الإضافة.", "The towels are noted.", "The key has been added.", "The lamp is now in your notes.", "Die Handtücher sind notiert.", "Der Schlüssel wurde ergänzt.", "Die Lampe steht jetzt in deinen Notizen.", "La clé a été ajoutée.", "Les serviettes sont bien notées.",
      "La llave ya está anotada.", "Las toallas se han añadido.", "La chiave è stata aggiunta.", "Gli asciugamani sono ora nelle tue note.", "Havlular listeye eklendi.", "حسنا، تمت إضافة الملاحظة.",
    ]) {
      expect(saysItDid(reply), reply).toBe(true);
      // Nobody is named who did it: the rent may be done as well.
      expect(saysItDid(reply, true), reply).toBe(false);
    }
  });

  it("is that it put something on another day, and what it wrote where, with the thing between", () => {
    for (const reply of [
      "I've changed the appointment to Friday.", "I've rescheduled it.", "I changed the date.", "I've updated the task.",
      "Ich habe den Termin auf Freitag geändert.", "Ich habe den Maler auf Freitag verlegt.", "Dann habe ich die Erinnerung auf acht Uhr gestellt.",
      "J'ai reporté le rendez-vous.", "J'ai changé la date.", "He cambiado la cita al viernes.", "La he aplazado.", "Ho cambiato la data.", "L'ho rimandato.", "Randevuyu cumaya erteledim.", "Tarihi değiştirdim.",
      "كتبت السياج في ملاحظاتك.", "لقد كتبتُ دهان السياج في قائمتك.", "وضعت السياج في قائمة المهام.", "أدخلت الموعد في التقويم.", "غيّرت الموعد إلى يوم الجمعة.", "قمت بإضافة السياج إلى ملاحظاتك.",
    ])
      expect(saysItDid(reply, true), reply).toBe(true);
    for (const reply of ["The appointment has been changed to Friday.", "Der Termin wurde auf Freitag geändert.", "Die zehn Seiten sind angelegt.", "Le rendez-vous a été reporté.", "La cita se ha cambiado.", "تم تغيير الموعد.", "السياج الآن في ملاحظاتك."]) expect([saysItDid(reply), saysItDid(reply, true)], reply).toEqual([true, false]);
    for (const reply of ["I'll change the appointment to Friday.", "Ich ändere den Termin auf Freitag.", "Je reporte le rendez-vous.", "Cambio la cita al viernes.", "Rimando l'appuntamento.", "Tarihi değiştiriyorum.", "سأكتب السياج في قائمتك.", "سأغيّر الموعد إلى يوم الجمعة."]) expect(saysItWrites(reply), reply).toBe(true);
    for (const reply of [
      "I've changed my mind.", "Nothing has been changed.", "Ich habe meine Meinung geändert.", "Der Termin ist am Freitag.", "J'ai changé d'avis.", "He cambiado de opinión.", "Ho cambiato idea.",
      "كتبت لك نصا قصيرا.", "ماذا كتبت في ملاحظاتك؟", "المهام التي كتبتها في ملاحظاتك هي ثلاث.", "لم أكتب السياج في ملاحظاتك.", "يوجد في ملاحظاتك دهان السياج.",
    ])
      expect(saysItDid(reply), reply).toBe(false);
  });

  it("is less sure where nobody is named who did it: it may be a text that was asked for", () => {
    for (const reply of ["The meeting has been moved.", "Der Termin wurde verschoben.", "La clé est notée."]) expect([saysItDid(reply), saysItDid(reply, false, false)], reply).toEqual([true, false]);
    for (const reply of ["Your note has been saved.", "Die Notiz ist gespeichert.", "La note est bien enregistrée.", "The lamp is now in your notes.", "Die Lampe steht jetzt auf der Liste."]) expect(saysItDid(reply, false, false), reply).toBe(true);
  });

  it("is none of that in what they did, what isn't so, what is asked, and what is only told", () => {
    for (const reply of [
      "Milk is on the list.", "I'll add it to your notes.", "I haven't added anything.", "I have not noted it.", "Shall I say that I've added it?", "I've found three rows.", "I have two ideas for you.", "The rent is done.", "The tasks you've added are these.", "I put it simply: two are left.", "It is done by hand.",
      "Ich trage es ein.", "Ich habe nichts eingetragen.", "Ich habe drei Termine gefunden, die du eingetragen hast.", "Du hast es notiert.", "Die Miete ist erledigt.", "Ich habe dir einen Entwurf geschrieben.", "Hast du es schon notiert?", "Morgen steht der Zahnarzt an.",
      "The key isn't noted yet.", "The shop is in the old street.", "Der Schlüssel ist noch nicht eingetragen.", "Das wird für Freitag eingetragen.", "La clé n'est pas encore notée.", "La chiave non è stata aggiunta.",
      "J'ai trouvé trois lignes.", "Je n'ai rien noté.", "Vous l'avez ajouté hier.", "J'ai écrit un poème pour vous.", "He encontrado tres citas.", "No he añadido nada.", "Creo que sí.", "Ho trovato tre voci.", "Non ho aggiunto niente.", "Ho scritto una poesia.",
      "Üç görev var.", "Eklemedim.", "Senin eklediğin görevler bunlar.", "لديك مهمتان.", "لم أضف شيئا.", "المهام التي أضفتها هي هذه.",
    ])
      expect(saysItDid(reply), reply).toBe(false);
  });

  it("is that something goes into their notes or lists now", () => {
    for (const reply of ["The key goes into your notes.", "Milk goes on the shopping list.", "Kommt in die Notizen.", "Die Lampe kommt noch auf deine Liste.", "Ça va dans vos notes.", "Va a tus notas.", "Va nelle tue note.", "Notlarına ekleniyor.", "ستضاف إلى ملاحظاتك."]) expect(saysItWrites(reply), reply).toBe(true);
    for (const reply of ["The plumber comes in the morning.", "Der Lieferant kommt am Montag auf den Hof.", "Das kommt nicht in die Notizen.", "Ça va bien.", "Va bene.", "Vale."]) expect(saysItWrites(reply), reply).toBe(false);
  });

  it("answers a question whether something was done, which names what it is about or not", () => {
    for (const [question, ...things] of [
      ["Did you note the milk?", "milk"], ["Hast du den Keller schon notiert", "keller"], ["Und hast du die Lampe eingetragen?", "lampe"], ["As-tu noté la clé ?", "cle"], ["¿Has apuntado la llave?", "llave"], ["Hai annotato la chiave?", "chiave"], ["Sütü not aldın mı?", "sutu"], ["هل دونت المفتاح؟", "المفتاح"],
      ["Did you get all that?"], ["Have you written everything down?"], ["Hast du alles aufgeschrieben?"], ["Hast du das notiert"], ["As-tu tout noté ?"], ["¿Has anotado todo?"], ["Hai segnato tutto?"], ["Hepsini ekledin mi?"], ["هل كتبت كل شيء؟"],
    ] as string[][]) {
      expect(asksIfDone(question!), question).toBe(true);
      expect(thingsAsked(question!), question).toEqual(things);
    }
    for (const message of ["Translate this: it is moved", "Übersetze das ins Englische", "Schreib mir eine kurze Nachricht an den Maler", "Écris-moi un petit mail", "Traduce esto", "Scrivimi una lettera", "Bunu İngilizceye çevir", "Bana bir mesaj yaz", "ترجم هذا"]) expect(wantsText(message), message).toBe(true);
    for (const message of ["Den Maler per Mail fragen", "The letter box is broken", "Schreib auf dass der Keller feucht ist", "Bir mesaj geldi"]) expect(wantsText(message), message).toBe(false);
    for (const question of ["What is on tomorrow?", "Hast mich verstanden", "Is the milk on the list?", "Note the milk", "Hallo"]) expect(asksIfDone(question), question).toBe(false);
  });

  it("speaks of noting, and not of any change", () => {
    for (const reply of ["The lawn is noted.", "Der Rasen ist notiert.", "La pelouse est notée.", "El césped está anotado.", "Il prato è annotato.", "Çimler not edildi.", "تم تدوين الملاحظة."]) expect([saysItDid(reply, false, true), saysNoted(reply)], reply).toEqual([true, true]);
    for (const reply of ["The meeting has been moved to Friday.", "Der Termin wurde verschoben.", "La note est longue.", "Milk is on the list."]) expect(saysNoted(reply), reply).toBe(false);
  });

  it("knows thanks and a goodbye from a note", () => {
    for (const message of [
      "Thanks, that's all", "Thank you, good night", "Danke das war alles", "Super, vielen Dank", "Gut, das reicht für heute", "Merci beaucoup, c'est tout", "Bonne nuit", "Gracias, eso es todo", "Muchas gracias", "Grazie mille, è tutto", "Buona notte",
      "Teşekkürler hepsi bu kadar", "Teşekkür ederim, iyi geceler", "شكرا جزيلا هذا كل شيء", "ممتاز",
    ])
      expect(namesNothing(message), message).toBe(true);
    for (const message of ["Danke, und noch Milch", "Thanks, and the lamp too", "Merci, ajoute le lait", "Gracias, falta la llave", "Teşekkürler, lamba da eksik", "شكرا المفتاح ناقص"]) expect(namesNothing(message), message).toBe(false);
  });

  it("is found in no time, however long it goes on without a full stop", () => {
    const start = performance.now();
    for (const words of ["ich habe von ", "ich habe in die ", "ich habe seite "]) saysItDid(words.repeat(20_000 / words.length));
    expect(performance.now() - start).toBeLessThan(2000);
    expect(saysItDid(`${"Ein langer Text. ".repeat(100)}Ich habe es notiert.`)).toBe(true);
    // A question is one also when it is long.
    expect(saysItDid(`I have added ${"milk and ".repeat(60)}bread?`)).toBe(false);
  });

  it("is that it goes and looks something up, where nothing stands behind it", () => {
    for (const reply of [
      "Let me check your notes first.", "I'll look at the note first.", "Okay, let me take a quick look.", "One moment.", "One moment, I'm looking.", "The note is long. I'll go through it now.", "Let me see what is on tomorrow.", "I'm checking your calendar…",
      "Ich schaue mir zuerst die Notiz an.", "Ich sehe in deinen Seiten nach.", "Einen Moment bitte.", "Moment, ich schaue nach.", "Zuerst sehe ich mir die Liste an.", "Lass mich kurz nachsehen.", "Ich schaue nach, was morgen ansteht.", "Ich prüfe das.", "Die Liste ist lang. Ich gehe das durch und suche weiter. Ich suche den Eintrag.", "Ich schaue mal kurz.", "Ich lese mir die Notiz durch.",
      "Je regarde vos notes.", "Un instant, je vérifie.", "Je vais d'abord consulter la page.", "Laissez-moi vérifier.",
      "Voy a mirar tus notas.", "Déjame ver.", "Un momento, lo compruebo.", "Reviso la lista.",
      "Controllo subito.", "Fammi vedere.", "Un attimo, guardo le tue note.", "Vado a controllare.",
      "Notlarına bakıyorum.", "Bir dakika.", "Önce listeyi kontrol ediyorum.",
      "دعني أتحقق.", "سأبحث في ملاحظاتك.", "لحظة.",
    ])
      expect(announcesLookup(reply), reply).toBe(true);
    for (const reply of [
      "Let me know if you need more.", "I'll look forward to it.", "I'll look it up if you like.", "Let me check: the dentist is at nine.", "It looks like rain.", "I see three appointments.", "Two tasks are left.", "I'm reading out the first three. Milk, bread, eggs.",
      "Ich sehe drei Termine.", "Ich sehe drei Termine an diesem Tag.", "Ich schaue nach, sobald du mir den Namen sagst.", "Ich schaue nach: Um neun kommt der Elektriker.", "Ich sehe nichts nach zehn.", "Im Moment steht nichts an.", "Ich lese daraus, dass die Heizung läuft.", "Soll ich nachsehen?", "Der Zahnarzt ist um neun. Schau dir die Notiz an.",
      "Je vois trois rendez-vous.", "Je pense que oui.", "Veo tres citas.", "Vedo tre appuntamenti.", "Il controllo è alle nove.", "Üç randevu görüyorum.", "Bakım yarın.", "أرى ثلاثة مواعيد.", "",
    ])
      expect(announcesLookup(reply), reply).toBe(false);
  });
});

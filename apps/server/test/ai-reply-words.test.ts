import { describe, expect, it } from "vitest";
import { announcesLookup, saysItDid } from "../src/ai-reply-words.js";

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
    ]) {
      expect(saysItDid(reply), reply).toBe(true);
      // Nobody is named who did it: the rent may be done as well.
      expect(saysItDid(reply, true), reply).toBe(false);
    }
  });

  it("is none of that in what they did, what isn't so, what is asked, and what is only told", () => {
    for (const reply of [
      "Milk is on the list.", "I'll add it to your notes.", "I haven't added anything.", "I have not noted it.", "Shall I say that I've added it?", "I've found three rows.", "I have two ideas for you.", "The rent is done.", "The tasks you've added are these.", "I put it simply: two are left.", "It is done by hand.",
      "Ich trage es ein.", "Ich habe nichts eingetragen.", "Ich habe drei Termine gefunden, die du eingetragen hast.", "Du hast es notiert.", "Die Miete ist erledigt.", "Ich habe dir einen Entwurf geschrieben.", "Hast du es schon notiert?", "Morgen steht der Zahnarzt an.",
      "J'ai trouvé trois lignes.", "Je n'ai rien noté.", "Vous l'avez ajouté hier.", "J'ai écrit un poème pour vous.", "He encontrado tres citas.", "No he añadido nada.", "Creo que sí.", "Ho trovato tre voci.", "Non ho aggiunto niente.", "Ho scritto una poesia.",
      "Üç görev var.", "Eklemedim.", "Senin eklediğin görevler bunlar.", "لديك مهمتان.", "لم أضف شيئا.", "المهام التي أضفتها هي هذه.",
    ])
      expect(saysItDid(reply), reply).toBe(false);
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

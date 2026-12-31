import { describe, expect, it } from "vitest";
import { mayBeAbout, pointsBack, speaksOfSomething } from "../src/ai-back-words.js";

describe("a message that goes on from the answer before it", () => {
  it("says so in whole phrases, in every language of the app", () => {
    for (const phrase of [
      "Write that down", "write this down please", "Note that down as the place of the dentist", "Great, thanks. Add it to my list", "Can you save that in my notes?", "Put the second one on the list", "Note that.", "Make a page of it", "Turn that into a list",
      "Add it anyway", "Remind me of that tomorrow at 8",
      "Schreib das auf", "schreib dir das bitte auf", "Notier das", "Notiere das für morgen", "Super, trag es in den Kalender ein", "Trag das zweite auf die Liste ein", "Kannst du das bitte aufschreiben?", "Speicher das in meinen Notizen", "Mach daraus eine Seite",
      "Setz alles auf meine Liste", "Schreiben Sie das bitte auf", "Erinnere mich morgen um acht daran", "Trag das trotzdem ein",
      "Note ça", "Note-le dans ma liste", "Ajoute ça à ma liste s'il te plaît", "Tu peux l'ajouter à la liste ?", "Écris-le sur la page des idées", "Fais-en une page", "Rappelle-moi ça demain",
      "Apúntalo", "Apunta eso en mi lista", "Anótamelo, por favor", "¿Lo puedes apuntar?", "Guárdalo como nota", "Haz una nota con eso", "Recuérdamelo mañana",
      "Segnalo", "Scrivi questo nelle note", "Me lo puoi segnare?", "Aggiungilo alla lista", "Fanne una pagina", "Ricordamelo domani",
      "Bunu not al", "Bunu listeye ekle", "Bunu not alır mısın?", "Hepsini kaydet lütfen", "Bundan bir sayfa oluştur", "Bunu yarın hatırlat",
      "اكتبه", "دوّنها في ملاحظاتي", "سجّل هذا من فضلك", "أضف ذلك إلى القائمة", "احفظه", "ذكرني بهذا غدا",
    ])
      expect(pointsBack(phrase), phrase).toBe(true);
  });

  it("doesn't where it has words of its own to put down", () => {
    for (const note of [
      "Write down that the car needs new tires", "Note that the car needs new tires in spring", "Note this: buy new tires", "Add milk to the list", "Add this to the shopping list: milk and eggs", "Put the car in the garage", "Call the plumber", "Write it down buy new tires for the car", "Is that so?", "",
      "Schreib das auf: Reifen wechseln im Frühjahr", "Schreib auf Reifen wechseln", "Notier dir dass das Auto neue Reifen braucht", "Setz das Auto auf die Liste", "schreib das auf Reifen wechseln im Frühjahr", "Trag den Zahnarzt am Freitag ein", "Das Bad muss gestrichen werden", "Mach das Licht aus", "Ich muss das Auto noch eintragen",
      "Note les pneus d'hiver", "Note ça : acheter du lait", "Ajoute du lait à la liste", "Le lait est presque fini",
      "Apunta leche en la lista", "Apunta esto: comprar leche", "Pon la cita el viernes",
      "Segna il latte sulla lista", "Scrivi questo: comprare il latte",
      "Listeye süt ekle", "Lastikleri not al",
      "أضف الحليب إلى القائمة", "سجّل موعد الطبيب يوم الجمعة",
    ])
      expect(pointsBack(note), note).toBe(false);
  });

  it("may be about it where it speaks of something named before, or shares a word that says something", () => {
    const found = "Three places near the lake: Seeblick, Alte Mühle, and the Garden Café with a terrace.";
    for (const about of ["The second one looks good", "Trag das ein", "Und davon nur die Hälfte", "Book the terrace for Sunday", "Alte Mühle am Sonntag", "Ajoute-le", "Ponlo en la lista", "Aggiungilo", "Bunu ekle", "أضف هذا"]) expect(mayBeAbout(about, found), about).toBe(true);
    for (const other of ["New tires in spring", "Reifen wechseln im Frühjahr", "Und das Auto waschen", "Changer les pneus", "Cambiar las ruedas", "Lastikleri değiştir", "تبديل الإطارات"]) expect(mayBeAbout(other, found), other).toBe(false);
    // An article before a noun speaks of nothing before it.
    expect([speaksOfSomething("Das Auto waschen"), speaksOfSomething("das bitte auch")]).toEqual([false, true]);
  });
});

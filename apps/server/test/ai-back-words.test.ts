import { describe, expect, it } from "vitest";
import { mayBeAbout, pointsBack, speaksOfSomething } from "../src/ai-back-words.js";

describe("a message that goes on from the answer before it", () => {
  it("says so in whole phrases, in every language of the app", () => {
    for (const phrase of [
      "Write that down", "write this down please", "Note that down as the place of the dentist", "Great, thanks. Add it to my list", "Can you save that in my notes?", "Put the second one on the list", "Note that.", "Make a page of it", "Turn that into a list",
      "Add it anyway", "Remind me of that tomorrow at 8", "Remember this for tomorrow",
      "Schreib das auf", "schreib dir das bitte auf", "Notier das", "Notiere das für morgen", "Super, trag es in den Kalender ein", "Trag das zweite auf die Liste ein", "Kannst du das bitte aufschreiben?", "Speicher das in meinen Notizen", "Mach daraus eine Seite",
      "Schreib's auf", "Trags in den Kalender ein", "Setz alles auf meine Liste", "Schreiben Sie das bitte auf", "Erinnere mich morgen um acht daran", "Trag das trotzdem ein",
      "Note ça", "Note-le dans ma liste", "Ajoute ça à ma liste s'il te plaît", "Tu peux l'ajouter à la liste ?", "Écris-le sur la page des idées", "Fais-en une page", "Rappelle-moi ça demain", "Prends-en note", "Prends note de ça s'il te plaît",
      "Apúntalo", "Apunta eso en mi lista", "Anótamelo, por favor", "¿Lo puedes apuntar?", "Guárdalo como nota", "Haz una nota con eso", "Recuérdamelo mañana", "Toma nota", "Toma nota de eso, por favor",
      "Segnalo", "Scrivi questo nelle note", "Me lo puoi segnare?", "Aggiungilo alla lista", "Fanne una pagina", "Ricordamelo domani", "Prendi nota di questo", "Prendine nota",
      "Bunu not al", "Bunu listeye ekle", "Bunu not alır mısın?", "Hepsini kaydet lütfen", "Bundan bir sayfa oluştur", "Bunu yarın hatırlat",
      "اكتبه", "دوّنها في ملاحظاتي", "سجّل هذا من فضلك", "أضف ذلك إلى القائمة", "احفظه", "ذكرني بهذا غدا",
    ])
      expect(pointsBack(phrase), phrase).toBe(true);
  });

  it("says so also after thanks or a word on the answer, and not where it has said something new before", () => {
    for (const back of ["Great, thank you very much. Write that down", "Ja super danke dann schreib das auf", "Klingt spannend, notier das", "Oui parfait merci, note ça", "Perfecto, muchas gracias, apúntalo", "Ottimo, grazie, segnalo", "Tamam teşekkürler, bunu not al", "ممتاز شكرا، اكتبه"]) expect(pointsBack(back), back).toBe(true);
    for (const news of [
      "The electrician comes on Monday at nine, write that down", "Der Elektriker kommt am Montag um neun, schreib das bitte auf", "Le plombier passe lundi à neuf heures, note-le", "El fontanero viene el lunes a las nueve, apúntalo",
      "L'idraulico viene lunedì alle nove, segnalo", "Elektrikçi pazartesi saat dokuzda geliyor, bunu not al", "الكهربائي يأتي يوم الاثنين الساعة التاسعة، سجل هذا",
    ])
      expect(pointsBack(news), news).toBe(false);
  });

  it("doesn't where it has words of its own to put down", () => {
    for (const note of [
      "Write down that the car needs new tires", "Note that the car needs new tires in spring", "Note this: buy new tires", "Add milk to the list", "Add this to the shopping list: milk and eggs", "Put the car in the garage", "Call the plumber", "Write it down buy new tires for the car", "Is that so?", "",
      "Schreib das auf: Reifen wechseln im Frühjahr", "Schreib auf Reifen wechseln", "Notier dir dass das Auto neue Reifen braucht", "Setz das Auto auf die Liste", "schreib das auf Reifen wechseln im Frühjahr", "Trag den Zahnarzt am Freitag ein", "Das Bad muss gestrichen werden", "Mach das Licht aus", "Ich muss das Auto noch eintragen",
      "Note les pneus d'hiver", "Prends note d'acheter du lait", "Note ça : acheter du lait", "Ajoute du lait à la liste", "Le lait est presque fini",
      "Apunta leche en la lista", "Toma nota: comprar leche", "Toma nota de comprar leche", "Apunta esto: comprar leche", "Pon la cita el viernes",
      "Segna il latte sulla lista", "Prendi nota di comprare il latte", "Scrivi questo: comprare il latte",
      "Listeye süt ekle", "Lastikleri not al",
      "أضف الحليب إلى القائمة", "سجّل موعد الطبيب يوم الجمعة",
    ])
      expect(pointsBack(note), note).toBe(false);
  });

  it("may be about it where it speaks of something named before, or shares a word that says something", () => {
    const found = "Three places near the lake: Seeblick, Alte Mühle, and the Garden Café with a terrace.";
    for (const about of ["The second one looks good", "Trag das ein", "Und davon nur die Hälfte", "Book the terrace for Sunday", "Alte Mühle am Sonntag", "Ajoute-le", "Ponlo en la lista", "Aggiungilo", "Bunu ekle", "أضف هذا"]) expect(mayBeAbout(about, found), about).toBe(true);
    for (const other of ["New tires in spring", "Reifen wechseln im Frühjahr", "Und das Auto waschen", "Changer les pneus", "Cambiar las ruedas", "Lastikleri değiştir", "تبديل الإطارات"]) expect(mayBeAbout(other, found), other).toBe(false);
    // What is said of itself speaks of nothing before it, but may share a word.
    expect([mayBeAbout("Der Elektriker kommt am Montag, schreib das auf", found), mayBeAbout("The garden gate needs paint, write that down", found)]).toEqual([false, true]);
  });

  it("doesn't speak of something before it by an article, a number before a noun, or a word that stands for nothing", () => {
    for (const plain of [
      "Das Auto waschen", "Das neue Bett in Zimmer sieben stellen", "Im zweiten Stock fehlt eine Lampe", "Der letzte Gast reist um elf ab", "Beide Türen klemmen", "Diese Woche kommt der Maler", "Es fehlt noch Salz", "Damit die Gäste schlafen können brauchen wir Vorhänge",
      "Note that room four needs a bed", "Buy one more lamp", "The third floor needs new bulbs", "It smells in room four", "Close the windows when it rains", "Both rooms need towels", "This morning the heating was off",
      "Il manque du sel au premier étage", "La lámpara del segundo piso es vieja", "Questa settimana arriva il pittore", "Al secondo piano manca una lampada", "Bu hafta boyacı geliyor", "Birinci katta lamba yok", "هذا الأسبوع يأتي الدهان", "المصباح في الطابق الثاني معطل",
    ])
      expect(speaksOfSomething(plain), plain).toBe(false);
    for (const back of [
      "das bitte auch", "Das zweite auf die Liste", "Trag es ein", "Den zweiten bitte", "Nimm beide", "Add that to my list", "The first one, please", "Book both", "Put it on the list", "Le deuxième, s'il te plaît", "Mets ça sur la liste", "El segundo para mañana", "Il secondo va bene", "Quello per domani", "İkincisini ekle", "أضف الثاني", "هذا من فضلك",
    ])
      expect(speaksOfSomething(back), back).toBe(true);
  });
});

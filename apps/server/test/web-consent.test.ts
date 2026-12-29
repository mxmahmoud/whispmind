import { describe, expect, it } from "vitest";
import { consentWords, namesFile, namesTheWeb, plainConsent, refusesTheWeb } from "@whispmind/shared";

// A person's own words about looking something up on the web: their yes or no to the assistant's question, and a question
// that asks for the web itself. Read without a model, in all languages of the app at once.

/** The lines that a reading takes for something else than expected: a failure names them all. */
const misread = <T>(read: (line: string) => T, expected: T, lines: string[]) => lines.filter((line) => read(line) !== expected).map((line) => [line, read(line)]);

/** Messages that are a yes and nothing more. */
const YES: Record<string, string[]> = {
  German: ["Ja", "ja!", "JA.", "Jo", "Jep", "Klar", "na klar", "aber sicher", "Gern", "Gerne", "In Ordnung", "Einverstanden", "Gut", "Passt", "Bitte ja", "Oh ja", "Ja, mach das bitte", "mach", "mach nur", "tu das", "Schlag nach", "such", "nur zu", "ja ja, mach das"],
  English: ["yes", "Yes, please", "yeah", "yep", "Sure", "ok", "Okay", "Hm, okay", "fine", "alright", "of course", "go ahead", "do it", "please do it", "Please do", "look it up", "Yes, thank you", "OK 👍"],
  French: ["Oui", "oui, merci", "mais oui", "D'accord", "d’accord", "bien", "bien sûr", "s'il vous plaît, oui", "vas-y", "Allez-y", "fais-le"],
  Spanish: ["Sí", "si", "si, por favor", "Vale", "claro", "de acuerdo", "hazlo", "Adelante, gracias", "búscalo"],
  Italian: ["Sì", "va bene", "certo", "D'accordo", "per favore sì", "fallo", "vai pure", "Sì grazie"],
  Turkish: ["Evet", "EVET!", "evet lütfen", "Tamam", "tabii", "Tabii ki", "olur", "Evet, ara", "araştır", "elbette, teşekkürler", "Evet, bunu benim için araştır", "ara lütfen", "Tamam, şimdi bak"],
  Arabic: ["نعم", "نعم من فضلك", "نعم، ابحث", "أكيد", "طيب", "موافق", "حسنًا", "ايوا", "نعم الآن", "طيّب"],
  "the button for good": ["Immer", "Always", "Toujours", "Siempre", "Sempre", "Her zaman", "دائمًا"],
};

/** Sentences that begin with a yes and say more. None in Turkish or Arabic: see "not" in web-consent-tr-ar.ts. */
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
  "Oui, et ajoute-le à ma liste",
  "Ouais, et mets-le dans ma liste de courses",
  "Sí, y luego añádelo a mi lista",
];

/** Messages that are a no and nothing more. */
const NO: Record<string, string[]> = {
  German: ["Nein", "nein danke", "Nö", "nee, lass mal", "aber nein", "lieber nicht", "bitte nicht", "Besser nicht", "auf keinen Fall", "Nicht jetzt", "Lass es", "Vergiss es", "kein Internet"],
  English: ["No", "no thanks", "nope", "oh no", "don't", "Do not do that", "not now", "never", "Never mind.", "Stop"],
  French: ["Non", "non merci", "plutôt pas", "pas maintenant", "jamais", "laisse tomber"],
  Spanish: ["no, gracias", "mejor no", "ahora no", "nunca", "Déjalo"],
  Italian: ["No, grazie", "meglio di no", "mai", "Lascia stare"],
  Turkish: ["Hayır", "hayır teşekkürler", "HAYIR", "olmaz", "gerek yok", "Hayır, gerek yok", "boş ver", "şimdi değil", "Sakın"],
  Arabic: ["لا", "بلاش", "لا شكرا", "لا، شكرًا", "كلا", "لا داعي", "ليس الآن", "لا أريد"],
};

/** Neither: a yes taken back, limited or put off, a question, a no that goes on, and what only sounds like one of them. */
const NEITHER: Record<string, string[]> = {
  "a yes that is called off": ["ok stop", "Okay, stopp", "ok, forget it", "Ok, vergiss es", "okay vergiss es", "okay, lass es", "okay, cancel", "ok, abbrechen", "fine, skip it", "bien, laisse tomber", "vale, déjalo", "Bueno, olvídalo", "va bene, lascia stare", "Va bene, lascia perdere", "ja, vergiss es", "yes, forget it", "oui, laisse tomber", "sí, olvídalo", "sì, lascia stare", "sure, never mind", "Okay, undo that", "Ja, mach das rückgängig", "No worries, forget it"],
  "a yes that is limited or taken back": ["ok, aber nicht im Internet", "ja, aber nicht im Internet", "ja, aber nur in meinen Seiten", "ja, aber nur dieses eine Mal", "yes, but only this once", "yes but ask me first", "ok but ask before each search", "yes search my notes instead", "ok, aber ohne Google", "oui, mais pas maintenant", "oui, sauf sur Google", "sí, pero no ahora", "sí, solo en mis páginas", "sì, ma non adesso", "sì, solo nelle mie pagine", "ja nein", "doch lieber in meinen Seiten", "Sure, but first tell me what time it is"],
  "a yes that keeps off the web, or isn't sure": ["ja, hör auf", "ja, das reicht", "ja, spar dir das", "ja, vielleicht", "yes, leave it", "yes, drop it", "yes, avoid the web", "yes, stay offline", "yes, that's enough", "oui, évite internet", "oui, ça suffit", "sí, evita internet", "sì, basta così"],
  "a yes that is put off": ["ja Moment", "ja warte mal", "Ja, später", "gern später", "Okay, later", "do it later", "Okay wait", "Si tu veux, mais plus tard"],
  "a question": ["Ja? Was meinst du?", "Ja?", "Okay?", "sicher?", "yes or no?", "Okay, aber warum?", "ok, what would you search for?", "Okay, what is on my list today?", "gut und wie spät ist es", "ja und wie spät ist es", "yes and what time is it", "oui et quelle heure est-il", "sí y qué hora es", "si, y que hora es", "sì e che ore sono", "Gut, und was steht morgen an?", "Sure? Is that safe?", "Sicher, dass das stimmt?", "Passt das Schwimmbad in meinen Plan?", "Si llueve mañana, ¿qué hago?", "Ok, andere Frage: wann ist mein Zahnarzttermin?"],
  "a yes with a but, or for later, in words that another language has too": ["Sí, pero luego", "sí, luego", "Sí, luego lo buscas", "sì, ma no", "Sì, ma cerca nei miei appunti", "si, ma dopo", "oui, mais pas ma liste", "ouais, bof"],
  "a Turkish yes with a not in one of its words": ["Tabii ki istemem", "Elbette izin vermem", "Evet, internete bakmayacaksın", "Evet, internete bakmamalısın", "Evet, bakmamanı istiyorum", "evet, bakmazsan iyi olur", "tamam yapma", "evet hayır", "Ja, internete bakma", "Yes, internette arama yapma"],
  "an Arabic yes with a not written onto a word, or an uncommon one": ["نعم، في صفحاتي وليس في الإنترنت", "نعم وبدون إنترنت", "أكيد لست موافقا", "أيوه بلاش", "نعم مابدي", "طبعا ماله داعي", "نعم لا"],
  "a Turkish or Arabic yes that says more": ["evet ve listeme ekle", "نعم، وأضفها إلى قائمتي", "olur mu", "Evet?", "Evet 👎"],
  "what may agree or not": ["لا بأس", "لا مانع", "أجّل", "Ara", "yap", "Ok Hadi"],
  "a Turkish or Arabic yes taken back": ["evet ama internette arama", "evet, bakma", "Evet, sonra", "evet ama sadece sayfalarımda", "evet, neden", "نعم لكن ليس الآن", "نعم ولكن لا تبحث في الإنترنت", "نعم؟", "نعم، لاحقا", "نعم فقط في صفحاتي"],
  "a yes of another language, taken back in Turkish or Arabic, also in Latin letters": ["yes gerek yok", "Ja, gerek yok", "oui kalsın", "yes hiç gerek yok", "yes ama arama", "ja boşver", "sure lazim degil", "ok gerek yok", "ok kalsin", "yes bas mish hala2", "yes la2", "yes ba3den", "oui balash", "ok khalas", "ok لا", "yes بس مش دلوقتي", "نعم nein", "evet not now"],
  "a Turkish yes that isn't one": ["olur ama önce notlarıma bak", "tamam da gerek yok", "evet kendim bakarım", "bu seferlik evet", "evet Google hariç", "tamam googlelama", "bulamazsan evet", "gerekirse ara", "istersen", "fark etmez", "belki olur", "olur mu hiç", "evet aramasan iyi olur", "aramasan olur", "evet yapamazsın", "evet demedim", "olur olmaz", "evet ara sıra", "bak sen", "evet notlarımda ara", "tamam anladım", "şimdilik evet", "yok yok ara"],
  "an Arabic yes that isn't one": ["ماشي بس مش دلوقتي", "طيب بس", "لو مجاني ماشي", "إن شاء الله", "براحتك", "ايه", "نعم أنا سأبحث", "نعم هذه المرة فقط", "نعم إلا الإنترنت", "تمام وقف", "نعم خطأ", "طيب خلاص", "ماشي بلاش", "أي بحث", "مش اكيد", "نعم تجنب الإنترنت", "أجل الموعد", "أجِّل", "ما قلت نعم", "نغم", "تمام كفاية", "اه"],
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

/** Questions that ask for the web. */
const WEB: Record<string, string[]> = {
  German: ["Such im Internet nach den Öffnungszeiten", "Such im Web ein Rezept", "Was steht dazu im Netz?", "Hol mir die Zahlen aus dem Netz", "Mach bitte eine Websuche", "Mach eine Web-Suche", "eine Internetrecherche zum Schwimmbad", "Durchsuche das Internet", "schau online nach", "kannst du das googeln", "Googel das mal", "Google das bitte", "Hast du das gegoogelt?", "Such bei Google nach dem Schwimmbad", "Such stattdessen im Internet", "Such im Internet nach Konzerten im Mai"],
  English: ["Search the web for the opening hours of the swimming pool", "look that up on the internet please", "Look it up online", "Do a web search for it", "google the opening hours", "Can you google that?", "search on Google", "Search the web instead"],
  French: ["cherche sur internet les horaires de la piscine", "Cherche sur le web une recette", "regarde en ligne", "fais une recherche internet", "cherche sur Google"],
  Spanish: ["busca en internet el horario de la piscina", "Busca en la web una receta", "míralo en línea", "googlea el horario", "Búscalo en Google"],
  Italian: ["cerca su internet gli orari della piscina", "Cerca sul web una ricetta", "guarda in rete", "Cercalo online", "cerca su Google"],
  Turkish: ["internette ara", "İnternette hava durumunu araştırır mısın?", "Bunu Google'da ara", "internetten bak lütfen", "webde bir tarif bul", "nette bir tarif bul", "Hemen internette yemek tarifi ara", "internette ara ve listeme ekle", "Yazıcım neden bozuk? İnternette ara.", "bunu googlela"],
  Arabic: ["ابحث في الإنترنت عن الطقس", "ابحث على جوجل", "دور على النت", "ابحث في الويب عن وصفة", "هل يمكنك أن تبحث في الإنترنت عن الطقس؟", "لو سمحت ابحث في النت الآن", "اسأل جوجل عن الطقس", "ابحث في Google عن فندق", "ابحث في الإنترنت وأضفها إلى قائمتي"],
  "an order in Turkish that says more": ["Google'da en iyi oteli ara", "internette Berlin'den uçuş bul", "internette \"kış bakımı\" ara", "İnternette ara: hava durumu", "Tamam, internette ara"],
  "an order in Arabic that says more": ["ابحث عن مواعيد القطار في الإنترنت", "ابحث عن مطعم تركي في الإنترنت", "ابحث عن تذاكر إلى دبي على الإنترنت", "ابحث في الإنترنت عن الشركة التي صنعت الهاتف"],
  "an address": ["What does www.example.org say?", "What does www.example.org/no-smoking say?", "Read https://example.org/hours", "(http://example.org)", "WWW.example.org"],
  "a sentence of its own": ["I can't find it in my notes. Search the web.", "Das steht nicht in meinen Seiten.\nSuch im Internet"],
};

/** Questions that don't. */
const NO_WEB: Record<string, string[]> = {
  "no word of the web": ["", "When does the swimming pool open?", "Wann ist das Webinar?", "a cobweb in the corner", "Das Stromnetz der Stadt", "die Vernetzung", "Look that up please", "kannst du das nachschlagen"],
  "a website, an app or a page": ["what is on our website page?", "die Seite Website-Relaunch", "Was steht auf meiner Seite Website-Relaunch?", "Add a task: update our website", "Neue Zeile: Website relaunch, fällig Freitag", "Which tasks are open in the database Website?", "Was steht auf unserer Webseite?", "What is on the web page?", "Who works on the web app?", "Create a page called Web design ideas", "Welche Aufgaben hat das Projekt Web?", "qu'y a-t-il sur le site web", "qué hay en la página web", "che cosa c'è nella pagina web"],
  "something online": ["Füge 'Online-Banking einrichten' zur Aufgabenliste hinzu", "Look in my notes for online banking", "Such meine Notiz zum Online-Banking", "Summarise my page Online marketing", "Ist der Termin online oder vor Ort?", "Wer ist online?", "Is there anything online about it?"],
  "the connection, or another net": ["Wann ist die Internetrechnung fällig?", "Was kostet unser Internetanschluss laut meinen Notizen?", "Add the row 'Pay the internet bill' to my tasks", "Find the internet bill in my notes", "What is my wifi password? It is in my notes under Internet.", "Das Netz ist heute langsam", "la rete di contatti", "Qual è la rete di vendita nelle mie note?"],
  "something of Google": ["Trag den Termin aus meinem Google Kalender ein", "How much is the Google Ads budget in my notes?", "Summarise my page about Google Ads", "Find the file on Google Drive", "Google-Kalender"],
  "part of an address": ["mein Konto bei web.de", "schreib an max@googlemail.com", "mail to office@www.example.org"],
  "a not": ["Don't search the web for this", "Don't do this: search the web", "Such bitte nicht im Internet", "ohne Internet, nur in meinen Seiten", "answer without the internet", "Answer without going online", "ne cherche pas sur internet", "sans internet", "no busques en internet", "sin buscar en internet", "non cercare su internet", "senza cercare su internet", "Don't open www.example.org", "internette arama yapma", "internete bakmadan söyle", "لا تبحث في الإنترنت", "ابحث في صفحاتي بدون إنترنت"],
  "a not in a Turkish word": ["İnternete bakmanı istemem, sayfalarımda ara", "İnternete girmeyeceksin, notlarımda ara", "internete bakmamalısın", "https://example.org adresini açma"],
  "a not written onto an Arabic word": ["ابحث في صفحاتي وليس في الإنترنت", "ابحث في صفحاتي وبدون إنترنت", "فلا تبحث في الإنترنت", "ماتبحثش في النت", "لا تفتح https://example.org"],
  "a doubt, a condition or another place, in Turkish or Arabic": ["istersen internette ara", "sayfalarımda bulamazsan internette ara", "İnternette ara. Ama önce bana sor.", "Google'da ara! Hayır, vazgeçtim.", "İnternette ve notlarımda ara", "internetten çıkıp notlarıma bak", "إذا لم تجد ابحث في الإنترنت", "ابحث في الإنترنت إن احتجت", "اسألني قبل أن تبحث في الإنترنت", "كنت ابحث في الإنترنت", "أبحث في الإنترنت عن عمل"],
  "a bill, a password or a calendar in Turkish or Arabic": ["internet faturasını bul", "internette ödediğim faturayı bul", "ابحث عن فاتورة الإنترنت", "ابحث في ملاحظاتي عن كلمة مرور الشبكة", "ابحث في تقويم جوجل عن الاجتماع", "ابحث في جوجل درايف عن الملف", "ابحث في الإنترنت المنزلي عن العطل", "دور المعلم على الإنترنت"],
  "a thing that came from the web, or is there, in Turkish": ["Google'da çalışan arkadaşımı ara", "Google'dan gelen faturayı bul", "internetten gelen siparişleri bul", "internette satılan ürünlerimi bul", "internetteki fotoğraflarımı bul", "internetteki ilanım için emlakçıyı ara", "Google'daki iş başvurumu bul", "internette Ayşe'nin bulduğu oteli bul", "internetten alınacaklar listesini bul", "Google'da kayıtlı şifremi bul", "Google'dan Ahmet'i ara", "internetten sipariş edilen kitapları bul", "internetten rezervasyon yapan misafiri ara", "internetten oda ayırtan kişiyi ara", "web'de yayındaki sitemizi bul", "Google Takvim'de ara", "google şifremi bul", "Google belgesi bul"],
  "a thing that came from the web, or is there, in Arabic": ["ابحث عن الصفحة التي وجدتها على الإنترنت", "دور على الكتاب اللي جبته من النت", "ابحث عن وصفة وجدتها على الإنترنت", "ابحث عن الطلبات من الإنترنت", "ابحث عن فاتورة من جوجل", "ابحث عن صوري على الإنترنت", "ابحث عن اجتماعي في جوجل", "دور على النت بتاع البيت", "ابحث عن الصور المحفوظة في جوجل", "ابحث عن الحجوزات عبر الإنترنت", "ابحث عن ملاحظة كتبناها على الإنترنت", "ابحث عن إعلاننا على الإنترنت", "ابحث عن فندق لاتبحث في النت", "شوف مين على النت"],
  "an order to be written down, said by another or for later, in Turkish or Arabic": ["görev ekle: internette otel ara", "görev ekle, internette otel ara", "Yapılacaklar: internetten uçuş bak", "Listeme şunları ekle:\ninternette otel ara\nsüt al", "\"internette ara\" ne demek", "- internette otel ara", "1. internette ara", "- ابحث في الإنترنت عن فندق", "ابحث في الإنترنت، هكذا قالت أمي", "Patron dedi ki internette ara", "internette otel ara, yarın hatırlat", "أضف مهمة: ابحث في الإنترنت عن فندق", "أضف مهمة، ابحث في الإنترنت عن فندق", "أضف إلى قائمتي:\nابحث في الإنترنت عن فندق", "\"ابحث في الإنترنت\" ترجمها", "ابحث في الإنترنت عن فندق، وذكرني غدا", "قال المدير: ابحث في الإنترنت"],
  "a word that is a Turkish one of the web, in another language": ["Such mir nette Restaurants in Köln", "Finde die nette Absage in meinen Notizen", "Finde nette Kollegen in der Kontaktliste", "Cherche une photo nette dans mes pages", "Google-la"],
  "an instead of": ["Suche nur in meinen Seiten statt im Internet", "Look in my pages instead of the web", "Search my pages rather than on the web", "Rather than googling, check my notes", "Keep it off the internet", "lieber in meinen Notizen als im Internet", "nur lokal, Internet ist tabu", "Finger weg vom Internet", "cherche dans mes pages au lieu de chercher sur internet", "busca en mis páginas en vez de en internet", "cerca nelle mie pagine invece che su internet"],
};

describe("a question that asks for the web", () => {
  it.each(Object.entries(WEB))("knows it: %s", (_kind, lines) => expect(misread(namesTheWeb, true, lines)).toEqual([]));
  it.each(Object.entries(NO_WEB))("finds none in %s", (_kind, lines) => expect(misread(namesTheWeb, false, lines)).toEqual([]));

  it("reads a crafted text in no time", () => {
    const started = performance.now();
    for (const piece of ["!", "www", "web-", "http://", "a.", " ", "online ", "ja ", "'", "é", "internete ", "bakma", "digim", "ابحث في ", "لا "]) {
      const text = piece.repeat(100_000);
      namesTheWeb(`${text}x`);
      consentWords(`${text}x`);
      plainConsent(`${text}x`);
    }
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

/** Questions that want the web left alone. */
const REFUSED: Record<string, string[]> = {
  German: ["Such nicht im Internet", "Such bitte nichts im Internet", "ohne Internet, nur in meinen Seiten", "Wann öffnet das Bad? Ohne Internet bitte.", "Speichere http://example.org/hours auf meiner Liste, aber such nichts im Internet.", "nicht googeln", "Googel das nicht", "Such das im Internet bitte nicht", "Ich will nicht, dass du im Internet suchst: nutze kein Internet", "Bitte keine Websuche", "Nicht im Netz suchen", "Öffne https://example.org nicht", "Öffne example.org/hours nicht", "Beantworte das, ohne im Internet zu suchen"],
  English: ["Don't search the web", "Don\u2019t search the web: what did I write about http://example.org/hours?", "don't look it up online", "Please do not use the internet", "answer without the internet", "Answer without going online", "no web search please", "When does the pool open? Not from the internet.", "Don't google it", "Don't open www.example.org", "Don't read (example.org/hours)", "I don't want you to search the web"],
  French: ["ne cherche pas sur internet", "pas sur internet", "sans internet", "N'utilise pas internet", "réponds sans chercher en ligne", "n'ouvre pas https://example.org", "pas d'internet"],
  Spanish: ["no busques en internet", "sin internet", "sin buscar en internet", "No uses la web", "no lo busques en línea"],
  Italian: ["non cercare su internet", "senza internet", "senza cercare su internet", "non usare il web"],
  Turkish: ["internette arama yapma", "internete bakma", "İnternete bakmadan söyle", "interneti kullanma", "İnternet olmadan yanıtla", "internetsiz", "İnternete bakmanı istemem, sayfalarımda ara", "İnternete girmeyeceksin, notlarımda ara", "internete bakmamalısın", "İnternette aramamanı istiyorum", "Google'a sorma", "bakma internete", "internette değil, notlarımda ara", "https://example.org adresini açma"],
  Arabic: ["لا تبحث في الإنترنت", "بدون إنترنت", "أجب دون الإنترنت", "لا تستخدم الإنترنت", "ابحث في صفحاتي وليس في الإنترنت", "ابحث في صفحاتي وبدون إنترنت", "فلا تبحث في الإنترنت", "لا أريد أن تبحث في الإنترنت", "يرجى عدم البحث في الإنترنت", "ماتبحثش في النت", "بلاش نت", "لا تفتح https://example.org"],
  "Turkish, in other words": ["internete gerek yok", "internette aramana gerek yok", "interneti karıştırma", "internetten uzak dur", "internette arama yapmaktan kaçın", "internete bakmak yok", "internette aramayı bırak", "internete bakmazsan sevinirim", "internetten bilgi alma", "internete bakma da notlarıma bak", "online arama yapma", "web araması yapma", "nete bakma", "google'lama", "Google'a sorma", "internet yok, sadece notlarım", "internete bakman yasak", "internette aramak zorunda değilsin", "interneti rahat bırak", "internet yerine notlarıma bak", "googlesız yanıtla", "interneti kullanmayarak cevapla", "çevrimdışı yanıtla"],
  "Arabic, in other words": ["ما تدورش على النت", "ما تستخدمش جوجل", "من غير نت", "في ملاحظاتي مش على النت", "دور عندي مش على النت", "لا داعي للبحث في الإنترنت", "مش لازم تدور على النت", "ما يحتاج تبحث في النت", "مفيش داعي تدور على النت", "إياك أن تبحث في الإنترنت", "إياك والإنترنت", "اوعى تدور على النت", "أرجو ألا تبحث في الإنترنت", "تجنب الإنترنت", "وقف البحث في النت", "خليك بعيد عن النت", "ما ابغاك تبحث في قوقل", "بديش نت", "لا تروح للنت", "لا تجوجل", "لاتبحث في الانترنت", "لا أسمح لك بالبحث في الإنترنت", "البحث في الإنترنت ممنوع", "النت ممنوع", "دعك من الإنترنت", "ابحث في ملاحظاتي بدلا من الإنترنت", "هل يمكنك الإجابة بدون إنترنت؟", "النت لا"],
};
/** Questions that don't say so, though they hold a "not" beside the web or an address. */
const NOT_REFUSED: Record<string, string[]> = {
  "nothing of the kind": ["", "When does the pool open?", "Search the web", "Such im Internet", "What does https://example.org say?", "Don't add milk"],
  "a not about something else": ["Search the web for why my printer does not print", "Such im Internet nach Rezepten, die nicht scharf sind", "I can't open https://example.org, what does it say?", "https://example.org doesn't load for me", "Don't add it twice: https://example.org/no-smoking", "Don't add it twice: example.org/no-smoking", "I can't open example.org/hours", "Trag https://example.org ein, aber nicht doppelt", "Search the web, not my notes"],
  "how something is": ["Why is our site not on the internet?", "Das steht nicht im Internet", "I don't find it on the web", "Ich finde es nicht im Internet", "Il n'y a rien sur internet", "لا يعمل الإنترنت عندي", "Which of our apps work without internet?", "If you don't know search the web"],
  "a not that asks for it": ["Don't forget to search the web", "Vergiss nicht im Internet zu suchen", "n'oublie pas de chercher sur internet", "internette arama yap", "internette arama sonuçlarını göster", "Such nicht nur im Internet", "Schau nicht in meinen Notizen sondern im Internet", "Why don't you search the web?", "Warum suchst du nicht im Internet?"],
  "a page, an app or a bill": ["Don't put it on the web page", "Keine Internetrechnung ist offen", "Don't forget the internet bill", "no web design today", "Don't pay the internet bill"],
  "a word that is a Turkish one of the web, in another language": ["Schreib mir keine nette Absage", "Finde das Rezept ohne nette Worte", "Pas de photo nette"],
  "how the web is, or a question, in Turkish or Arabic": ["otelde internet yok", "internet yok mu", "internete gerek yok mu", "Bu uygulama için internete gerek yok", "googlelama sonuçlarını göster", "توقف الإنترنت أمس", "لا أجد الفاتورة على الإنترنت", "لا تنس البحث في الإنترنت عن فندق", "احذر من مخاطر الإنترنت"],
  "a not beside the web in Turkish or Arabic that is about something else": ["internette bulamadım", "internette ara notlarıma bakma", "bu bilgi internette değil", "internetsiz çalışan uygulamalar hangileri", "internet faturamı ödeme", "Google takvimime bakma", "لماذا لا تبحث في الإنترنت؟", "لا تنس أن تبحث في الإنترنت", "لا تبحث إلا في الإنترنت", "لم أجد شيئا في الإنترنت", "لا تدفع فاتورة الإنترنت", "الموقع ليس على الإنترنت", "تطبيقات تعمل بدون إنترنت"],
};

describe("a question that refuses the web", () => {
  it("takes the names of two files with a slash between them for no address", () => {
    const files = ["Don't open README.md/CHANGELOG.md", "Lies nicht notes.txt/plan.txt", "N'ouvre pas README.md/CHANGELOG.md", "no index.ts/server.py today"];
    expect(misread(refusesTheWeb, false, files)).toEqual([]);
    expect(misread(refusesTheWeb, true, ["Don't open example.org/README.md", "Don't open https://notes.md/plan", "Don't open www.notes.md/plan"])).toEqual([]);
    expect(misread(namesFile, true, ["README.md", "NOTES.TXT", "a.b.json", "plan.pdf"])).toEqual([]);
    expect(misread(namesFile, false, ["example.org", "md", "example.md.org", "", "pool.example", "constructor"])).toEqual([]);
  });

  it.each(Object.entries(REFUSED))("knows it: %s", (_language, lines) => expect(misread(refusesTheWeb, true, lines)).toEqual([]));
  it.each(Object.entries(NOT_REFUSED))("finds none in %s", (_kind, lines) => expect(misread(refusesTheWeb, false, lines)).toEqual([]));

  it("reads a crafted text in no time", () => {
    const started = performance.now();
    for (const piece of ["not ", "web ", "not web ", "web-", "http:// ", "a. ", " - ", " ", "\n", "without x ", "'", "a.", "not a.b/ ", "internete a ", "bakma ", "بدون ", "لا تبحث "]) refusesTheWeb(`${piece.repeat(100_000)}x`);
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  it("reads crafted Turkish and Arabic in no time", () => {
    const started = performance.now();
    for (const piece of ["\n", " \n- ", "internette ara ", "yes ama ", "\"a ", "internette arama yap ", "internete hic ", "googlelama ", "ابحث عن النت في النت ", "الا تبحث ", "لا داعي "])
      for (const read of [consentWords, namesTheWeb, refusesTheWeb]) read(`${piece.repeat(20_000)}x`);
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

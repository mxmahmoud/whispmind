import { foldText } from "./fold.js";

/**
 * Turkish and Arabic for web-consent.ts: what a person says of looking something up on the web, in the two languages that write a
 * "not" into another word. Turkish has it as a syllable of the verb ("bakma", "bakmayacaksın"), Arabic writes "and", "so" or "with"
 * onto it ("وليس", "فلا"). No list holds all of these forms, so none is trusted:
 * - a yes is only a message made of the few words below, and nothing else;
 * - the web is asked for only by an order of a few forms, with nothing in the sentence that may be a "not", a doubt or a condition,
 *   or that names the person's own pages;
 * - anything else asks the person, with the card.
 *
 * Many of these words mean something else in another language ("nette" is "nice" in German, "ara" a parrot, "ne" a "no"). So a
 * text is read here only when it is in one of the two languages (`moreLanguageOf`); any other is left to web-consent.ts.
 *
 * All functions take the words of a sentence, or of a part of it, as they are written, in small letters and without apostrophes.
 */
export type MoreLanguage = "tr" | "ar";

const list = (...lines: string[]) => lines.flatMap((line) => line.split(",").map((entry) => foldText(entry.trim()))).filter(Boolean);
const setOf = (...lines: string[]) => new Set(list(...lines));

/** What a yes and a no to "Look this up on the web?" are made of, whole, and what may stand beside them and is neither. */
export const MORE_CONSENT: Record<MoreLanguage, { yes: Set<string>; no: Set<string>; filler: Set<string> }> = {
  tr: {
    yes: setOf(
      "evet, tabii, tabi, tabii ki, tabi ki, elbette, tamam, tamamdır, olur, peki, kesinlikle, memnuniyetle, aynen, iyi olur, uygun, her zaman",
      "ara, araştır, bak, yap, internette ara, webde ara, araştırabilirsin, arayabilirsin, bakabilirsin, yapabilirsin, devam et, ok, okay, okey",
    ),
    no: setOf(
      "hayır, yok, olmaz, istemiyorum, istemem, gerek yok, gerekmez, gerekmiyor, değil, şimdi değil, asla, sakın, kesinlikle hayır, hiçbir zaman",
      "vazgeç, vazgeçtim, boş ver, boşver, iptal, iptal et, arama, yapma, bakma, internetsiz",
    ),
    filler: setOf("lütfen, teşekkürler, teşekkür ederim, sağ ol, sağol, sağ olun, zahmet olmazsa, hadi, şimdi, hemen, bunu, onu, benim için"),
  },
  // Arabic, also as it is spoken. Not "لا بأس" and "لا مانع": like "no problem", they may be said to either.
  ar: {
    yes: setOf(
      "نعم, أجل, أي نعم, أيوه, ايوا, بالتأكيد, أكيد, طبعا, بالطبع, حسنا, طيب, تمام, موافق, أوكي, ماشي, ممتاز, دائما",
      "ابحث, ابحث عنه, ابحث عن ذلك, ابحث في الإنترنت, ابحث في الويب, افعل, افعل ذلك, تفضل, يمكنك ذلك",
    ),
    no: setOf(
      "لا, كلا, لا داعي, لا أريد, ليس الآن, مش الآن, أبدا, مطلقا, لا تبحث, لا تفعل, لا تفعل ذلك, لست موافقا, غير موافق, أرفض",
      "انس الأمر, إلغاء, ألغ, توقف, بلاش, بدون إنترنت, بلا إنترنت",
    ),
    filler: setOf("من فضلك, لو سمحت, لو سمحتي, رجاء, شكرا, شكرا لك, شكرا جزيلا, الآن"),
  },
};

/** Of the yes of these languages, what alone says nothing sure: "Ara" is a parrot, "yap" a bark, "hadi" a name, "ok" is in every language. */
const UNSURE = setOf("ara, yap, hadi, ok, okay, okey");
/** "أجّل" is "put it off", and "أجل" a yes: only the sign on the letter tells them apart, where it is written. */
const PUTS_OFF = /ج\u0651/;
/** Whether a message made only of the words above is surely meant in their language. */
export const surelyMeant = (written: string[]): boolean => written.some((word) => !UNSURE.has(foldText(word))) && !written.some((word) => PUTS_OFF.test(word));

const ARABIC_LETTER = /\p{Script=Arabic}/u;

/** The web with its Turkish ending, in the same word: "on", "to", "from", "of the web". */
const TURKISH_WEB = /^(?:internet(?:te|ten|e|i|teki|siz)|web(?:de|den|te|ten|e|i|deki)|google(?:da|dan|a|i|u|daki)|nette|netten|cevrimici)$/;
/**
 * Words that only Turkish has, of the languages of the app: not "ama" (she loves, in Spanish), "önce" (once) or
 * "googlela" ("Google-la", in French), nor those short enough for a name. They tell that a text is Turkish.
 */
const TURKISH_WORDS = setOf(
  "bunu, bunun, onu, onun, benim, bana, bizim, için, lütfen, nedir, nasıl, neden, niçin, niye, nerede, hangi, kadar, gibi, hakkında, olarak",
  "evet, hayır, değil, istemem, istemiyorum, tamam, tabii, elbette, sakın, asla, fakat, sadece, yalnızca, sonra, şimdi, hemen",
  "araştır, araştırın, araştırır, araştırabilir, arayın, arayabilir, bakın, bakar, bakabilir, bulun, bulur, bulabilir, googlelayın, googlelar",
  "mısın, misin, musun, mısınız, misiniz, musunuz, söyle, göster, özetle, ekle, vazgeç, vazgeçtim, bekle, durdur, iptal",
  "sayfa, sayfam, sayfamda, sayfalarım, sayfalarımda, notlarım, notlarımda, listem, listeme, listemde, adresi, adresini, sitesi, sitesini, sayfası, sayfasını",
);
/** Small words, and orders to look, of the five other languages: a sentence that has them is in one of those, whatever name stands in it. */
const OTHER_WORDS = setOf(
  "the, of, for, to, and, or, is, are, my, me, it, with, from, this, that, what, how, please, about, by, you, your, i, if, which, where, when, who, why, does, be, a, no, not",
  "der, die, das, den, dem, des, und, oder, ist, sind, ich, mir, mich, mein, meine, meinen, meiner, im, ins, nach, mit, fur, von, vom, zu, zum, zur, ein, eine",
  "einen, einem, einer, auf, aus, bei, uber, wie, was, wo, wer, wann, nicht, kein, keine, es, du, sie, wir, bitte",
  "le, la, les, un, une, et, ou, sur, dans, pour, par, avec, sans, est, que, qui, moi, je, tu, il, elle, nous, vous, mon, ma, mes, au, aux, ce, cette",
  "los, las, una, y, del, con, por, mis, lo, se, si, como, cuando, donde, gli, di, della, dei, che, per, uno, sono, nel, nella, sul, sulla, mio, mia, miei, mie",
  "such, suche, suchen, finde, finden, schau, zeig, search, find, look, check, show, open, cherche, trouve, regarde, busca, buscar, encuentra, mira, cerca, trova, guarda",
  "ja, klar, gern, gerne, yes, yeah, sure, oui, ouais, an, word, mean, means, meaning, wort, heisst, bedeutet, bedeutung, mot, veut, dire, palabra, significa, significado, parola, significato, cosa",
);

/**
 * Which of the two languages a sentence is in, or null for any other. A name or a quote in one of them doesn't make a sentence
 * Turkish or Arabic: "Such im Internet nach Işık" is German, "Search the web for the meaning of مرحبا" English.
 */
export function moreLanguageOf(written: string[]): MoreLanguage | null {
  let arabic = 0;
  let turkish = 0;
  let others = 0;
  for (const word of written) {
    if (ARABIC_LETTER.test(word)) arabic++;
    else {
      const w = foldText(word);
      if (OTHER_WORDS.has(w)) others++;
      // "Googlea" is a Spanish order, and "nette" German and French: they count before a Turkish order that ends the sentence.
      else if (w === "googlea" || w === "nette") turkish += TURKISH_LOOK.has(foldText(written.at(-1)!)) ? 1 : 0;
      else if (TURKISH_WORDS.has(w) || TURKISH_WEB.test(w) || TURKISH_DONT_LOOK.test(w)) turkish++;
    }
  }
  if (arabic) return (ARABIC_LETTER.test(written[0]!) ? arabic >= others : !others) ? "ar" : null;
  return turkish > others ? "tr" : null;
}

// --- Turkish --------------------------------------------------------------------------------------------------------------

/** A Turkish verb that may say "don't": a stem, "ma" or "me", and nothing or the ending of a person, a wish or a time. "-mak" is a "to". */
const TURKISH_NOT = /^\p{L}{2,}m(?:[ae](?:$|[yzmdsn])|[iu]yor)/u;
/** Common words that only look like one: time, meal, bread, Germany, expert, Friday, apple… and "to my list". */
const NO_TURKISH_NOT =
  /^(?:(?:liste|sayfa|takvim|not|defter|tablo)\p{L}*m[ae]$|zaman|hemen|yeme[kg]|ekme[kg]|almanya|almanca|osmanl|roma$|uzman|orman|cuma$|cumanin|sinema|uygulama|ortalama|aciklama|malzeme|firma|tema$|tamam|elma|dolma|sarma|dondurma|klima|krema|drama)/u;
/** "Without", as an ending: "internetsiz". Not "free of charge", and not the "you" of "arar mısınız". */
const TURKISH_WITHOUT = /^(?!ucretsiz)\p{L}{3,}s[iu]z(?:[iu]n)?$/u;
/** "If", as an ending: "istersen", "bulamazsan", "varsa", "gerekirse", "gerekliyse". */
const TURKISH_IF = /^(?:\p{L}{2,}(?:[aeiu]r|m[ae]z|[iu]yor)|\p{L}{3,}y|var|yok|mumkun|lazim)s[ae](?:n(?:[iu]z)?|m|k)?$/u;
/** "In my pages", "from our notes", "my list", "the bill that I paid": what the person has themselves. "To my list" is where a find may go. */
const TURKISH_OWN = /^(?:(?:sayfa|not|liste|takvim|defter|tablo|veri|gorev|belge|dosya|ajanda|proje|eposta|mesaj)\p{L}*m(?:[iu]z)?(?:[iu]$|d[ae](?:$|n$|ki))|\p{L}+[dt][iu]g[iu]m)/u;
/** A "not", a "but", a "maybe", a "wait", and what gives a yes only for something else. */
const TURKISH_DOUBT = setOf(
  "değil, yok, hayır, hiç, hiçbir, asla, sakın, olmaz, istemem, vazgeç, vazgeçtim, iptal, dur, durdur, bekle, boşver, unut, bırak",
  "ama, fakat, ancak, lakin, belki, eğer, ise, yerine, hariç, dışında, yoksa, birazdan, kapat, kapatıp, çık, çıkıp, uzak",
);

const turkishDoubt = (words: string[]) =>
  words.some(
    (w, at) =>
      TURKISH_DOUBT.has(w) ||
      (TURKISH_NOT.test(w) && !NO_TURKISH_NOT.test(w)) ||
      TURKISH_WITHOUT.test(w) ||
      TURKISH_IF.test(w) ||
      TURKISH_OWN.test(w) ||
      // "Look at my notes", and "ask me", "ask first".
      (TURKISH_LOOK.has(w) && /^(?:sayfa|not|liste|takvim|defter)\p{L}*m(?:[iu]z)?[ae]$/u.test(words[at - 1] ?? "")) ||
      (w === "sor" && words.slice(Math.max(0, at - 2), at).some((before) => ["bana", "bize", "once"].includes(before))),
  );

/** Orders to look, and what is one only before "would you": "ara", "arar mısın". */
const TURKISH_LOOK = setOf("ara, arayın, araştır, araştırın, bak, bakın, bul, bulun, googlela, googlelayın");
const TURKISH_WOULD_LOOK = setOf("arar, arayabilir, araştırır, araştırabilir, bakar, bakabilir, bulur, bulabilir, googlelar");
const WOULD_YOU = setOf("mısın, misin, musun, mısınız, misiniz, musunuz");
/** What may follow the order: it ends the sentence in Turkish, unless more is said behind an "and". */
const AFTER_ORDER = setOf("lütfen, ve, sonra, bana, bunu, onu, hemen, şimdi, teşekkürler, bakalım");

/** Whether a part of a Turkish sentence is an order to look on the web: "internette ara", "Bunu Google'da arar mısın?" */
function turkishAsks(words: string[]): boolean {
  const order = words.findIndex((w, at) => TURKISH_LOOK.has(w) || (TURKISH_WOULD_LOOK.has(w) && WOULD_YOU.has(words[at + 1] ?? "")));
  if (order < 0) return false;
  const next = words[order + (TURKISH_LOOK.has(words[order]!) ? 1 : 2)];
  // Not "interneti": "interneti kapatıp" is to turn it off.
  const web = (w: string) => TURKISH_WEB.test(w) && !/(?:[biu]|siz)$/.test(w.replace(/teki$|deki$|daki$/, ""));
  if (next !== undefined && !AFTER_ORDER.has(next) && !web(next)) return false;
  return words[order]!.startsWith("googlela") || words.some(web);
}

/** What is done with the web or a page of it, as the stem of a verb. */
const STEM = "(?:ara|arastir|bak|kullan|gir|git|ac|oku|sor|basvur|danis|baglan|cik|yararlan|faydalan|gez|dolas|incele|(?:arama|arastirma) yap|ziyaret et)";
/** Its "don't", in every form that is an order or a wish. Not "-ma" alone, which is also a noun: "arama" is a search. */
const DONT_ENDINGS =
  "(?:(?:[iu]?[ln])?m[ae](?:y[iu]n(?:[iu]z)?|s[iu]n(?:l[ae]r)?|d[ae]n|y[ae]l[iu]m|y[ae]c[ae]ks[iu]n(?:[iu]z)?|m[ae]l[iu]\\p{L}*|m[ae]n[iu](?:z[iu])? ist\\p{L}+|s[ae]n(?:[iu]z)?|n[iu](?:z[iu])? istem\\p{L}+|k istem\\p{L}+))";
/** One word that is surely such a "don't". "Okuma" and "arama" alone aren't: they are nouns, and names. */
const TURKISH_DONT_LOOK = /^(?:(?:bak|ac|gir|git|kullan)m[ae]|(?:ara|arastir|bak|kullan|gir|git|ac|oku|sor)m[ae](?:y[iu]n(?:[iu]z)?|s[iu]n|d[ae]n|y[ae]l[iu]m|y[ae]c[ae]ks[iu]n(?:[iu]z)?|m[ae]\p{L}*))$/u;
/** The web, or an address ("@", see web-consent.ts), with the few words that may stand before the verb; "internet faturası" is another thing. */
const WEB_BEFORE =
  "(?:(?:internet(?:te|ten|e|i|teki)|web(?:de|den|te|ten|e|i)|google(?:da|dan|a|i|u)|nette|netten|cevrimici|@)(?: (?!(?:ara|arastir|bak|bul|kullan|ac|oku|ve|ama|degil|sadece|yalniz|yalnizca|neden|nasil|diye|icin)(?!\\p{L}))\\p{L}+){0,3}" +
  "|(?:internet|web|google)(?: (?:sayfa|site|uzerinde)\\p{L}*)?(?: (?:hic|sakin|lutfen|asla|kesinlikle))?)";
const TURKISH_REFUSES = [
  // "İnternete bakmayacaksın", "interneti kullanmanı istemiyorum"
  new RegExp(`(?<![\\p{L}\\p{N}])${WEB_BEFORE} ${STEM}${DONT_ENDINGS}(?!\\p{L})`, "u"),
  // "İnternete bakma": only at the end, or before where to look instead; "internet kullanma kılavuzu" is a manual.
  new RegExp(`(?<![\\p{L}\\p{N}])${WEB_BEFORE} (?!(?:arama|arastirma)(?:$| (?!yap)))${STEM}m[ae](?=$| (?:lutfen|sadece|yalniz|yalnizca|sayfa|notlar|liste))`, "u"),
  // "İnternette arama" is a "don't search", "web arama" the name of a search.
  /(?<!\p{L})(?:internet(?:te|ten)|web(?:de|den)|google(?:da|dan)|nette|netten)(?: (?:hic|sakin|lutfen|asla|bunu|onu|bir sey))? (?:arama|arastirma)$/u,
  // The other way round, as it is spoken: "bakma internete"
  new RegExp(`^(?:(?:hic|sakin|lutfen|asla) )?${STEM}m[ae](?:y[iu]n(?:[iu]z)?)? (?:internet(?:te|ten|e|i)|web(?:de|den|e|i)|google(?:da|dan|a|i))(?!\\p{L})`, "u"),
  /(?<!\p{L})(?:internet|web|google)(?:i)? (?:istem\p{L}+|olmasin)(?!\p{L})/u,
];
/** The web left out, unless it is of what works so: "internetsiz çalışan uygulamalar". */
const TURKISH_NO_WEB = /(?<!\p{L})(?:internetsiz|(?:internet|web|google) ol(?:madan|maksizin))(?!\p{L})/u;
const TURKISH_WORKS = /(?<!\p{L})(?:calis|isle)\p{L}*/u;
/** "Not on the internet", beside an order to look or alone: "bu internette değil" tells how something is. */
const TURKISH_NOT_THERE = /(?<!\p{L})(?:internet(?:te|ten|e)|web(?:de|den|e)|google(?:da|dan|a)) degil(?!\p{L})/u;

function turkishRefuses(words: string[]): boolean {
  const text = words.join(" ");
  if (TURKISH_REFUSES.some((refuses) => refuses.test(text))) return true;
  if (TURKISH_NO_WEB.test(text)) return !TURKISH_WORKS.test(text);
  return TURKISH_NOT_THERE.test(text) && (words.length === 2 || words.some((w) => TURKISH_LOOK.has(w)));
}

// --- Arabic ---------------------------------------------------------------------------------------------------------------

const ARABIC_NOT = setOf(
  "لا, لم, لن, لما, ما, ليس, ليست, ليسوا, لست, لسنا, غير, بدون, دون, بلا, عدم, كلا, مش, مو, موش, مب, بلاش, أبدا, مطلقا, أرفض, نرفض",
  "ماله, مالها, مابدي, مابي, مابغى, مافي, مافيش, ماعدا, ماهو, ممنوع",
);
/** An Arabic word that may be a "not", also with "and", "so" or "with" written onto it, or around the verb as in Egypt: "ماتبحثش". */
const arabicNot = (w: string) => ARABIC_NOT.has(w) || (/^[وفب]/.test(w) && ARABIC_NOT.has(w.slice(1))) || /^[وف]?ما?ت\p{L}{2,}ش$/u.test(w);
/** Without an "and" or a "so" written onto it. */
const withoutAnd = (w: string) => (/^[وف]\p{L}{2}/u.test(w) ? w.slice(1) : w);
/** Whether a word is one of some, also with an "and" or a "so" written onto it. */
const among = (some: Set<string>, w: string) => some.has(w) || some.has(withoutAnd(w));
/** A "but", an "if", a "when", a "maybe", a "later", a "wait", "ask me" and "instead of". */
const ARABIC_DOUBT = setOf(
  "لكن, لكنني, بس, إلا, سوى, بدلا, بدل, عوضا, باستثناء, إذا, لو, عند, عندما, كلما, قبل, ربما, لاحقا, بعدين, انتظر, انتظري, لحظة, دقيقة",
  "توقف, قف, إلغاء, ألغ, انس, اسألني, اسأليني, استأذن, استأذني, تراجع",
);
/** What the person has themselves: "to my list" is where a find may go, anything else is another thing than the web. */
const ARABIC_OWN = setOf(
  "ملاحظاتي, ملاحظتي, صفحاتي, صفحتي, قائمتي, قوائمي, تقويمي, مهامي, مهماتي, جدولي, جداولي, ملفاتي, مستنداتي, رسائلي, بريدي, دفتري, مفكرتي, مشاريعي, بياناتي",
  "ملاحظاتنا, صفحاتنا, قائمتنا, قوائمنا, تقويمنا, مهامنا, جدولنا, ملفاتنا, مستنداتنا, مشاريعنا, بياناتنا",
);
const ARABIC_IN = setOf("في, على, من, عبر, ع, خلال");
const ARABIC_TO = setOf("إلى");

const arabicDoubt = (words: string[]) =>
  words.some((w, at) => {
    const bare = withoutAnd(w);
    // "لو سمحت" is a "please".
    if (bare === "لو" && /^سمحت/.test(words[at + 1] ?? "")) return false;
    // "أن" is a "that" before what is asked for, and written without its hamza also an "if".
    if (bare === "ان" && !ARABIC_WOULD_LOOK.has(words[at + 1] ?? "")) return true;
    if ((ARABIC_OWN.has(bare) || (/^و?ب/.test(w) && ARABIC_OWN.has(w.replace(/^و?ب/, "")))) && !among(ARABIC_TO, words[at - 1] ?? "")) return true;
    return arabicNot(w) || ARABIC_DOUBT.has(bare);
  });

/** The web, with its article or as a name; names are also written in Latin letters. */
const ARABIC_WEB = setOf("الإنترنت, الانترنيت, النت, الويب, جوجل, غوغل, قوقل, كوكل, google, internet, web");
/** Without its article it is one of many ("إنترنت المكتب"), and only a "without" or a "not" is about it. */
const ARABIC_A_WEB = setOf("إنترنت, انترنيت, نت, ويب");
/** With "in" or "on" in the same word, and "online". */
const ARABIC_ON_WEB = setOf("بالإنترنت, عالإنترنت, بالنت, عالنت, بالويب, عالويب, بجوجل, عجوجل, بغوغل, بقوقل, أونلاين, online");
/** Behind the name of the web, the name of something else: "Google Drive". An adjective makes it another one, too: "الإنترنت المنزلي". */
const ARABIC_OTHER = setOf("درايف, كالندر, كالندار, مابس, ماب, كروم, دوكس, شيتس, فورمز, ميت, كيب, فوتوز, بلاي, كلاود, drive, calendar, maps, docs, sheets, forms, meet, keep, photos, play, chrome, cloud, ads");
const NO_ADJECTIVE = setOf("الآن, اليوم, الليلة");

/** Whether the web stands at a place among the words, as itself and not in the name of a bill or a calendar: `before` is what leads to it. */
function arabicWeb(words: string[], at: number, before: (word: string) => boolean, bare = false): boolean {
  const w = words[at]!;
  if (w === "@") return true;
  const after = words[at + 1] ?? "";
  if (ARABIC_OTHER.has(after) || (/^ال/.test(after) && !NO_ADJECTIVE.has(after))) return false;
  if (ARABIC_ON_WEB.has(withoutAnd(w))) return true;
  if (!ARABIC_WEB.has(w) && !(bare && ARABIC_A_WEB.has(w))) return false;
  const from = words[at - 1] === "شبكه" ? at - 2 : at - 1;
  return from >= 0 && (before(words[from]!) || before(withoutAnd(words[from]!)));
}

/** Orders to look, with "in" or "on" the web behind them, and those of the web itself: "تصفح الإنترنت", "اسأل جوجل". */
const ARABIC_LOOK = setOf("ابحث, ابحثي, ابحثوا, ابحثلي, دور, دوري, دورلي, فتش, فتشي, شوف, شوفي, شوفلي, انظر, انظري");
const ARABIC_USE = setOf("استخدم, استخدمي, تصفح, تصفحي, اسأل, اسألي");
/** "Would you look", which is an order only behind one of the words of asking for it. */
const ARABIC_WOULD_LOOK = setOf("تبحث, تبحثي, تبحثوا, تبحثلي, تدور, تدوري, تدورلي, تشوف, تشوفي, تشوفلي, البحث, بالبحث");
/** What may stand before an order, and it is still one. "كنت ابحث" and "أين ابحث" speak of the person. */
const BEFORE_ORDER = setOf("رجاء, من, فضلك, لو, سمحت, سمحتي, أرجوك, ثم, الآن, هيا, طيب, حسنا, نعم, أكيد, إذن, مرحبا, أهلا, شكرا, أيضا, يلا");
const ASKS_FOR_IT = setOf(
  "هل, يمكنك, يمكنكم, يمكن, ممكن, أن, أريد, أريدك, منك, أرجو, تستطيع, تستطيعين, تقدر, تقدري, بإمكانك, لازم, يجب, عليك, بدي, ياك, ابغاك, عايزك, عاوزك, يرجى, الرجاء, قم, قومي",
);
/** "Searching" is asked for only right behind one of these: "يمكنك البحث في الإنترنت". */
const COULD_YOU = setOf("يمكنك, يمكنكم, بإمكانك, تستطيع, تستطيعين, أرجو, يرجى, الرجاء");
const BEHIND_DOR = setOf("في, على, من, ع, عن, لي, لنا");
/** "I look", written with its hamza, is no order. */
const I_LOOK = /^[وف]?أبحث/;

/** Whether a part of an Arabic sentence is an order to look on the web: "ابحث في الإنترنت عن الطقس". */
function arabicAsks(written: string[], words: string[]): boolean {
  let order = 0;
  let polite = false;
  for (; order < words.length; order++) {
    const w = words[order]!;
    if (among(ARABIC_LOOK, w) || among(ARABIC_USE, w) || among(ARABIC_WOULD_LOOK, w)) break;
    if (among(ASKS_FOR_IT, w)) polite = true;
    else if (!among(BEFORE_ORDER, w)) return false;
  }
  if (order === words.length || I_LOOK.test(written[order]!.normalize("NFC"))) return false;
  const verb = withoutAnd(words[order]!);
  if (ARABIC_WOULD_LOOK.has(verb) !== polite || (verb === "البحث" && !COULD_YOU.has(words[order - 1]!))) return false;
  // "دور" is also a "role": it is an order only before a "for", an "in" or an "on".
  if (/^دور/.test(verb) && !BEHIND_DOR.has(words[order + 1] ?? "") && !ARABIC_ON_WEB.has(words[order + 1] ?? "")) return false;
  if (ARABIC_USE.has(verb)) return order + 1 < words.length && arabicWeb(words, order + 1, () => true);
  return words.some((_, at) => at > order && arabicWeb(words, at, (before) => ARABIC_IN.has(before)));
}

const WITHOUT = setOf("بدون, دون, بلا, بغير");
/** "Don't …": what is done with the web or a page of it, behind a "لا". */
const DO_NOT = /^(?:تبحث|تستخدم|تفتح|تدخل|تتصفح|تقرا|تزور|تزر|تلجا|ترجع|تستعن|تستعين|تسال|تذهب|تشوف|تدور|تعتمد|تنظر|تستعمل)(?:ي|وا|ه|ها)?$/;
const DOING = setOf("استخدام, استعمال, البحث, بحث, فتح, الدخول, دخول, تصفح, اللجوء, الرجوع, زيارة, قراءة, الاتصال, اتصال, الاعتماد, أن, أي, تبحث, تستخدم, في, على, من, إلى, عن, شبكة, صفحة, الصفحة, الرابط, الموقع");
/** "I want" and its like, behind a "not". */
const WANT = setOf("أريد, أريدك, أحب, أرغب, أود, بدي, ابغى, أبي, عايز, عاوز, عايزك, عاوزك");
const NOT_WANT = setOf("مابدي, مابي, مابغى, أرفض");
/** They turn round what follows: "لا تبحث إلا في الإنترنت" is a search of the web only. */
const TURNS_ROUND = setOf("إلا, سوى, فقط, بل, لكن, ولكن");
/** An "if" or a question: "لماذا لا تبحث في الإنترنت؟" asks for it. */
const ARABIC_ASKS = setOf("لماذا, ليش, ليه, هل, إذا");
/** Tells how something is: "لا يعمل الإنترنت عندي", "تطبيقات تعمل بدون إنترنت". */
const ARABIC_TELLS = setOf("أنا, نحن, عندي, عندنا, لدي, لدينا, يوجد, يعمل, تعمل, يشتغل, تشتغل, أعمل, أستطيع, يمكنني, أقدر, الموقع");

function arabicRefuses(words: string[]): boolean {
  const has = (some: Set<string>) => words.some((w) => among(some, w));
  if (has(ARABIC_ASKS)) return false;
  const leads = (w: string) => ARABIC_IN.has(w) || DOING.has(w) || WANT.has(w) || DO_NOT.test(w) || arabicNot(w) || w === "الي";
  /** The web within the next words, with nothing before it that turns it round; `linked`: with nothing but what leads to it. */
  const ahead = (at: number, most: number, linked: boolean) => {
    for (let i = at + 1; i < words.length && i <= at + most; i++) {
      if (arabicWeb(words, i, leads, true)) return i;
      if (TURNS_ROUND.has(words[i]!) || (linked && !DOING.has(words[i]!))) return -1;
    }
    return -1;
  };
  const tells = has(ARABIC_TELLS);
  const looks = has(ARABIC_LOOK);
  return words.some((word, at) => {
    const w = withoutAnd(word);
    const next = words[at + 1] ?? "";
    if (WITHOUT.has(w)) return !tells && ahead(at, 5, true) > 0;
    if (w === "عدم" || w === "بعدم") return ahead(at, 4, true) > 0;
    if (w === "بلاش" || NOT_WANT.has(w)) return ahead(at, 6, false) > 0;
    if (/^ما?ت(?:بحث|دور|ستخدم|فتح|دخل|شوف|سال)\p{L}*ش$/u.test(w)) return ahead(at, 5, false) > 0;
    if (!arabicNot(word)) return false;
    // "الإنترنت لا تستخدمه", too.
    if (DO_NOT.test(next)) return ahead(at + 1, 5, false) > 0 || (at + 2 === words.length && words.some((_, i) => i < at && i >= at - 3 && arabicWeb(words, i, () => true, true)));
    if (WANT.has(next)) return ahead(at + 1, 7, false) > 0;
    // "Not on the web", beside an order to look or alone; "الموقع ليس على الإنترنت" tells how it is.
    const web = tells ? -1 : ahead(at, 2, true);
    return web > 0 && (looks || (at === 0 && web === words.length - 1));
  });
}

// --- Both ------------------------------------------------------------------------------------------------------------------

const folded = (written: string[]) => written.map(foldText);

/** Whether a sentence holds a "not", a condition, a doubt or the person's own pages: then it allows nothing. */
export const moreDoubt = (language: MoreLanguage, written: string[]): boolean => (language === "tr" ? turkishDoubt : arabicDoubt)(folded(written));

/** Whether a part of a sentence, between two commas, is an order to look on the web. */
export const moreAsks = (language: MoreLanguage, written: string[]): boolean =>
  language === "tr" ? turkishAsks(folded(written)) : arabicAsks(written, folded(written));

/** Whether a part of a sentence, with "@" for an address, turns the web down. It holds nothing of the other languages. */
export function moreRefuses(written: string[]): boolean {
  const words = folded(written);
  if (words.some((w) => ARABIC_LETTER.test(w))) return moreLanguageOf(written) === "ar" && arabicRefuses(words);
  return (moreLanguageOf(written) === "tr" || !words.some((w) => OTHER_WORDS.has(w))) && turkishRefuses(words);
}

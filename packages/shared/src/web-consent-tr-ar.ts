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
      "نعم, أجل, أي نعم, أيوه, ايوا, بالتأكيد, أكيد, طبعا, بالطبع, حسنا, طيب, تمام, موافق, موافقة, أوكي, ماشي, ممتاز, دائما",
      "ابحث, ابحث عنه, ابحث عن ذلك, ابحث في الإنترنت, ابحث في الويب, افعل, افعل ذلك, تفضل, يمكنك ذلك",
    ),
    no: setOf(
      "لا, كلا, لا داعي, لا حاجة, لا حاجة لذلك, لا أريد, ليس الآن, مش الآن, أبدا, مطلقا, لا تبحث, لا تفعل, لا تفعل ذلك, لست موافقا, غير موافق, أرفض",
      "انس الأمر, إلغاء, ألغ, توقف, بلاش, بدون إنترنت, بلا إنترنت",
    ),
    filler: setOf("من فضلك, لو سمحت, لو سمحتي, رجاء, شكرا, شكرا لك, شكرا جزيلا, الآن"),
  },
};

/** Of the yes of these languages, what alone says nothing sure: "Ara" is a parrot, "yap" a bark, "hadi" a name, "ok" is in every language. */
const UNSURE = setOf("ara, yap, hadi, ok, okay, okey");
/** "أجّل" is "put it off", and "أجل" a yes: only the sign on the letter tells them apart, where it is written. */
const PUTS_OFF = /ج[\u064b-\u0650]*\u0651/;
/** Whether a message made only of the words above is surely meant in their language. */
export const surelyMeant = (written: string[]): boolean => written.some((word) => !UNSURE.has(foldText(word))) && !written.some((word) => PUTS_OFF.test(word));

/**
 * What takes back a yes of another language, where nothing else tells that the message goes on in Turkish or in Arabic, also as it is
 * typed in Latin letters: "yes gerek yok", "ja kalsın", "yes ba3den". They count right behind the yes, or behind a word that leads
 * to them: "Oui, cherche Yok" holds a name.
 */
const TURNS_BACK = setOf(
  "gerek, gerekmez, gerekmiyor, yok, kalsın, boşver, olmaz, istemez, arama, aramayın, bakma, bakmayın, yapma, yapmayın, vazgeçtik, bırak, kapat, unut, lazım, birazdan, yarın",
  "balash, khalas, khallas, lazem, msh, mafi, la2, hala2, ba3den, ba3dein, delwa2ti, dilwa2ti, bukra",
);
const LEADS_BACK = setOf("ama, artık, hiç, ya, ok, okay, okey, da, bir, daha, çok, bas, bes, mish, mush, mesh, mo, mu, mub, ma, la");
export function turnsBack(written: string[]): boolean {
  const words = folded(written).slice(1);
  const first = words.findIndex((word) => !LEADS_BACK.has(word));
  return first >= 0 && TURNS_BACK.has(words[first]!);
}

const folded = (written: string[]) => written.map(foldText);

const ARABIC_LETTER = /\p{Script=Arabic}/u;

/** The web with its Turkish ending, in the same word: "on", "to", "from", "of the web". */
const TURKISH_WEB = /^(?:internet(?:te|ten|e|i|teki|siz)|web(?:de|den|te|ten|e|i|deki)|google(?:da|dan|a|i|u|daki)|nette|netten|cevrimici)$/;
/**
 * Words that only Turkish has, of the languages of the app: not "ama" (she loves, in Spanish), "önce" (once) or
 * "googlela" ("Google-la", in French), nor those short enough for a name. They tell that a text is Turkish.
 */
const TURKISH_WORDS = setOf(
  "bunu, bunun, onu, onun, benim, bana, bizim, için, lütfen, nedir, nasıl, neden, niçin, niye, nerede, hangi, kadar, gibi, hakkında, olarak",
  "evet, hayır, değil, yok, istemem, istemiyorum, tamam, tabii, elbette, sakın, asla, fakat, sadece, yalnızca, sonra, şimdi, hemen",
  "araştır, araştırın, araştırır, araştırabilir, arayın, arayabilir, bakın, bakar, bakabilir, bulun, bulur, bulabilir, googlelayın, googlelar",
  "mısın, misin, musun, mısınız, misiniz, musunuz, söyle, göster, özetle, ekle, vazgeç, vazgeçtim, bekle, durdur, iptal",
  "sayfa, sayfam, sayfamda, sayfalarım, sayfalarımda, notlarım, notlarımda, listem, listeme, listemde, adresi, adresini, sitesi, sitesini, sayfası, sayfasını",
);
/** And things that people have there, with any ending: "Google Takvim'de", "google şifremi", "etkinliklerim", "takvimdeki". */
const TURKISH_THINGS = /^(?:(?:takvim|sifre|fatura|toplanti|etkinli[kg]|hesab|siparis|hatirlat|yapilacak|belge(?:s|l[ae]r|m|y))\p{L}*|\p{L}{2,}l[ae]rim(?:iz)?(?:i|[ae]|d[ae]n?)?|\p{L}{3,}[dt][ae]ki)$/u;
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
  const last = foldText(written.at(-1) ?? "");
  for (const word of written) {
    if (ARABIC_LETTER.test(word)) arabic++;
    else {
      const w = foldText(word);
      if (OTHER_WORDS.has(w)) others++;
      // "Googlea" is a Spanish order, and "nette" German and French: they count before a Turkish order that ends the sentence.
      else if (w === "googlea" || w === "nette") turkish += TURKISH_LOOK.has(last) || (last !== w && TURKISH_NOT.test(last)) ? 1 : 0;
      else if (TURKISH_WORDS.has(w) || TURKISH_WEB.test(w) || TURKISH_DONT_LOOK.test(w) || TURKISH_THINGS.test(w)) turkish++;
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
  /^(?:(?:liste|sayfa|takvim|not|defter|tablo)\p{L}*m[ae]$|zaman|hemen|yeme[kg]|ekme[kg]|almanya|almanca|osman|roma$|uzman|orman|cuma$|cumanin|sinema|uygulama|ortalama|aciklama|malzeme|firma|tema$|tamam|elma|dolma|sarma|dondurma|klima|krema|drama|kelime|isletme|mahkeme|sistem|program|marmara|kahraman)/u;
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

/** An adjective made of a verb, "that works", "that was bought", which gives the word before it to a thing: "Google'da çalışan Ayşe". */
const TURKISH_THAT = /^(?:\p{L}{2,}[ae]n|\p{L}{3,}[ae]nl[ae]r[iu]?|\p{L}{3,}m[iu]s)$/u;
/** Words that only end like one: "please", "right now", "why", "plan"… and "from", the ending. */
const NO_TURKISH_THAT = /^(?:lutfen|hemen|neden|zaten|roman|plan|insan|orman|uzman|ekran|hayvan|vegan|iran|zaman|eleman|(?!(?:gid|ed)en$)\p{L}+(?:d|[fstkchp]t)[ae]n)$/u;
/** The same wherever it stands: what came from the web, was bought, sold or loaded there, or was found or will be: "bulduğu", "alınacaklar". */
const TURKISH_CAME =
  /^(?:(?:edilen|olan|gelen|alinan|satilan|verilen|yapilan|indirilen|yuklenen|gonderilen|odenen|kaydedilen|yapan|yazan|veren)(?:l[ae]r\p{L}*)?|edilmis|kayitli|sakli|yayindaki|\p{L}+[dt][iu]g[iu](?:n(?:[iu]z)?|m(?:[iu]z)?)?|\p{L}{3,}[ae]c[ae]kl[ae]r\p{L}*)$/u;
/** What people have from the web, or put there, as theirs: "siparişimi", "ilanım", "fotoğraflarımı". */
const TURKISH_MINE =
  /^(?:(?:siparis|fatura|bilet|kargo|paket|urun|odeme|rezervasyon|abonelig|dosya|ilan|fotograf|resm|video|sifre|hesab|toplanti|etkinlig|basvuru|ev|araba|daire)\p{L}*m(?:[iu]z)?(?:[iu]n?|[ae]|d[ae]n?)?|yazim[iu]?|(?!kirmizi|temiz|temmuz|domuz|omuz)\p{L}{2,}m[iu]z(?:[iu]n?|[ae]|d[ae]n?)?|\p{L}{2,}l[ae]rim(?:iz)?(?:i|[ae]|d[ae]n?)?)$/u;

/** Whether the web only tells which thing is meant: "Google'dan gelen faturayı bul", "Google'daki iş başvurum". `after`: the words behind it. */
const turkishThing = (web: string, after: string[]): boolean =>
  (web.endsWith("ki") && after.some((w) => /^\p{L}{3,}[iu]m(?:[iu]z)?[iu]?$/u.test(w))) ||
  // "Internetten rezervasyon yapan misafir": behind a "from" it may stand further on.
  after.slice(0, /(?:den|dan|ten|tan)$/.test(web) ? undefined : 1).some((w) => TURKISH_THAT.test(w) && !NO_TURKISH_THAT.test(w)) || after.some((w) => TURKISH_CAME.test(w) || TURKISH_MINE.test(w));

/** Whether a part of a Turkish sentence is an order to look on the web: "internette ara", "Bunu Google'da arar mısın?" */
function turkishAsks(words: string[]): boolean {
  const order = words.findIndex((w, at) => TURKISH_LOOK.has(w) || (TURKISH_WOULD_LOOK.has(w) && WOULD_YOU.has(words[at + 1] ?? "")));
  if (order < 0) return false;
  const next = words[order + (TURKISH_LOOK.has(words[order]!) ? 1 : 2)];
  // Not "interneti": "interneti kapatıp" is to turn it off.
  const web = (w: string) => TURKISH_WEB.test(w) && !/(?:[biu]|siz)$/.test(w.replace(/teki$|deki$|daki$/, ""));
  if (next !== undefined && !AFTER_ORDER.has(next) && !web(next)) return false;
  /** "To the web" goes with "look", and "from Google", with something behind it, is where somebody is: "Google'dan Ahmet'i ara". */
  const leads = (w: string, at: number) =>
    /^(?:internete|webe|googlea)$/.test(w) ? /^(?:bak|gir)/.test(words[order]!) : w !== "googledan" || at + 1 >= order || ["bunu", "onu", "sunu", "bir"].includes(words[at + 1]!);
  return words[order]!.startsWith("googlela") || words.some((w, at) => web(w) && leads(w, at) && !turkishThing(w, words.slice(at + 1, at + 20)));
}

/** What is done with the web or a page of it, as the stem of a verb. */
const STEM = "(?:ara|arastir|bak|kullan|gir|git|ac|oku|sor|basvur|danis|baglan|cik|yararlan|faydalan|gez|dolas|incele|tara|karistir|bulas|bulastir|(?:arama|arastirma) yap|ziyaret et|(?:dahil|kontrol) et|eris|sorgula|(?:bilgi|veri|bir sey|hicbir sey) (?:al|getir|cek|topla)|getir|(?:alinti|sorgu) yap)";
/** Its "don't", in every form that is an order or a wish. Not "-ma" alone, which is also a noun: "arama" is a search. */
const DONT_ENDINGS =
  "(?:(?:[iu]?[ln])?m[ae](?:y[iu]n(?:[iu]z)?|s[iu]n(?:l[ae]r)?|d[ae]n|y[ae]l[iu]m|y[ae]c[ae]ks[iu]n(?:[iu]z)?|m[ae]l[iu]\\p{L}*|m[ae]n[iu](?:z[iu])? ist\\p{L}+|s[ae]n(?:[iu]z)?|n[iu](?:z[iu])? (?:istem|yasakl)\\p{L}+|k istem\\p{L}+|y[iu] istem\\p{L}+|y[ae]r[ae]k|y[iu]ver(?:in)?|zs[ae]n(?:[iu]z)? (?:sevin|iyi|memnun|mutlu|daha|cok)\\p{L}*))";
/** One word that is surely such a "don't". "Okuma" and "arama" alone aren't: they are nouns, and names. */
const TURKISH_DONT_LOOK = /^(?:(?:bak|ac|gir|git|kullan)m[ae]|(?:ara|arastir|bak|kullan|gir|git|ac|oku|sor)m[ae](?:y[iu]n(?:[iu]z)?|s[iu]n|d[ae]n|y[ae]l[iu]m|y[ae]c[ae]ks[iu]n(?:[iu]z)?|m[ae]\p{L}*))$/u;
/** The web, or an address ("@", see web-consent.ts), with the few words that may stand before the verb; "internet faturası" is another thing. */
const WEB_BEFORE =
  "(?:(?:internet(?:te|ten|e|i|teki)|web(?:de|den|te|ten|e|i)|google(?:da|dan|a|i|u)|nette|netten|nete|online|cevrimici|@)(?: (?!(?:ara|arastir|bak|bul|kullan|ac|oku|ve|ama|degil|sadece|yalniz|yalnizca|neden|nasil|diye|icin)(?!\\p{L}))\\p{L}+){0,3}" +
  "|(?:internet|web|google)(?: (?:sayfa|site|uzerinde)\\p{L}*)?(?: (?:hic|sakin|lutfen|asla|kesinlikle))?)";
const THE_WEB = "(?:internet(?:te|ten|e|i)|web(?:de|den|te|ten|e|i)|google(?:da|dan|a|i|u)|netten|nette|nete)";
const TURKISH_REFUSES = [
  // "İnternete bakmayacaksın", "interneti kullanmanı istemiyorum"
  new RegExp(`(?<![\\p{L}\\p{N}])${WEB_BEFORE} ${STEM}${DONT_ENDINGS}(?!\\p{L})`, "u"),
  // "İnternete bakma": only at the end, or before where to look instead; "internet kullanma kılavuzu" is a manual.
  new RegExp(`(?<![\\p{L}\\p{N}])${WEB_BEFORE} (?!(?:arama|arastirma)(?:$| (?!yap)))${STEM}m[ae](?=$| (?:lutfen|sadece|yalniz|yalnizca|sayfa|notlar|liste|sakin|artik|hic|da|de|ama)(?!\\p{L}))`, "u"),
  // "İnternette arama" is a "don't search", "web arama" the name of a search.
  /(?<!\p{L})(?:internet(?:te|ten)|web(?:de|den)|google(?:da|dan)|nette|netten)(?: (?:hic|sakin|lutfen|asla|bunu|onu|sunu|(?:hic)?bir sey|benim icin))? (?:arama|arastirma)$/u,
  // The other way round, as it is spoken: "bakma internete"
  new RegExp(`^(?:(?:hic|sakin|lutfen|asla) )?${STEM}m[ae](?:y[iu]n(?:[iu]z)?)? (?:internet(?:te|ten|e|i)|web(?:de|den|e|i)|google(?:da|dan|a|i))(?!\\p{L})`, "u"),
  /(?<!\p{L})(?:internet|web|google)(?:i)? (?:istem\p{L}+|olmasin)(?!\p{L})/u,
  // "İnternete gerek yok", "internette aramana gerek yok"; "… gerek yok mu?" asks.
  new RegExp(`(?<!\\p{L})${THE_WEB}(?: (?:hic|artik|simdi|su an|yap\\p{L}*|(?:ara|arastir|bak|gir|kullan|sor|cik)m[ae]\\p{L}*)){0,4} (?:(?:gerek|luzum|ihtiyac) (?:yok|kalmadi)|gerekmez|gerekmiyor|gereksiz|yasak|(?:gerek|gerekli|lazim|sart|zorunda) degil(?:s[iu]n(?:[iu]z)?)?)(?!\\p{L}| m[iu])`, "u"),
  // "İnternetten uzak dur", "internette arama yapmaktan kaçın", "internete bakmak yok", "internette aramayı bırak"
  new RegExp(`(?<!\\p{L})${THE_WEB} (?:uzak (?:dur|kal)|kacin|(?:(?:arama|arastirma) )?\\p{L}+m[ae](?:kt[ae]n (?:kacin|vazgec)|k (?:yok|yasak)|y[iu] (?:birak|kes|kapat|durdur))|(?:rahat )?(?:birak|kapat|bosver|unut)$)`, "u"),
  /^(?:internet|web|google)(?: (?:falan|filan|mugle))? (?:yok|degil|yasak)(?!\p{L}| m[iu])/u,
  // "Web araması yapma", "internet bağlantısı kullanma", "çevrimdışı yanıtla"
  /(?<!\p{L})(?:internet|web|google) (?:arama|baglanti|erisim)s[iu]\p{L}* (?:(?:yap|kullan|ac|baslat)m[ae](?:$|y[iu]n|d[ae]n)|istem\p{L}+|ol(?:masin|madan)|gerekmez|gerekmiyor|(?:gerek|luzum|ihtiyac) yok(?! m[iu]))/u,
  /(?<!\p{L})(?:cevrimdisi|offline) (?:cevapla|yanitla|kal|ara|bak|soyle)(?!\p{L})/u,
  // "Google'lama", "googlelamadan"; "googlelama sonuçları" are results.
  /(?<!\p{L})googlela(?:ma(?=$| (?:lutfen|sadece|yalniz))|may[iu]n|masana|madan|mana (?:gerek|luzum) yok)(?!\p{L})/u,
  // "İnternet yerine notlarıma bak"
  /(?<!\p{L})(?:internet|web|google) yerine(?!\p{L})/u,
];
/** What needs no web, instead of an answer that is to do without: "Bu uygulama için internete gerek yok". */
const TURKISH_NEEDS_NONE = /(?<!\p{L})(?:uygulama|oyun|program|cihaz|alet|telefon|hizmet)\p{L}*/u;
/** The web left out, unless it is of what works so: "internetsiz çalışan uygulamalar". */
const TURKISH_NO_WEB = /(?<!\p{L})(?:(?:internet|google|web|net)s[iu]z|(?:internet|web|google) ol(?:madan|maksizin))(?!\p{L})/u;
const TURKISH_WORKS = /(?<!\p{L})(?:calis|isle)\p{L}*/u;
/** "Not on the internet", beside an order to look or alone: "bu internette değil" tells how something is. */
const TURKISH_NOT_THERE = /(?<!\p{L})(?:internet(?:te|ten|e)|web(?:de|den|e)|google(?:da|dan|a)) degil(?!\p{L})/u;

function turkishRefuses(words: string[]): boolean {
  const text = words.join(" ");
  if (TURKISH_REFUSES.some((refuses) => refuses.test(text))) return !(TURKISH_NEEDS_NONE.test(text) && /(?<!\p{L})(?:gerek|luzum|ihtiyac|lazim|sart)/u.test(text));
  if (TURKISH_NO_WEB.test(text)) return !TURKISH_WORKS.test(text);
  return TURKISH_NOT_THERE.test(text) && (words.length === 2 || words.some((w) => TURKISH_LOOK.has(w)));
}

// --- Arabic ---------------------------------------------------------------------------------------------------------------

const ARABIC_NOT = setOf(
  "لا, لم, لن, لما, ما, ليس, ليست, ليسوا, لست, لسنا, غير, بدون, دون, بلا, عدم, كلا, مش, مو, موش, مب, بلاش, أبدا, مطلقا, أرفض, نرفض",
  "ماله, مالها, مابدي, مابي, مابغى, مافي, مافيش, مفيش, ماعدا, ماهو, ممنوع",
);
/** "Don't", typed in one word: "لاتبحث". "لاتينية" is Latin. */
const ARABIC_JOINED_NOT = /^[وف]?لات(?:بحث|دور|ستخدم|ستعمل|فتح|دخل|تصفح|سال|رجع|شوف|روح|فعل|فتش)\p{L}*$/u;
/** An Arabic word that may be a "not", also with "and", "so" or "with" written onto it, or around the verb as in Egypt: "ماتبحثش". */
const arabicNot = (w: string) => ARABIC_JOINED_NOT.test(w) || ARABIC_NOT.has(w) || (/^[وفب]/.test(w) && ARABIC_NOT.has(w.slice(1))) || /^[وف]?ما?ت\p{L}{2,}ش$/u.test(w);
/** Without an "and" or a "so" written onto it. */
const withoutAnd = (w: string) => (/^[وف]\p{L}{2}/u.test(w) ? w.slice(1) : w);
/** Whether a word is one of some, also with an "and" or a "so" written onto it. */
const among = (some: Set<string>, w: string) => some.has(w) || some.has(withoutAnd(w));
/** A "but", an "if", a "when", a "maybe", a "later", a "wait", "ask me" and "instead of". */
const ARABIC_DOUBT = setOf(
  "لكن, لكنني, بس, إلا, سوى, بدلا, بدل, عوضا, باستثناء, إذا, لو, عند, عندما, كلما, قبل, ربما, لاحقا, بعدين, انتظر, انتظري, لحظة, دقيقة",
  "توقف, قف, إلغاء, ألغ, انس, اسألني, اسأليني, استأذن, استأذني, تراجع, منذ, إياك, تجنب, تجنبي, احذر, احذري, اوعى, اوعي, ابتعد, ابعد, أوقف, وقف",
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
  // "إياك والإنترنت": an "and" may stand on it where it is turned down.
  const w = bare && ARABIC_WEB.has(withoutAnd(words[at]!)) ? withoutAnd(words[at]!) : words[at]!;
  if (w === "@") return true;
  const after = words[at + 1] ?? "";
  if (ARABIC_OTHER.has(after) || (/^ال/.test(after) && !NO_ADJECTIVE.has(after))) return false;
  if (ARABIC_ON_WEB.has(withoutAnd(w)) || (bare && ARABIC_TO_WEB.has(w))) return true;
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

/** "That", "which", also as it is spoken and typed: what stands between it and the web is said of a thing. */
const ARABIC_THAT = setOf("الذي, التي, الذين, اللذان, اللتان, اللي, يلي, مين");
/** "That I found", "that came to me", without a "that": "ابحث عن وصفة وجدتها على الإنترنت". */
const ARABIC_I_DID = /(?:(?:ت|نا)(?:ها|ه|هم|هن|هما)|تني|جاني|وصلني)$/;
/** "My" and "our" are letters at the end of a word; many other words end so, mostly behind an article or another word. */
const ARABIC_MINE = /^(?!ال)\p{L}{2,}(?:ي|نا)$/u;
const NO_ARABIC_MINE = setOf("محامي, مقاهي, نادي, أغاني, مباني, كراسي, أراضي, معاني, شواطئ, نوادي, مطاعم, كورونا, فيينا, غينيا, لي, لنا");
/** "Of", "of mine", as it is spoken: "النت بتاع البيت" is the line at home. */
const ARABIC_OF = setOf("بتاع, بتاعي, بتاعنا, بتاعتي, بتاعك, تبع, تبعي, تبعنا, حق, حقي, حقنا, حقت, مال, مالي, تاع, ديال, عندي, عندنا, اللي, الذي");

/** Whether the web only tells which thing is meant: "ابحث عن الصفحة التي وجدتها على الإنترنت". `at`: where it stands. */
function arabicThing(written: string[], words: string[], order: number, at: number): boolean {
  // So far from its order it is about something else, too.
  if (ARABIC_OF.has(words[at + 1] ?? "") || at - order > 20) return true;
  const joined = ARABIC_ON_WEB.has(withoutAnd(words[at]!));
  const from = joined ? at : words[at - 1] === "شبكه" ? at - 2 : at - 1;
  const between = words.slice(order + 1, from);
  // "Look for the orders from the web", "the bookings over the web": it is how they came.
  if (!joined && ["من", "عبر"].includes(withoutAnd(words[from]!)) && between.some((w) => w !== "لي" && w !== "لنا")) return true;
  return between.some(
    (w, i) =>
      ARABIC_THAT.has(w) ||
      // "الي" is typed for "that", too; "to" ends in "ى".
      /^[اإ]لي$/.test(written[order + 1 + i]!.normalize("NFC")) ||
      ARABIC_I_DID.test(written[order + 1 + i]!.normalize("NFC").replace(/[\u064b-\u0652]/g, "")) ||
      /^(?!ال)\p{L}{2,}(?:تي|(?<=\p{L}{3})نا)$/u.test(w) ||
      (ARABIC_MINE.test(w) && !NO_ARABIC_MINE.has(w) && (["عن", "علي"].includes(between[i - 1] ?? "") || /^(?:موقعي|حسابي|ايميلي|صاحبي|صديقي|اخي|امي|ابني|زوجي|مديري)$/.test(w))) ||
      // "The pictures kept in Google": an article on the thing and on what was done with it.
      (i === between.length - 1 && /^ال(?:م\p{L}{3,}|قادم\p{L}*|وارد\p{L}*)$/u.test(w) && /^ال/.test(between[i - 1] ?? "")),
  );
}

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
  return words.some((_, at) => at > order && arabicWeb(words, at, (before) => ARABIC_IN.has(before)) && !arabicThing(written, words, order, at));
}

const WITHOUT = setOf("بدون, دون, بلا, بغير");
/** "Don't …": what is done with the web or a page of it, behind a "لا". */
const DO_NOT = /^(?:تبحث|تستخدم|تفتح|تدخل|تتصفح|تقرا|تزور|تزر|تلجا|ترجع|تستعن|تستعين|تسال|تذهب|تشوف|تدور|تعتمد|تنظر|تستعمل|تتصل|تروح|تطلع|تفتش|تبص|تاخذ|تجيب|تجلب|تحاول|تلف|تخش)(?:ي|وا|ه|ها|لي|لنا)?$/;
/** The same with the "sh" that ends it in Egypt and elsewhere, behind a "ما" of its own: "ما تدورش". */
const DO_NOT_SH = /^ت\p{L}{2,}ش$/u;
/** "Don't google", with the "not" in front or written onto it. */
const DO_NOT_GOOGLE = /^ت(?:جوجل|قوقل|غوغل)\p{L}*$/u;
/** "No need to", "you needn't", behind a "not". */
const NO_NEED = setOf("داعي, حاجة, ضرورة, ضروري, ضروريا, لازم, لازما, يحتاج, محتاج, يلزم, ينبغي, يجب, عليك, أحتاج, نحتاج, فائدة, أسمح, أوافق, أقبل, مسموح, مسموحا, يسمح");
/** "Beware of", "stay away from", "stop": they need no "not". Behind a "stop" comes what is to stop, as "توقف الإنترنت" tells of an outage. */
const KEEP_OFF = setOf("إياك, إياكي, تجنب, تجنبي, احذر, احذري, اوعى, اوعي, اوعك, ابتعد, ابتعدي, ابعد, ابعدي, يمنع, ممنوع, بعيد, بعيدا, اترك, اتركي, دع, دعك, استغن, استغني, سيب, سيبك, انس, انسى, بدلا, بدل");
const STOP = setOf("توقف, توقفي, أوقف, أوقفي, وقف, وقفي, بطل, بطلي, كف, امتنع");
/** "To the web", in one word. It tells where not to go: "لا تروح للنت". */
const ARABIC_TO_WEB = setOf("للإنترنت, للانترنيت, للنت, للويب, لجوجل, لغوغل, لقوقل");
const DOING = setOf("استخدام, استعمال, البحث, بحث, فتح, الدخول, دخول, تصفح, اللجوء, الرجوع, زيارة, قراءة, الاتصال, اتصال, الاعتماد, أن, أي, تبحث, تستخدم, في, على, من, إلى, عن, شبكة, صفحة, الصفحة, الرابط, الموقع");
/** "I want" and its like, behind a "not". */
const WANT = setOf("أريد, أريدك, نريد, أحب, أرغب, أود, ودي, بدي, بدنا, ابغى, ابغاك, أبي, ابيك, نبي, عايز, عاوز, عايزك, عاوزك, عايزاك, عاوزاك, عايزة, عاوزة");
const NOT_WANT = setOf("مابدي, مابي, مابغى, مابيك, مابغاك, بديش, مابديش, مبديش, أرفض");
/** They turn round what follows: "لا تبحث إلا في الإنترنت" is a search of the web only. */
const TURNS_ROUND = setOf("إلا, سوى, فقط, بل, لكن, ولكن");
/** An "if" or a question: "لماذا لا تبحث في الإنترنت؟" asks for it. */
const ARABIC_ASKS = setOf("لماذا, ليش, ليه, هل, إذا");
/** Tells how something is: "لا يعمل الإنترنت عندي", "تطبيقات تعمل بدون إنترنت". */
const ARABIC_TELLS = setOf("أنا, نحن, عندي, عندنا, لدي, لدينا, يوجد, يعمل, تعمل, يشتغل, تشتغل, أعمل, أستطيع, يمكنني, أقدر, الموقع");

function arabicRefuses(words: string[]): boolean {
  const has = (some: Set<string>) => words.some((w) => among(some, w));
  // "هل يمكنك الإجابة بدون إنترنت؟" is a request.
  if (has(ARABIC_ASKS) && !/^(?:هل )?(?:يمكنك|ممكن|تستطيع|تقدر)/.test(words.join(" "))) return false;
  const leads = (w: string) => ARABIC_IN.has(w) || DOING.has(w) || WANT.has(w) || DO_NOT.test(w) || ARABIC_JOINED_NOT.test(w) || arabicNot(w) || KEEP_OFF.has(w) || NOT_WANT.has(w) || NO_NEED.has(w) || DO_NOT_SH.test(w) || w === "الي" || /^لل?(?:بحث|رجوع|دخول|استخدام)$/.test(w);
  /** The web within the next words, with nothing before it that turns it round; `linked`: with nothing but what leads to it. */
  const ahead = (at: number, most: number, linked: boolean) => {
    for (let i = at + 1; i < words.length && i <= at + most; i++) {
      if (arabicWeb(words, i, leads, true)) return i;
      if (TURNS_ROUND.has(words[i]!) || (linked && !among(DOING, words[i]!) && !DO_NOT.test(words[i]!))) return -1;
    }
    return -1;
  };
  const looks = has(ARABIC_LOOK);
  /** "In my notes", which beside a "not on the web" says where to look instead. */
  const inOwn = words.some((w, i) => (ARABIC_OWN.has(w) && among(ARABIC_IN, words[i - 1] ?? "")) || (/^ب/.test(w) && ARABIC_OWN.has(w.slice(1))));
  // "Look at mine, not on the web": then "at mine" tells nothing.
  const tells = words.some((w) => among(ARABIC_TELLS, w) && !(looks && /^عند(?:ي|نا)$/.test(w)));
  // "الإنترنت لا", and "offline" with an order to look.
  if (words.length === 2 && words[1] === "لا" && ARABIC_WEB.has(words[0]!)) return true;
  // "البحث في الإنترنت ممنوع", "النت مش مسموح"
  if (/(?:^| )(?:ممنوع|(?:غير|مش|مو) مسموح)$/.test(words.join(" ")) && (ARABIC_WEB.has(words[0]!) || (DOING.has(words[0]!) && words.some((_, at) => at > 0 && arabicWeb(words, at, () => true))))) return true;
  if (words.includes("اوفلاين")) return looks || words.length === 1;
  return words.some((word, at) => {
    const w = withoutAnd(word);
    const next = words[at + 1] ?? "";
    if (WITHOUT.has(w) || (w === "غير" && words[at - 1] === "من")) return !tells && ahead(at, 5, true) > 0;
    if (KEEP_OFF.has(w)) return ahead(at, 5, true) > 0;
    // Read as it is written: without its first letter "وقف" is another word.
    if (STOP.has(w) || STOP.has(word)) return ahead(at, 5, true) > at + 1;
    // "ألا" is "not to"; without its hamza it is written like an "except", which has no verb behind it.
    if (w === "الا" && at > 0 && !words.slice(Math.max(0, at - 6), at).some(arabicNot) && DO_NOT.test(next)) return ahead(at + 1, 5, false) > 0;
    if (/^ما?ت(?:جوجل|قوقل|غوغل)\p{L}*ش$/u.test(w)) return true;
    if (ARABIC_JOINED_NOT.test(word)) return ahead(at, 5, false) > 0;
    if (w === "عدم" || w === "بعدم") return ahead(at, 4, true) > 0;
    if (w === "بلاش" || NOT_WANT.has(w)) return ahead(at, 6, false) > 0;
    if (/^ما?ت(?:بحث|دور|ستخدم|فتح|دخل|شوف|سال)\p{L}*ش$/u.test(w)) return ahead(at, 5, false) > 0;
    if (!arabicNot(word)) return false;
    // "الإنترنت لا تستخدمه", too.
    if (DO_NOT_GOOGLE.test(next)) return true;
    if (words.slice(at + 1, at + 4).some((one) => NO_NEED.has(one))) return !tells && ahead(at + 1, 7, false) > 0;
    if (DO_NOT.test(next) || DO_NOT_SH.test(next)) return ahead(at + 1, 5, false) > 0 || (at + 2 === words.length && words.some((_, i) => i < at && i >= at - 3 && arabicWeb(words, i, () => true, true)));
    if (WANT.has(next)) return ahead(at + 1, 7, false) > 0;
    // "Not on the web", beside an order to look or alone; "الموقع ليس على الإنترنت" tells how it is.
    const web = tells ? -1 : ahead(at, 2, true);
    return web > 0 && (looks || inOwn || (at === 0 && web === words.length - 1));
  });
}

// --- Both ------------------------------------------------------------------------------------------------------------------

/** Whether a sentence holds a "not", a condition, a doubt or the person's own pages: then it allows nothing. */
export const moreDoubt = (language: MoreLanguage, written: string[]): boolean => (language === "tr" ? turkishDoubt : arabicDoubt)(folded(written));

/** For later, or said by somebody else: "yarın hatırlat", "ذكرني", "patron dedi ki". Then an order in the sentence isn't one to the assistant now. */
const NOT_NOW = /^(?:hatirlat\p{L}*|animsat\p{L}*|dedi(?:ler)?|diyor(?:lar)?|demis|soyledi|soyluyor|yaziyor|yazmis|[وف]?(?:ت|ا)?(?:ذكر|فكر|نبه)(?:ي)?(?:ني|نا)|قال(?:ت|وا)?|[يت]قول)$/u;
/** Words to write something down; a part of a few words that has one says what the next is: "Görev ekle, …", "أضف مهمة، …". */
const WRITES_DOWN = setOf(
  "ekle, ekler, yaz, yazar, kaydet, not, notu, görev, görevi, yapılacak, yapılacaklar, başlık, başlığı",
  "أضف, ضف, اكتب, اكتبي, سجل, سجلي, دون, دوّن, أنشئ, مهمة, ملاحظة, عنوان, العنوان, تذكير",
);

/** Whether a sentence, given as its parts between commas, holds an order to look on the web. */
export function moreAsks(language: MoreLanguage, parts: string[][]): boolean {
  const all = parts.map(folded);
  if (all.some((words) => words.some((w) => NOT_NOW.test(w)))) return false;
  const until = all.findIndex((words) => words.length <= 4 && words.some((w) => WRITES_DOWN.has(w)));
  return parts.slice(0, until < 0 ? parts.length : until + 1).some((written, at) => (language === "tr" ? turkishAsks(all[at]!) : arabicAsks(written, all[at]!)));
}

/** Whether a part of a sentence, with "@" for an address, turns the web down. It holds nothing of the other languages. */
export function moreRefuses(written: string[]): boolean {
  const words = folded(written);
  if (words.some((w) => ARABIC_LETTER.test(w))) return moreLanguageOf(written) === "ar" && arabicRefuses(words);
  return (moreLanguageOf(written) === "tr" || !words.some((w) => OTHER_WORDS.has(w))) && turkishRefuses(words);
}

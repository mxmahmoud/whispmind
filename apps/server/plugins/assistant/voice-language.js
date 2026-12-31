// Which of the app's languages something was said in, where the service that understands speech was told none: what it names itself,
// else a careful look at the text, by its letters and by the small words that every sentence has. Unsure, nothing is said: what
// follows (the voice, its sentences, the words that apply or refuse) then goes on in the language used before.

/** The app's languages, as a service may name them: by a code ("de", "de-DE") or in English, as OpenAI's Whisper does ("german"). */
const NAMES = { en: "english", fr: "french", de: "german", es: "spanish", it: "italian", tr: "turkish", ar: "arabic" };

/** The small words of each, with those of a few neighbours that would else be taken for one of them ("nl", "pt"). */
const WORDS = {
  en: "the a an and or but of to in on at for from with without by is are was were be been am i you he she it we they my your his her its our their this that these those what which who when where how why not don't doesn't didn't can can't could will would should shall do does did have has had there here if then than as so all any some no yes yeah please thanks comment me him them up out about into just also it's i'm that's let's add make show tell give next today tomorrow yesterday",
  de: "der die das den dem des ein eine einen einem einer eines und oder aber von zu zum zur im in an am auf für aus mit ohne bei ist sind war waren sein bin bist ich du er sie es wir ihr mein meine meinen dein deine unser dieser diese dieses diesen was welche welcher wer wann wo wie warum nicht kein keine keinen kann kannst könnte könntest will würde soll sollte habe hast hat haben hatte wird werden wurde da hier wenn dann als so alle alles noch nein ja bitte mir mich dir dich uns ihn ihm auch nur schon per sich nach vor über unter bis mal doch gibt mach mache heute morgen gestern guten gute danke",
  fr: "le la les l' un une des du de d' et ou mais à au aux en dans sur pour par avec sans est sont était être suis es je j' tu il elle on nous vous ils elles mon ma mes ton ta tes son sa ses notre votre leur ce cet cette ces c' qu' que qui quoi quel quelle quand où comment pourquoi ne pas n' s' peux peut pouvez voudrais veux faut fais fait faire ai as a avez avons ont avait y si alors tout tous toute toutes plus oui non moi toi lui aussi déjà chez entre ajoute montre merci bonjour aujourd'hui demain hier ça comme",
  es: "el la los las lo un una unos unas y e o pero de del a al en con sin por para es son era eran ser soy eres está están estoy yo tú él ella nosotros ellos mi mis tu tus su sus nuestro este esta esto estos estas ese esa eso qué que quién cuál cuándo cuando dónde donde cómo como no puede puedes puedo quiero hay he ha has han había si sí entonces todo todos toda todas más muy también ya me te se nos le les entre hasta desde sobre añade muestra dime gracias hola hoy mañana ayer bien favor así hazlo mes",
  it: "il lo la i gli le l' un uno una un' e ed o ma di del della dei delle dello degli d' a al alla ai alle da dal dalla in nel nella nei con senza su sul sulla per tra è sono era erano essere sei io tu lui lei noi voi loro mio mia miei tuo tua suo sua nostro questo questa questi queste quello quella che chi cosa quale quando dove come perché non può puoi posso voglio c'è ho hai ha abbiamo hanno aveva se sì allora tutto tutti tutta tutte più molto anche già mi ti si ci vi aggiungi mostra dimmi grazie ciao oggi domani ieri bene viene vengono prima dopo ogni favore così fai",
  tr: "bir bu şu o ve veya ya da de ama ile için gibi kadar göre mi mı mu mü ne nasıl neden niçin nerede nereye kim kaç hangi ben sen biz siz onlar bana sana ona bize beni seni onu benim senin onun bizim var yok değil evet hayır lütfen çok daha en her hiç bütün tüm hepsi şimdi sonra önce bugün yarın dün mısın misin musun müsün olarak olan oldu olur ise diye ekle göster yap et söyle teşekkürler merhaba tamam son öyle böyle",
  nl: "het een niet van ik je jij wij jullie zijn deze dit wat wie waar hoe waarom maar ook nog naar voor met aan op te geen kan wil heb heeft worden wordt en de dat is zou moet graag vandaag morgen gisteren",
  pt: "o os as um uma uns não é são eu você ele ela nós eles meu minha seu sua este esta isso isto em no na nos nas do da dos das com sem por para que quem qual quando onde como porque mas também já mais muito está estão tem ter foi hoje amanhã ontem obrigado olá sim",
};
/** Words that show their language even alone. Not those that others borrow, such as "merci" and "ciao" in German, or "okay" anywhere. */
const ALONE = {
  en: "yes yeah please thanks hello apply",
  de: "ja nein bitte danke hallo übernehmen abbrechen",
  fr: "oui bonjour appliquer annuler",
  es: "sí gracias hola aplicar cancelar",
  it: "sì grazie buongiorno applica annulla",
  tr: "evet hayır lütfen teşekkürler merhaba günaydın tamam olur uygula iptal",
};
/** Letters that only one of the app's languages writes. */
const LETTERS = { de: /[äß]/, es: /ñ/, tr: /[ğış]/, fr: /[êëœ]/, it: /[ìò]/ };
/** Letters of the Latin alphabet that none of them writes: another language. */
const ELSEWHERE = /[ãõåøæłńśźżčřšžěůőűđðþățșķļņģīēāų]/;
/** Arabic letters, and those that only its neighbours write (Persian, Urdu, Kurdish). */
const ARABIC = /[\u0621-\u064a]/g;
const NOT_ARABIC = /[\u067e\u0686\u0698\u06a9\u06af\u06cc\u0679\u0688\u0691\u06ba\u06be\u06c1\u06d2\u06ce\u06c6]/;

const KNOWN = Object.entries(WORDS).map(([code, words]) => [code, new Set(`${words} ${ALONE[code] ?? ""}`.trim().split(" "))]);
/** From so many words on, a text shows its language by itself; with fewer, each of them has to be one of that language. */
const ENOUGH = 4;

const wordsOf = (text) => text.replace(/[’ʼ`´]/g, "'").toLocaleLowerCase("en").match(/[\p{L}\p{M}]+(?:'[\p{L}\p{M}]+)*/gu) ?? [];
/** "l'heure" is a small word and another one; "don't" is one. */
const parts = (word) => (KNOWN.some(([, words]) => words.has(word)) ? [word] : word.split(/(?<=')/));

/** The language of a text, as one of the app's codes; null when that isn't sure. */
export function languageIn(text) {
  const plain = String(text ?? "").normalize("NFC");
  const letters = plain.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return null;
  const arabic = plain.match(ARABIC)?.length ?? 0;
  if (arabic > letters / 2) return NOT_ARABIC.test(plain) ? null : "ar";
  const lower = plain.toLocaleLowerCase("en").replace(/i\u0307/g, "i");
  if ((plain.match(/\p{Script=Latin}/gu)?.length ?? 0) < letters * 0.8 || ELSEWHERE.test(lower)) return null;

  // Only Spanish begins a question or a call with a mark.
  if (/[¿¡]/.test(plain)) return "es";
  const words = wordsOf(plain.replace(/İ/g, "i")).flatMap(parts);
  if (words.length === 1) return Object.keys(ALONE).find((code) => ALONE[code].split(" ").includes(words[0])) ?? null;
  const scores = KNOWN.map(([code, known]) => {
    const hits = words.filter((word) => known.has(word));
    const lettered = words.filter((word) => !known.has(word) && LETTERS[code]?.test(word)).length;
    // A word that several of them have says little.
    const own = hits.reduce((sum, word) => sum + 1 / KNOWN.filter(([, other]) => other.has(word)).length, 0);
    return { code, hits: hits.length + lettered, score: own + lettered * 0.6 };
  }).sort((a, b) => b.score - a.score);
  const [first, second] = scores;
  if (!Object.hasOwn(NAMES, first.code)) return null;
  if (words.length < ENOUGH) return first.hits === words.length && first.score >= 1 && first.score >= second.score * 2 ? first.code : null;
  return first.score >= 1.5 && first.score >= second.score * 1.5 && first.hits >= words.length / 6 ? first.code : null;
}

/** What a service names, as one of the app's codes or "other"; null when it names none. */
function named(language) {
  const said = typeof language === "string" ? language.trim().toLowerCase() : "";
  if (!said || /^(?:und|unknown|auto|none|null)$/.test(said)) return null;
  return Object.keys(NAMES).find((code) => said === NAMES[code] || said.split(/[-_]/)[0] === code) ?? "other";
}

/**
 * The language of what was heard: one of the app's codes, "other" when the service names one the app doesn't speak, or null when
 * nobody is sure. A whole sentence says it better than a service that always names the same one; of a word or two, the service has to
 * say the same as the text.
 */
export function heardLanguage(says, text) {
  const service = named(says);
  if (service === "other") return service;
  const seen = languageIn(text);
  if (!service || !seen || service === seen) return service ?? seen;
  return wordsOf(text).length >= ENOUGH ? seen : null;
}

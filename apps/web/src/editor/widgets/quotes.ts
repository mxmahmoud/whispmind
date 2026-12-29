import type { Locale } from "@whispmind/shared";

/**
 * The quotes of the widget "Quote of the day", old enough to be quoted freely, in every language of the interface.
 */
interface Quote {
  text: Record<Locale, string>;
  /** Who said it: the English name, and those of the languages that write it differently. */
  by: Partial<Record<Locale, string>> & { en: string };
}

export const QUOTES: readonly Quote[] = [
  {
    text: {
      en: "It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.",
      fr: "Ce n'est pas parce que les choses sont difficiles que nous n'osons pas, c'est parce que nous n'osons pas qu'elles sont difficiles.",
      de: "Nicht weil es schwer ist, wagen wir es nicht, sondern weil wir es nicht wagen, ist es schwer.",
      es: "No es que las cosas sean difíciles y por eso no nos atrevamos; es que no nos atrevemos y por eso son difíciles.",
      it: "Non è perché le cose sono difficili che non osiamo, è perché non osiamo che sono difficili.",
      tr: "İşler zor olduğu için cesaret edemiyor değiliz; cesaret edemediğimiz için işler zor.",
      ar: "لا نُحجم عن الأمور لأنها صعبة، بل هي صعبة لأننا نُحجم عنها.",
    },
    by: { en: "Seneca", fr: "Sénèque", es: "Séneca", ar: "سينيكا" },
  },
  {
    text: {
      en: "If one does not know to which port one is sailing, no wind is favorable.",
      fr: "Il n'est pas de vent favorable pour celui qui ne sait où il va.",
      de: "Wer nicht weiß, welchen Hafen er ansteuert, für den ist kein Wind der richtige.",
      es: "Ningún viento es favorable para quien no sabe a qué puerto se dirige.",
      it: "Nessun vento è favorevole per chi non sa a quale porto è diretto.",
      tr: "Hangi limana gideceğini bilmeyene hiçbir rüzgâr yaramaz.",
      ar: "من لا يعرف إلى أي ميناء يبحر فلا ريح تواتيه.",
    },
    by: { en: "Seneca", fr: "Sénèque", es: "Séneca", ar: "سينيكا" },
  },
  {
    text: {
      en: "We suffer more often in imagination than in reality.",
      fr: "Nous souffrons plus souvent en imagination que dans la réalité.",
      de: "Wir leiden öfter in der Vorstellung als in der Wirklichkeit.",
      es: "Sufrimos más a menudo en la imaginación que en la realidad.",
      it: "Soffriamo più spesso nell'immaginazione che nella realtà.",
      tr: "Gerçekte olduğundan çok hayalimizde acı çekeriz.",
      ar: "نتألم في الخيال أكثر مما نتألم في الواقع.",
    },
    by: { en: "Seneca", fr: "Sénèque", es: "Séneca", ar: "سينيكا" },
  },
  {
    text: {
      en: "The happiness of your life depends upon the quality of your thoughts.",
      fr: "Le bonheur de ta vie dépend de la qualité de tes pensées.",
      de: "Das Glück deines Lebens hängt von der Beschaffenheit deiner Gedanken ab.",
      es: "La felicidad de tu vida depende de la calidad de tus pensamientos.",
      it: "La felicità della tua vita dipende dalla qualità dei tuoi pensieri.",
      tr: "Hayatının mutluluğu, düşüncelerinin niteliğine bağlıdır.",
      ar: "سعادة حياتك من جودة أفكارك.",
    },
    by: { en: "Marcus Aurelius", fr: "Marc Aurèle", de: "Mark Aurel", es: "Marco Aurelio", it: "Marco Aurelio", ar: "ماركوس أوريليوس" },
  },
  {
    text: {
      en: "Men are disturbed not by things, but by the views which they take of them.",
      fr: "Ce qui trouble les hommes, ce ne sont pas les choses, mais les jugements qu'ils portent sur les choses.",
      de: "Nicht die Dinge selbst beunruhigen die Menschen, sondern ihre Meinungen über die Dinge.",
      es: "No son las cosas las que perturban a los hombres, sino sus opiniones sobre ellas.",
      it: "Non sono le cose a turbare gli uomini, ma le loro opinioni sulle cose.",
      tr: "İnsanları rahatsız eden olaylar değil, olaylar hakkındaki düşünceleridir.",
      ar: "ما يُقلق الناس ليس الأشياء، بل أحكامهم عليها.",
    },
    by: { en: "Epictetus", fr: "Épictète", de: "Epiktet", es: "Epicteto", it: "Epitteto", tr: "Epiktetos", ar: "إبيكتيتوس" },
  },
  {
    text: {
      en: "A journey of a thousand miles begins with a single step.",
      fr: "Un voyage de mille lieues commence toujours par un premier pas.",
      de: "Eine Reise von tausend Meilen beginnt mit einem einzigen Schritt.",
      es: "Un viaje de mil millas comienza con un solo paso.",
      it: "Un viaggio di mille miglia comincia con un solo passo.",
      tr: "Bin millik yolculuk tek bir adımla başlar.",
      ar: "رحلة الألف ميل تبدأ بخطوة.",
    },
    by: { en: "Lao Tzu", fr: "Lao Tseu", de: "Laotse", es: "Lao-Tse", ar: "لاو تسو" },
  },
  {
    text: {
      en: "We must cultivate our garden.",
      fr: "Il faut cultiver notre jardin.",
      de: "Wir müssen unseren Garten bestellen.",
      es: "Debemos cultivar nuestro jardín.",
      it: "Dobbiamo coltivare il nostro giardino.",
      tr: "Bahçemizi yetiştirmeliyiz.",
      ar: "علينا أن نزرع حديقتنا.",
    },
    by: { en: "Voltaire", ar: "فولتير" },
  },
  {
    text: {
      en: "There is no use running; one must set out on time.",
      fr: "Rien ne sert de courir ; il faut partir à point.",
      de: "Rennen nützt nichts; man muss rechtzeitig aufbrechen.",
      es: "De nada sirve correr; hay que salir a tiempo.",
      it: "Correre non serve a nulla; bisogna partire per tempo.",
      tr: "Koşmanın yararı yok; zamanında yola çıkmak gerek.",
      ar: "لا ينفع الجري، بل الانطلاق في الوقت المناسب.",
    },
    by: { en: "Jean de La Fontaine", ar: "جان دو لا فونتين" },
  },
  {
    text: {
      en: "I have made this longer than usual because I have not had time to make it shorter.",
      fr: "Je n'ai fait celle-ci plus longue que parce que je n'ai pas eu le loisir de la faire plus courte.",
      de: "Dieser Brief ist nur deshalb länger geworden, weil ich keine Zeit hatte, ihn kürzer zu machen.",
      es: "He hecho esta carta más larga de lo habitual porque no he tenido tiempo de hacerla más corta.",
      it: "Ho scritto questa lettera più lunga del solito perché non ho avuto il tempo di farla più breve.",
      tr: "Bu mektubu her zamankinden uzun yazdım, çünkü kısaltacak vaktim olmadı.",
      ar: "أطلت هذه الرسالة لأنني لم أجد وقتًا لأختصرها.",
    },
    by: { en: "Blaise Pascal", ar: "بليز باسكال" },
  },
  {
    text: {
      en: "Twenty times upon the loom, set your work again.",
      fr: "Vingt fois sur le métier remettez votre ouvrage.",
      de: "Zwanzigmal lege dein Werk wieder auf den Webstuhl.",
      es: "Veinte veces en el telar vuelve a poner tu obra.",
      it: "Venti volte sul telaio rimetti la tua opera.",
      tr: "Eserini yirmi kez yeniden tezgâha koy.",
      ar: "أعد عملك إلى النول عشرين مرة.",
    },
    by: { en: "Nicolas Boileau", ar: "نيكولا بوالو" },
  },
  {
    text: {
      en: "Whoever wants to travel far spares their mount.",
      fr: "Qui veut voyager loin ménage sa monture.",
      de: "Wer weit reisen will, schont sein Reittier.",
      es: "Quien quiere viajar lejos cuida su montura.",
      it: "Chi vuole andare lontano risparmia la sua cavalcatura.",
      tr: "Uzağa gitmek isteyen, bineğini yormaz.",
      ar: "من أراد السفر بعيدًا رفق بمطيته.",
    },
    by: { en: "Jean Racine", ar: "جان راسين" },
  },
  {
    text: {
      en: "Make haste slowly.",
      fr: "Hâte-toi lentement.",
      de: "Eile mit Weile.",
      es: "Apresúrate despacio.",
      it: "Affrettati lentamente.",
      tr: "Yavaş yavaş acele et.",
      ar: "أسرع على مهل.",
    },
    by: { en: "Augustus", fr: "Auguste", es: "Augusto", it: "Augusto", ar: "أغسطس" },
  },
  {
    text: {
      en: "Well begun is half done.",
      fr: "Bien commencer, c'est la moitié du travail.",
      de: "Gut begonnen ist halb gewonnen.",
      es: "Bien empezado es medio acabado.",
      it: "Chi ben comincia è a metà dell'opera.",
      tr: "İyi başlamak, işin yarısıdır.",
      ar: "البداية الجيدة نصف العمل.",
    },
    by: { en: "Aristotle", fr: "Aristote", de: "Aristoteles", es: "Aristóteles", it: "Aristotele", tr: "Aristoteles", ar: "أرسطو" },
  },
  {
    text: {
      en: "Time is what we want most, but what we use worst.",
      fr: "Le temps est ce que nous voulons le plus, mais ce que nous utilisons le plus mal.",
      de: "Zeit ist das, was wir am meisten wollen, aber am schlechtesten nutzen.",
      es: "El tiempo es lo que más queremos, pero lo que peor usamos.",
      it: "Il tempo è ciò che più desideriamo, ma che usiamo peggio.",
      tr: "Zaman en çok istediğimiz, ama en kötü kullandığımız şeydir.",
      ar: "الوقت أكثر ما نريده، وأسوأ ما نستعمله.",
    },
    by: { en: "William Penn", ar: "ويليام بن" },
  },
  {
    text: {
      en: "All things are difficult before they are easy.",
      fr: "Tout est difficile avant d'être facile.",
      de: "Alles ist schwer, bevor es leicht wird.",
      es: "Todo es difícil antes de ser fácil.",
      it: "Tutto è difficile prima di diventare facile.",
      tr: "Her şey kolaylaşmadan önce zordur.",
      ar: "كل شيء صعب قبل أن يصير سهلًا.",
    },
    by: { en: "Thomas Fuller", ar: "توماس فولر" },
  },
  {
    text: {
      en: "Genius is one percent inspiration and ninety-nine percent perspiration.",
      fr: "Le génie, c'est un pour cent d'inspiration et quatre-vingt-dix-neuf pour cent de transpiration.",
      de: "Genie ist ein Prozent Inspiration und neunundneunzig Prozent Transpiration.",
      es: "El genio es un uno por ciento de inspiración y un noventa y nueve por ciento de transpiración.",
      it: "Il genio è per l'un per cento ispirazione e per il novantanove per cento sudore.",
      tr: "Deha, yüzde bir ilham, yüzde doksan dokuz terdir.",
      ar: "العبقرية واحد في المئة إلهام، وتسعة وتسعون في المئة اجتهاد.",
    },
    by: { en: "Thomas Edison", ar: "توماس إديسون" },
  },
  {
    text: {
      en: "Life is like riding a bicycle. To keep your balance, you must keep moving.",
      fr: "La vie, c'est comme une bicyclette : il faut avancer pour ne pas perdre l'équilibre.",
      de: "Das Leben ist wie Fahrradfahren: Um das Gleichgewicht zu halten, musst du in Bewegung bleiben.",
      es: "La vida es como montar en bicicleta: para mantener el equilibrio hay que seguir avanzando.",
      it: "La vita è come andare in bicicletta: per mantenere l'equilibrio devi muoverti.",
      tr: "Hayat bisiklete binmek gibidir: dengede kalmak için ilerlemeye devam etmelisin.",
      ar: "الحياة كركوب الدراجة: لا بد أن تواصل الحركة لتحافظ على توازنك.",
    },
    by: { en: "Albert Einstein", ar: "ألبرت أينشتاين" },
  },
  {
    text: {
      en: "The best time to plant a tree was twenty years ago. The second best time is now.",
      fr: "Le meilleur moment pour planter un arbre, c'était il y a vingt ans. Le deuxième meilleur moment, c'est maintenant.",
      de: "Die beste Zeit, einen Baum zu pflanzen, war vor zwanzig Jahren. Die zweitbeste Zeit ist jetzt.",
      es: "El mejor momento para plantar un árbol fue hace veinte años. El segundo mejor momento es ahora.",
      it: "Il momento migliore per piantare un albero era vent'anni fa. Il secondo momento migliore è adesso.",
      tr: "Ağaç dikmek için en iyi zaman yirmi yıl önceydi. İkinci en iyi zaman şimdi.",
      ar: "أفضل وقت لغرس شجرة كان قبل عشرين عامًا، وثاني أفضل وقت هو الآن.",
    },
    by: { en: "Chinese proverb", fr: "Proverbe chinois", de: "Chinesisches Sprichwort", es: "Proverbio chino", it: "Proverbio cinese", tr: "Çin atasözü", ar: "مثل صيني" },
  },
];

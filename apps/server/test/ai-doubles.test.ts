import { describe, expect, it } from "vitest";
import { compared, listPages, settle, titleWords, verdict, type Compared, type Found } from "../src/ai-doubles.js";

/** An entry: its title, first day, place, link and last day. */
const e = (title: string, start?: string | null, place?: string | null, link?: string | null, end?: string | null): Compared =>
  compared({ title, start, end, place, links: link ? [link] : [] });

/** Pairs, each compared both ways. The last: the link leads to a page that lists several things. */
const PAIRS: [want: "same" | "showing" | "no", a: Compared, b: Compared, list?: true][] = [
  // the same
  ["same", e("Summer Jazz Festival", "2027-06-12", "Town Hall"), e("The Summer Jazz Festival 2027", "2027-06-12", "Town Hall, Main Street 1")],
  ["same", e("Night of the Museums", "2027-05-08"), e("Night of Museums – 8 May", "2027-05-08")],
  ["same", e("Open-Air-Kino im Park", "2027-07-03", "Stadtpark"), e("Open Air Kino (Stadtpark)", "2027-07-03", "Stadtpark")],
  ["same", e("Weihnachtsmarkt Altstadt", "2027-11-26", "Altstadt", null, "2027-12-23"), e("Weihnachtsmärkte Altstadt", "2027-12-04", "Altstadt")],
  ["same", e("Fête de la musique", "2027-06-21", "Place centrale"), e("Fete de la Musique : 21 juin", "2027-06-21")],
  ["same", e("Flea market", "2027-04-10", "Harbour"), e("Flea market at the harbour", "2027-04-10", "Old Harbour")],
  ["same", e("Flohmarkt", "2027-04-10", "Hafen"), e("Flohmarkt am Hafen", "2027-04-10", "Hafen")],
  ["same", e("Sommer Fest Gartenverein", "2027-08-01"), e("Sommerfest Gartenverein", "2027-08-01")],
  ["same", e("Trio Nova – Chamber music evening", "2027-03-02", "Concert Hall"), e("Trio Nova: chamber music evening", "2027-03-02", "Springfield")],
  ["same", e("How to repair a bicycle", null, null, "example.org/a"), e("Bicycle repair for everyone", null, null, "example.org/a")],
  ["same", e("Lange Nacht der Museen", "2027-05-08", null, "example.org/n"), e("Museumsnacht", "2027-05-08", null, "example.org/n")],
  ["same", e("Festival de jazz de verano", "2027-07-10"), e("Festival Jazz Verano 2027", "2027-07-10")],
  ["same", e("Mercatino dell'antiquariato", "2027-09-05", "Piazza Grande"), e("Mercatino antiquariato", "2027-09-05", "piazza grande")],
  ["same", e("Flea market", "2027-04-10"), e("Flea market at the harbour", "2027-04-10")],
  ["same", e("12th Harbour Jazz Days", "2027-06-04", null, null, "2027-06-06"), e("Harbour Jazz Days", "2027-06-05")],
  ["same", e("Cordless drill 18V set", null), e("Cordless drill set 18V", null)],
  ["same", e("Museum tour", "2027-06-12"), e("Guided museum tour", "2027-06-12")],
  ["same", e("Suppenfest am Markt", "2027-06-12"), e("Suppenfest am Markt – Eintritt frei", "2027-06-12")],
  ["same", e("Jazz in the park", "2027-06-12"), e("Jazz in the park (free entry)", "2027-06-12")],
  ["same", e("Handwerksmarkt", "2027-06-12"), e("Handwerksmarkt am Schloss", "2027-06-12")],
  ["same", e("Pflanzenbörse", "2027-06-12"), e("Große Pflanzenbörse", "2027-06-12")],
  ["no", e("Handwerksmarkt", "2027-06-12"), e("Handwerksmarkt am Schloss", "2027-06-19")],
  ["no", e("Handwerksmarkt", null), e("Handwerksmarkt am Schloss", null)],
  // Small words of one language that name something in another
  ["no", e("KI Workshop", "2027-01-08"), e("Workshop", "2027-01-08")],
  ["no", e("KI und Musik", "2027-01-08"), e("Musik", "2027-01-08")],
  ["no", e("Fête de l'Île", "2027-06-12"), e("Fête", "2027-06-12")],
  ["no", e("Flohmarkt", "2027-06-12", "Hafen"), e("Flohmarkt Südwiese", "2027-06-12", "Südwiese")],
  ["no", e("Stadtlauf", "2027-06-12"), e("Stadtlauf für Kinder", "2027-06-12")],
  ["no", e("Weihnachtsmarkt", "2027-12-04"), e("Weihnachtsmarkt Chor und Orgel", "2027-12-04")],
  ["no", e("Konzert", "2027-06-12"), e("Konzert Trio Nova", "2027-06-12")],
  ["same", e("Harbour crane saved from the scrapyard", null, null, "example.org/c"), e("Harbour crane saved from the scrapyard", null, null, "example.net/c")],
  // the same thing on another day
  ["showing", e("Trio Nova Chamber Evening", "2027-03-02", "Concert Hall"), e("Trio Nova chamber evening", "2027-03-05", "Concert Hall")],
  ["showing", e("Weekly market", "2027-03-06", "Market square"), e("Weekly market", "2027-03-13", "Market square")],
  ["showing", e("Harbour Festival 2026", "2026-08-01", null, "example.org/h"), e("Harbour Festival 2027", "2027-07-31", null, "example.org/h")],
  // not the same
  ["no", e("Christmas market", "2027-12-04", "Springfield"), e("Christmas market", "2027-12-04", "Riverside")],
  ["no", e("Yoga for beginners", "2027-02-01", "Sports hall"), e("Yoga for seniors", "2027-02-01", "Sports hall")],
  ["no", e("Fun run 5 km", "2027-05-01", "Park"), e("Fun run 10 km", "2027-05-01", "Park")],
  ["no", e("Photography course part 1", "2027-05-01"), e("Photography course part 2", "2027-05-01")],
  ["no", e("Jazz night", "2027-06-12", "Cellar", "example.org/whats-on"), e("Pottery class", "2027-06-14", "Workshop", "example.org/whats-on")],
  ["no", e("Jazz night", "2027-06-12", "Cellar", "example.org/whats-on"), e("Pottery class", "2027-06-12", "Workshop", "example.org/whats-on"), true],
  ["no", e("Concert", "2027-06-12", "Town Hall"), e("Concert", "2027-06-12", "Castle")],
  ["no", e("Headphones XM5", null), e("Headphones XM6", null)],
  ["no", e("Open day North School", "2027-04-10"), e("Open day South School", "2027-04-10")],
  ["no", e("Open day", "2027-04-10", "North School"), e("Open day", "2027-04-10", "South School")],
  ["no", e("Concert", "2027-06-12", "Town Hall"), e("Concert", "2027-06-12", "Concert Hall")],
  ["no", e("Theatre for children", "2027-04-10", "City theatre"), e("Theatre: evening for adults", "2027-04-10", "City theatre")],
  ["no", e("Guided tour of the old town", "2027-04-10"), e("Guided tour of the harbour", "2027-04-10")],
  ["no", e("Puppet show", "2027-04-10", "Library"), e("Magic show", "2027-04-10", "Library")],
  ["no", e("Bread baking course", null), e("Cake baking course", null)],
  ["no", e("Summer festival", null), e("Summer festival of the fire brigade", null)],
  // for others, a part of it, or more than a longer name
  ["no", e("Museum tour", "2027-06-12"), e("Museum tour for children", "2027-06-12")],
  ["no", e("Museum tour", "2027-06-12", "City museum"), e("Museum tour for children", "2027-06-12", "City museum")],
  ["no", e("Yoga course", "2027-06-12"), e("Yoga course beginners", "2027-06-12")],
  ["no", e("Führung durch die Altstadt", "2027-06-12"), e("Führung durch die Altstadt für Kinder", "2027-06-12")],
  ["no", e("Christmas market", "2027-12-04"), e("Christmas market craft workshop", "2027-12-04")],
  ["no", e("City museum", "2027-06-12"), e("City museum summer party", "2027-06-12")],
  ["no", e("Christmas market", "2027-12-04"), e("Christmas market choir singing", "2027-12-11")],
  // one word more: only for what lasts a week at most
  ["same", e("Stadtfest", "2027-06-12", null, null, "2027-06-14"), e("Stadtfest Springfield", "2027-06-12")],
  ["same", e("Stadtfest", "2027-06-12", null, null, "2027-06-18"), e("Stadtfest Springfield", "2027-06-12")],
  ["no", e("Stadtfest", "2027-06-12", null, null, "2027-06-19"), e("Stadtfest Springfield", "2027-06-12")],
  ["no", e("Weihnachtsmarkt", "2027-11-23", null, null, "2027-12-23"), e("Weihnachtsmarkt Riverside", "2027-12-05", null, null, "2027-12-06")],
  ["no", e("Christmas market", "2027-11-23", null, null, "2027-12-23"), e("Christmas market Riverside", "2027-12-05")],
  ["same", e("Weihnachtsmarkt", "2027-11-23", "Riverside", null, "2027-12-23"), e("Weihnachtsmarkt Riverside", "2027-12-05", "Riverside")],
  // a short word with an ending, and one that is another word
  ["same", e("Tag der offenen Tür", "2027-05-08", null, "example.org/a"), e("Tage der offenen Tür", "2027-05-08", null, "example.net/b")],
  ["same", e("Harbour Jazz Day", "2027-05-08", null, "example.org/a"), e("Harbour Jazz Days", "2027-05-08", null, "example.net/b")],
  ["same", e("Bike tour", "2027-05-08"), e("Bike tours", "2027-05-08")],
  ["same", e("Film im Park", "2027-05-08"), e("Filme im Park", "2027-05-08")],
  ["no", e("Tea evening", "2027-05-08"), e("Team evening", "2027-05-08")],
  ["no", e("Go evening", "2027-05-08"), e("Gos evening", "2027-05-08")],
  // editions that a year tells apart, with no day to go by; with one year in common, or one that names none, as without years
  ["no", e("Global Energy Outlook 2026", null, null, "example.org/2026"), e("Global Energy Outlook 2027", null, null, "example.org/2027")],
  ["no", e("Tax guide 2026", null), e("Tax guide 2027", null)],
  ["no", e("Tax guide 2026", null, null, "example.org/tax"), e("Tax guide 2027", null, null, "example.org/tax")],
  ["no", e("Harbour Festival 2026", "2026-08-01", null, "example.org/h"), e("Harbour Festival 2027", null, null, "example.org/h")],
  ["same", e("Global Energy Outlook", null), e("Global Energy Outlook 2027", null)],
  ["same", e("Tax guide 2026/2027", null), e("Tax guide 2027", null)],
  ["same", e("Tax guide 2027", null, null, "example.org/tax"), e("The tax guide for 2027", null, null, "example.org/tax")],
  // one page, and hardly a word in common
  ["no", e("Pottery course", null, null, "example.org/on"), e("Harbour jazz night", null, null, "example.org/on")],
  ["no", e("Pottery course", "2027-06-12", null, "example.org/on"), e("Harbour jazz night", "2027-06-12", null, "example.org/on")],
  ["no", e("Quiz night", "2027-06-12", null, "example.org/on"), e("Jazz night", "2027-06-12", null, "example.org/on")],
  ["no", e("Quiz night", "2027-06-12", null, "example.org/on"), e("Jazz night", "2027-06-19", null, "example.org/on")],
  // a page each, and no day
  ["no", e("Weekly roundup", null, null, "example.org/1"), e("Weekly roundup", null, null, "example.org/2")],
];

describe("whether two entries are the same thing", () => {
  it("goes by the words, the day, the place and the link, whichever comes first", () => {
    for (const [want, a, b, list] of PAIRS)
      for (const [x, y] of [
        [a, b],
        [b, a],
      ] as const)
        expect([x.title, y.title, verdict(x, y, { lists: new Set(list ? x.links : []) })]).toEqual([x.title, y.title, want]);
  });

  it("takes a place that is only the kind looked for to tell things apart, and for no more", () => {
    /** Found for this town, of which nothing but the column of the kinds says where it is. */
    const inTown = (one: Compared, town = "Springfield") => compared({ ...one, place: town, kindPlace: true });
    // All that is found for one town shares it: that makes no two names one, so each pair without a place is what it was.
    for (const [want, a, b, list] of PAIRS) {
      if (a.place || b.place || a.title === "Weekly roundup") continue;
      expect([a.title, b.title, verdict(inTown(a), inTown(b), { lists: new Set(list ? a.links : []) })]).toEqual([a.title, b.title, want]);
    }
    const day = "2027-06-12";
    expect(verdict(inTown(e("Concert", day)), inTown(e("Organ concert", day)))).toBe("no");
    expect(verdict(inTown(e("Christmas market", "2027-12-04")), inTown(e("Christmas market choir singing", "2027-12-11")))).toBe("no");
    expect(settle([{ item: 0, thing: inTown(e("Organ concert", day)) }], [inTown(e("Concert", day))], { today: "2027-01-01" }).kept).toHaveLength(1);
    // A hall or a town that a column of its own names says more: there they are one.
    expect(verdict(e("Concert", day, "Springfield"), e("Organ concert", day, "Springfield"))).toBe("same");
    // One name without a day on two pages is one thing of that town all the same, and two towns are two things.
    const roundup = (n: number, town?: string) => inTown(e("Weekly roundup", null, null, `example.org/${n}`), town);
    expect([verdict(roundup(1), roundup(2)), verdict(roundup(1), roundup(2, "Riverside"))]).toEqual(["same", "no"]);
    expect(verdict(inTown(e("Christmas market", "2027-12-04")), inTown(e("Christmas market", "2027-12-04"), "Riverside"))).toBe("no");
    // So are they under a name of three words: two choices of one column are never one place in other words, as a hall and its town are.
    const open = (town?: string) => inTown(e("Tag der offenen Tür", day), town);
    expect([verdict(open(), open("Riverside")), verdict(open("Bad Springfield"), open("Bad Riverside")), verdict(open(), open())]).toEqual(["no", "no", "same"]);
    expect(settle([open(), open("Riverside")].map((thing) => ({ item: thing.place, thing })), [], { today: "2027-01-01" }).kept).toHaveLength(2);
    expect(verdict(e("Tag der offenen Tür", day, "Concert Hall"), e("Tag der offenen Tür", day, "Springfield"))).toBe("same");
  });

  it("goes by words that say what a thing is", () => {
    expect(titleWords("The Harbour Jazz Days 2027, Saturday 5 June at 19:30")).toEqual(["harbour", "jazz", "days"]);
    expect(titleWords("Straßenfest am 12.06.2027, 14 Uhr")).toEqual(["strassenfest"]);
    // Nothing else is left: then all of them.
    expect(titleWords("May Day")).toEqual(["day"]);
    expect(titleWords("On Sunday")).toEqual(["on", "sunday"]);
    expect(titleWords("")).toEqual([]);
    // The years are no words, and are kept beside them; the year of a date in numbers is none.
    expect(compared({ title: "Harbour Festival 2026/2027, 12.06.2028" }).years).toEqual(["2026", "2027"]);
    expect(compared({ title: "Harbour Festival" }).years).toEqual([]);
    expect(verdict(e("", "2027-06-12"), e("", "2027-06-12"))).toBe("no");
  });

  it("knows a page that lists several things, and the address of a whole site", () => {
    const whatsOn = "example.org/whats-on";
    const group = [e("Jazz night", "2027-06-12", null, whatsOn), e("Pottery class", "2027-06-14", null, whatsOn), e("Flea market", null, null, "example.org/flea")];
    expect([...listPages(group)]).toEqual([whatsOn]);
    // One thing on two days is no list; two of the database are as good as two of an answer.
    expect([...listPages([e("Trio Nova", "2027-03-02", null, whatsOn), e("Trio Nova", "2027-03-05", null, whatsOn)])]).toEqual([]);
    expect([...listPages([], group)]).toEqual([whatsOn]);
    expect([...listPages([e("Jazz night", null, null, "example.org")])]).toEqual(["example.org"]);
  });

  it("knows a page that lists one name at several places", () => {
    const list = "example.org/markets";
    const [here, there] = [e("Christmas market", "2027-12-04", "Springfield", list), e("Christmas market", "2027-12-04", "Riverside", list)];
    expect(verdict(here, there)).toBe("same");
    expect([...listPages([here, there])]).toEqual([list]);
    expect([...listPages([], [here, there])]).toEqual([list]);
    expect(verdict(here, there, { lists: listPages([here, there]) })).toBe("no");
    // The same place in other words, or no place, says nothing of it.
    expect([...listPages([here, e("Christmas market", "2027-12-05", "Springfield, Market square", list), e("Christmas market", "2027-12-06", null, list)])]).toEqual([]);
    // One of an answer and one of the database don't make a list: the page of a thing that is there is read again and again.
    expect([...listPages([here], [there])]).toEqual([]);
  });

  it("goes by the link of entries without a title, whose routine gives them all one", () => {
    const untitled = [e("", null, null, "example.org/news"), e("", null, null, "example.org/news")];
    expect(settle(untitled.map((thing) => ({ item: 0, thing })), [], { today: "2027-01-01" }).kept).toHaveLength(1);
    expect(verdict(untitled[0]!, e("News", null, null, "example.org/news"))).toBe("same");
  });

  it("compares 30 with 5,000 in no time", () => {
    const known = Array.from({ length: 5_000 }, (_, i) => e(`Summer concert number ${i} in the old town`, "2027-06-12", "Town Hall", `example.org/${i}`));
    const found = Array.from({ length: 30 }, (_, i) => ({ item: i, thing: e(`Winter concert of the ${i}th choir`, "2027-06-12", "Castle", `example.net/${i}`) }));
    const started = performance.now();
    expect(settle(found, known, { today: "2027-01-01" }).kept).toHaveLength(30);
    expect(performance.now() - started).toBeLessThan(process.env.CI ? 1_500 : 500);
  });
});

describe("the issues of a series, for a routine that goes by pages", () => {
  const issue = (day: string | null, n: number) => e("Weekly roundup of the region", day, null, `example.org/roundup-${n}`);
  it("are one each, unless they are of the same day or share the page", () => {
    const how = { byPage: true };
    expect(verdict(issue("2027-03-01", 1), issue("2027-03-08", 2), how)).toBe("no");
    expect(verdict(issue(null, 1), issue(null, 2), how)).toBe("no");
    expect(verdict(issue(null, 1), issue("2027-03-08", 2), how)).toBe("no");
    expect(verdict(issue("2027-03-08", 1), issue("2027-03-08", 2), how)).toBe("same");
    expect(verdict(issue("2027-03-01", 1), issue("2027-03-08", 1), how)).toBe("showing");
    // One without a page of its own is compared by its title.
    expect(verdict(issue(null, 1), e("Weekly roundup of the region"), how)).toBe("same");
  });

  it("aren't kept out by one that is over, for any routine", () => {
    const today = "2027-03-08";
    const found = [{ item: 0, thing: issue(today, 2) }];
    for (const byPage of [true, false]) expect(settle(found, [issue("2027-03-01", 1)], { today, byPage }).kept).toHaveLength(1);
    expect(settle(found, [issue("2027-03-01", 2)], { today }).kept).toEqual([]);
  });
});

describe("one story on two websites, for a routine that goes by pages and wants it once", () => {
  const today = "2027-03-08";
  const story = (day: string | null, site: string, title = "Harbour crane saved from the scrapyard") => e(title, day, null, `${site}/crane`);
  const once = { byPage: true, acrossSites: true };

  it("is one, while two pages of one website stay two", () => {
    const [here, there] = [story(null, "example.org"), story(null, "news.example.net")];
    expect([verdict(here, there, { byPage: true }), verdict(here, there, once)]).toEqual(["no", "same"]);
    // Two issues of a series have one website, whatever its pages are called.
    for (const [a, b] of [["2027-03-01", "2027-03-08"], [null, null]] as const)
      expect(verdict(e("Weekly roundup of the region", a, null, "example.org/roundup-1"), e("Weekly roundup of the region", b, null, "example.org?issue=2"), once)).toBe("no");
    // The other rules hold: other words are another story, and a name of two words says little without a day.
    expect(verdict(here, story(null, "news.example.net", "Harbour festival opens its gates"), once)).toBe("no");
    expect(verdict(story(null, "example.org", "Weekly roundup"), story(null, "news.example.net", "Weekly roundup"), once)).toBe("no");
  });

  it("is left out also on the day after, and one that takes place later is added once the other is over", () => {
    const found = (day: string) => [{ item: 0, thing: story(day, "news.example.net") }];
    const known = [story("2027-03-07", "example.org")];
    expect(settle(found(today), known, { today, byPage: true }).kept).toHaveLength(1);
    expect(settle(found(today), known, { today, ...once })).toEqual({ kept: [], doubles: [{ title: known[0]!.title }] });
    expect(settle(found("2027-05-01"), known, { today, ...once }).kept).toHaveLength(1);
    // An entry of no page says nothing of websites: the next issue is added as before.
    const typed = [e(known[0]!.title, "2027-03-07")];
    expect(settle(found(today), typed, { today, ...once })).toEqual(settle(found(today), typed, { today, byPage: true }));
    // A routine that doesn't go by pages compares as it did.
    expect(settle(found(today), known, { today, acrossSites: true })).toEqual(settle(found(today), known, { today }));
  });

  it("is another story days later: a headline that was there once doesn't keep out the next one", () => {
    const rates = (day: string, site: string) => e("Central bank keeps interest rates unchanged", day, null, `${site}/${day}`);
    const kept = (day: string, known: Compared[]) => settle([{ item: 0, thing: rates(day, "news.example.net") }], known, { today, ...once }).kept.length;
    const before = (day: string, more: Partial<Compared> = {}) => [{ ...rates(day, "example.org"), ...more }];
    // Weeks ago, also in the trash, and also when the new report came out yesterday.
    expect([kept(today, before("2027-01-28")), kept("2027-03-07", before("2027-01-28")), kept(today, before("2027-01-28", { where: "trash", unwanted: true }))]).toEqual([1, 1, 1]);
    // Another website takes it up within three days, or did.
    expect([kept(today, before("2027-03-05")), kept(today, before("2027-03-04")), kept("2027-03-05", before("2027-03-08"))]).toEqual([0, 1, 0]);
  });

  it("doesn't cost a series its next issue, which another website carries as well", () => {
    const issue = (day: string, link: string) => e("Weekly roundup of the region", day, null, link);
    const found = [issue(today, "example.org/roundup-2"), issue(today, "news.example.net/roundup")].map((thing, item) => ({ item, thing }));
    expect(settle(found, [issue("2027-03-01", "example.org/roundup-1")], { today, ...once })).toMatchObject({ kept: [{ items: [0, 1] }], doubles: [] });
  });
});

describe("what becomes of doubles", () => {
  const today = "2027-03-01";
  const found = (...things: Compared[]): Found<string>[] => things.map((thing) => ({ item: thing.title, thing }));
  const at = (things: Compared[], known: Compared[] = [], more: { dated?: boolean } = {}) => settle(found(...things), known, { today, ...more });

  it("adds each thing of a page that lists several", () => {
    const list = "example.org/whats-on";
    const things = ["Jazz night", "Pottery class", "Flea market", "Puppet show", "Harbour tour"].map((title) => e(title, "2027-03-06", null, list));
    expect(at(things).kept.map((one) => one.items)).toEqual(things.map((one) => [one.title]));
    // And none of them a second time, though the link is there: the page was read again.
    expect(at(things, things)).toEqual({ kept: [], doubles: things.map(({ title }) => ({ title })) });
    expect(at([e("Book fair", "2027-03-06", null, list)], things).kept).toHaveLength(1);
  });

  it("adds each of the places at which a page lists one name", () => {
    const list = "example.org/markets";
    const markets = ["Springfield", "Riverside"].map((place) => e("Christmas market", "2027-12-04", place, list));
    expect(settle(markets.map((thing) => ({ item: thing.place, thing })), [], { today }).kept.map((one) => one.items)).toEqual([["Springfield"], ["Riverside"]]);
    // And neither a second time, nor one of them at a place that isn't named.
    expect(at(markets, markets).kept).toEqual([]);
    expect(at([e("Christmas market", "2027-12-04", null, list)], markets).kept).toEqual([]);
    expect(at([e("Christmas market", "2027-12-04", "Hill quarter", list)], markets).kept).toHaveLength(1);
    // One that is there keeps out the other when that is found later: a page that is read again may word the place of one thing anew.
    expect(at(markets.slice(1), markets.slice(0, 1)).kept).toEqual([]);
  });

  it("knows from its text that a page lists several, when one of it is there and one is new", () => {
    const link = "example.org/courses";
    const [there, isNew] = [e("Cake baking course", null, null, link), e("Bread baking course", null, null, link)];
    const pages = (text: string) => new Map([[link, text]]);
    const kept = (text: string) => settle(found(isNew), [there], { today, pages: pages(text) }).kept.length;
    expect(kept("This spring: Cake Baking Course, bread baking course and more.")).toBe(1);
    // Only one of the names stands there: the other is the same thing in other words.
    expect(kept("Cake baking course. Learn to bake.")).toBe(0);
  });

  it("compares what a run settled only with what was added since", () => {
    const link = "example.org/courses";
    const known = [e("Cake baking course", null, null, link), e("Trio Nova", "2027-03-05")];
    const rows = found(e("Bread baking course", null, null, link), e("Trio Nova", "2027-03-05"));
    expect(settle(rows, known, { today }).kept).toEqual([]);
    expect(settle(rows, known, { today, before: new Set(known) }).kept).toHaveLength(2);
    expect(settle(rows, known, { today, before: new Set(known.slice(0, 1)) }).kept).toHaveLength(1);
  });

  it("makes one of days that follow one another, and never stretches it over days between", () => {
    expect(at([e("Jazz weekend", "2027-03-06"), e("Jazz Weekend", "2027-03-07")]).kept).toEqual([
      { items: ["Jazz weekend", "Jazz Weekend"], span: { start: "2027-03-06", end: "2027-03-07" } },
    ]);
    // Three, the middle one last.
    expect(at([e("Jazz days", "2027-03-05"), e("Jazz days", "2027-03-07"), e("Jazz days", "2027-03-06")]).kept[0]!.span).toEqual({ start: "2027-03-05", end: "2027-03-07" });
    // One that names all of them stays as it is written, with its times.
    const whole = e("Jazz days", "2027-03-05T18:00", null, null, "2027-03-07T23:00");
    expect(at([e("Jazz days", "2027-03-06"), whole]).kept[0]!.span).toEqual({ start: "2027-03-05T18:00", end: "2027-03-07T23:00" });
    // On one day, the one that knows the time says it.
    expect(at([e("Jazz night", "2027-03-05"), e("Jazz night", "2027-03-05T19:30")]).kept[0]!.span).toEqual({ start: "2027-03-05T19:30", end: null });
    // A market on Saturdays is no market of three weeks.
    expect(at([e("Weekly market", "2027-03-13"), e("Weekly market", "2027-03-06"), e("Weekly market", "2027-03-20"), e("Weekly market", "2027-02-27")])).toEqual({
      kept: [{ items: Array(4).fill("Weekly market"), span: { start: "2027-03-06", end: null } }],
      doubles: [{ title: "Weekly market", days: ["2027-03-13", "2027-03-20"] }],
    });
  });

  it("leaves out what is there, on another day too, but for something that is over", () => {
    const there = [e("Trio Nova", "2027-03-05"), e("Harbour Festival 2026", "2026-08-01", null, "example.org/h"), e("How to repair a bicycle")];
    expect(at([e("Trio Nova", "2027-03-05"), e("Trio Nova", "2027-03-12"), e("How to repair a bicycle")], there)).toEqual({
      kept: [],
      doubles: [{ title: "Trio Nova", days: ["2027-03-12"] }, { title: "How to repair a bicycle" }],
    });
    // Next year's edition, once: it is there then.
    const next = e("Harbour Festival 2027", "2027-07-31", null, "example.org/h");
    expect(at([next], there).kept).toEqual([{ items: [next.title], span: { start: "2027-07-31", end: null } }]);
    expect(at([next], [...there, next]).kept).toEqual([]);
    // Last year's again isn't news.
    expect(at([e("Harbour Festival 2026", "2026-08-01", null, "example.org/h")], there).kept).toEqual([]);
  });

  it("adds a thing whose name is one word longer than that of a whole season which is there", () => {
    const season = e("Weihnachtsmarkt", "2027-11-23", null, "example.org/season", "2027-12-23");
    const one = e("Weihnachtsmarkt Riverside", "2027-12-05", null, "example.net/riverside", "2027-12-06");
    expect(at([one], [season])).toEqual({ kept: [{ items: [one.title], span: { start: "2027-12-05", end: "2027-12-06" } }], doubles: [] });
    // The season itself is there, whatever days of it are found.
    expect(at([e("Weihnachtsmarkt", "2027-12-05", null, "example.net/riverside", "2027-12-06")], [season]).kept).toEqual([]);
  });

  it("adds the edition of another year when no day is known", () => {
    const [last, next] = [e("Global Energy Outlook 2026", null, null, "example.org/2026"), e("Global Energy Outlook 2027", null, null, "example.org/2027")];
    expect(at([next], [last]).kept).toEqual([{ items: [next.title], span: null }]);
    expect(at([next], [last, next])).toEqual({ kept: [], doubles: [{ title: next.title }] });
    // Two of one answer, from one page.
    expect(at(["Tax guide 2026", "Tax guide 2027"].map((title) => e(title, null, null, "example.org/tax"))).kept).toHaveLength(2);
  });

  it("doesn't take the day of the search for another day of what is there, unless the days are known to be those of the things", () => {
    const there = [e("A new bridge for the harbour", "2027-02-22", null, "example.org/bridge")];
    const again = [e("A new bridge for the harbour", today, null, "example.org/bridge")];
    expect(at(again, there).kept).toEqual([]);
    expect(at(again, there, { dated: true }).kept).toHaveLength(1);
  });

  it("says of what it leaves out that what keeps it out is in the trash, or waits for an OK", () => {
    const trio = (where?: "trash" | "held") => compared({ title: "Trio Nova", start: "2027-03-05", where });
    const again = [e("Trio Nova", "2027-03-05")];
    expect(at(again, [trio()]).doubles).toEqual([{ title: "Trio Nova" }]);
    expect(at(again, [trio("trash")])).toEqual({ kept: [], doubles: [{ title: "Trio Nova", trashed: true }] });
    expect(at(again, [trio("held")])).toEqual({ kept: [], doubles: [{ title: "Trio Nova", waiting: true }] });
    expect(at(again, [trio("trash"), trio("trash")]).doubles).toEqual([{ title: "Trio Nova", trashed: true }]);
    // One of them is among the entries: as without it.
    for (const there of [[trio("trash"), trio()], [trio(), trio("held")]]) expect(at(again, there).doubles).toEqual([{ title: "Trio Nova" }]);
    // None is, and one of them waits: it is no entry of the database, and nothing that a note may name.
    for (const there of [[trio("held"), trio("trash")], [trio("trash"), trio("held")]]) expect(at(again, there).doubles).toEqual([{ title: "Trio Nova", waiting: true }]);
    // What is over keeps nothing out, so it says nothing of where the rest is: an older entry, last year's row in the trash.
    const [old, held] = [e("Trio Nova", "2027-02-20"), compared({ title: "Trio Nova", start: "2027-03-05", where: "held" })];
    expect(at(again, [old, held]).doubles).toEqual([{ title: "Trio Nova", waiting: true }]);
    expect(at(again, [compared({ title: "Trio Nova", start: "2026-03-05", where: "trash" }), held]).doubles).toEqual([{ title: "Trio Nova", waiting: true }]);
    expect(at(again, [old, trio("trash")]).doubles).toEqual([{ title: "Trio Nova", trashed: true }]);
    // The days on which it isn't there are named as ever.
    expect(at([...again, e("Trio Nova", "2027-03-12")], [trio("held")]).doubles).toEqual([{ title: "Trio Nova", days: ["2027-03-12"], waiting: true }]);
  });

  it("adds the next one of what is over, in the trash or waiting as among the entries", () => {
    const next = e("Harbour Festival", "2027-07-31");
    for (const where of [undefined, "trash", "held"] as const) {
      const lastYear = compared({ title: "Harbour Festival", start: "2026-08-01", where });
      expect([where, at([next], [lastYear])]).toEqual([where, { kept: [{ items: [next.title], span: { start: "2027-07-31", end: null } }], doubles: [] }]);
      // The other days of what is added say nothing of the trash.
      expect(at([next, e("Harbour Festival", "2027-08-07")], [lastYear]).doubles).toEqual([{ title: next.title, days: ["2027-08-07"] }]);
    }
  });

  it("leaves out what was deleted before it took place, on another day too, until 90 days after its last one", () => {
    const deleted = (start: string | null, unwanted: boolean, end?: string) => compared({ title: "Weekly market", start, end, where: "trash", unwanted });
    const next = [e("Weekly market", "2027-03-06")];
    // Deleted after it took place: over, by the rule for all.
    expect(at(next, [deleted("2027-02-27", false)]).kept).toHaveLength(1);
    expect(at(next, [deleted("2027-02-27", true)])).toEqual({ kept: [], doubles: [{ title: "Weekly market", days: ["2027-03-06"], trashed: true }] });
    expect(at(next, [deleted("2027-03-06", true)])).toEqual({ kept: [], doubles: [{ title: "Weekly market", trashed: true }] });
    // Its last day counts: 90 days before today it is still unwanted, 91 days before no longer.
    expect(at(next, [deleted("2026-11-20", true, "2026-12-01")]).kept).toEqual([]);
    expect(at(next, [deleted("2026-11-20", true, "2026-11-30")]).kept).toHaveLength(1);
    expect(at(next, [deleted("2026-11-30", true)]).kept).toHaveLength(1);
    // Among others that are over, it still keeps the next one out, and says that it is the trash which does; without a day it never
    // is over, as any entry.
    expect(at(next, [e("Weekly market", "2027-02-20"), deleted("2027-02-27", true)])).toEqual({
      kept: [],
      doubles: [{ title: "Weekly market", days: ["2027-03-06"], trashed: true }],
    });
    expect(at(next, [deleted(null, true)]).kept).toEqual([]);
  });

  it("keeps the order, and things without a day", () => {
    expect(at([e("Flea market", "2027-04-10"), e("Bread baking course"), e("Cake baking course")]).kept.map(({ items, span }) => [items[0], span?.start])).toEqual([
      ["Flea market", "2027-04-10"],
      ["Bread baking course", undefined],
      ["Cake baking course", undefined],
    ]);
    // All over: the last one is told as it is.
    expect(at([e("Harvest feast", "2026-10-02"), e("Harvest feast", "2026-10-09")]).kept[0]!.span?.start).toBe("2026-10-09");
  });
});

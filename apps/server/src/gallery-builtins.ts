import { randomUUID } from "node:crypto";
import {
  BUILTIN_TEMPLATES,
  localDay,
  NO_AI_SOURCES,
  TEMPLATE_FILE_FORMAT,
  TEMPLATE_FILE_VERSION,
  type BuiltinTemplate,
  type AutomationCondition,
  type AutomationTrigger,
  type ButtonStep,
  type Locale,
  type PropertyType,
  type TemplateFile,
} from "@whispmind/shared";
import type { ProseMirrorNode } from "./collab.js";
import { BUILTIN_TEXT, type BuiltinText } from "./gallery-builtins-text.js";

/*
 * The ready-made templates of the gallery, built in the reader's language each time they are used (their example
 * dates follow today). They are plain template files (see gallery.ts): the same code makes pages from them as from
 * a file someone imported.
 */

type N = ProseMirrorNode;
type Text = (key: keyof BuiltinText) => string;

const text = (s: string, ...marks: string[]): N => ({ type: "text", text: s, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...content: (N | string)[]): N => ({
  type: "paragraph",
  ...(content.length ? { content: content.map((c) => (typeof c === "string" ? text(c) : c)) } : {}),
});
const h = (level: number, s: string): N => ({ type: "heading", attrs: { level }, content: [text(s)] });
const ul = (...items: string[]): N => ({ type: "bulletList", content: items.map((s) => ({ type: "listItem", content: [p(s)] })) });
const ol = (...items: string[]): N => ({ type: "orderedList", content: items.map((s) => ({ type: "listItem", content: [p(s)] })) });
const tasks = (...items: string[]): N => ({ type: "taskList", content: items.map((s) => ({ type: "taskItem", attrs: { checked: false }, content: [p(s)] })) });
const callout = (emoji: string, ...content: (N | string)[]): N => ({ type: "callout", attrs: { emoji }, content: [p(...content)] });
const quote = (s: string): N => ({ type: "blockquote", content: [p(s)] });
const toggle = (summary: string, ...content: N[]): N => ({
  type: "details",
  content: [
    { type: "detailsSummary", content: [text(summary)] },
    { type: "detailsContent", content },
  ],
});
const table = (rows: string[][]): N => ({
  type: "table",
  content: rows.map((cells, i) => ({ type: "tableRow", content: cells.map((c) => ({ type: i === 0 ? "tableHeader" : "tableCell", content: [p(c)] })) })),
});
const doc = (...content: N[]): { type: "doc" } => ({ type: "doc", content }) as { type: "doc" };
const databaseBlock = (pageId: string): N => ({ type: "databaseBlock", attrs: { pageId } });
const link = (pageId: string, title: string): N => ({ type: "pageLink", attrs: { pageId, title } });
const pageLink = (pageId: string, title: string): N => p(link(pageId, title));
/** Links to pages in one line. */
const links = (...to: [pageId: string, title: string][]): N[] => to.flatMap(([id, title], i) => [...(i ? [text(" · ")] : []), link(id, title)]);

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return localDay(d);
};

/** Builds one template file, page by page. */
class Builder {
  readonly file: TemplateFile;
  constructor(name: string, description: string, icon: string) {
    const root = randomUUID();
    this.file = {
      format: TEMPLATE_FILE_FORMAT,
      version: TEMPLATE_FILE_VERSION,
      name,
      description,
      icon,
      root,
      pages: [this.page(root, null, "page", name, icon, 0)],
      properties: [],
      views: [],
      files: [],
    };
  }

  private page(id: string, parentId: string | null, kind: "page" | "database" | "row", title: string, icon: string | null, position: number) {
    return {
      id,
      parentId,
      kind,
      title,
      icon,
      description: "",
      fullWidth: false,
      compact: false,
      font: null,
      cover: null,
      coverPosition: 50,
      coverCredit: null,
      position,
      props: kind === "row" ? {} : null,
      template: false,
      defaultTemplateId: null,
      content: null,
    } satisfies TemplateFile["pages"][number];
  }

  get root() {
    return this.file.pages[0]!;
  }

  setContent(id: string, content: { type: "doc" }) {
    this.file.pages.find((x) => x.id === id)!.content = content;
  }

  subpage(title: string, icon: string, content: { type: "doc" }, parentId = this.root.id) {
    const id = randomUUID();
    const position = this.file.pages.filter((x) => x.parentId === parentId).length;
    this.file.pages.push({ ...this.page(id, parentId, "page", title, icon, position), content });
    return id;
  }

  database(title: string, icon: string, description = "", parentId = this.root.id) {
    const id = randomUUID();
    const position = this.file.pages.filter((x) => x.parentId === parentId).length;
    this.file.pages.push({ ...this.page(id, parentId, "database", title, icon, position), description, fullWidth: false });
    return new Table(this, id);
  }
}

const opt = (name: string, color: string, group?: "todo" | "in_progress" | "done") => ({ id: randomUUID(), name, color, ...(group ? { group } : {}) });
type Option = ReturnType<typeof opt>;

/** A database of the template: its columns, views and rows. */
class Table {
  constructor(
    private b: Builder,
    readonly id: string,
  ) {}

  column(name: string, type: PropertyType, config: Record<string, unknown> = {}) {
    const id = randomUUID();
    const position = this.b.file.properties.filter((x) => x.databaseId === this.id).length;
    this.b.file.properties.push({ id, databaseId: this.id, name, type, config, position });
    return id;
  }

  view(name: string, type: TemplateFile["views"][number]["type"], config: Record<string, unknown> = {}) {
    const id = randomUUID();
    const position = this.b.file.views.filter((x) => x.databaseId === this.id).length;
    this.b.file.views.push({ id, databaseId: this.id, name, type, config, position, ownerPageId: null, ownerBlockId: null });
    return id;
  }

  row(title: string, icon: string | null, values: Record<string, unknown>, content?: { type: "doc" }, template = false) {
    const id = randomUUID();
    // The title is the row page's own; it isn't kept among the cells.
    const titles = new Set(this.b.file.properties.filter((x) => x.type === "title").map((x) => x.id));
    const props = Object.fromEntries(Object.entries(values).filter(([key]) => !titles.has(key)));
    const position = this.b.file.pages.filter((x) => x.parentId === this.id).length;
    this.b.file.pages.push({
      id,
      parentId: this.id,
      kind: "row",
      title,
      icon,
      description: "",
      fullWidth: false,
      compact: false,
      font: null,
      cover: null,
      coverPosition: 50,
      coverCredit: null,
      position,
      props,
      template,
      defaultTemplateId: null,
      content: content ?? null,
    });
    return id;
  }

  /** A row template, used for every new row. */
  defaultTemplate(title: string, icon: string | null, props: Record<string, unknown>, content: { type: "doc" }) {
    const id = this.row(title, icon, props, content, true);
    this.b.file.pages.find((x) => x.id === this.id)!.defaultTemplateId = id;
    return id;
  }

  /**
   * An automation of this database. It names only ids of the file (see templateAutomationProblem). One that is on starts
   * on when the template is used in the app; every other way of using the template adds it paused.
   */
  automation(name: string, trigger: AutomationTrigger, steps: ButtonStep[], options: { enabled?: boolean; conditions?: AutomationCondition[] } = {}) {
    (this.b.file.automations ??= []).push({
      id: randomUUID(),
      databaseId: this.id,
      name,
      enabled: options.enabled ?? true,
      trigger,
      steps,
      conditions: options.conditions ?? [],
      timeZone: null,
    });
  }
}

/* ---------- The templates ---------- */

function project(L: Text) {
  const b = new Builder(L("project.name"), L("project.description"), "🚀");
  const db = b.database(L("project.tasks"), "📋");
  const title = db.column(L("common.name"), "title");
  const todo = opt(L("project.todo"), "gray", "todo");
  const doing = opt(L("project.doing"), "blue", "in_progress");
  const done = opt(L("project.done"), "green", "done");
  const status = db.column(L("common.status"), "status", { options: [todo, doing, done] });
  const high = opt(L("project.high"), "red");
  const medium = opt(L("project.medium"), "orange");
  const low = opt(L("project.low"), "gray");
  const priority = db.column(L("project.priority"), "select", { options: [high, medium, low] });
  db.column(L("project.assignee"), "person");
  const due = db.column(L("project.dates"), "date", { includeTime: false });
  const progress = db.column(L("project.progress"), "percent", { showAs: "bar" });
  db.view(L("project.board"), "board", { groupBy: status });
  db.view(L("common.table"), "table", { sorts: [{ propertyId: due, direction: "asc" }] });
  db.view(L("project.timeline"), "timeline", { dateProperty: due, timelineScale: "week" });
  db.defaultTemplate(
    L("project.taskTemplate"),
    null,
    { [status]: todo.id },
    doc(h(2, L("project.goal")), p(), h(2, L("project.checklist")), tasks("", ""), h(2, L("common.notes")), p()),
  );
  const rows: [string, Option, Option, number, number, number][] = [
    [L("project.task1"), done, high, -10, -6, 100],
    [L("project.task2"), doing, high, -5, 7, 40],
    [L("project.task3"), todo, medium, 8, 12, 0],
  ];
  for (const [name, st, pr, from, to, pct] of rows) {
    db.row(name, null, { [title]: name, [status]: st.id, [priority]: pr.id, [due]: { start: day(from), end: day(to) }, [progress]: pct });
  }
  b.setContent(
    b.root.id,
    doc(
      callout("💡", L("project.intro")),
      h(2, L("project.overview")),
      table([
        [L("project.goal"), L("project.deadline"), L("project.owner")],
        [L("project.goalExample"), "", ""],
      ]),
      h(2, L("project.tasks")),
      databaseBlock(db.id),
      h(2, L("project.milestones")),
      tasks(L("project.milestone1"), L("project.milestone2"), L("project.milestone3")),
      h(2, L("common.notes")),
      p(),
    ),
  );
  return b.file;
}

function crm(L: Text, currency: string) {
  const b = new Builder(L("crm.name"), L("crm.description"), "🤝");
  const contacts = b.database(L("crm.contacts"), "👤");
  const cName = contacts.column(L("common.name"), "title");
  const company = contacts.column(L("crm.company"), "text");
  const role = contacts.column(L("crm.jobTitle"), "text");
  const email = contacts.column(L("crm.email"), "email");
  contacts.column(L("crm.phone"), "phone");
  const lastContact = contacts.column(L("crm.lastContact"), "date", { includeTime: false });
  contacts.view(L("common.table"), "table");
  contacts.view(L("crm.cards"), "gallery", { cardSize: "small" });

  const deals = b.database(L("crm.deals"), "💼");
  const dName = deals.column(L("common.name"), "title");
  const lead = opt(L("crm.lead"), "gray");
  const qualified = opt(L("crm.qualified"), "blue");
  const proposal = opt(L("crm.proposal"), "purple");
  const won = opt(L("crm.won"), "green");
  const lost = opt(L("crm.lost"), "red");
  const stage = deals.column(L("crm.stage"), "select", { options: [lead, qualified, proposal, won, lost] });
  const amount = deals.column(L("crm.amount"), "currency", { currency, decimals: 0 });
  const contact = deals.column(L("crm.contact"), "relation", { databaseId: contacts.id, twinPropertyId: null });
  const next = deals.column(L("crm.nextStep"), "text");
  const followUp = deals.column(L("crm.followUp"), "date", { includeTime: false });
  deals.column(L("project.owner"), "person");
  deals.view(L("crm.pipeline"), "board", { groupBy: stage, calculations: { [amount]: "sum" } });
  deals.view(L("common.table"), "table", { calculations: { [amount]: "sum" } });
  deals.view(L("crm.followUps"), "calendar", { dateProperty: followUp });

  const c1 = contacts.row(L("crm.contact1"), null, {
    [cName]: L("crm.contact1"),
    [company]: L("crm.company1"),
    [role]: L("crm.role1"),
    [email]: "camille@example.com",
    [lastContact]: { start: day(-3) },
  });
  const c2 = contacts.row(L("crm.contact2"), null, {
    [cName]: L("crm.contact2"),
    [company]: L("crm.company2"),
    [role]: L("crm.role2"),
    [email]: "sam@example.org",
    [lastContact]: { start: day(-12) },
  });
  deals.row(L("crm.deal1"), null, {
    [dName]: L("crm.deal1"),
    [stage]: proposal.id,
    [amount]: 4800,
    [contact]: [c1],
    [next]: L("crm.next1"),
    [followUp]: { start: day(2) },
  });
  deals.row(L("crm.deal2"), null, {
    [dName]: L("crm.deal2"),
    [stage]: qualified.id,
    [amount]: 1500,
    [contact]: [c2],
    [next]: L("crm.next2"),
    [followUp]: { start: day(9) },
  });

  b.setContent(
    b.root.id,
    doc(callout("💡", L("crm.intro")), h(2, L("crm.pipeline")), databaseBlock(deals.id), h(2, L("crm.contacts")), databaseBlock(contacts.id)),
  );
  return b.file;
}

function meeting(L: Text) {
  const b = new Builder(L("meeting.name"), L("meeting.description"), "📝");
  const db = b.database(L("meeting.meetings"), "🗓️");
  const title = db.column(L("common.name"), "title");
  const when = db.column(L("common.date"), "date", { includeTime: true });
  const team = opt(L("meeting.team"), "blue");
  const oneOnOne = opt(L("meeting.oneOnOne"), "purple");
  const client = opt(L("meeting.client"), "orange");
  const retro = opt(L("meeting.retro"), "green");
  const type = db.column(L("meeting.type"), "select", { options: [team, oneOnOne, client, retro] });
  db.column(L("meeting.attendees"), "person");
  db.view(L("common.table"), "table", { sorts: [{ propertyId: when, direction: "desc" }] });
  db.view(L("meeting.calendar"), "calendar", { dateProperty: when });
  db.view(L("meeting.byType"), "board", { groupBy: type });
  const body = (agenda: string[], decided: string[], actions: string[]) =>
    doc(
      h(2, L("meeting.agenda")),
      ul(...agenda),
      h(2, L("common.notes")),
      p(),
      h(2, L("meeting.decisions")),
      ul(...decided),
      h(2, L("meeting.actions")),
      tasks(...actions),
    );
  db.defaultTemplate(L("meeting.template"), null, { [type]: team.id }, body([""], [""], [""]));
  const name = L("meeting.example");
  db.row(
    name,
    null,
    { [title]: name, [when]: { start: `${day(-1)}T10:00` }, [type]: team.id },
    body([L("meeting.agenda1"), L("meeting.agenda2")], [L("meeting.decision1")], [L("meeting.action1"), L("meeting.action2")]),
  );
  b.setContent(b.root.id, doc(callout("💡", L("meeting.intro")), databaseBlock(db.id)));
  return b.file;
}

function wiki(L: Text) {
  const b = new Builder(L("wiki.name"), L("wiki.description"), "📚");
  const start = b.subpage(
    L("wiki.start"),
    "👋",
    doc(
      p(L("wiki.startIntro")),
      h(2, L("wiki.whoWeAre")),
      p(L("wiki.whoWeAreText")),
      h(2, L("wiki.firstWeek")),
      tasks(L("wiki.week1"), L("wiki.week2"), L("wiki.week3"), L("wiki.week4")),
      h(2, L("wiki.whoToAsk")),
      table([
        [L("wiki.topic"), L("wiki.person")],
        [L("wiki.topic1"), ""],
        [L("wiki.topic2"), ""],
      ]),
    ),
  );
  const glossary = b.subpage(
    L("wiki.glossary"),
    "📖",
    doc(
      p(L("wiki.glossaryIntro")),
      table([
        [L("wiki.term"), L("wiki.definition")],
        [L("wiki.term1"), L("wiki.definition1")],
        [L("wiki.term2"), L("wiki.definition2")],
      ]),
    ),
  );
  const db = b.database(L("wiki.articles"), "📄", L("wiki.articlesDescription"));
  const title = db.column(L("common.name"), "title");
  const guides = opt(L("wiki.guides"), "blue");
  const processes = opt(L("wiki.processes"), "purple");
  const reference = opt(L("wiki.reference"), "green");
  const category = db.column(L("wiki.category"), "select", { options: [guides, processes, reference] });
  db.column(L("project.owner"), "person");
  const reviewed = db.column(L("wiki.reviewed"), "date", { includeTime: false });
  db.view(L("wiki.byCategory"), "board", { groupBy: category });
  db.view(L("common.table"), "table", { sorts: [{ propertyId: reviewed, direction: "asc" }] });
  db.defaultTemplate(
    L("wiki.articleTemplate"),
    null,
    {},
    doc(callout("📌", L("wiki.summaryHint")), h(2, L("wiki.context")), p(), h(2, L("wiki.steps")), ol("", ""), h(2, L("wiki.seeAlso")), p()),
  );
  const a1 = L("wiki.article1");
  db.row(
    a1,
    "✍️",
    { [title]: a1, [category]: guides.id, [reviewed]: { start: day(-20) } },
    doc(
      callout("📌", L("wiki.article1Summary")),
      h(2, L("wiki.steps")),
      ol(L("wiki.article1Step1"), L("wiki.article1Step2"), L("wiki.article1Step3")),
      toggle(L("wiki.faq"), p(L("wiki.faqAnswer"))),
    ),
  );
  const a2 = L("wiki.article2");
  db.row(a2, "🧰", { [title]: a2, [category]: reference.id, [reviewed]: { start: day(-60) } }, doc(ul(L("wiki.tool1"), L("wiki.tool2"), L("wiki.tool3"))));
  b.setContent(
    b.root.id,
    doc(
      callout("👋", L("wiki.intro")),
      h(2, L("wiki.startHere")),
      pageLink(start, L("wiki.start")),
      pageLink(glossary, L("wiki.glossary")),
      h(2, L("wiki.articles")),
      databaseBlock(db.id),
      quote(L("wiki.tip")),
    ),
  );
  return b.file;
}

function journal(L: Text) {
  const b = new Builder(L("journal.name"), L("journal.description"), "📔");
  const db = b.database(L("journal.entries"), "🖋️");
  const title = db.column(L("common.name"), "title");
  const date = db.column(L("common.date"), "date", { includeTime: false });
  const great = opt(L("journal.great"), "green");
  const good = opt(L("journal.good"), "blue");
  const okay = opt(L("journal.okay"), "yellow");
  const hard = opt(L("journal.hard"), "red");
  const mood = db.column(L("journal.mood"), "select", { options: [great, good, okay, hard] });
  const tags = db.column(L("journal.tags"), "multi_select", {
    options: [
      opt(L("journal.tagWork"), "blue"),
      opt(L("journal.tagFamily"), "pink"),
      opt(L("journal.tagHealth"), "green"),
      opt(L("journal.tagIdeas"), "purple"),
    ],
  });
  db.view(L("journal.list"), "list", { sorts: [{ propertyId: date, direction: "desc" }] });
  db.view(L("meeting.calendar"), "calendar", { dateProperty: date });
  db.view(L("journal.moods"), "board", { groupBy: mood });
  const prompts = (grateful: string[], highlight: string, better: string, tomorrow: string[]) =>
    doc(
      h(3, L("journal.grateful")),
      ul(...grateful),
      h(3, L("journal.highlight")),
      p(highlight),
      h(3, L("journal.better")),
      p(better),
      h(3, L("journal.tomorrow")),
      tasks(...tomorrow),
    );
  db.defaultTemplate(L("journal.template"), null, {}, prompts(["", "", ""], "", "", [""]));
  const name = L("journal.example");
  db.row(
    name,
    "☀️",
    { [title]: name, [date]: { start: day(0) }, [mood]: good.id, [tags]: [] },
    prompts([L("journal.grateful1"), L("journal.grateful2")], L("journal.highlight1"), L("journal.better1"), [L("journal.tomorrow1")]),
  );
  b.setContent(b.root.id, doc(callout("💡", L("journal.intro")), databaseBlock(db.id)));
  return b.file;
}

function reading(L: Text) {
  const b = new Builder(L("reading.name"), L("reading.description"), "📚");
  const db = b.database(L("reading.library"), "📖");
  const title = db.column(L("reading.title"), "title");
  const author = db.column(L("reading.author"), "text");
  const book = opt(L("reading.book"), "brown");
  const article = opt(L("reading.article"), "blue");
  const podcast = opt(L("reading.podcast"), "purple");
  const type = db.column(L("reading.type"), "select", { options: [book, article, podcast] });
  const toRead = opt(L("reading.toRead"), "gray", "todo");
  const readingNow = opt(L("reading.reading"), "blue", "in_progress");
  const finished = opt(L("reading.finished"), "green", "done");
  const status = db.column(L("common.status"), "status", { options: [toRead, readingNow, finished] });
  const stars = ["⭐", "⭐⭐", "⭐⭐⭐", "⭐⭐⭐⭐", "⭐⭐⭐⭐⭐"].map((s) => opt(s, "yellow"));
  const rating = db.column(L("reading.rating"), "select", { options: stars });
  const finishedOn = db.column(L("reading.finishedOn"), "date", { includeTime: false });
  db.column(L("reading.link"), "url");
  db.view(L("reading.shelf"), "board", { groupBy: status });
  db.view(L("reading.covers"), "gallery", { cardSize: "small" });
  db.view(L("common.table"), "table");
  db.defaultTemplate(
    L("reading.template"),
    null,
    { [type]: book.id, [status]: toRead.id },
    doc(h(2, L("reading.summary")), p(), h(2, L("reading.ideas")), ul(""), h(2, L("reading.quotes")), quote("")),
  );
  const books: [string, string, Option, number | null, number | null][] = [
    [L("reading.book1"), L("reading.author1"), finished, 4, -14],
    [L("reading.book2"), L("reading.author2"), readingNow, null, null],
    [L("reading.book3"), L("reading.author3"), toRead, null, null],
  ];
  for (const [name, by, st, stars_, on] of books) {
    db.row(name, "📕", {
      [title]: name,
      [author]: by,
      [type]: book.id,
      [status]: st.id,
      ...(stars_ !== null ? { [rating]: stars[stars_]!.id } : {}),
      ...(on !== null ? { [finishedOn]: { start: day(on) } } : {}),
    });
  }
  b.setContent(b.root.id, doc(callout("💡", L("reading.intro")), databaseBlock(db.id)));
  return b.file;
}

function budget(L: Text, currency: string) {
  const b = new Builder(L("budget.name"), L("budget.description"), "💰");
  const db = b.database(L("budget.transactions"), "💸");
  const title = db.column(L("common.name"), "title");
  const amount = db.column(L("crm.amount"), "currency", { currency, decimals: 2 });
  const income = opt(L("budget.income"), "green");
  const expense = opt(L("budget.expense"), "red");
  const type = db.column(L("budget.type"), "select", { options: [income, expense] });
  const cats = {
    salary: opt(L("budget.salary"), "green"),
    housing: opt(L("budget.housing"), "brown"),
    food: opt(L("budget.food"), "orange"),
    transport: opt(L("budget.transport"), "blue"),
    leisure: opt(L("budget.leisure"), "pink"),
    health: opt(L("budget.health"), "purple"),
    other: opt(L("budget.other"), "gray"),
  };
  const category = db.column(L("budget.category"), "select", { options: Object.values(cats) });
  const date = db.column(L("common.date"), "date", { includeTime: false });
  db.column(L("budget.paid"), "checkbox");
  db.view(L("common.table"), "table", { sorts: [{ propertyId: date, direction: "desc" }], calculations: { [amount]: "sum" } });
  const expensesView = db.view(L("budget.expenses"), "table", {
    filters: [{ propertyId: type, operator: "is", value: expense.id }],
    calculations: { [amount]: "sum" },
    groupBy: category,
  });
  const incomesView = db.view(L("budget.incomes"), "table", {
    filters: [{ propertyId: type, operator: "is", value: income.id }],
    calculations: { [amount]: "sum" },
  });
  db.view(L("meeting.calendar"), "calendar", { dateProperty: date });
  const rows: [string, number, Option, Option, number][] = [
    [L("budget.row1"), 2500, income, cats.salary, -10],
    [L("budget.row2"), 850, expense, cats.housing, -9],
    [L("budget.row3"), 124.6, expense, cats.food, -6],
    [L("budget.row4"), 75, expense, cats.transport, -5],
    [L("budget.row5"), 32, expense, cats.leisure, -2],
  ];
  for (const [name, value, kind, cat, when] of rows) {
    db.row(name, null, { [title]: name, [amount]: value, [type]: kind.id, [category]: cat.id, [date]: { start: day(when) } });
  }
  b.setContent(
    b.root.id,
    doc(
      callout("💡", L("budget.intro")),
      h(2, L("budget.overview")),
      {
        type: "columns",
        content: [
          [incomesView, L("budget.incomes"), "💰", "green", false],
          [expensesView, L("budget.expenses"), "💸", "red", true],
        ].map(([viewId, label, icon, color, invertTrend]) => ({
          type: "column",
          content: [
            {
              type: "metric",
              attrs: {
                mode: "aggregate",
                databaseId: db.id,
                viewId,
                rowId: null,
                property: amount,
                fn: "sum",
                label,
                icon,
                size: "m",
                color,
                rules: [],
                dateProp: date,
                period: "month",
                cumulative: false,
                invertTrend,
              },
            },
          ],
        })),
      },
      {
        type: "columns",
        content: [
          {
            type: "column",
            content: [{ type: "chart", attrs: { databaseId: db.id, viewId: expensesView, kind: "donut", groupBy: category, measure: amount } }],
          },
          { type: "column", content: [{ type: "chart", attrs: { databaseId: db.id, viewId: null, kind: "column", groupBy: type, measure: amount } }] },
        ],
      },
      h(2, L("budget.transactions")),
      databaseBlock(db.id),
    ),
  );
  return b.file;
}

/** The default of a person column: the person who adds the row (see columnDefaultSchema). */
const creator = { kind: "creator" } as const;

/** A condition that holds when a status or select column is not the given option. */
const notOption = (property: string, option: string): AutomationCondition => ({
  type: "row",
  filter: { mode: "and", children: [{ propertyId: property, operator: "is_not", value: option }] },
});

/** A step that tells the people of a column. Nobody is told when the cell is empty (the sample rows name no one). */
const tellPeople = (property: string, title: string): ButtonStep => ({ type: "notify", to: [{ kind: "people", propertyId: property, fallback: "none" }], title });

/** Blocks side by side. */
const columns = (...cells: N[][]): N => ({ type: "columns", content: cells.map((content) => ({ type: "column", content })) });
/** The same columns, each with this share of the row's width. */
const shared = (row: N, ...shares: number[]): N => ({ ...row, content: row.content!.map((column, i) => ({ ...column, attrs: { width: shares[i] } })) });

/** A date column's cell, shown in red in a view while its day is past and the row is not done. */
const overdueRule = (dateColumn: string, doneColumn: string, doneOption: string) => ({
  id: randomUUID(),
  condition: {
    mode: "and" as const,
    children: [
      { propertyId: dateColumn, operator: "before" as const, value: "today" },
      { propertyId: doneColumn, operator: "is_not" as const, value: doneOption },
    ],
  },
  target: { cell: dateColumn },
  style: { text: "red" as const },
});

/** Every week on that day (0 is Sunday) at that time. Its time zone and first day are set when the template is used. */
const weekly = (weekday: number, time: string): AutomationTrigger => ({
  type: "schedule",
  frequency: "weekly",
  interval: 1,
  weekdays: [weekday],
  monthDay: 1,
  time,
  timeZone: "UTC",
  startDate: day(0),
  endDate: null,
});

/**
 * The planning hub: tasks, payments, appointments and ideas, a dashboard, and reminders that tell the people named in
 * the rows. Its sample rows name no person, so using it tells nobody anything. Every automation names only ids of the
 * file (see templateAutomationProblem). Two ask the AI: they wait, switched off, since an administrator has to allow
 * AI runs in automations, and a person has to read their instructions before turning them on.
 */
function hub(L: Text, currency: string) {
  const b = new Builder(L("hub.name"), L("hub.description"), "🧭");

  /* ---------- Tasks ---------- */
  const tasks = b.database(L("hub.tasks"), "✅");
  const tTitle = tasks.column(L("common.name"), "title");
  const todo = opt(L("hub.todo"), "gray", "todo");
  const doing = opt(L("hub.inProgress"), "blue", "in_progress");
  const done = opt(L("hub.done"), "green", "done");
  const tStatus = tasks.column(L("common.status"), "status", { options: [todo, doing, done], default: todo.id });
  const high = opt(L("hub.high"), "red");
  const medium = opt(L("hub.medium"), "orange");
  const low = opt(L("hub.low"), "gray");
  const tPriority = tasks.column(L("hub.priority"), "select", { options: [high, medium, low], default: medium.id });
  const tAssignee = tasks.column(L("hub.assignee"), "person", { default: creator });
  const tDeadline = tasks.column(L("hub.deadline"), "date", { includeTime: false });
  const main = opt(L("hub.mainLocation"), "blue");
  const remote = opt(L("hub.remote"), "purple");
  const onTheGo = opt(L("hub.onTheGo"), "orange");
  const tLocation = tasks.column(L("hub.location"), "select", { options: [main, remote, onTheGo], default: main.id });
  tasks.column(L("hub.created"), "created_time");
  const openTasks = { propertyId: tStatus, operator: "is_not", value: done.id };
  tasks.view(L("hub.board"), "board", { groupBy: tStatus });
  tasks.view(L("hub.mine"), "table", {
    filterGroup: { mode: "and", children: [{ propertyId: tAssignee, operator: "contains", value: "me" }, openTasks] },
    sorts: [{ propertyId: tDeadline, direction: "asc" }],
  });
  const tOpen = tasks.view(L("hub.open"), "table", { filterGroup: { mode: "and", children: [openTasks] }, sorts: [{ propertyId: tDeadline, direction: "asc" }] });
  const tDueSoon = tasks.view(L("hub.dueSoon"), "table", {
    filterGroup: { mode: "and", children: [openTasks, { propertyId: tDeadline, operator: "on_or_before", value: "one_week_from_now" }] },
    sorts: [{ propertyId: tDeadline, direction: "asc" }],
    formatRules: [overdueRule(tDeadline, tStatus, done.id)],
  });
  const tOverdue = tasks.view(L("hub.overdue"), "table", {
    filterGroup: { mode: "and", children: [openTasks, { propertyId: tDeadline, operator: "before", value: "today" }] },
    sorts: [{ propertyId: tDeadline, direction: "asc" }],
    formatRules: [overdueRule(tDeadline, tStatus, done.id)],
  });
  tasks.view(L("hub.byLocation"), "board", { groupBy: tLocation });
  tasks.view(L("hub.calendar"), "calendar", { dateProperty: tDeadline });
  tasks.view(L("hub.all"), "table", { sorts: [{ propertyId: tDeadline, direction: "asc" }] });
  const taskRows: [string, Option, Option, number, Option][] = [
    [L("hub.task1"), doing, high, 2, main],
    [L("hub.task2"), todo, medium, 5, onTheGo],
    [L("hub.task3"), todo, low, 10, remote],
    [L("hub.task4"), done, medium, -3, main],
    [L("hub.task5"), todo, high, -2, onTheGo],
  ];
  for (const [name, status, priority, days, where] of taskRows) {
    tasks.row(name, null, { [tTitle]: name, [tStatus]: status.id, [tPriority]: priority.id, [tDeadline]: { start: day(days) }, [tLocation]: where.id });
  }
  tasks.automation(
    L("hub.autoAssigned"),
    { type: "property_changed", propertyId: tAssignee, to: null },
    [tellPeople(tAssignee, L("hub.noticeAssigned"))],
  );
  tasks.automation(
    L("hub.autoDayBefore"),
    { type: "date_reached", propertyId: tDeadline, offset: { n: 1, unit: "days" } },
    [tellPeople(tAssignee, L("hub.noticeDayBefore"))],
    { conditions: [notOption(tStatus, done.id)] },
  );
  tasks.automation(
    L("hub.autoWeekly"),
    weekly(1, "08:00"),
    [{ type: "add_row", databaseId: tasks.id, values: { [tTitle]: L("hub.weeklyReview"), [tDeadline]: "{{today}}" }, open: false }],
    { enabled: false },
  );
  tasks.automation(
    L("hub.autoAiSummary"),
    weekly(1, "07:30"),
    [
      {
        type: "ai",
        instructions: L("hub.aiSummary"),
        sources: { ...NO_AI_SOURCES, viewId: tDueSoon },
        depth: "quick",
        output: { kind: "text" },
      },
      { type: "notify", to: [{ kind: "runner" }], title: L("hub.noticeAiSummary"), body: "{{ai.text}}" },
    ],
    { enabled: false },
  );

  /* ---------- Payments ---------- */
  const payments = b.database(L("hub.payments"), "💳");
  const pTitle = payments.column(L("common.name"), "title");
  const pAmount = payments.column(L("hub.amount"), "currency", { currency, decimals: 2 });
  const pDue = payments.column(L("hub.due"), "date", { includeTime: false });
  const open = opt(L("hub.open"), "gray", "todo");
  const scheduled = opt(L("hub.scheduled"), "blue", "in_progress");
  const paid = opt(L("hub.paid"), "green", "done");
  const pStatus = payments.column(L("common.status"), "status", { options: [open, scheduled, paid], default: open.id });
  const monthly = opt(L("hub.monthly"), "blue");
  const quarterly = opt(L("hub.quarterly"), "purple");
  const yearly = opt(L("hub.yearly"), "orange");
  const pRepeats = payments.column(L("hub.repeats"), "select", { options: [monthly, quarterly, yearly] });
  const categories = {
    premises: opt(L("hub.premises"), "brown"),
    utilities: opt(L("hub.utilities"), "blue"),
    insurance: opt(L("hub.insurance"), "purple"),
    subscriptions: opt(L("hub.subscriptions"), "pink"),
    taxes: opt(L("hub.taxes"), "orange"),
    other: opt(L("hub.other"), "gray"),
  };
  const pCategory = payments.column(L("hub.category"), "select", { options: Object.values(categories) });
  const pResponsible = payments.column(L("hub.responsible"), "person", { default: creator });
  const pPaidOn = payments.column(L("hub.paidOn"), "date", { includeTime: false });
  // Filled once a repeating payment has its next one, so that marking it Paid again adds no second one. A date, not a
  // checkbox: the dashboard's rows widget would offer a checkbox as the payment's own tick box.
  const pNextAdded = payments.column(L("hub.nextAdded"), "date", { includeTime: false });
  payments.column(L("hub.reference"), "text");
  payments.column(L("hub.document"), "file");
  const unpaid = { propertyId: pStatus, operator: "is_not", value: paid.id };
  const pOpen = payments.view(L("hub.open"), "table", {
    filterGroup: { mode: "and", children: [unpaid] },
    sorts: [{ propertyId: pDue, direction: "asc" }],
    calculations: { [pAmount]: "sum" },
    formatRules: [overdueRule(pDue, pStatus, paid.id)],
  });
  const pDue30 = payments.view(L("hub.due30"), "table", {
    filterGroup: { mode: "and", children: [unpaid, { propertyId: pDue, operator: "within", value: "next:30:day" }] },
    sorts: [{ propertyId: pDue, direction: "asc" }],
    calculations: { [pAmount]: "sum" },
  });
  payments.view(L("hub.overdue"), "table", {
    filterGroup: { mode: "and", children: [unpaid, { propertyId: pDue, operator: "before", value: "today" }] },
    sorts: [{ propertyId: pDue, direction: "asc" }],
    calculations: { [pAmount]: "sum" },
    formatRules: [overdueRule(pDue, pStatus, paid.id)],
  });
  payments.view(L("hub.byMonth"), "table", { groupBy: pDue, sorts: [{ propertyId: pDue, direction: "asc" }], calculations: { [pAmount]: "sum" } });
  payments.view(L("hub.calendar"), "calendar", { dateProperty: pDue });
  payments.view(L("hub.recurring"), "table", {
    filterGroup: { mode: "and", children: [{ propertyId: pRepeats, operator: "is_not_empty" }] },
    sorts: [{ propertyId: pDue, direction: "asc" }],
    calculations: { [pAmount]: "sum" },
  });
  payments.view(L("hub.paid"), "table", {
    filterGroup: { mode: "and", children: [{ propertyId: pStatus, operator: "is", value: paid.id }] },
    sorts: [{ propertyId: pPaidOn, direction: "desc" }],
    calculations: { [pAmount]: "sum" },
  });
  const paymentRows: [string, number, Option, Option, Option | null, number, number | null][] = [
    [L("hub.pay1"), 39, categories.subscriptions, open, monthly, 5, null],
    [L("hub.pay2"), 480, categories.insurance, scheduled, yearly, 40, null],
    [L("hub.pay3"), 85.5, categories.utilities, open, monthly, -2, null],
    [L("hub.pay4"), 620, categories.taxes, paid, null, -20, -21],
  ];
  for (const [name, amount, category, status, repeats, days, paidDays] of paymentRows) {
    payments.row(name, null, {
      [pTitle]: name,
      [pAmount]: amount,
      [pCategory]: category.id,
      [pStatus]: status.id,
      [pDue]: { start: day(days) },
      ...(repeats ? { [pRepeats]: repeats.id } : {}),
      ...(paidDays !== null ? { [pPaidOn]: { start: day(paidDays) } } : {}),
    });
  }
  const unlessPaid = { conditions: [notOption(pStatus, paid.id)] };
  payments.automation(L("hub.autoPay3"), { type: "date_reached", propertyId: pDue, offset: { n: 3, unit: "days" } }, [tellPeople(pResponsible, L("hub.noticePay3"))], unlessPaid);
  payments.automation(L("hub.autoPay0"), { type: "date_reached", propertyId: pDue }, [tellPeople(pResponsible, L("hub.noticePay0"))], unlessPaid);
  payments.automation(
    L("hub.autoStamp"),
    { type: "property_changed", propertyId: pStatus, to: paid.id },
    [{ type: "update_row", values: { [pPaidOn]: "{{today}}" } }],
  );
  // The next payment of a repeating one: the same name, amount and category, the due day a month, a quarter or a year later.
  // Without a due day there is nothing to count from, so such a payment creates none (and no failure is reported).
  // The row then notes the day its next one was added: corrected to Open and marked Paid again, it creates no other.
  // Cells are read by their column's name ({{row.Amount}}, prop("Due")): renaming a column rewrites it
  // (renameStepReferences). A choice copied this way is written as its option's name, so renaming an option keeps working.
  const cell = (key: keyof BuiltinText) => `{{row.${L(key)}}}`;
  const next = (name: string, repeats: Option, months: number) =>
    payments.automation(
      name,
      { type: "property_changed", propertyId: pStatus, to: paid.id },
      [
        {
          type: "add_row",
          databaseId: payments.id,
          values: {
            [pTitle]: "{{row.title}}",
            [pAmount]: cell("hub.amount"),
            [pCategory]: cell("hub.category"),
            [pRepeats]: cell("hub.repeats"),
            [pStatus]: open.id,
            [pDue]: `{{= dateAdd(prop("${L("hub.due")}"), ${months}, "months")}}`,
          },
          open: false,
        },
        { type: "update_row", values: { [pNextAdded]: "{{today}}" } },
      ],
      {
        conditions: [
          {
            type: "row",
            filter: {
              mode: "and",
              children: [
                { propertyId: pRepeats, operator: "is", value: repeats.id },
                { propertyId: pDue, operator: "is_not_empty" },
                { propertyId: pNextAdded, operator: "is_empty" },
              ],
            },
          },
        ],
      },
    );
  next(L("hub.autoNextMonthly"), monthly, 1);
  next(L("hub.autoNextQuarterly"), quarterly, 3);
  next(L("hub.autoNextYearly"), yearly, 12);

  /* ---------- Appointments ---------- */
  const appointments = b.database(L("hub.appointments"), "🗓️");
  const aTitle = appointments.column(L("common.name"), "title");
  const aWhen = appointments.column(L("hub.when"), "date", { includeTime: true });
  // Where and Details are plain text: a calendar sync maps an event's location and description to text columns.
  const aWhere = appointments.column(L("hub.where"), "text");
  const aDetails = appointments.column(L("hub.details"), "text");
  const aWith = appointments.column(L("hub.with"), "person", { default: creator });
  const meeting = opt(L("hub.meeting"), "blue");
  const visit = opt(L("hub.visit"), "green");
  const call = opt(L("hub.call"), "orange");
  const event = opt(L("hub.event"), "purple");
  const aOther = opt(L("hub.other"), "gray");
  const aType = appointments.column(L("hub.type"), "select", { options: [meeting, visit, call, event, aOther] });
  appointments.view(L("hub.upcoming"), "table", {
    filterGroup: { mode: "and", children: [{ propertyId: aWhen, operator: "on_or_after", value: "today" }] },
    sorts: [{ propertyId: aWhen, direction: "asc" }],
  });
  appointments.view(L("hub.calendar"), "calendar", { dateProperty: aWhen });
  appointments.view(L("hub.week"), "calendar", { dateProperty: aWhen, calendarMode: "week" });
  appointments.view(L("hub.all"), "table", { sorts: [{ propertyId: aWhen, direction: "desc" }] });
  const appointmentRows: [string, Option, number, string][] = [
    [L("hub.appt1"), meeting, 1, "10:00"],
    [L("hub.appt2"), visit, 4, "14:30"],
    [L("hub.appt3"), call, 2, "16:00"],
  ];
  for (const [name, type, days, time] of appointmentRows) {
    appointments.row(name, null, { [aTitle]: name, [aType]: type.id, [aWhen]: { start: `${day(days)}T${time}` } });
  }
  appointments.automation(
    L("hub.autoAppointment"),
    { type: "date_reached", propertyId: aWhen, offset: { n: 1, unit: "hours" } },
    [tellPeople(aWith, L("hub.noticeAppointment"))],
  );

  /* ---------- Ideas and events ---------- */
  const ideas = b.database(L("hub.ideas"), "💡");
  const iTitle = ideas.column(L("common.name"), "title");
  const iDate = ideas.column(L("hub.date"), "date", { includeTime: false });
  ideas.column(L("hub.place"), "text");
  ideas.column(L("hub.link"), "url");
  const everyone = opt(L("hub.everyone"), "green");
  const smallGroup = opt(L("hub.smallGroup"), "blue");
  const oneToOne = opt(L("hub.oneToOne"), "purple");
  const iAudience = ideas.column(L("hub.audience"), "select", { options: [everyone, smallGroup, oneToOne] });
  const indoor = opt(L("hub.indoor"), "orange");
  const outdoor = opt(L("hub.outdoor"), "green");
  const iSetting = ideas.column(L("hub.setting"), "select", { options: [indoor, outdoor] });
  const fresh = opt(L("hub.new"), "gray");
  const shortlisted = opt(L("hub.shortlisted"), "blue");
  const planned = opt(L("hub.planned"), "green");
  const notForUs = opt(L("hub.notForUs"), "red");
  const iStatus = ideas.column(L("common.status"), "select", { options: [fresh, shortlisted, planned, notForUs], default: fresh.id });
  const suggested = opt(L("hub.suggested"), "purple");
  const byHand = opt(L("hub.byHand"), "gray");
  const iSource = ideas.column(L("hub.source"), "select", { options: [suggested, byHand], default: byHand.id });
  const iNew = ideas.view(L("hub.new"), "table", { filterGroup: { mode: "and", children: [{ propertyId: iStatus, operator: "is", value: fresh.id }] } });
  ideas.view(L("hub.board"), "board", { groupBy: iStatus });
  ideas.view(L("hub.indoor"), "table", { filterGroup: { mode: "and", children: [{ propertyId: iSetting, operator: "is", value: indoor.id }] } });
  ideas.view(L("hub.byAudience"), "board", { groupBy: iAudience });
  ideas.view(L("hub.calendar"), "calendar", { dateProperty: iDate });
  const ideaRows: [string, Option, Option, Option, number][] = [
    [L("hub.idea1"), everyone, outdoor, fresh, 14],
    [L("hub.idea2"), smallGroup, indoor, fresh, 9],
    [L("hub.idea3"), everyone, indoor, shortlisted, 20],
  ];
  for (const [name, audience, setting, status, days] of ideaRows) {
    ideas.row(name, null, { [iTitle]: name, [iAudience]: audience.id, [iSetting]: setting.id, [iStatus]: status.id, [iSource]: byHand.id, [iDate]: { start: day(days) } });
  }
  // The planned idea becomes an appointment, with what the idea already says about when, where and how to find it.
  ideas.automation(
    L("hub.autoPlanned"),
    { type: "property_changed", propertyId: iStatus, to: planned.id },
    [
      {
        type: "add_row",
        databaseId: appointments.id,
        values: {
          [aTitle]: "{{row.title}}",
          [aWhen]: cell("hub.date"),
          [aType]: event.id,
          [aWhere]: cell("hub.place"),
          [aDetails]: cell("hub.link"),
        },
        open: false,
      },
    ],
  );
  // What it suggests arrives as new ideas: their status and source are set here, never by the model, so that a
  // suggestion can't call itself planned and become an appointment.
  ideas.automation(
    L("hub.autoAiEvents"),
    weekly(4, "08:00"),
    [
      {
        type: "ai",
        instructions: L("hub.aiEvents"),
        sources: { ...NO_AI_SOURCES, web: true },
        depth: "quick",
        output: { kind: "rows", databaseId: ideas.id, max: 5, values: { [iStatus]: fresh.id, [iSource]: suggested.id } },
      },
      { type: "notify", to: [{ kind: "runner" }], title: L("hub.noticeAiEvents"), body: "{{ai.text}}" },
    ],
    { enabled: false },
  );

  /* ---------- Getting started ---------- */
  const start = b.subpage(
    L("hub.start"),
    "👋",
    doc(
      { type: "callout", attrs: { emoji: "🧭" }, content: [p(L("hub.intro")), ol(L("hub.step1"), L("hub.step2"), L("hub.step3"))] },
      p(L("hub.gsIntro")),
      toggle(L("hub.gsOwn"), p(L("hub.gsOwnText"))),
      toggle(L("hub.gsReminders"), p(L("hub.gsRemindersText"))),
      toggle(L("hub.gsCalendar"), p(L("hub.gsCalendarText"))),
      toggle(L("hub.gsSuggestions"), p(L("hub.gsSuggestionsText"))),
      toggle(L("hub.gsRecurring"), p(L("hub.gsRecurringText"))),
      toggle(L("hub.gsChat"), p(L("hub.gsChatText"))),
    ),
  );

  /* ---------- The dashboard ---------- */
  const value = (databaseId: string, viewId: string, property: string | null, fn: "count_all" | "sum", label: string, icon: string, color: string, rules: unknown[] = []): N => ({
    type: "metric",
    attrs: {
      mode: "aggregate",
      databaseId,
      viewId,
      rowId: null,
      property,
      fn,
      label,
      icon,
      size: "m",
      color,
      rules,
      dateProp: null,
      period: "month",
      cumulative: false,
      invertTrend: false,
    },
  });
  const source = (databaseId: string, propertyId: string, color: string) => ({ databaseId, propertyId, color });
  // Everything at one look, on a tablet held across too: the full width, compact, and no text but the names of the lists.
  b.root.fullWidth = true;
  b.root.compact = true;
  b.setContent(
    b.root.id,
    doc(
      columns(
        [value(tasks.id, tOpen, null, "count_all", L("hub.openTasks"), "✅", "blue")],
        [value(tasks.id, tOverdue, null, "count_all", L("hub.overdueTasks"), "⏰", "green", [{ op: "gt", value: "0", color: "red" }])],
        [value(payments.id, pOpen, pAmount, "sum", L("hub.openPayments"), "💳", "orange")],
        [value(payments.id, pDue30, pAmount, "sum", L("hub.due30"), "📅", "purple")],
      ),
      // The payments get a little more room than the others: an amount and a date stand beside each name.
      shared(
        columns(
          [{ type: "databaseRows", attrs: { databaseId: tasks.id, viewId: tDueSoon, limit: 5, properties: [tDeadline] } }],
          [
            {
              type: "upcomingEvents",
              attrs: {
                sources: [source(appointments.id, aWhen, "blue"), source(payments.id, pDue, "green"), source(tasks.id, tDeadline, "orange")],
                days: 14,
              },
            },
          ],
          [{ type: "databaseRows", attrs: { databaseId: payments.id, viewId: pOpen, limit: 5, properties: [pAmount, pDue] } }],
        ),
        0.31,
        0.33,
        0.36,
      ),
      columns(
        [{ type: "databaseRows", attrs: { databaseId: ideas.id, viewId: iNew, limit: 5, properties: [iDate, iAudience] } }],
        [{ type: "chart", attrs: { databaseId: payments.id, viewId: pOpen, kind: "bar", groupBy: pCategory, measure: pAmount } }],
      ),
      p(...links([tasks.id, L("hub.tasks")], [payments.id, L("hub.payments")], [appointments.id, L("hub.appointments")], [ideas.id, L("hub.ideas")], [start, L("hub.start")])),
    ),
  );
  return b.file;
}

const CATEGORY: Record<BuiltinTemplate, "work" | "personal" | "both"> = {
  project: "work",
  crm: "work",
  meeting: "work",
  wiki: "work",
  journal: "personal",
  reading: "personal",
  budget: "personal",
  hub: "both",
};
export const builtinCategory = (key: BuiltinTemplate) => CATEGORY[key];

/** The currency of the examples: the euro, but the dollar in English and Arabic, which is read in many countries, and the lira in Turkish. */
const currencyOf = (locale: Locale) => (locale === "en" || locale === "ar" ? "USD" : locale === "tr" ? "TRY" : "EUR");

/** A ready-made template, in that language. */
export function builtinTemplate(key: BuiltinTemplate, locale: Locale): TemplateFile {
  const dict = BUILTIN_TEXT[locale] ?? BUILTIN_TEXT.en;
  const L: Text = (k) => dict[k] ?? BUILTIN_TEXT.en[k];
  switch (key) {
    case "project":
      return project(L);
    case "crm":
      return crm(L, currencyOf(locale));
    case "meeting":
      return meeting(L);
    case "wiki":
      return wiki(L);
    case "journal":
      return journal(L);
    case "reading":
      return reading(L);
    case "budget":
      return budget(L, currencyOf(locale));
    case "hub":
      return hub(L, currencyOf(locale));
  }
}

export const isBuiltinTemplate = (key: string): key is BuiltinTemplate => (BUILTIN_TEMPLATES as readonly string[]).includes(key);

/**
 * Just enough of a page for react-dom to draw into and keep state between draws, for tests of what a click changes and
 * where the focus goes. No layout, no events: `press` calls what React would call.
 */
export class FakeNode {
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  attributes = new Map<string, string>();
  style: Record<string, unknown> = { setProperty: () => {} };
  namespaceURI = "http://www.w3.org/1999/xhtml";
  nodeValue: string | null = null;
  value = "";
  disabled = false;
  scrollTop = 0;
  scrollHeight = 0;
  constructor(
    public ownerDocument: FakeDocument,
    public nodeName: string,
    public nodeType = 1,
  ) {}
  get tagName() {
    return this.nodeName;
  }
  get parentElement(): FakeNode | null {
    return this.parentNode;
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  get lastChild(): FakeNode | null {
    return this.childNodes.at(-1) ?? null;
  }
  get nextSibling(): FakeNode | null {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get options() {
    return this.all().filter((n) => n.nodeName === "OPTION");
  }
  get dataset() {
    return { chat: this.attributes.get("data-chat") };
  }
  get isConnected() {
    return this.ownerDocument.body.contains(this);
  }
  get textContent(): string {
    return this.nodeType === 3 ? (this.nodeValue ?? "") : this.childNodes.map((n) => n.textContent).join("");
  }
  set textContent(text: string) {
    for (const n of [...this.childNodes]) this.removeChild(n);
    if (text) this.appendChild(this.ownerDocument.createTextNode(text));
  }
  appendChild(node: FakeNode) {
    return this.insertBefore(node, null);
  }
  insertBefore(node: FakeNode, before: FakeNode | null) {
    if (node.parentNode) node.parentNode.childNodes = node.parentNode.childNodes.filter((n) => n !== node);
    node.parentNode = this;
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
    return node;
  }
  removeChild(node: FakeNode) {
    // As in a browser: the focus falls back to the page when what had it goes.
    if (node.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
    this.childNodes = this.childNodes.filter((n) => n !== node);
    node.parentNode = null;
    return node;
  }
  contains(node: FakeNode | null): boolean {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
    // As in a browser: a control that is turned off, by itself or with the group of fields around it, can't keep the focus.
    if (name === "disabled" && this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  addEventListener() {}
  removeEventListener() {}
  scrollTo() {}
  setSelectionRange() {}
  focus() {
    if (this.isConnected && !this.isOff) this.ownerDocument.activeElement = this;
  }
  /** As in a browser: the focus goes to the page, and what had it is told, unless it is off the page by then. */
  blur() {
    if (this.ownerDocument.activeElement !== this) return;
    this.ownerDocument.activeElement = this.ownerDocument.body;
    propsOf(this).onBlur?.({ target: this, currentTarget: this, relatedTarget: null });
  }
  /** Knows only which of the two comes first on the page. */
  compareDocumentPosition(other: FakeNode) {
    const all = this.ownerDocument.body.all();
    return all.indexOf(other) < all.indexOf(this) ? 2 : 4;
  }
  /** Turned off, by itself or with the group of fields around it. */
  get isOff(): boolean {
    return this.hasAttribute("disabled") || !!this.closest("fieldset")?.hasAttribute("disabled");
  }
  /** The elements below it, in order. */
  all(): FakeNode[] {
    return this.childNodes.flatMap((n) => (n.nodeType === 1 ? [n, ...n.all()] : []));
  }
  get children(): FakeNode[] {
    return this.childNodes.filter((n) => n.nodeType === 1);
  }
  get nextElementSibling(): FakeNode | null {
    const all = this.parentNode?.children ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get previousElementSibling(): FakeNode | null {
    const all = this.parentNode?.children ?? [];
    return all[all.indexOf(this) - 1] ?? null;
  }
  /** Knows `[attribute]`, `[attribute='value']`, `.class`, `tag`, `tag:not(:disabled)`, `:focus-visible` and lists of them, no more. */
  matches(selector: string): boolean {
    return selector.split(/,\s*/).some((one) => {
      // As after a key press.
      if (one === ":focus-visible") return this.ownerDocument.activeElement === this;
      if (/^\.[\w-]+$/.test(one)) return (this.getAttribute("class") ?? "").split(" ").includes(one.slice(1));
      const [, attribute, value] = /^\[([\w-]+)(?:='([^']*)')?\]$/.exec(one) ?? [];
      if (attribute) return value === undefined ? this.hasAttribute(attribute) : this.getAttribute(attribute) === value;
      const [, tag, enabled] = /^(\w+)(:not\(:disabled\))?$/.exec(one) ?? [];
      if (!tag) throw new Error(`the fake page can't look for ${one}`);
      return this.nodeName === tag.toUpperCase() && !(enabled && this.hasAttribute("disabled"));
    });
  }
  closest(selector: string): FakeNode | null {
    return this.matches(selector) ? this : (this.parentNode?.closest(selector) ?? null);
  }
  querySelectorAll(selector: string) {
    return this.all().filter((n) => n.matches(selector));
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

export class FakeDocument {
  nodeType = 9;
  nodeName = "#document";
  documentElement = new FakeNode(this, "HTML");
  head = new FakeNode(this, "HEAD");
  body = new FakeNode(this, "BODY");
  activeElement: FakeNode = this.body;
  defaultView = { HTMLIFrameElement: class {} };
  createElement = (name: string) => new FakeNode(this, name.toUpperCase());
  createElementNS = (_: string, name: string) => new FakeNode(this, name);
  createTextNode = (text: string) => Object.assign(new FakeNode(this, "#text", 3), { nodeValue: text });
  getElementById = () => null;
  querySelector = () => null;
  addEventListener() {}
  removeEventListener() {}
}

/** What React holds for an element: its attributes and what it calls. */
export function propsOf(node: FakeNode | undefined): Record<string, any> {
  if (!node) throw new Error("there is no such element");
  const key = Object.keys(node).find((k) => k.startsWith("__reactProps$"));
  return key ? (node as unknown as Record<string, Record<string, any>>)[key]! : {};
}

/** The words of an element that are in sight: a text behind a help sign is on the page too, but `hidden`. */
export function inSight(node: FakeNode): string {
  if (node.nodeType === 3) return node.nodeValue ?? "";
  return node.hasAttribute("hidden") ? "" : node.childNodes.map(inSight).join("");
}

/** Clicks an element: what React has for its click is called. A key press is a click too, with `detail` 0. */
export function press(node: FakeNode | undefined, detail = 1) {
  if (!node) throw new Error("there is nothing to press");
  const props = propsOf(node);
  if (!props.onClick || props.disabled) throw new Error(`"${node.textContent}" can't be pressed`);
  props.onClick({ currentTarget: node, target: node, detail, preventDefault: () => {}, stopPropagation: () => {} });
}

/**
 * Presses the mouse button on a dialog's backdrop, or taps it, beside the dialog. Returns what a browser does next, once
 * the app has drawn what the press led to: it takes the focus to the page, and what had it is told, unless it was told
 * not to. A field that is off the page by then hears nothing.
 */
export function pressBeside(dialog: FakeNode | undefined): () => void {
  if (!dialog?.parentNode) throw new Error("there is no dialog to press beside");
  const target = { clientWidth: 1000 };
  let kept = false;
  propsOf(dialog.parentNode).onMouseDown({ target, currentTarget: target, clientX: 10, preventDefault: () => (kept = true) });
  return () => {
    if (kept) return;
    const page = dialog.ownerDocument;
    const left = page.activeElement;
    page.activeElement = page.body;
    propsOf(left).onBlur?.({ target: left, currentTarget: left });
  };
}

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
  focus() {
    if (this.isConnected && !this.hasAttribute("disabled")) this.ownerDocument.activeElement = this;
  }
  /** The elements below it, in order. */
  all(): FakeNode[] {
    return this.childNodes.flatMap((n) => (n.nodeType === 1 ? [n, ...n.all()] : []));
  }
  /** Knows `[attribute]` and `tag:not(:disabled)`, no more. */
  querySelectorAll(selector: string) {
    const attribute = /^\[([\w-]+)\]$/.exec(selector)?.[1];
    if (attribute) return this.all().filter((n) => n.hasAttribute(attribute));
    const tag = /^(\w+):not\(:disabled\)$/.exec(selector)?.[1];
    if (!tag) throw new Error(`the fake page can't look for ${selector}`);
    return this.all().filter((n) => n.nodeName === tag.toUpperCase() && !n.hasAttribute("disabled"));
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

/** Clicks an element: what React has for its click is called. */
export function press(node: FakeNode | undefined) {
  if (!node) throw new Error("there is nothing to press");
  const key = Object.keys(node).find((k) => k.startsWith("__reactProps$"));
  const props = key ? (node as unknown as Record<string, { onClick?: (event: { currentTarget: FakeNode }) => void; disabled?: boolean }>)[key] : undefined;
  if (!props?.onClick || props.disabled) throw new Error(`"${node.textContent}" can't be pressed`);
  props.onClick({ currentTarget: node });
}

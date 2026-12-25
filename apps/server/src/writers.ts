import * as Y from "yjs";
import type { ProseMirrorNode } from "./collab.js";

/**
 * Whose a mention and a reminder are. In a page's content both name a person (a mention its author in `by`, a date whom it
 * reminds in `remindUser`), but as the browser or the desktop app wrote it: whoever may edit a page could tell people that
 * somebody else mentioned them, or set reminders for others. So it is noted who changed the document when a mention or a
 * date comes into it, and that counts, not the name.
 */
export interface Writers {
  /** Who wrote the mention `id` of this person or group; null when it isn't known. */
  mentionBy(id: string, target: string): string | null;
  /** Whether this person wrote the date `id` with a reminder for themselves. */
  remindsSelf(id: string, userId: string): boolean;
}

/** Everything in a content is this person's: they asked for it to be written. */
export const writtenBy = (person: string): Writers => ({ mentionBy: () => person, remindsSelf: (_id, userId) => userId === person });

const text = (value: unknown) => (typeof value === "string" && value ? value : null);
const keyOf = (id: string, person: string) => JSON.stringify([id, person]);

/** Whom a mention names. */
const targetOf = (attrs: Record<string, unknown>) => text(attrs.userId) ?? text(attrs.groupId);

/**
 * Notes who writes the mentions and dates of a document from now on. `whose` names the person behind a change; null when the
 * names in it can be believed as they are, undefined when nobody is known.
 *
 * `before` is the content the document has already and the reminders it has set. Of its mentions nobody knows any more who
 * wrote them. Its reminders stay their people's, so that they come back when somebody undoes a deletion.
 */
export function watchWriters(
  doc: Y.Doc,
  content: Y.XmlFragment,
  before: { content: ProseMirrorNode | null | undefined; reminders: readonly { mentionId: string; userId: string }[] },
  whose: (transaction: Y.Transaction) => string | null | undefined,
): Writers {
  // By the person mentioned too: a mention that somebody else changes to name another person is a new one, and theirs.
  const mentions = new Map<string, string | null>();
  const reminders = new Set(before.reminders.map((r) => keyOf(r.mentionId, r.userId)));

  /** The first one who wrote it counts: an editor that splits a line or moves a block writes what is in it again. */
  const noteMention = (attrs: Record<string, unknown>, who: string | null) => {
    const [id, target] = [text(attrs.id), targetOf(attrs)];
    if (id && target && !mentions.has(keyOf(id, target))) mentions.set(keyOf(id, target), who);
  };
  const noteBefore = (node: ProseMirrorNode) => {
    if (node.type === "userMention") noteMention(node.attrs ?? {}, null);
    else node.content?.forEach(noteBefore);
  };
  if (before.content) noteBefore(before.content);

  const note = (node: unknown, who: string | null | undefined) => {
    if (!(node instanceof Y.XmlFragment)) return;
    const name = node instanceof Y.XmlElement ? node.nodeName : null;
    if (name !== "userMention" && name !== "dateMention") return node.toArray().forEach((child) => note(child, who));
    const attrs: Record<string, unknown> = (node as Y.XmlElement).getAttributes();
    if (name === "userMention") return noteMention(attrs, who === null ? text(attrs.by) : (who ?? null));
    const [id, userId] = [text(attrs.id), text(attrs.remindUser)];
    if (id && userId && (who === null || who === userId)) reminders.add(keyOf(id, userId));
  };

  // A part of a change that rests on another one, which hasn't come yet, waits in the document and gets in with that one,
  // maybe somebody else's: of a change that brings such a part along, nobody can say who wrote what.
  let waiting = doc.store.pendingStructs;
  doc.on("afterTransaction", () => (waiting = doc.store.pendingStructs));
  content.observeDeep((events, transaction) => {
    const who = waiting && doc.store.pendingStructs !== waiting ? undefined : whose(transaction);
    for (const event of events) {
      if (event.target instanceof Y.XmlElement && event.changes.keys.size) note(event.target, who);
      for (const item of event.changes.added) if (item.content instanceof Y.ContentType) note(item.content.type, who);
    }
  });

  return {
    mentionBy: (id, target) => mentions.get(keyOf(id, target)) ?? null,
    remindsSelf: (id, userId) => reminders.has(keyOf(id, userId)),
  };
}

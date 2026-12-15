import type { Editor } from "@tiptap/core";
import { linkHref, t } from "@whispmind/shared";
import { askText, showAlert } from "../lib/confirm";

/**
 * What the answer to the link question does: nothing when it was cancelled or left empty; else a link to the address
 * linkHref makes of it (the rule of link cells: https:// in front of an address written without a scheme), or a
 * refusal for any scheme but http(s), mailto and tel, so that javascript:, data: or vbscript: never become a link. The
 * editor's link extension refuses those as well, but without a word.
 */
export function linkAnswer(typed: string | null): { href: string } | "refused" | null {
  if (!typed?.trim()) return null;
  const href = linkHref(typed);
  return href ? { href } : "refused";
}

/**
 * The toolbars' link button: asks for an address, then puts the link on the selected text (with nothing selected, on
 * what is typed next).
 *
 * The editor keeps its selection while the question is open: ProseMirror doesn't follow the browser's selection while
 * it hasn't the focus, and maps its own through the changes others make meanwhile. Once answered, the dialog gives
 * the focus back where it was (the editor on phones, whose toolbar keeps it there; a toolbar button on computers), and
 * view.focus() then shows the editor's own selection in the page, so that the browser's (which the dialog's text
 * field took) is never taken for it.
 */
export async function addLink(editor: Editor) {
  const answer = linkAnswer(await askText(t("editor.linkPrompt"), { type: "url", placeholder: "https://" }));
  if (editor.isDestroyed) return;
  editor.view.focus();
  if (answer === "refused") void showAlert(t("editor.linkRefused"));
  else if (answer) editor.chain().setLink({ href: answer.href }).run();
}

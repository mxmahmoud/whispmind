import { useEffect, useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { IconPanel, remember } from "../components/IconPicker";
import { focusOnOpen } from "../lib/mobile";
import { calloutAt, calloutIconBox } from "./calloutIcon";

/**
 * Where a callout gets another icon, an image of one's own, or none: opened by a press on the icon, from the block's menu, and
 * from the "/" menu, for the keyboard and for a callout without an icon on a phone.
 */
export function CalloutIconMenu({ editor }: { editor: Editor }) {
  const [callout, setCallout] = useState<HTMLElement | null>(null);
  const wasWriting = useRef(false);
  useEffect(() => {
    const { callout: storage } = editor.storage;
    if (!storage) return;
    storage.pick = (el) => {
      wasWriting.current = editor.isFocused;
      setCallout(el);
    };
    return () => {
      storage.pick = null;
    };
  }, [editor]);

  // By its element, not its position: that moves with what others write above it. It is another one, or gone, once the
  // callout itself was changed or removed.
  useEffect(() => {
    if (!callout) return;
    const check = () => calloutAt(editor.view, callout) === null && setCallout(null);
    editor.on("update", check);
    return () => void editor.off("update", check);
  }, [editor, callout]);

  const anchor = useMemo(() => {
    if (!callout) return null;
    const getBoundingClientRect = () => {
      const { left, top } = callout.getBoundingClientRect();
      return calloutIconBox(callout) ?? new DOMRect(left, top, 0, 28);
    };
    return { getBoundingClientRect, contains: () => false } as unknown as HTMLElement;
  }, [callout]);

  if (!callout || !anchor) return null;
  const close = () => {
    setCallout(null);
    // Back to the text, where Ctrl+Z takes the choice back; after a tap only if its keyboard was up.
    if (!editor.isDestroyed && (wasWriting.current || focusOnOpen())) editor.view.focus();
  };
  return (
    <IconPanel
      anchor={anchor}
      hasIcon={!!callout.dataset.emoji}
      onClose={close}
      onPick={(icon) => {
        if (icon) remember(icon);
        const pos = calloutAt(editor.view, callout);
        if (pos !== null) editor.commands.setCalloutIcon(pos, icon ?? "");
        close();
      }}
    />
  );
}

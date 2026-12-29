import { useState } from "react";
import { createPortal } from "react-dom";
import { NodeViewWrapper, useEditorState, type NodeViewProps } from "@tiptap/react";
import { Settings2 } from "lucide-react";
import { emptyButtonConfig, t } from "@whispmind/shared";
import { usePage } from "../lib/queries";
import { ButtonAction } from "../buttons/ButtonAction";
import { readButtonConfig } from "../buttons/buttonConfig";
import { ButtonEditor, mayEditButton } from "../buttons/ButtonEditor";

/** A button in a page: runs its steps when clicked; its settings open from the gear next to it. */
export function ButtonBlockView({ node, updateAttributes, editor, extension }: NodeViewProps) {
  const pageId = (extension.options as { pageId: string | null }).pageId;
  const { config, reading } = readButtonConfig(node.attrs.config);
  // Heard of from the editor: when somebody else locks the page or unlocks it, this is drawn before the editor has been told.
  const unlocked = useEditorState({ editor, selector: ({ editor: e }) => e.isEditable });
  const editable = unlocked && !!pageId;
  // A new button (no settings yet) opens its settings at once.
  const [editing, setEditing] = useState(editable && node.attrs.config === null);
  const page = usePage(pageId ?? "");
  const rowDatabaseId = page.data?.kind === "row" ? page.data.parentId : null;

  return (
    <NodeViewWrapper
      // What is said about an unreadable one stands below it, over the whole width: beside a long name, or in a narrow column, there is no room.
      className={`button-block group my-1 items-center gap-1 ${reading === "unreadable" ? "grid grid-cols-[minmax(0,max-content)_1fr]" : "flex"}`}
      data-button-block={node.attrs.id}
      contentEditable={false}
    >
      <ButtonAction
        config={config}
        label={t("command.button")}
        source={pageId && node.attrs.id ? { kind: "block", pageId, blockId: node.attrs.id } : null}
        font={page.data?.font}
        unreadable={reading === "unreadable"}
      />
      {editable && (
        <button
          type="button"
          title={t("button.configure")}
          aria-label={t("button.configure")}
          onClick={() => void mayEditButton(reading).then((may) => may && setEditing(true))}
          className="shrink-0 justify-self-start rounded p-1 text-neutral-400 opacity-60 hover:bg-neutral-100 hover:text-neutral-700 group-hover:opacity-100 dark:hover:bg-neutral-800"
          data-button-settings
        >
          <Settings2 size={16} />
        </button>
      )}
      {editing &&
        // Outside the page's content, whose styles would apply to it.
        createPortal(
          <ButtonEditor
            initial={config}
            stored={node.attrs.config}
            pageId={pageId}
            rowDatabaseId={rowDatabaseId}
            defaultLabel={t("command.button")}
            publicSource={pageId && node.attrs.id ? { pageId, blockId: node.attrs.id } : undefined}
            onClose={() => {
              setEditing(false);
              if (node.attrs.config === null) updateAttributes({ config: emptyButtonConfig() });
            }}
            onSave={(c) => {
              updateAttributes({ config: c });
              setEditing(false);
            }}
          />,
          document.body,
        )}
    </NodeViewWrapper>
  );
}

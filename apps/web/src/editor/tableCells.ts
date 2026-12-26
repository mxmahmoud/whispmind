import { TableCell, TableHeader } from "@tiptap/extension-table";

/**
 * The cells of a table, with any width that a page holds for their column. A table pasted from elsewhere used to leave one that is no
 * number, as from width="auto". The library refuses a cell for it: the editor would take the table out of the page, for everybody, and
 * a read-only view would stay empty. Such a width is only passed over as the table is drawn.
 */
const anyWidth = (attributes: Record<string, object> | undefined) => ({ ...attributes, colwidth: { ...attributes?.colwidth, validate: undefined } });

export const WhispmindTableCell = TableCell.extend({
  addAttributes() {
    return anyWidth(this.parent?.());
  },
});

export const WhispmindTableHeader = TableHeader.extend({
  addAttributes() {
    return anyWidth(this.parent?.());
  },
});

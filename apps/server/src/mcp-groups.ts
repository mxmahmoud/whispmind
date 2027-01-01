import type { ToolGroup } from "@whispmind/shared";

/**
 * The tools of the MCP server by what they are for, as a person chooses them for a connection: an agent that is given few of them starts
 * quicker and picks better. No limit of rights: what a token may do is its spaces' and its access' alone, and the REST API knows nothing
 * of this. Some are in several groups, as what is done there needs them.
 */
export const GROUP_TOOLS: Readonly<Record<ToolGroup, readonly string[]>> = {
  pages: [
    "create_page", "capture_to_inbox", "update_page", "append_to_page", "replace_page_content", "replace_page_section", "delete_page_block", "duplicate_page", "move_page",
    "trash_page", "list_trash", "restore_from_trash", "list_page_versions", "read_page_version", "restore_page_version", "open_daily_note", "list_daily_notes", "list_templates", "use_template",
    "add_database_row", "update_database_row", "add_database_rows", "update_database_rows", "duplicate_database_row", "move_database_row",
    "list_todos", "check_todo", "add_reminder", "list_comments", "add_comment", "resolve_comment", "read_attachment", "upload_attachment", "create_upload_url", "delete_attachment",
  ],
  databases: [
    "create_database", "get_database_schema", "create_database_property", "update_database_property", "delete_database_property", "convert_database_property", "restore_database_property_snapshot",
    "merge_select_options", "set_database_unique_constraints", "reorder_database_properties", "list_database_views", "create_database_view", "update_database_view", "delete_database_view", "reorder_database_views",
    "list_row_templates", "create_row_template", "set_default_row_template", "set_database_structure",
  ],
  dashboards: [
    "list_dashboard_widgets", "create_dashboard_widget", "update_dashboard_widget", "list_dashboard_layout", "create_dashboard_column_group", "resize_dashboard_column_group", "delete_page_block",
    "list_database_charts", "append_database_chart", "list_linked_database_views", "create_linked_database_view", "add_linked_database_view", "update_linked_database_view",
    "create_map_block", "update_map_block", "get_database_schema", "list_database_views",
  ],
  routines: ["list_database_automations", "create_database_automation", "update_database_automation", "delete_database_automation", "set_template_schedule", "list_templates", "list_row_templates", "get_database_schema", "list_database_views"],
  bulk: [
    "add_database_rows", "update_database_rows", "upsert_database_rows", "issue_bulk_operation_ids", "get_bulk_receipts", "get_database_schema", "set_page_covers", "import_images_from_urls",
    "create_database_export", "import_database", "create_upload_url", "download_attachment",
  ],
};

/** What every connection gets: to find its way, and to read. `fetch`, which only ChatGPT gets (mcp.ts), is in no group either. */
export const TOOLS_OF_ALL: readonly string[] = ["whoami", "list_spaces", "list_pages", "search", "read_page", "list_databases", "get_database", "query_database", "aggregate_database", "describe_format"];

const groupsOf = new Map<string, ToolGroup[]>();
for (const [group, tools] of Object.entries(GROUP_TOOLS) as [ToolGroup, readonly string[]][]) for (const tool of tools) groupsOf.set(tool, [...(groupsOf.get(tool) ?? []), group]);

/** The groups that would bring a tool which a connection doesn't get, or null when it gets it. `chosen`: its groups, none for all. */
export function missingGroups(tool: string, chosen: readonly ToolGroup[] | null | undefined): ToolGroup[] | null {
  const groups = groupsOf.get(tool);
  return chosen && groups && !groups.some((group) => chosen.includes(group)) ? groups : null;
}

import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { FastifyPluginAsync } from "fastify";
import { and, eq } from "drizzle-orm";
import { atLeast, calcFunctionsFor, STAT_CALCS, calendarDateProp, hostRelationProperty, isComputedVisualProperty, visualNumericProperty, visualGroupProperty, type DatabaseProperty } from "@whispmind/shared";
import { calendarFeeds, pages } from "../db/schema.js";
import { canReadAs, listProperties, listViews, validateIdentityConfig } from "../databases.js";
import { readContent, insertPageBlock, updatePageBlockAttributes, type ProseMirrorNode } from "../collab.js";
import { requirePageRole } from "../permissions.js";
import { assertUnlocked } from "../locks.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { recordAgentVersion, recordSnapshot } from "../history.js";
import { widgetConfig, widgetCreate, widgetUpdate, type WidgetConfig, type WidgetKind } from "../dashboard-widget-contract.js";
import { pageBlocks, placementTarget, checkNestedRetry, contentRevision, conflict, invalid, type BlockAddress } from "../dashboard-blocks.js";

import { multi, sourceRecords, widgetKind, sourceIds, checkIdentity, nativeId } from "../dashboard-widget-address.js";
import { visibleLayoutBlock } from "../dashboard-layout-access.js";

const authorTypes = ["text", "select", "status"];
const metricDateTypes = ["date", "created_time", "last_edited_time"];
/** The fields of each kind of widget: everything a patch may name besides the kind. */
export const fields: Record<WidgetKind, string[]> = {
  databaseRows: ["databaseId", "viewId", "limit", "properties"],
  progressBar: ["databaseId", "viewId", "checkbox", "calculation", "label"],
  chart: ["databaseId", "viewId", "chartType", "groupBy", "measure", "hostRelation", "chartTitle", "sort", "valueLabels", "valueAxis", "fromZero", "textSize", "chartHeight", "color", "grid", "emptyValues", "others", "othersMaxGroups", "othersLabel", "fn", "period", "cumulative"],
  stat: ["databaseId", "viewId", "calc", "propertyId", "ratio", "label", "format"],
  metric: ["databaseId", "viewId", "mode", "rowId", "property", "fn", "label", "icon", "size", "color", "rules", "dateProp", "period", "cumulative", "invertTrend", "ratio", "format"],
  calendarBlock: ["sources", "mode"],
  upcomingEvents: ["sources", "days"],
  quoteOfDay: ["databaseId", "viewId", "authorProp"],
};
const nativeKey = (key: string) => key === "chartType" ? "kind" : key;

/** A stat tile's or a value block's calculation must suit its property (computed ones are typed per row: every calculation is offered). */
function statMeasureError(props: DatabaseProperty[], measure: { calc: string; propertyId: string | null }, name: string): string | null {
  if (measure.propertyId === null) return measure.calc === "count_all" ? null : `${name}: only count_all works without a property.`;
  const prop = props.find(p => p.id === measure.propertyId);
  if (!prop) return `${name}: unknown property.`;
  const offered = calcFunctionsFor(isComputedVisualProperty(prop) ? "formula" : prop.type);
  return (offered as string[]).includes(measure.calc) ? null : `${name}: ${measure.calc} does not apply to this property.`;
}
/** Project only supported fields. Stored native attributes outside the contract are not exposed or overwritten. */
function storedConfig(node: ProseMirrorNode): WidgetConfig {
  const kind = widgetKind(node);
  if (!kind) throw notFound();
  const attrs = node.attrs ?? {};
  const data = Object.fromEntries(fields[kind].map(k => [k, attrs[nativeKey(k)]]));
  if (multi(kind)) {
    data.sources = sourceRecords(node).map(s => ({ databaseId: s.databaseId, propertyId: s.propertyId === undefined ? null : s.propertyId, color: s.color === undefined ? "blue" : s.color }));
  }
  if (kind === "progressBar" && data.calculation == null) delete data.calculation;
  return parseBody(widgetConfig, { kind, ...data });
}

/** Settings that mean the same in every kind of a family that has them. */
const SHARED_FIELDS = ["databaseId", "viewId", "sources", "label", "ratio", "format", "period", "cumulative"];
/** A stored stat tile becoming the value block that replaces it: the same calculation and property, named otherwise. */
const STAT_AS_METRIC: Record<string, string> = { calc: "fn", propertyId: "property" };
/** The kind is what changes, and the source always goes with the widget: never listed as lost. */
const KIND_NOT_LISTED = ["kind", "databaseId", "viewId", "sources"];

/** What a change of kind keeps, and the settings (set to something else than the old kind's default) it cannot keep. */
function planKindChange(current: WidgetConfig, to: WidgetKind): { carried: Record<string, unknown>; carriedNames: string[]; dropped: string[] } {
  if (to === "stat") throw invalid("The stat tile is retired: no widget becomes one. Use metric, the value block, instead.");
  if (multi(current.kind) !== multi(to)) throw invalid(`A ${current.kind} widget cannot become a ${to} widget: they read different sources.`);
  const old: Record<string, unknown> = { ...current };
  const target = new Set(fields[to]);
  const carried: Record<string, unknown> = {};
  const used = new Set<string>();
  for (const key of SHARED_FIELDS) {
    if (!(key in old) || !target.has(key)) continue;
    carried[key] = old[key];
    used.add(key);
  }
  if (current.kind === "stat" && to === "metric") {
    for (const [key, renamed] of Object.entries(STAT_AS_METRIC)) {
      carried[renamed] = old[key];
      used.add(key);
    }
  }
  const defaults: Record<string, unknown> = widgetConfig.parse("sources" in current ? { kind: current.kind, sources: current.sources } : { kind: current.kind, databaseId: current.databaseId });
  const dropped = Object.keys(old).filter(k => !KIND_NOT_LISTED.includes(k) && !used.has(k) && !isDeepStrictEqual(old[k], defaults[k]));
  return { carried, carriedNames: [...used], dropped };
}

function nativeAttrs(config: WidgetConfig): Record<string, unknown> {
  const attrs = Object.fromEntries(Object.entries(config).filter(([k]) => k !== "kind").map(([k, v]) => [nativeKey(k), v]));
  if (config.kind === "progressBar") attrs.mode = "database";
  return attrs;
}

export const dashboardWidgetRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const host = (userId: string, pageId: string, edit: boolean) => {
    const access = requirePageRole(db, userId, pageId, edit ? "editor" : "viewer");
    if (access.page.kind === "database" || access.page.kind === "block") throw notFound();
    if (edit) assertUnlocked(access.page);
    return access;
  };
  const source = (userId: string, databaseId: string) => {
    const access = requirePageRole(db, userId, databaseId, "viewer");
    if (access.page.kind !== "database") throw notFound();
  };
  const authorizeExisting = (userId: string, node: ProseMirrorNode) => {
    if (!widgetKind(node)) throw notFound();
    for (const id of sourceIds(node)) source(userId, id);
  };

  function validate(userId: string, config: WidgetConfig, write = false) {
    if ("sources" in config) {
      // Check all permissions before examining any of the sources' configuration.
      for (const s of config.sources) source(userId, s.databaseId);
      if (new Set(config.sources.map(s => s.databaseId)).size !== config.sources.length) throw invalid("Duplicate calendar sources.");
      for (const s of config.sources) {
        const prop = calendarDateProp(listProperties(db, s.databaseId), s.propertyId);
        if (!prop || (s.propertyId !== null && prop.id !== s.propertyId)) throw invalid("Invalid calendar date property.");
      }
      return;
    }
    source(userId, config.databaseId);
    // listViews without an owner selects ordinary saved views, never local linked views.
    const views = listViews(db, config.databaseId);
    const view = config.viewId === null ? views[0] : views.find(v => v.id === config.viewId);
    if (config.viewId !== null && !view) throw invalid("Source database view not found.");
    const props = listProperties(db, config.databaseId);
    if (view) validateIdentityConfig(db, props, view.config, canReadAs(db, userId));
    const matches = (id: string, types: string[]) => props.some(p => p.id === id && types.includes(p.type));
    if (config.kind === "databaseRows") {
      // The title is always shown and a button column is an action, not a value: neither is a column of the list.
      if (!config.properties.every(id => props.some(p => p.id === id && p.type !== "title" && p.type !== "button"))) throw invalid("Each column must be a property of the source database, other than its title and button columns.");
    } else if (config.kind === "progressBar") {
      if (config.calculation) {
        if (config.checkbox !== null || !props.some(p => p.id === config.calculation!.propertyId && visualNumericProperty(p))) throw invalid("A calculated progress property and explicit unit are required, without a checkbox.");
      } else if (config.checkbox !== null ? !matches(config.checkbox, ["checkbox"]) : !props.some(p => p.type === "checkbox")) throw invalid("A checkbox property is required.");
    } else if (config.kind === "chart") {
      if (config.groupBy !== null && !props.some(p => p.id === config.groupBy && visualGroupProperty(p))) throw invalid("Unsupported chart grouping property.");
      if (config.measure !== "count" && !props.some(p => p.id === config.measure && visualNumericProperty(p))) throw invalid("Chart measure must be count or a numeric property.");
      if (config.hostRelation !== null && !props.some(p => p.id === config.hostRelation && hostRelationProperty(p))) throw invalid("hostRelation must be a relation property of the charted database.");
      // Writes only: the editor keeps a running total ticked when the function changes, and such a chart is never refused when read.
      if (write && config.cumulative && config.measure !== "count" && config.fn !== "sum") throw invalid("A running total applies to sums: use fn sum, or measure count.");
    } else if (config.kind === "stat") {
      const error = statMeasureError(props, config, "Stat calculation") ?? (config.ratio && statMeasureError(props, config.ratio, "Stat ratio"));
      if (error) throw invalid(error);
    } else if (config.kind === "metric") {
      if (config.mode === "aggregate") {
        if (config.rowId !== null) throw invalid("rowId applies to the row mode only.");
        const error = statMeasureError(props, { calc: config.fn, propertyId: config.property }, "Value calculation") ?? (config.ratio && statMeasureError(props, config.ratio, "Value ratio"));
        if (error) throw invalid(error);
        if (config.ratio && !(STAT_CALCS as readonly string[]).includes(config.fn)) throw invalid("Value ratio: earliest, latest and date range cannot be divided.");
        if (config.dateProp !== null && !props.some(p => p.id === config.dateProp && metricDateTypes.includes(p.type))) throw invalid("dateProp must be a date, created time or last edited time property.");
      } else {
        if (config.property === null || !props.some(p => p.id === config.property)) throw invalid("Row mode needs the property to show.");
        if (config.dateProp !== null) throw invalid("dateProp applies to the aggregate mode only.");
        if (config.ratio !== null || config.format !== "auto") throw invalid("ratio and format apply to the aggregate mode only.");
        if (config.rowId === null) throw invalid("Row mode needs rowId.");
        // The row is read with the caller's rights, like the database. A row they cannot read, in the trash or gone is
        // not one of its rows: the block, in a page and from a database they can read, is listed as invalid rather than
        // left out, so that it can be pointed at another row; a write naming such a row is refused.
        const notRow = () => invalid("rowId must be a row of the source database.");
        let access: ReturnType<typeof requirePageRole>;
        try {
          access = requirePageRole(db, userId, config.rowId, "viewer");
        } catch (err) {
          if (err instanceof HttpError && err.statusCode === 404) throw notRow();
          throw err;
        }
        if (access.page.kind !== "row" || access.page.parentId !== config.databaseId) throw notRow();
      }
    } else if (config.kind === "quoteOfDay") {
      if (config.authorProp !== null && !matches(config.authorProp, authorTypes)) throw invalid("Unsupported quote author property.");
    }
  }

  const describe = (userId: string, blocks: BlockAddress[], block: BlockAddress) => {
    authorizeExisting(userId, block.node);
    const blockId = checkIdentity(blocks, block.node);
    const config = storedConfig(block.node);
    validate(userId, config);
    return { blockId, path: block.path, kind: config.kind, config };
  };
  const result = (userId: string, pageId: string, blockId: string) => {
    host(userId, pageId, true);
    const blocks = pageBlocks(readContent(app.collab, db, pageId));
    const matches = blocks.filter(b => b.node.attrs?.blockId === blockId);
    if (matches.length !== 1) throw conflict("Widget identity missing or ambiguous; list again.");
    return describe(userId, blocks, matches[0]!);
  };
  const record = (userId: string, pageId: string) => {
    recordAgentVersion(db, pageId, readContent(app.collab, db, pageId), userId);
    db.update(pages).set({ updatedAt: new Date(), updatedBy: userId }).where(eq(pages.id, pageId)).run();
  };

  app.get<{ Params: { id: string } }>("/:id/dashboard-widgets", async req => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const target = host(user.id, pageId, false);
    const doc = readContent(app.collab, db, pageId);
    const blocks = pageBlocks(doc);
    return {
      revision: contentRevision(doc),
      topLevelBlockCount: doc.content?.length ?? 0,
      canEdit: !target.page.locked && atLeast(target.role, "editor"),
      blocks: blocks.flatMap<{ blockId: string | null; path: number[]; kind: WidgetKind; config: WidgetConfig | null; valid: boolean }>(block => {
        const kind = widgetKind(block.node);
        if (!kind) return [];
        let blockId: string | null;
        try {
          authorizeExisting(user.id, block.node);
          blockId = checkIdentity(blocks, block.node);
        } catch (err) {
          if (err instanceof HttpError) return [];
          throw err;
        }
        try {
          const config = storedConfig(block.node);
          validate(user.id, config);
          return [{ blockId, path: block.path, kind, config, valid: true as const }];
        } catch (err) {
          if (!(err instanceof HttpError)) throw err;
          if (err.statusCode === 404) return [];
          // Invalid saved references are explicit, not resolved to a different source/view.
          return [{ blockId, path: block.path, kind, config: null, valid: false as const }];
        }
      }),
    };
  });

  app.post<{ Params: { id: string } }>("/:id/dashboard-widgets", async req => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const input = parseBody(widgetCreate, req.body);
    host(user.id, pageId, true);
    // Null is an explicit reset on patch, but legacy/create readback omits the optional mode.
    if (input.config.kind === "progressBar" && input.config.calculation === null) delete input.config.calculation;
    validate(user.id, input.config, true);
    const node: ProseMirrorNode = {
      type: input.config.kind,
      attrs: { ...nativeAttrs(input.config), blockId: input.blockId, ...(input.config.kind === "calendarBlock" ? { id: randomUUID() } : {}) },
    };
    let inserted = false;
    await insertPageBlock(app.collab, db, pageId, node, (doc, verify) => {
      host(user.id, pageId, true);
      validate(user.id, input.config, true);
      const blocks = pageBlocks(doc);
      const canAnchor = (block: BlockAddress) => visibleLayoutBlock(db, user.id, blocks, block);
      if (input.placement?.parentColumnId !== undefined && input.placement.expectedRevision !== undefined && input.placement.expectedRevision !== input.expectedRevision) throw invalid("Placement and page revisions differ.");
      const matches = blocks.filter(b => b.node.attrs?.blockId === input.blockId);
      if (matches.length) {
        if (matches.length !== 1 || !widgetKind(matches[0]!.node)) throw conflict("Native block identity already in use.");
        authorizeExisting(user.id, matches[0]!.node);
        checkIdentity(blocks, matches[0]!.node);
        if (!isDeepStrictEqual(storedConfig(matches[0]!.node), input.config)) throw conflict("Widget identity already used with different configuration; list and reconcile.");
        checkNestedRetry(doc, matches[0]!.path, input.placement ? { ...input.placement, expectedRevision: input.expectedRevision } : undefined, canAnchor);
        return null;
      }
      if (input.expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; list again before creating.");
      if (input.placement?.expectedRevision !== undefined && input.placement.expectedRevision !== input.expectedRevision) throw invalid("Placement and page revisions differ.");
      const target = placementTarget(doc, input.placement ? { ...input.placement, expectedRevision: input.expectedRevision } : undefined, canAnchor);
      verify(target);
      inserted = true;
      return target;
    });
    if (inserted) record(user.id, pageId);
    return result(user.id, pageId, input.blockId);
  });

  app.patch<{ Params: { id: string } }>("/:id/dashboard-widgets", async req => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const input = parseBody(widgetUpdate, req.body);
    host(user.id, pageId, true);
    let changed = false;
    let kindChange: { from: WidgetKind; to: WidgetKind; carried: string[]; dropped: string[] } | null = null;
    await updatePageBlockAttributes(app.collab, db, pageId, doc => {
      host(user.id, pageId, true);
      if (input.expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; list again before updating.");
      const blocks = pageBlocks(doc);
      const matches = blocks.filter(b => b.node.attrs?.blockId === input.blockId);
      let block: BlockAddress;
      if (input.legacyPath) {
        if (!widgetCreate.shape.blockId.safeParse(input.blockId).success) throw invalid("Adoption requires a new native UUID.");
        if (matches.length) throw conflict("Native block identity already in use.");
        const located = blocks.find(b => isDeepStrictEqual(b.path, input.legacyPath));
        if (!located || nativeId(located.node) !== null) throw conflict("Legacy widget locator is stale or already addressed.");
        block = located;
      } else {
        if (matches.length !== 1) throw conflict("Widget identity missing or ambiguous; list again.");
        block = matches[0]!;
      }
      authorizeExisting(user.id, block.node);
      checkIdentity(blocks, block.node);
      const current = storedConfig(block.node);
      const switching = current.kind !== input.config.kind;
      if (!switching && Object.keys(input.config).length === 1 && !input.legacyPath) throw invalid("Supply a configuration change or explicitly adopt a legacy block.");
      if (switching) {
        // Another kind of the same family takes the block's place, with its identity and position.
        if (input.legacyPath) throw invalid("Adopt a legacy block first; change its kind in a separate request.");
        const plan = planKindChange(current, input.config.kind);
        // People's private iCal links to a calendar name its feed identity, which no other kind has: they stop working.
        const feedId = current.kind === "calendarBlock" ? block.node.attrs?.id : null;
        if (typeof feedId === "string" && db.select({ token: calendarFeeds.token }).from(calendarFeeds).where(and(eq(calendarFeeds.pageId, pageId), eq(calendarFeeds.blockId, feedId))).get()) plan.dropped.push("icalLinks");
        if (plan.dropped.length && !input.confirmDrop) throw invalid(`Changing the kind loses: ${plan.dropped.join(", ")}. Set confirmDrop: true to accept; the previous content stays in the page's history.`);
        const { kind: _kind, ...patch } = input.config;
        const to = parseBody(widgetConfig, { kind: input.config.kind, ...plan.carried, ...patch });
        // A widget made anew: checked as a creation is (a chart's running total included).
        validate(user.id, to, true);
        if (to.kind === "progressBar" && to.calculation === null) delete to.calculation;
        const old = "sources" in current ? sourceRecords(block.node) : [];
        const node: ProseMirrorNode = {
          type: to.kind,
          attrs: {
            ...nativeAttrs(to),
            blockId: input.blockId,
            ...(to.kind === "calendarBlock" ? { id: randomUUID() } : {}),
            // Attributes of a retained source that the contract does not name stay with it.
            ...("sources" in to ? { sources: to.sources.map(s => ({ ...old.find(o => o.databaseId === s.databaseId), ...s })) } : {}),
          },
        };
        kindChange = { from: current.kind, to: to.kind, carried: plan.carriedNames, dropped: plan.dropped };
        // The page as it was, so that restoring this version brings the previous widget back.
        recordSnapshot(db, pageId, { content: doc, force: true });
        changed = true;
        return { path: block.path, node };
      }
      // A chart restricted to rows linked to its page names a relation of the previous database: drop it with the database.
      const dropHost = current.kind === "chart" && input.config.kind === "chart" && input.config.databaseId !== undefined &&
        input.config.databaseId !== current.databaseId && input.config.hostRelation === undefined;
      // The extra columns of a rows widget are properties of its database: another database starts without them.
      const dropColumns = current.kind === "databaseRows" && input.config.kind === "databaseRows" && input.config.databaseId !== undefined &&
        input.config.databaseId !== current.databaseId && input.config.properties === undefined && current.properties.length > 0;
      const next = parseBody(widgetConfig, { ...current, ...input.config, ...(dropHost ? { hostRelation: null } : {}), ...(dropColumns ? { properties: [] } : {}) });
      validate(user.id, next, "fn" in input.config || "cumulative" in input.config || "measure" in input.config);
      if (next.kind === "progressBar" && next.calculation === null) delete next.calculation;
      const previousFields: Record<string, unknown> = { ...current };
      const nextFields: Record<string, unknown> = { ...next };
      const attrs: Record<string, unknown> = {};
      for (const key of fields[current.kind]) {
        if (!Object.hasOwn(input.config, key) || isDeepStrictEqual(previousFields[key], nextFields[key])) continue;
        if (key === "sources" && "sources" in next) {
          const old = sourceRecords(block.node);
          attrs.sources = next.sources.map(s => ({ ...old.find(o => o.databaseId === s.databaseId), ...s }));
        } else attrs[nativeKey(key)] = nextFields[key];
      }
      if (dropHost && current.kind === "chart" && current.hostRelation !== null) attrs.hostRelation = null;
      if (dropColumns) attrs.properties = [];
      if (input.legacyPath) attrs.blockId = input.blockId;
      changed = Object.keys(attrs).length > 0;
      return changed ? { path: block.path, attrs } : null;
    });
    if (changed) record(user.id, pageId);
    return { ...result(user.id, pageId, input.blockId), ...(kindChange ? { kindChange } : {}) };
  });
};

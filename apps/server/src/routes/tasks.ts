import type { FastifyPluginAsync } from "fastify";
import type * as Y from "yjs";
import { checkTaskInput, t } from "@whispmind/shared";
import { HttpError, parseBody, requireUser } from "../http.js";
import { requirePageRole } from "../permissions.js";
import { editContent, readContent } from "../collab.js";
import { recordAgentVersion } from "../history.js";
import { assertUnlocked } from "../locks.js";
import { findTaskByKey, findTasks, listTasks, noteTaskChecked, setTaskChecked } from "../tasks.js";

/** "Tasks": the to-dos of every page one can read, checked from the list. */
export const taskRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  app.get("/tasks", async (req) => {
    const user = requireUser(req);
    const q = req.query as Record<string, string | undefined>;
    return listTasks(db, user.id, {
      workspaceId: q.workspaceId || undefined,
      pageId: q.pageId || undefined,
      from: q.from || undefined,
      to: q.to || undefined,
      soonest: q.soonest === "1" || q.soonest === "true",
      mine: q.mine === "1" || q.mine === "true",
      dated: q.dated === "1" || q.dated === "true",
      planned: q.planned === "1" || q.planned === "true",
    });
  });

  /** Checks or unchecks a to-do in its page, as if done there: people with the page open see it at once. */
  app.post("/tasks/check", async (req) => {
    const user = requireUser(req);
    const input = parseBody(checkTaskInput, req.body);
    req.changedPage = input.pageId;
    const { page } = requirePageRole(db, user.id, input.pageId, "editor");
    assertUnlocked(page);
    const task = findTaskByKey(findTasks(readContent(app.collab, db, input.pageId)), input.key);
    // The page changed since the list was shown: nothing is checked by mistake.
    const same = task && task.text === input.text && (input.date === undefined || task.date === input.date);
    if (!same) throw new HttpError(409, "task_changed", t("tasks.changed"));
    const done: { repeatAt?: string | null } = {};
    const check = (doc: Y.Doc) => {
      done.repeatAt = setTaskChecked(doc, task, input.checked, input.today);
    };
    await editContent(app.collab, db, input.pageId, check, user.id);
    if (done.repeatAt === undefined) throw new HttpError(409, "task_changed", t("tasks.changed"));
    noteTaskChecked(db, input.pageId, task.position, input.checked);
    recordAgentVersion(db, input.pageId, readContent(app.collab, db, input.pageId), user.id);
    // The day a repeating to-do unchecks.
    return { ok: true, ...(done.repeatAt ? done : {}) };
  });
};

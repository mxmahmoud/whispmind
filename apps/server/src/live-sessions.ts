import { eq } from "drizzle-orm";
import { liveUser, type Collab } from "./collab.js";
import type { Db } from "./db/index.js";
import { users } from "./db/schema.js";
import type { LiveEvents } from "./events.js";

/**
 * What stays open with a sign-in: the page editors (collab.ts) and the streams of live updates (events.ts). A request is
 * checked each time; these two only when they open. So whatever ends a sign-in ends them here, for the person or the
 * session concerned: everybody else goes on undisturbed.
 *
 * A change of access to pages alone (a share, a group, a member of a space) only closes editors, with
 * `collab.closeUsers`: a stream carries no content, and whom it tells is worked out again for each message.
 */
export function createLiveSessions(db: Db, collab: Collab, liveEvents: LiveEvents) {
  /** Every sign-in of this person has ended, or what their account may do changed. */
  function endUser(userId: string) {
    collab.closeUsers([userId]);
    liveEvents.endUser(userId);
  }

  /** This session (its token's hash) has ended; the person's other devices go on. */
  function endSession(session: string) {
    collab.closeSession(session);
    liveEvents.endSession(session);
  }

  /** Administrators turned guests off: their sessions sign nobody in until guests are allowed again. */
  function endGuests() {
    const guests = db.select({ id: users.id }).from(users).where(eq(users.role, "guest")).all();
    collab.closeUsers(guests.map(({ id }) => id));
    for (const { id } of guests) liveEvents.endUser(id);
  }

  /** Ends what is open with a session that no longer signs anyone in. Nothing tells when a session runs out: it is looked up. */
  function sweep() {
    for (const session of new Set([...collab.sessions(), ...liveEvents.sessions()])) if (!liveUser(db, session)) endSession(session);
  }

  return { endUser, endSession, endGuests, sweep };
}

export type LiveSessions = ReturnType<typeof createLiveSessions>;

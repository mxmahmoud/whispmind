import type { QueryClient } from "@tanstack/react-query";
import { t, type Automation } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";
import { isRefusal, type NewAutomation } from "../routines/api";

/*
 * What "Remind before…" has sent, and whether it is known what became of it. Kept by database and column, beside the
 * app's query client and not in the dialog, which may be left while a save is on its way and opened again.
 */

/**
 * After this long, a save or a removal without an answer is given up and cancelled: as long as a proxy in front of the
 * server waits for it by default (nginx: 60 seconds), after which none comes. The person may leave the dialog long before.
 */
export const GIVE_UP_MS = 60_000;

/** A save or a removal that was sent. */
export interface Write {
  /** Settles with the server's answer, or when it is given up. */
  answered: Promise<void>;
  /** Raised once the server has done it: nothing is unsaved from then on. */
  stored: AbortSignal;
  sentAt: number;
  giveUp: () => void;
}

/** Where the reminder of one column is written to. */
export interface Place {
  /** The one on its way. Another sent meanwhile would be overwritten by it, should it be the last to arrive. */
  write?: Write;
  /** How many were sent. */
  sent: number;
  /** Something was sent, and the list was not read from the server itself since: what is stored isn't known. */
  unread: boolean;
  /** What the next new reminder is made as, until the list has it. */
  next?: NewAutomation;
}

const places = new WeakMap<QueryClient, Map<string, Place>>();

export function placeOf(client: QueryClient, databaseId: string, columnId: string): Place {
  const all = places.get(client) ?? new Map<string, Place>();
  places.set(client, all);
  const key = `${databaseId}/${columnId}`;
  const place = all.get(key) ?? { sent: 0, unread: false };
  all.set(key, place);
  return place;
}

/** Sends a write, unless one is on its way to the same place. */
export function send(place: Place, work: (signal: AbortSignal) => Promise<unknown>): Write | null {
  if (place.write) return null;
  const request = new AbortController();
  const stored = new AbortController();
  let giveUp = () => {};
  const late = new Promise<never>((_, reject) => {
    giveUp = () => {
      reject(new ApiError(0, "no_answer", t("remind.noAnswer")));
      request.abort();
    };
  });
  const known = !place.unread;
  place.sent++;
  place.unread = true;
  const answered = Promise.race([work(request.signal), late]).then(
    () => {
      place.write = undefined;
      stored.abort();
    },
    (error) => {
      place.write = undefined;
      // Refused, it changed nothing: what was known before still holds.
      if (known && isRefusal(error)) place.unread = false;
      throw error;
    },
  );
  place.write = { answered, stored: stored.signal, sentAt: Date.now(), giveUp };
  return place.write;
}

/**
 * Reads the database's automations. Only a list that the server itself gives, asked for after the last write had ended,
 * tells what became of that: the service worker's offline copy is from before.
 */
export async function readList(place: Place, databaseId: string, signal: AbortSignal): Promise<Automation[]> {
  const sent = place.write ? null : place.sent;
  let fresh = true;
  const { automations } = await api<{ automations: Automation[] }>(`/databases/${databaseId}/automations`, { signal, onCopy: () => (fresh = false) });
  if (fresh && sent === place.sent) place.unread = false;
  if (automations.some(({ id }) => id === place.next?.id)) place.next = undefined;
  return automations;
}

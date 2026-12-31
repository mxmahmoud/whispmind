// Several models for one use of the voice (understanding speech, reading aloud), asked in turn: which one is first, which one comes
// after it, and which are left out for a while as they failed. All in memory, and only names, times and codes: nothing of what was
// said or read is kept, and none of the service's own words, which may repeat it.

/** A model that failed is left out for this long, twice as long each time it fails again, up to the most (ms): the next sentence isn't to wait for it. */
const REST_MS = 30_000;
const REST_MOST_MS = 600_000;
/** Why a short wait doesn't help: the service doesn't have the model or its voice, or there is no credit for it. */
const LASTING = new Set(["gone", "voice", "quota"]);
/** A limit of all the free models of an account together (OpenRouter): met by one, it leaves out every one of them. */
const FREE_LIMITS = new Set(["free_minute", "free_day"]);
const FREE_MS = 60_000;
export const isFree = (model) => /:free$/i.test(model);
/** Administrators are told of a failure for this long (ms). */
const LATELY_MS = 24 * 3_600_000;
/** So many models that refuse the very same recording or text: then it is that, and not them, and no other one is sent it. */
const DOUBTS = 2;

/**
 * What is known of the models of each service (its address and key: the limits are those of an account, whatever it is used for).
 * `failed` notes why one failed, as { why, status, waitMs } (`waitMs`: what the service says itself), and leaves it out unless `rests`
 * is false; it gives whether that is news. `began`: when it was asked, as two asked at the same time fail together, which is once.
 */
export function createRests(now = () => Date.now()) {
  const services = new Map();
  const at = ({ base, key }) => {
    const id = `${base}\n${key}`;
    if (!services.has(id)) services.set(id, { models: new Map(), free: null });
    return services.get(id);
  };
  const known = (service, model) => {
    const { models } = at(service);
    if (!models.has(model)) models.set(model, { fails: 0, failedAt: 0, until: 0, limited: false, last: null });
    return models.get(model);
  };
  /** The limit of the free models, while it holds, for one of them. */
  const freeLimit = (service, model) => {
    const { free } = at(service);
    return free && free.until > now() && isFree(model) ? free : null;
  };
  return {
    now,
    /** The time until which a model is left out; past, or 0, when it isn't. */
    until: (service, model) => Math.max(known(service, model).until, freeLimit(service, model)?.until ?? 0),
    /** Whether it is left out for a limit: asked before that is over, it only refuses again. */
    limited: (service, model) => !!freeLimit(service, model) || (known(service, model).limited && known(service, model).until > now()),
    failed(service, model, { why, status, waitMs = 0 }, { began = now(), rests = true } = {}) {
      const one = known(service, model);
      const news = !one.last || one.last.over || one.last.why !== why;
      one.last = { at: now(), why, status, over: false };
      if (FREE_LIMITS.has(why)) {
        at(service).free = { at: now(), why, status, until: now() + (waitMs || FREE_MS) };
      } else if (rests) {
        if (began >= one.failedAt) one.fails++;
        one.failedAt = now();
        one.limited = why === "limit";
        one.until = now() + (waitMs || (LASTING.has(why) ? REST_MOST_MS : Math.min(REST_MOST_MS, REST_MS * 2 ** (one.fails - 1))));
      }
      return news;
    },
    /** It answered. One that was asked before it failed doesn't take that back. */
    worked(service, model, began = now()) {
      const one = known(service, model);
      if (began < one.failedAt) return;
      one.fails = one.until = 0;
      if (one.last) one.last.over = true;
      if (isFree(model) && began > (at(service).free?.at ?? Infinity)) at(service).free = null;
    },
    /**
     * For administrators: why it failed last, if that was lately: { at, why, status?, until?, over? }, with the time until which it is
     * left out, or `over` when it has answered since.
     */
    lately(service, model) {
      const limit = freeLimit(service, model);
      const { last, until } = known(service, model);
      const { at: when, why, status, over } = limit ?? last ?? {};
      if (!when || now() - when > LATELY_MS) return undefined;
      const left = limit?.until ?? until;
      return { at: when, why, ...(status ? { status } : {}), ...(left > now() ? { until: left } : over ? { over: true } : {}) };
    },
  };
}

/**
 * None of the models answered. `failures`: those asked, as { model, error }; none when all are left out. `same`: they refuse this very
 * recording or text. `limited`: a limit is reached, for all of them. `waitMs`: how long until one of them may be asked again, 0 when that is now.
 */
export class NoneAnswered extends Error {
  constructor({ failures, same = false, limited = false, waitMs = 0 }) {
    super("none of the models answered");
    Object.assign(this, { failures, same, limited, waitMs });
  }
}

/**
 * Asks the models of a row ([{ model, … }]) in turn until one answers, and gives { value, model }. `ask(one, { last })` asks one: it
 * throws an error with `failure` when that one failed ({ why, status, waitMs, stops, doubt }: see refusalOf in voice.js), and any other
 * error ends the row, as `signal` does: the person left, and no model failed. `first`: the model to begin with, for an answer that goes
 * on in the voice it began in. `told(model, failure)`: a failure that is news.
 *
 * A row of one is asked each time, as there is no other: nothing is left out then.
 */
export async function askInTurn({ rests, service, row, first, signal, ask, told = () => {} }) {
  const { now } = rests;
  const several = row.length > 1;
  const until = (one) => rests.until(service, one.model);
  const ready = (one) => !several || until(one) <= now();
  const failures = [];
  const doubts = [];
  const note = (model, failure, more) => rests.failed(service, model, failure, more) && told(model, failure);

  const turn = [...row].sort((a, b) => Number(b.model === first) - Number(a.model === first));
  let left = turn.filter(ready);
  // All are left out: the one whose time is over soonest is asked all the same, unless a limit is why, which would only be said again.
  if (!left.length) left = turn.filter((one) => !rests.limited(service, one.model)).sort((a, b) => until(a) - until(b)).slice(0, 1);
  while (left.length) {
    const [one, ...others] = left;
    const began = now();
    try {
      const value = await ask(one, { last: !others.length });
      rests.worked(service, one.model, began);
      // Another one took it: it was no fault of the recording or the text.
      for (const [model, failure] of doubts) note(model, failure);
      return { value, model: one.model };
    } catch (e) {
      const failure = e?.failure;
      if (!failure || signal?.aborted) throw e;
      failures.push({ model: one.model, error: e });
      if (failure.doubt && several) doubts.push([one.model, failure]);
      else note(one.model, failure, { began, rests: !failure.stops });
      if (failure.stops || doubts.length >= DOUBTS) break;
      // A limit of all the free ones, met just now, is one of those that follow too.
      left = others.filter(ready);
    }
  }
  for (const [model, failure] of doubts) note(model, failure, { rests: false });
  const same = doubts.length >= DOUBTS;
  const soonest = Math.min(...row.map(until)) - now();
  throw new NoneAnswered({ failures, same, limited: row.every((one) => rests.limited(service, one.model)), waitMs: same ? 0 : Math.max(0, soonest) });
}

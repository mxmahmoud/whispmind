/**
 * "My account › AI › About me": what the assistant, and the routines that use it, should always know about the person. Theirs
 * alone: nobody else is shown it, and the lines under it say where it goes.
 */
import { useEffect, useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ABOUT_ME_MAX, t, type AiAboutMe } from "@whispmind/shared";
import { HelpSign, WithHelp } from "../components/HelpSign";
import { Button, ErrorText } from "../components/ui";
import { aiRunsApi } from "./api";
import { AI_INFO_KEY } from "./hooks";
import { goToPage } from "./links";

const ABOUT_KEY = ["ai-about-me"] as const;
/** From so many characters left on, how many is said aloud too. */
const FEW = 100;

/** The person's text. `shown`: whether there is a service that would be sent it, or a text left to change or delete. */
export function useAboutMe() {
  const { data } = useQuery({ queryKey: ABOUT_KEY, queryFn: aiRunsApi.aboutMe, refetchOnMount: "always" });
  return { data, shown: !!data && (data.offered || !!data.text) };
}

export function AboutMe({ about }: { about: AiAboutMe }) {
  const qc = useQueryClient();
  const title = useId();
  const help = useId();
  const notes = useId();
  const count = useId();
  const [text, setText] = useState(about.text);
  /** The text as the server has it: what is typed stays when it is read again. */
  const [kept, setKept] = useState(about.text);
  useEffect(() => {
    if (about.text === kept) return;
    if (text === kept) setText(about.text);
    setKept(about.text);
  }, [about.text, kept, text]);
  const save = useMutation({
    mutationFn: aiRunsApi.saveAboutMe,
    onSuccess: (now, sent) => {
      setKept(now.text);
      // Unless something was typed meanwhile.
      setText((typed) => (typed === sent ? now.text : typed));
      qc.setQueryData(ABOUT_KEY, now);
      void qc.invalidateQueries({ queryKey: AI_INFO_KEY });
    },
  });
  const changed = text !== kept;
  const left = ABOUT_ME_MAX - text.length;
  return (
    <form
      // The address /account#about-me leads here.
      id="about-me"
      className="scroll-mt-28 lg:scroll-mt-16"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed && !save.isPending) save.mutate(text);
      }}
      data-about-me
    >
      <WithHelp about={t("ai.about.title")} more={t("ai.about.help")}>
        <h3 id={title} className="font-medium">
          {t("ai.about.title")}
        </h3>
      </WithHelp>
      <p id={help} className="mt-1 mb-2 text-sm text-neutral-600 dark:text-neutral-400">
        {t("ai.about.line")}
      </p>
      <textarea
        rows={6}
        maxLength={ABOUT_ME_MAX}
        value={text}
        aria-labelledby={title}
        aria-describedby={`${help} ${notes} ${count}`}
        onChange={(e) => {
          setText(e.target.value);
          if (!save.isPending) save.reset();
        }}
        className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-200 dark:border-neutral-700 dark:bg-neutral-800 dark:focus:ring-neutral-700"
        data-about-me-text
      />
      <p id={count} className="text-end text-xs text-neutral-500 dark:text-neutral-400" aria-live={left <= FEW ? "polite" : "off"}>
        {t("ai.about.left", { count: left })}
      </p>
      <div className="flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-400">
        <p id={notes}>{t("ai.about.sentLine")}</p>
        <HelpSign about={t("ai.about.where")}>
          <span className="mb-1.5 block">{t("ai.about.sent")}</span>
          {t("ai.about.private")}
        </HelpSign>
      </div>
      <div className="mt-3 flex min-h-11 flex-wrap items-center gap-3">
        <Button type="submit" className="max-md:min-h-11" aria-disabled={!changed || save.isPending || undefined} data-about-me-save>
          {t("common.save")}
        </Button>
        <span role="status" className="text-sm text-green-700 dark:text-green-400">
          {save.isSuccess && !changed ? t("ai.about.saved") : ""}
        </span>
      </div>
      <ErrorText error={save.error} />
    </form>
  );
}

/** In the chat's settings: the way to it. */
export function AboutMeLink() {
  return (
    <a
      href="/account#about-me"
      className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-blue-700 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-blue-400"
      onClick={(e) => {
        // In the app, unless a tab of its own is asked for.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        goToPage("/account#about-me");
      }}
      data-about-me-link
    >
      {t("ai.about.link")}
    </a>
  );
}

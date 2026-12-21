import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PageSummary } from "@whispmind/shared";
import { api } from "./api";
import { useSession } from "./session";

/** What opens at start: the page the person chose while they can still use it, else their personal home. */
export interface HomeInfo {
  pageId: string;
  personalPageId: string;
  custom: boolean;
}

export const homeKey = ["home"] as const;

export function useHome() {
  return useQuery({ queryKey: homeKey, queryFn: () => api<HomeInfo>("/home"), staleTime: 30_000, retry: 1 });
}

/** Whether a page can be offered as the start page: a page or a database (the server also refuses templates, with a message). */
export const canBeStartPage = (page: Pick<PageSummary, "kind">) => page.kind === "page" || page.kind === "database";

/** Choosing a page to open at start, and going back to the personal home (for the page menus). */
export function useStartPage(page: PageSummary) {
  const qc = useQueryClient();
  const { user } = useSession();
  const home = useHome();
  const choose = async (pageId: string | null) => {
    const next = await api<HomeInfo>("/home", { method: "PUT", body: { pageId } });
    qc.setQueryData(homeKey, next);
  };
  return {
    /** This page is the one that opens at start. */
    isStart: !!home.data?.custom && home.data.pageId === page.id,
    /** Guests have no home, and rows can't be chosen. */
    available: !!user && user.role !== "guest" && canBeStartPage(page),
    useAsStart: () => choose(page.id),
    backToPersonal: () => choose(null),
  };
}

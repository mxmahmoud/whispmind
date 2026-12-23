import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  DatabaseBackup,
  ImageIcon,
  KeyRound,
  LayoutTemplate,
  LayoutPanelLeft,
  Mail,
  Palette,
  Puzzle,
  ScrollText,
  ShieldCheck,
  Type,
  UserPlus,
  UserRound,
  Users,
  UsersRound,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { t, type PublicUser, type MemberRole } from "@whispmind/shared";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { Button, ErrorText, Rich } from "../components/ui";
import { PluginsAdmin } from "./PluginsAdmin";
import { BackupsAdmin } from "./BackupsAdmin";
import { MailAdmin } from "./MailAdmin";
import { SsoAdmin } from "./SsoAdmin";
import { SecurityAdmin } from "./SecurityAdmin";
import { BrandingAdmin } from "./BrandingAdmin";
import { AiAdmin } from "../admin/AiAdmin";
import { CoverSearchAdmin } from "./CoverSearchAdmin";
import { FontsAdmin } from "./FontsAdmin";
import { GalleryAdmin } from "./GalleryAdmin";
import { SitesAdmin } from "./SitesAdmin";
import { FormsAdmin } from "./FormsAdmin";
import { GuestsAdmin } from "./GuestsAdmin";
import { GroupsAdmin } from "./GroupsAdmin";
import { AuditLogAdmin } from "./AuditLogAdmin";
import { InviteAdmin } from "./InviteAdmin";
import { SetupAssistantCard } from "./SetupAssistant";
import { UpdateBanner, VersionLine } from "../components/UpdateNotice";
import { SectionCard, SectionNav } from "../components/SectionNav";
import { askConfirm } from "../lib/confirm";
import { ADMIN_SECTIONS, adminPath, adminTarget, type AdminSectionId } from "../admin/sections";

/** Each section's entry in the menu, and what its page shows. */
const PANELS: Record<AdminSectionId, { icon: LucideIcon; label: () => string; panel: () => ReactNode }> = {
  users: { icon: Users, label: () => t("admin.nav.users"), panel: () => <UsersAdmin /> },
  groups: { icon: UsersRound, label: () => t("admin.nav.groups"), panel: () => <GroupsAdmin /> },
  guests: { icon: UserRound, label: () => t("admin.nav.guests"), panel: () => <GuestsAdmin /> },
  invite: { icon: UserPlus, label: () => t("admin.nav.invite"), panel: () => <InviteAdmin /> },
  backups: { icon: DatabaseBackup, label: () => t("admin.nav.backups"), panel: () => <BackupCard /> },
  mail: { icon: Mail, label: () => t("admin.nav.mail"), panel: () => <MailAdmin /> },
  sso: { icon: KeyRound, label: () => t("admin.nav.sso"), panel: () => <SsoAdmin /> },
  branding: { icon: Palette, label: () => t("admin.nav.branding"), panel: () => <BrandingAdmin /> },
  covers: { icon: ImageIcon, label: () => t("admin.nav.covers"), panel: () => <CoverSearchAdmin /> },
  fonts: { icon: Type, label: () => t("admin.nav.fonts"), panel: () => <FontsAdmin /> },
  templates: { icon: LayoutTemplate, label: () => t("admin.nav.templates"), panel: () => <GalleryAdmin /> },
  sites: { icon: LayoutPanelLeft, label: () => t("admin.nav.sites"), panel: () => <SitesAdmin /> },
  forms: { icon: ClipboardList, label: () => t("admin.nav.forms"), panel: () => <FormsAdmin /> },
  ai: { icon: Workflow, label: () => t("admin.nav.ai"), panel: () => <AiAdmin /> },
  security: { icon: ShieldCheck, label: () => t("admin.nav.security"), panel: () => <SecurityAdmin /> },
  activity: { icon: ScrollText, label: () => t("admin.nav.activity"), panel: () => <AuditLogAdmin /> },
  plugins: { icon: Puzzle, label: () => t("admin.nav.plugins"), panel: () => <PluginsAdmin /> },
};

/** The menu's entries, in order. */
const SECTIONS = ADMIN_SECTIONS.map((id) => ({ id, ...PANELS[id] }));

/**
 * Administration: a menu of sections on the left (a row of tabs on narrow screens), and the section picked on the
 * right, each at its own address (/admin/sso) so that it can be bookmarked or linked to. A section is drawn when it is
 * first opened and stays drawn, out of sight: what was typed in it, and what it showed once (a new invitation link, a
 * token), is still there after a look at another one.
 */
export function AdminPage() {
  const { section } = useParams();
  const { hash } = useLocation();
  const target = adminTarget(section, hash);
  const shown = "show" in target ? target.show : undefined;
  // The sections opened since Administration was.
  const [opened, setOpened] = useState<ReadonlySet<AdminSectionId>>(() => new Set());
  useEffect(() => {
    if (shown) setOpened((ids) => (ids.has(shown) ? ids : new Set(ids).add(shown)));
  }, [shown]);
  const content = useRef<HTMLDivElement>(null);
  // Another section starts at the top, not where the last one was scrolled to. A layout effect: a section may then move
  // to a part of itself (the row of a plugin), in an effect of its own, which runs after this one.
  useLayoutEffect(() => {
    if (!shown) return;
    const scroller = content.current?.closest("main");
    (scroller ?? window).scrollTo({ top: 0 });
  }, [shown]);

  if ("redirect" in target) return <Navigate to={target.redirect} replace />;
  return (
    <div ref={content} className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="mb-6 text-2xl font-bold">{t("admin.title")}</h1>
      <UpdateBanner />
      <SetupAssistantCard />
      <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
        <SectionNav sections={SECTIONS} label={t("admin.nav.label")} current={target.show} to={(id) => adminPath(id as AdminSectionId)} />
        <div className="space-y-6">
          {SECTIONS.filter(({ id }) => id === shown || opened.has(id)).map(({ id, panel }) => (
            <SectionCard key={id} id={id} prefix="admin-" hidden={id !== shown}>
              {panel()}
            </SectionCard>
          ))}
          <VersionLine />
        </div>
      </div>
    </div>
  );
}

/** The people of the instance: their role, whether they can sign in, their two-step verification. */
function UsersAdmin() {
  const { user: me } = useSession();
  const qc = useQueryClient();
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<{ users: PublicUser[] }>("/admin/users"),
  });
  const updateUser = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { role?: MemberRole; disabled?: boolean } }) =>
      api(`/admin/users/${id}`, { method: "PATCH", body: patch }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
  const resetTwoFactor = useMutation({
    mutationFn: (id: string) => api(`/admin/users/${id}/2fa`, { method: "DELETE" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">{t("admin.users")}</h2>
      <ErrorText error={updateUser.error} />
      <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-neutral-500 dark:bg-neutral-950">
            <tr>
              <th className="px-3 py-2 font-medium">{t("auth.name")}</th>
              <th className="px-3 py-2 font-medium">{t("auth.email")}</th>
              <th className="px-3 py-2 font-medium">{t("admin.role")}</th>
              <th className="px-3 py-2 font-medium">{t("admin.status")}</th>
            </tr>
          </thead>
          <tbody>
            {/* Guests have their own section. */}
            {users.data?.users
              .filter((u) => u.role !== "guest")
              .map((u) => (
                <tr key={u.id} className="border-t border-neutral-200 dark:border-neutral-800">
                  <td className="px-3 py-2">
                    {u.name}
                    {u.twoFactor && (
                      <span
                        className="ml-2 rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800 dark:bg-green-900/40 dark:text-green-300"
                        title={t("twoFactor.title")}
                      >
                        {t("twoFactor.badge")}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-neutral-500">{u.email}</td>
                  <td className="px-3 py-2">
                    <select
                      className="rounded border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700"
                      value={u.role}
                      onChange={(e) =>
                        updateUser.mutate({
                          id: u.id,
                          patch: { role: e.target.value as MemberRole },
                        })
                      }
                    >
                      <option value="member">{t("admin.member")}</option>
                      <option value="admin">{t("admin.admin")}</option>
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    {u.id === me?.id ? (
                      <span className="text-neutral-400">{t("common.you")}</span>
                    ) : (
                      <Button
                        variant={u.disabled ? "ghost" : "danger"}
                        onClick={() =>
                          updateUser.mutate({
                            id: u.id,
                            patch: { disabled: !u.disabled },
                          })
                        }
                      >
                        {u.disabled ? t("admin.enable") : t("admin.disable")}
                      </Button>
                    )}
                    {u.twoFactor && u.id !== me?.id && (
                      <Button
                        variant="ghost"
                        className="ml-2"
                        onClick={async () => {
                          if (
                            await askConfirm(
                              t("twoFactor.adminResetConfirm", {
                                name: u.name,
                              }),
                              { danger: true },
                            )
                          )
                            resetTwoFactor.mutate(u.id);
                        }}
                      >
                        {t("twoFactor.adminReset")}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** A backup to download now, then the scheduled ones. */
function BackupCard() {
  // Attached files kept in a bucket (FILES_S3_BUCKET), which backups leave out.
  const filesBucket = useQuery({
    queryKey: ["admin", "backups", "files"],
    queryFn: async () => (await api<{ filesBucket: string | null }>("/admin/backups/schedule")).filesBucket,
  });
  return (
    <>
      <section>
        <h2 className="mb-1 text-lg font-semibold">{t("admin.backup")}</h2>
        <p className="mb-3 text-sm text-neutral-500">
          <Rich text={t("admin.backupHelp")} />
        </p>
        {filesBucket.data && (
          <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <Rich text={t("admin.backupFilesInBucket", { bucket: filesBucket.data })} />
          </p>
        )}
        <a
          href="/api/admin/backup"
          download
          className="inline-flex items-center gap-2 rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {t("admin.downloadBackup")}
        </a>
      </section>
      <div className="mt-6 border-t border-neutral-200 pt-6 dark:border-neutral-800">
        <BackupsAdmin />
      </div>
    </>
  );
}

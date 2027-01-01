import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { FILE_IMPORT_MB_MAX, t, type InstanceSettings } from "@whispmind/shared";
import { api } from "../lib/api";
import { CheckSetting, LineWithHelp, MoreSettings, NamedField } from "../components/HelpSign";
import { Button, ErrorText } from "../components/ui";
import { checkForUpdate, readUpdate, UpdateState, useUpdateStatus } from "../components/UpdateNotice";
import { hostList, imageImportsChange } from "../lib/imageImportHosts";

const key = ["admin", "settings"];
/** The name of a group of settings, and a line over those after the first. */
const PART = "mb-2 text-sm font-semibold";
const NEXT_PART = `mt-6 border-t border-neutral-200 pt-4 dark:border-neutral-800 ${PART}`;

/** The name of the server in an address. */
const hostOf = (address: string) => address.replace(/^https?:\/\//, "").split("/")[0]!;

/** Server-wide security choices: what is off by default and administrators may turn on (private networks, outside services). */
export function SecurityAdmin() {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: key, queryFn: async () => (await api<{ settings: InstanceSettings }>("/admin/settings")).settings });
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  // The hosts being typed; null while they are those saved.
  const [hosts, setHosts] = useState<string | null>(null);
  // What holds while the size of imports is left empty.
  const defaults = useQuery({ queryKey: ["admin", "settings-defaults"], queryFn: async () => (await api<{ defaults: { importMaxMb: number } }>("/admin/settings")).defaults });
  /** The size being typed; null while it is the one saved. */
  const [importMax, setImportMax] = useState<string | null>(null);
  const update = useUpdateStatus(true).data;
  const s = settings.data;
  if (!s) return null;

  /** Saves a change; false when the server refused it (the error is shown). */
  async function save(patch: Partial<InstanceSettings>): Promise<boolean> {
    setError(null);
    setSaved(false);
    try {
      const res = await api<{ settings: InstanceSettings }>("/admin/settings", { method: "PUT", body: { ...s, ...patch } });
      qc.setQueryData(key, res.settings);
      await qc.invalidateQueries({ queryKey: ["webhook-policy"] });
      await qc.invalidateQueries({ queryKey: ["weather"] });
      setSaved(true);
      // The server asks at once: what comes of it is shown here. That it can't be reached isn't an error of the setting.
      if (patch.updateCheck !== undefined) void (patch.updateCheck ? checkForUpdate(qc) : readUpdate(qc)).catch(() => {});
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  }

  return (
    <section data-security-admin>
      <h2 className="mb-4 text-lg font-semibold">{t("admin.security")}</h2>
      <h3 className={PART}>{t("admin.webhooksTitle")}</h3>
      <div className="space-y-3">
        <CheckSetting
          label={t("admin.webhooks")}
          help={t("admin.webhooksLine")}
          more={t("admin.webhooksHelp")}
          checked={s.webhooks}
          onChange={(e) => void save({ webhooks: e.target.checked })}
          data-webhooks-setting
        />
        <CheckSetting
          className={s.webhooks ? "" : "opacity-60"}
          label={t("admin.webhookPrivate")}
          help={t("admin.trustLine")}
          more={t("admin.webhookPrivateHelp")}
          checked={s.webhookPrivateNetworks}
          disabled={!s.webhooks}
          onChange={(e) => void save({ webhookPrivateNetworks: e.target.checked })}
        />
      </div>
      <h3 className={NEXT_PART}>{t("admin.importsTitle")}</h3>
      <div className="space-y-3">
        <CheckSetting
          label={t("admin.imageImports")}
          help={t("admin.trustLine")}
          more={t("admin.imageImportsHelp")}
          checked={s.imageImports}
          onChange={(e) => {
            const change = imageImportsChange(e.target.checked, hosts);
            void save(change).then((ok) => ok && change.imageImportHosts && setHosts(null));
          }}
          data-image-imports-setting
        />
        {/* There while imports are off too, so that the hosts can be listed before they are turned on. */}
        <MoreSettings count={1} title={t("admin.imageImportHosts")} set={s.imageImportHosts.length} className="ms-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (hosts === null) return;
              void save({ imageImportHosts: hostList(hosts) }).then((ok) => ok && setHosts(null));
            }}
            data-image-import-hosts
          >
            <p className="mb-1 text-neutral-500">
              <LineWithHelp about={t("admin.imageImportHosts")} text={t("admin.imageImportHostsLine")} more={t("admin.imageImportHostsHelp")} />
            </p>
            <textarea
              className="block w-full max-w-md rounded-md border border-neutral-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800"
              rows={4}
              spellCheck={false}
              placeholder="images.example.org"
              aria-label={t("admin.imageImportHosts")}
              value={hosts ?? s.imageImportHosts.join("\n")}
              onChange={(e) => setHosts(e.target.value)}
            />
            <Button type="submit" className="mt-1" disabled={hosts === null}>
              {t("common.save")}
            </Button>
          </form>
        </MoreSettings>
        <CheckSetting
          label={t("admin.deleteUnusedFiles")}
          help={t("admin.deleteUnusedFilesLine")}
          more={t("admin.deleteUnusedFilesHelp")}
          checked={s.deleteUnusedFiles}
          onChange={(e) => void save({ deleteUnusedFiles: e.target.checked })}
          data-delete-unused-files-setting
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (importMax === null) return;
            void save({ importMaxMb: importMax.trim() ? Number(importMax) : null }).then((ok) => ok && setImportMax(null));
          }}
          data-import-max-setting
        >
          <NamedField
            label={t("admin.importMax")}
            line={t("admin.importMaxLine", { max: defaults.data?.importMaxMb ?? 500 })}
            more={t("admin.importMaxHelp", { max: defaults.data?.importMaxMb ?? 500 })}
          >
            <input
              type="number"
              min={1}
              max={FILE_IMPORT_MB_MAX}
              step={1}
              className="w-32 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800"
              placeholder={String(defaults.data?.importMaxMb ?? 500)}
              value={importMax ?? s.importMaxMb ?? ""}
              onChange={(e) => setImportMax(e.target.value)}
            />
          </NamedField>
          <Button type="submit" className="mt-1" disabled={importMax === null}>
            {t("common.save")}
          </Button>
        </form>
      </div>
      <h3 className={NEXT_PART}>{t("admin.outsideTitle")}</h3>
      <div className="space-y-3">
        <CheckSetting
          label={t("admin.weather")}
          help={t("admin.weatherLine")}
          more={t("admin.weatherHelp")}
          checked={s.weather}
          onChange={(e) => void save({ weather: e.target.checked })}
          data-weather-setting
        />
        {update && (
          <div className="text-sm">
            <CheckSetting
              className="[overflow-wrap:anywhere]"
              label={t("admin.updateCheck")}
              help={t("admin.updateCheckLine", { address: hostOf(update.address) })}
              more={t("admin.updateCheckHelp", { address: update.address })}
              checked={update.fixed ? update.checking : s.updateCheck}
              disabled={update.fixed !== null}
              onChange={(e) => void save({ updateCheck: e.target.checked })}
              data-update-check-setting
            />
            {update.fixed && <p className="ms-[21px] mt-1">{t(update.fixed === "on" ? "admin.updateCheckOn" : "admin.updateCheckOff")}</p>}
            {/* What came of it, where it was turned on. */}
            <p className="ms-[21px] mt-1 flex flex-col text-neutral-500 empty:hidden" role="status">
              {update.checking && (update.checkedAt || update.failed) && <UpdateState status={update} />}
            </p>
          </div>
        )}
        <CheckSetting
          label={t("admin.appDocuments")}
          help={t("admin.appDocumentsLine")}
          more={t("admin.appDocumentsHelp")}
          checked={s.appDocuments}
          onChange={(e) => void save({ appDocuments: e.target.checked })}
          data-app-documents-setting
        />
      </div>
      {saved && (
        <p className="mt-2 flex items-center gap-1 text-sm text-green-600">
          <Check size={14} /> {t("admin.securitySaved")}
        </p>
      )}
      <ErrorText error={error} />
    </section>
  );
}

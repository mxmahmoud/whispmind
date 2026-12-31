import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { FILE_IMPORT_MB_MAX, t, type InstanceSettings } from "@whispmind/shared";
import { api } from "../lib/api";
import { Button, ErrorText } from "../components/ui";
import { checkForUpdate, readUpdate, UpdateState, useUpdateStatus } from "../components/UpdateNotice";
import { hostList, imageImportsChange } from "../lib/imageImportHosts";

const key = ["admin", "settings"];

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
      <h2 className="mb-3 text-lg font-semibold">{t("admin.security")}</h2>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={s.webhooks} onChange={(e) => void save({ webhooks: e.target.checked })} data-webhooks-setting />
        <span>
          <span className="block font-medium">{t("admin.webhooks")}</span>
          <span className="block text-neutral-500">{t("admin.webhooksHelp")}</span>
        </span>
      </label>
      <label className={`mt-4 flex items-start gap-2 text-sm ${s.webhooks ? "" : "opacity-60"}`}>
        <input
          type="checkbox"
          className="mt-0.5"
          checked={s.webhookPrivateNetworks}
          disabled={!s.webhooks}
          onChange={(e) => void save({ webhookPrivateNetworks: e.target.checked })}
        />
        <span>
          <span className="block font-medium">{t("admin.webhookPrivate")}</span>
          <span className="block text-neutral-500">{t("admin.webhookPrivateHelp")}</span>
        </span>
      </label>
      <label className="mt-4 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={s.imageImports}
          onChange={(e) => {
            const change = imageImportsChange(e.target.checked, hosts);
            void save(change).then((ok) => ok && change.imageImportHosts && setHosts(null));
          }}
          data-image-imports-setting
        />
        <span>
          <span className="block font-medium">{t("admin.imageImports")}</span>
          <span className="block text-neutral-500">{t("admin.imageImportsHelp")}</span>
        </span>
      </label>
      {/* Shown while imports are off too, so that the hosts can be listed before they are turned on. */}
      <form
        className="mt-2 ms-6 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (hosts === null) return;
          void save({ imageImportHosts: hostList(hosts) }).then((ok) => ok && setHosts(null));
        }}
        data-image-import-hosts
      >
        <label className="block">
          <span className="block font-medium">{t("admin.imageImportHosts")}</span>
          <span className="mb-1 block text-neutral-500">{t("admin.imageImportHostsHelp")}</span>
          <textarea
            className="w-full max-w-md rounded-md border border-neutral-300 bg-white px-3 py-2 font-mono text-sm outline-none focus:border-neutral-500 dark:border-neutral-700 dark:bg-neutral-800"
            rows={4}
            spellCheck={false}
            placeholder="images.example.org"
            value={hosts ?? s.imageImportHosts.join("\n")}
            onChange={(e) => setHosts(e.target.value)}
          />
        </label>
        <Button type="submit" className="mt-1" disabled={hosts === null}>
          {t("common.save")}
        </Button>
      </form>
      <label className="mt-4 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={s.weather} onChange={(e) => void save({ weather: e.target.checked })} data-weather-setting />
        <span>
          <span className="block font-medium">{t("admin.weather")}</span>
          <span className="block text-neutral-500">{t("admin.weatherHelp")}</span>
        </span>
      </label>
      {update && (
        <div className="mt-4 text-sm">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={update.fixed ? update.checking : s.updateCheck}
              disabled={update.fixed !== null}
              onChange={(e) => void save({ updateCheck: e.target.checked })}
              data-update-check-setting
            />
            <span className="min-w-0">
              <span className="block font-medium">{t("admin.updateCheck")}</span>
              <span className="block text-neutral-500 [overflow-wrap:anywhere]">{t("admin.updateCheckHelp", { address: update.address })}</span>
            </span>
          </label>
          {update.fixed && <p className="ms-[21px] mt-1">{t(update.fixed === "on" ? "admin.updateCheckOn" : "admin.updateCheckOff")}</p>}
          {/* What came of it, where it was turned on. */}
          <p className="ms-[21px] mt-1 flex flex-col text-neutral-500 empty:hidden" role="status">
            {update.checking && (update.checkedAt || update.failed) && <UpdateState status={update} />}
          </p>
        </div>
      )}
      <label className="mt-4 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={s.deleteUnusedFiles}
          onChange={(e) => void save({ deleteUnusedFiles: e.target.checked })}
          data-delete-unused-files-setting
        />
        <span>
          <span className="block font-medium">{t("admin.deleteUnusedFiles")}</span>
          <span className="block text-neutral-500">{t("admin.deleteUnusedFilesHelp")}</span>
        </span>
      </label>
      <form
        className="mt-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (importMax === null) return;
          void save({ importMaxMb: importMax.trim() ? Number(importMax) : null }).then((ok) => ok && setImportMax(null));
        }}
        data-import-max-setting
      >
        <label className="block">
          <span className="block font-medium">{t("admin.importMax")}</span>
          <span className="mb-1 block text-neutral-500">{t("admin.importMaxHelp", { max: defaults.data?.importMaxMb ?? 500 })}</span>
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
        </label>
        <Button type="submit" className="mt-1" disabled={importMax === null}>
          {t("common.save")}
        </Button>
      </form>
      {saved && (
        <p className="mt-2 flex items-center gap-1 text-sm text-green-600">
          <Check size={14} /> {t("admin.securitySaved")}
        </p>
      )}
      <ErrorText error={error} />
    </section>
  );
}

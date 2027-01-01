import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { appName, t, type ToolGroup } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";
import { useWorkspaces } from "../lib/queries";
import { workspaceName } from "../lib/labels";
import { AuthCard, Button, ErrorText } from "../components/ui";
import { FIRST_TOOLS, ToolGroupChoice } from "../components/ToolGroups";

/** Sends the user back to the app with an OAuth error, and says which server it is from, as the metadata promise. */
function sendBack(redirectUri: string, error: string, state: string | null, issuer: string) {
  const url = new URL(redirectUri);
  url.searchParams.set("error", error);
  url.searchParams.set("iss", issuer);
  if (state) url.searchParams.set("state", state);
  window.location.assign(url.toString());
}

/**
 * Where an app connecting with OAuth (such as a Claude connector) sends the user: they choose the spaces it may reach
 * and whether it may write, and with which tools, then go back to the app with a code.
 */
export function OauthAuthorizePage() {
  const [params] = useSearchParams();
  const clientId = params.get("client_id") ?? "";
  const redirectUri = params.get("redirect_uri") ?? "";
  const challenge = params.get("code_challenge") ?? "";
  const state = params.get("state");
  const valid = params.get("response_type") === "code" && params.get("code_challenge_method") === "S256" && challenge.length >= 43;
  const client = useQuery({
    queryKey: ["oauth-client", clientId, redirectUri],
    queryFn: () =>
      api<{ name: string; redirectHost: string; issuer: string; appHost?: string; ownComputer?: boolean }>(`/oauth/clients?${new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri })}`),
    enabled: !!clientId && !!redirectUri,
    retry: false,
  });
  const workspaces = useWorkspaces();
  const [spaces, setSpaces] = useState<string[] | null>(null);
  const [readOnly, setReadOnly] = useState(!(params.get("scope") ?? "").split(" ").includes("write"));
  const [tools, setTools] = useState<ToolGroup[]>(FIRST_TOOLS);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // Every space is offered at first.
  useEffect(() => {
    if (workspaces.data && spaces === null) setSpaces(workspaces.data.map((w) => w.id));
  }, [workspaces.data, spaces]);
  // A known app with a bad request is told so: its address being registered, it may be sent back.
  const issuer = client.data?.issuer;
  useEffect(() => {
    if (issuer && !valid) sendBack(redirectUri, "invalid_request", state, issuer);
  }, [issuer, valid, redirectUri, state]);

  if (client.isLoading) return <AuthCard title={appName()}>{t("common.loading")}</AuthCard>;
  if (!client.data) {
    return (
      <AuthCard title={appName()}>
        <p className="text-sm text-neutral-600 dark:text-neutral-400" data-oauth-invalid>
          {/* That an app isn't known says nothing by itself; anything else says what is wrong. */}
          {client.error instanceof ApiError && client.error.code !== "not_found" ? client.error.message : t("oauth.invalid")}
        </p>
      </AuthCard>
    );
  }
  if (!valid) return null;

  async function allow(e: FormEvent) {
    e.preventDefault();
    if (!spaces?.length) return setError(new Error(t("tokens.pickSpace")));
    if (!readOnly && !tools.length) return setError(new Error(t("tokens.pickTools")));
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ redirectUrl: string }>("/oauth/authorize", {
        method: "POST",
        body: { clientId, redirectUri, codeChallenge: challenge, ...(state ? { state } : {}), workspaceIds: spaces, readOnly, ...(readOnly ? {} : { toolGroups: tools }) },
      });
      window.location.assign(res.redirectUrl);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const name = client.data.name;
  return (
    <AuthCard title={t("oauth.title", { name })} subtitle={t("oauth.subtitle", { name })}>
      <form onSubmit={allow} className="space-y-4" data-oauth-form>
        {client.data.appHost && (
          <div className="space-y-2 text-sm [overflow-wrap:anywhere]" data-oauth-host>
            <p>{t("oauth.appHost", { host: client.data.appHost })}</p>
            {client.data.ownComputer && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" data-oauth-own-computer>
                {t("oauth.ownComputer")}
              </p>
            )}
          </div>
        )}
        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t("tokens.spaces")}</legend>
          {(workspaces.data ?? []).map((w) => (
            <label key={w.id} className="flex items-center gap-2 py-0.5 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-blue-600"
                checked={spaces?.includes(w.id) ?? false}
                onChange={(e) => setSpaces((s) => (e.target.checked ? [...(s ?? []), w.id] : (s ?? []).filter((x) => x !== w.id)))}
              />
              {workspaceName(w)}
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t("tokens.access")}</legend>
          {[true, false].map((ro) => (
            <label key={String(ro)} className="flex items-center gap-2 py-0.5 text-sm">
              <input type="radio" name="access" className="h-4 w-4 accent-blue-600" checked={readOnly === ro} onChange={() => setReadOnly(ro)} />
              {ro ? t("tokens.readOnly") : t("tokens.readWrite")}
            </label>
          ))}
        </fieldset>
        {!readOnly && <ToolGroupChoice value={tools} onChange={setTools} />}
        <p className="text-xs text-neutral-500">{t("oauth.redirect", { host: client.data.redirectHost })}</p>
        <ErrorText error={error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy} className="flex-1">
            {t("oauth.allow")}
          </Button>
          <Button type="button" variant="ghost" onClick={() => sendBack(redirectUri, "access_denied", state, client.data.issuer)}>
            {t("oauth.deny")}
          </Button>
        </div>
      </form>
    </AuthCard>
  );
}

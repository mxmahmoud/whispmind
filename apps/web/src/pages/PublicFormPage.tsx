import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { appName, t, type ButtonColor, type FormField } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";
import { AuthCard, Button } from "../components/ui";
import { ButtonForm, localNow } from "../buttons/ButtonAction";
import { lockOf, PublicLock } from "./PublicLock";

interface PublicForm {
  title: string;
  submitLabel: string;
  color: ButtonColor;
  fields: FormField[];
}

/** A button's form opened from its public link, by someone without an account. */
export function PublicFormPage() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const queryKey = ["public-form", token];
  const form = useQuery({ queryKey, queryFn: () => api<PublicForm>(`/forms/${token}`), retry: false });
  /** Its choices may come from a column, and be others by now. What was answered stays. */
  const readAgain = () => void qc.invalidateQueries({ queryKey });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(0);
  const [done, setDone] = useState(false);

  if (form.isLoading) return <AuthCard title={appName()}>{t("common.loading")}</AuthCard>;
  const lock = lockOf(form.error);
  if (lock)
    return <PublicLock lock={lock} unlockPath={`/forms/${token}/unlock`} onUnlocked={readAgain} />;
  if (!form.data) {
    return (
      <AuthCard title={appName()}>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{t("publicForm.notFound")}</p>
      </AuthCard>
    );
  }

  async function submit(answers: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await api(`/forms/${token}`, { method: "POST", body: { form: answers, now: localNow() } });
      setDone(true);
      setSent((n) => n + 1);
    } catch (err) {
      setError(err);
      // An answer doesn't fit. After any other refusal the form may be locked or closed, and with it would go what was typed.
      if (err instanceof ApiError && err.status === 400) readAgain();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title={form.data.title}>
      {done ? (
        <div className="space-y-4 text-center" data-form-sent>
          <p className="text-sm">{t("publicForm.thanks")}</p>
          <Button
            variant="ghost"
            onClick={() => {
              setDone(false);
              readAgain();
            }}
          >
            {t("publicForm.again")}
          </Button>
        </div>
      ) : (
        <ButtonForm key={sent} title={form.data.title} fields={form.data.fields} busy={busy} error={error} onSubmit={submit} submitLabel={t("button.submit")} />
      )}
    </AuthCard>
  );
}

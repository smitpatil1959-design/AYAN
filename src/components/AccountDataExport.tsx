import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { api } from "../lib/api";
import { authClient } from "../lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import type {
  AccountExportPage,
  AccountExportResource,
} from "../../shared/accountExport";

export function AccountDataExport() {
  const { session } = useAuth();
  const owner = session?.user.id;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    setBusy(false);
    setError("");
    return () => {
      controller.current?.abort();
      controller.current = null;
    };
  }, [owner]);
  async function download() {
    if (controller.current || !owner) return;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    try {
      const sections: Partial<
        Record<AccountExportResource, Record<string, unknown>[]>
      > = {};
      let next: AccountExportPage["next"] = { resource: "profile" },
        bytes = 0;
      const seen = new Set<string>();
      while (next) {
        abort.signal.throwIfAborted();
        const cursor = new URLSearchParams({
          resource: next.resource,
          ...(next.after ? { after: next.after } : {}),
        }).toString();
        if (seen.has(cursor))
          throw new Error("The export could not finish. Please try again.");
        seen.add(cursor);
        const page: AccountExportPage = await api(`/account/export?${cursor}`, {
          signal: abort.signal,
        });
        if (page.account_id !== owner || page.resource !== next.resource)
          throw new Error("Your account changed. Please start a new export.");
        bytes += new TextEncoder().encode(JSON.stringify(page.records)).length;
        if (bytes > 25 * 1024 * 1024 || seen.size > 2000)
          throw new Error(
            "This account is too large for a browser download. Contact AYAN support for a complete export.",
          );
        sections[page.resource] = [
          ...(sections[page.resource] ?? []),
          ...page.records,
        ];
        next = page.next;
      }
      const current = await authClient().auth.getSession();
      abort.signal.throwIfAborted();
      if (current.error || current.data.session?.user.id !== owner)
        throw new Error("Your account changed. Please start a new export.");
      const url = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify(
              {
                format_version: 1,
                account_id: owner,
                generated_at: new Date().toISOString(),
                sections,
              },
              null,
              2,
            ),
          ],
          { type: "application/json" },
        ),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `ayan-account-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      if (!abort.signal.aborted)
        setError(
          failure instanceof Error
            ? failure.message
            : "The account export could not finish.",
        );
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <div className="settings-card">
      <h2>Your account data</h2>
      <p>
        Download your profile, preferences, garage, favorites, saved
        comparisons, journeys, proofs and outgoing share records as JSON.
      </p>
      <button
        className="button button-yellow"
        disabled={busy}
        onClick={download}
      >
        <Download size={16} />
        {busy ? "Preparing your complete export…" : "Download my data"}
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="form-hint">
        Exports contain private information. They reflect records read during
        the download; they are not a database backup.
      </p>
    </div>
  );
}

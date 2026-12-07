import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { authClient } from "../lib/supabase";
import { api, ApiError } from "../lib/api";
export function AccountDeletion() {
  const { session } = useAuth(),
    navigate = useNavigate(),
    owner = session?.user.id;
  const [confirmation, setConfirmation] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [reauth, setReauth] = useState(false);
  useEffect(() => {
    setConfirmation("");
    setError("");
    setBusy(false);
    setReauth(false);
  }, [owner]);
  async function remove() {
    if (busy || confirmation !== "DELETE MY ACCOUNT" || !owner) return;
    setBusy(true);
    setError("");
    try {
      await api("/account", {
        method: "DELETE",
        body: JSON.stringify({ confirmation }),
      });
      const current = await authClient().auth.getSession();
      if (current.data.session?.user.id === owner) {
        await authClient().auth.signOut({ scope: "local" });
        navigate("/auth/sign-in", { replace: true });
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Account deletion could not complete.",
      );
      setReauth(
        failure instanceof ApiError && failure.code === "FRESH_AUTH_REQUIRED",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="settings-card account-form">
      <h2>Delete my account</h2>
      <p>
        This permanently removes your account and private garage, saved
        comparisons, journeys, proofs and share permissions. Download your data
        first if you want a copy.
      </p>
      <label>
        Type DELETE MY ACCOUNT to confirm
        <input
          autoComplete="off"
          value={confirmation}
          disabled={busy}
          onChange={(e) => setConfirmation(e.target.value)}
        />
      </label>
      <button
        className="button button-outline"
        disabled={busy || confirmation !== "DELETE MY ACCOUNT"}
        onClick={remove}
      >
        <Trash2 size={16} />
        {busy ? "Deleting account…" : "Permanently delete my account"}
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {reauth && (
        <button
          className="button button-yellow"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const result = await authClient().auth.signOut({ scope: "local" });
            if (result.error) {
              setError("Sign-out could not finish. Try again.");
              setBusy(false);
              return;
            }
            navigate(
              "/auth/sign-in?next=" +
                encodeURIComponent("/app/settings#account-security"),
              { replace: true },
            );
          }}
        >
          Sign in again to continue
        </button>
      )}
    </div>
  );
}

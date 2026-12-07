export { Workspace, Dashboard } from "./WorkspaceHome";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Settings,
  ShieldCheck,
  Mail,
  UserRound,
  SlidersHorizontal,
  LockKeyhole,
} from "lucide-react";
import { api } from "../lib/api";
import { accountProfile, accountPreferences } from "../lib/accountRecords";
import { useAuth } from "../auth/AuthProvider";
import { profilePatch, preferencesPatch } from "../../shared/contracts";
import type { Profile, Preferences } from "../../shared/contracts";
import { PageIntro } from "../components/workspace/PageIntro";
import { AccountDataExport } from "../components/AccountDataExport";
import { AccountDeletion } from "../components/AccountDeletion";
export function SettingsPage() {
  const location = useLocation(),
    navigate = useNavigate();
  const sectionFromHash = (hash: string) =>
    ["profile-settings", "personal-preferences", "account-security"].includes(
      hash.slice(1),
    )
      ? hash.slice(1)
      : "profile-settings";
  const [section, setSection] = useState(() => sectionFromHash(location.hash));
  useEffect(() => setSection(sectionFromHash(location.hash)), [location.hash]);
  const { session } = useAuth();
  const id = session?.user.id;
  const profile = useQuery({
    queryKey: ["profile", id],
    queryFn: async () => accountProfile(await api<unknown>("/profile"), id!),
    enabled: !!id,
  });
  const preferences = useQuery({
    queryKey: ["preferences", id],
    queryFn: async () =>
      accountPreferences(await api<unknown>("/preferences"), id!),
    enabled: !!id,
  });
  if (profile.isPending || preferences.isPending)
    return (
      <p className="account-loading" role="status">
        Loading your account…
      </p>
    );
  if (profile.isError || preferences.isError)
    return (
      <div className="workspace-content">
        <h1>Account settings</h1>
        <p className="form-error" role="alert">
          {profile.error?.message ?? preferences.error?.message}
        </p>
        <button
          className="button button-yellow"
          onClick={() => {
            void profile.refetch();
            void preferences.refetch();
          }}
        >
          Try again
        </button>
      </div>
    );
  return (
    <section className="workspace-content settings-content">
      <PageIntro
        eyebrow="YOUR ACCOUNT, YOUR WAY"
        title="Account settings."
        description="Your profile, display preferences and account access. All in one place."
        icon={<Settings size={14} />}
      />
      <nav className="ws2-settings-tabs" aria-label="Settings sections">
        {[
          { id: "profile-settings", label: "Profile", icon: UserRound },
          {
            id: "personal-preferences",
            label: "Preferences",
            icon: SlidersHorizontal,
          },
          { id: "account-security", label: "Security", icon: LockKeyhole },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={section === id}
            aria-controls={id + "-panel"}
            onClick={() => {
              setSection(id);
              navigate({ hash: id }, { replace: true });
            }}
          >
            <Icon size={15} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      <div className="ws2-settings-grid">
        <div>
          <div
            id="profile-settings-panel"
            className="ws2-settings-pane"
            hidden={section !== "profile-settings"}
          >
            <ProfileForm profile={profile.data} />
          </div>
          <div
            id="personal-preferences-panel"
            className="ws2-settings-pane"
            hidden={section !== "personal-preferences"}
          >
            <PreferencesForm preferences={preferences.data} />
          </div>
          <div
            id="account-security-panel"
            className="ws2-settings-pane"
            hidden={section !== "account-security"}
          >
            <div className="settings-security" id="account-security">
              <span className="ws2-task-icon">
                <ShieldCheck size={23} />
              </span>
              <h2>Account security</h2>
              <p>
                Use a recovery email to choose a new password. Your Garage,
                saved comparisons and journeys remain attached to your account.
              </p>
              <Link className="text-link" to="/auth/forgot-password">
                Reset my password <ArrowUpRight size={16} />
              </Link>
            </div>
            <AccountDataExport />
            <AccountDeletion />
          </div>
        </div>
        <aside className="ws2-settings-identity">
          <span className="ws2-account-avatar">
            {(profile.data.full_name || session?.user.email || "A")
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <h2>{profile.data.full_name || "Your AYAN account"}</h2>
          <p>
            <Mail size={13} aria-hidden="true" /> {session?.user.email}
          </p>
          <p>
            Your vehicle specifications live in your Garage. Your account
            preferences stay here.
          </p>
          <details>
            <summary>Private journey sharing</summary>
            <label className="ws-share-account">
              Your AYAN account ID
              <input
                aria-label="Your AYAN account ID"
                value={id ?? ""}
                readOnly
                onFocus={(event) => event.target.select()}
              />
              <small>
                Share this ID with someone who wants to send a JourneyProof
                privately to your account. It is not a password.
              </small>
            </label>
          </details>
          <Link to="/app/garage">
            <UserRound size={15} /> Open my Garage <ArrowUpRight size={15} />
          </Link>
        </aside>
      </div>
    </section>
  );
}
function ProfileForm({ profile }: { profile: Profile }) {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const mutation = useMutation({
    mutationFn: (patch: unknown) =>
      api<Profile>("/profile", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: async () => {
      setSaved(true);
      await client.invalidateQueries({ queryKey: ["profile"] });
    },
  });
  return (
    <form
      className="settings-card account-form"
      onChange={() => {
        setSaved(false);
        setError("");
      }}
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        setSaved(false);
        const data = new FormData(e.currentTarget);
        const result = profilePatch.safeParse({
          full_name: data.get("full_name"),
          country_code: data.get("country_code"),
          preferred_language: data.get("preferred_language"),
          avatar_url: data.get("avatar_url") || null,
        });
        if (!result.success) {
          setError(result.error.issues[0].message);
          return;
        }
        mutation.mutate(result.data);
      }}
    >
      <h2 id="profile-settings">Profile details</h2>
      <label>
        Full name
        <input
          name="full_name"
          autoComplete="name"
          defaultValue={profile.full_name}
          required
          maxLength={100}
        />
      </label>
      <div className="settings-grid">
        <label>
          Country code
          <input
            name="country_code"
            aria-label="Country code"
            defaultValue={profile.country_code}
            pattern="[A-Z]{2}"
            maxLength={2}
            required
            aria-describedby="country-help"
          />
          <small id="country-help">Two uppercase letters, e.g. IN.</small>
        </label>
        <label>
          Preferred language
          <select
            name="preferred_language"
            defaultValue={profile.preferred_language}
          >
            {[
              ...new Set([
                profile.preferred_language,
                "en",
                "hi",
                "gu",
                "mr",
                "ta",
                "te",
                "kn",
                "bn",
              ]),
            ].map((l) => (
              <option key={l} value={l}>
                {{
                  en: "English",
                  hi: "Hindi",
                  gu: "Gujarati",
                  mr: "Marathi",
                  ta: "Tamil",
                  te: "Telugu",
                  kn: "Kannada",
                  bn: "Bengali",
                }[l] ?? l}
              </option>
            ))}
          </select>
        </label>
      </div>
      <details className="ws-settings-avatar">
        <summary>Profile image (optional)</summary>
        <label>
          Avatar image URL
          <input
            name="avatar_url"
            type="url"
            placeholder="https://…"
            defaultValue={profile.avatar_url ?? ""}
            maxLength={2048}
          />
        </label>
        <small className="form-hint">
          Only HTTPS URLs are accepted. Images are not fetched by the API.
        </small>
      </details>
      {(error || mutation.error) && (
        <p className="form-error" role="alert">
          {error || mutation.error?.message}
        </p>
      )}
      {saved && (
        <p className="form-success" role="status">
          Profile saved.
        </p>
      )}
      <button className="button button-yellow" disabled={mutation.isPending}>
        {mutation.isPending ? "Saving…" : "Save profile"}
        <ArrowUpRight size={17} />
      </button>
    </form>
  );
}
function PreferencesForm({ preferences: p }: { preferences: Preferences }) {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const mutation = useMutation({
    mutationFn: (patch: unknown) =>
      api<Preferences>("/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: async () => {
      setSaved(true);
      await client.invalidateQueries({ queryKey: ["preferences"] });
    },
  });
  return (
    <form
      className="settings-card account-form"
      onChange={() => {
        setSaved(false);
        setError("");
      }}
      onSubmit={(e) => {
        e.preventDefault();
        setError("");
        setSaved(false);
        const data = new FormData(e.currentTarget);
        const result = preferencesPatch.safeParse({
          preferred_currency: data.get("currency"),
          preferred_distance_unit: data.get("distance"),
          preferred_energy_unit: "kWh",
          notification_preferences: {
            product_updates: data.has("updates"),
            journey_reminders: data.has("reminders"),
          },
        });
        if (!result.success) {
          setError(result.error.issues[0].message);
          return;
        }
        mutation.mutate(result.data);
      }}
    >
      <h2 id="personal-preferences">Personal preferences</h2>
      <div className="settings-grid">
        <label>
          Currency
          <input
            name="currency"
            aria-label="Currency"
            defaultValue={p.preferred_currency}
            maxLength={3}
            pattern="[A-Z]{3}"
            required
          />
          <small>Three uppercase letters, e.g. INR.</small>
        </label>
        <label>
          Distance
          <select name="distance" defaultValue={p.preferred_distance_unit}>
            <option value="km">Kilometres (km)</option>
            <option value="mi">Miles (mi)</option>
          </select>
        </label>
      </div>
      <label>
        Energy unit
        <input value="Kilowatt-hour (kWh)" readOnly />
      </label>
      <label className="checkbox-label">
        <input
          type="checkbox"
          name="updates"
          defaultChecked={p.notification_preferences.product_updates}
        />{" "}
        Product updates
      </label>
      <label className="checkbox-label">
        <input
          type="checkbox"
          name="reminders"
          defaultChecked={p.notification_preferences.journey_reminders}
        />{" "}
        Journey reminders
      </label>
      <small className="form-hint">
        These preferences are saved now. Notification delivery is not yet
        available.
      </small>
      {(error || mutation.error) && (
        <p className="form-error" role="alert">
          {error || mutation.error?.message}
        </p>
      )}
      {saved && (
        <p className="form-success" role="status">
          Preferences saved.
        </p>
      )}
      <button className="button button-yellow" disabled={mutation.isPending}>
        {mutation.isPending ? "Saving…" : "Save preferences"}
        <ArrowUpRight size={17} />
      </button>
    </form>
  );
}

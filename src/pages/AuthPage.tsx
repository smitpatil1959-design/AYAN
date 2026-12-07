import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CarFront,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Route,
  ShieldCheck,
  UserRound,
  Zap,
} from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { safeNext } from "../auth/Protected";
import {
  authClient,
  authRedirect,
  configured,
  googleAvailability,
} from "../lib/supabase";
import { credentialsSchema } from "../../shared/contracts";
import { GoogleMark } from "../components/GoogleMark";
import {
  googleSignInOptions,
  googleSignInError,
  readGoogleCallback,
} from "../auth/google";
import "./auth-premium.css";
import "./auth-login-studio.css";

export type AuthMode =
  | "sign-in"
  | "sign-up"
  | "forgot-password"
  | "reset-password"
  | "verify-email"
  | "callback";
const content: Record<
  AuthMode,
  { label: string; title: string; copy: string; action: string }
> = {
  "sign-in": {
    label: "YOUR JOURNEY CONTINUES",
    title: "Your way.\nForward.",
    copy: "Your EV. Your plans. Your next possibility.",
    action: "Sign in to AYAN",
  },
  "sign-up": {
    label: "A NEW CHAPTER",
    title: "Your next\nchapter.",
    copy: "Create your AYAN account. Make the journey yours.",
    action: "Create my account",
  },
  "forgot-password": {
    label: "A LITTLE RESET",
    title: "A fresh start.\nSame direction.",
    copy: "Enter your email and we’ll send you a password reset link.",
    action: "Send recovery link",
  },
  "reset-password": {
    label: "BACK ON YOUR WAY",
    title: "Set a new\npassword.",
    copy: "Choose a unique password with at least 12 characters.",
    action: "Save new password",
  },
  "verify-email": {
    label: "ONE MORE STEP",
    title: "Check your\ninbox.",
    copy: "Open the confirmation link in your email to verify your account. Use this browser to complete verification.",
    action: "Resend verification email",
  },
  callback: {
    label: "YOUR AYAN ACCOUNT",
    title: "Confirming your\nnext chapter.",
    copy: "We’re checking your email verification link.",
    action: "Continue to my account",
  },
};
function messageFor(error: unknown) {
  const code =
    typeof error === "object" && error && "code" in error
      ? String(error.code)
      : "";
  if (code === "invalid_credentials")
    return "The email or password is incorrect.";
  if (code === "email_not_confirmed")
    return "Verify your email before signing in. You can request another verification email below.";
  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit"
  )
    return "Please wait a little before trying again.";
  if (code === "weak_password")
    return "Choose a stronger password that meets the account security requirements.";
  return "We couldn’t complete that request. Please try again or request a fresh email link.";
}
export function AuthPage({ mode }: { mode: AuthMode }) {
  const fieldId = useId();
  const {
    session,
    loading,
    recovery,
    error: sessionError,
    finishRecovery,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [passTear, setPassTear] = useState<"idle" | "cutting" | "torn">("idle");
  const [tearMethod, setTearMethod] = useState<"email" | "google">("email");
  const tearSessionRef = useRef(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const googleCallback = readGoogleCallback(location.search, location.hash);
  const isGoogleCallback = mode === "callback" && googleCallback.isGoogle;
  const item = isGoogleCallback
    ? {
        ...content.callback,
        title: "Getting you\non your way.",
        copy: "Finishing your secure Google sign-in.",
      }
    : content[mode];
  const isCredential = mode === "sign-in" || mode === "sign-up";
  const isGooglePassFlow = isGoogleCallback && !googleCallback.error;
  const showJourneyPass = isCredential || isGooglePassFlow;
  const hasPassword = isCredential || mode === "reset-password";
  const next = safeNext(
    location.state?.from ?? new URLSearchParams(location.search).get("next"),
  );
  const working = busy || googleBusy || passTear !== "idle";
  useEffect(() => {
    tearSessionRef.current += 1;
    setError("");
    setSuccess("");
    setPassword("");
    setConfirmation("");
    setShowPassword(false);
    setGoogleBusy(false);
    setPassTear("idle");
    setTearMethod("email");
  }, [mode]);
  useEffect(() => {
    const returned = () => {
      tearSessionRef.current += 1;
      setGoogleBusy(false);
      setPassTear("idle");
      setTearMethod("email");
    };
    window.addEventListener("pageshow", returned);
    return () => window.removeEventListener("pageshow", returned);
  }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    if (!isGooglePassFlow || loading || !session) return;
    let active = true;
    const target = recovery ? "/auth/reset-password" : googleCallback.next;
    void (async () => {
      await playPassTear("google");
      if (!active) return;
      navigate(target, { replace: true });
    })();
    return () => {
      active = false;
      tearSessionRef.current += 1;
    };
  }, [
    isGooglePassFlow,
    loading,
    session,
    recovery,
    googleCallback.next,
    navigate,
  ]);
  if (loading && !isGooglePassFlow)
    return (
      <div className="auth-loading" role="status">
        <span className="account-brand">
          AYAN <ArrowUpRight size={28} aria-hidden="true" />
        </span>
        <LoaderCircle
          className="auth-loading-spinner"
          size={24}
          aria-hidden="true"
        />
        <p>Checking your secure session.</p>
      </div>
    );
  if (session && isCredential)
    return <Navigate to={recovery ? "/auth/reset-password" : next} replace />;

  async function playPassTear(method: "email" | "google"): Promise<boolean> {
    if (!showJourneyPass) return true;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return true;
    const tearRun = ++tearSessionRef.current;
    setTearMethod(method);
    setPassTear("cutting");
    await new Promise((resolve) => window.setTimeout(resolve, 2300));
    if (tearSessionRef.current !== tearRun) return false;
    setPassTear("torn");
    return true;
  }

  async function continueWithGoogle() {
    if (working) return;
    setError("");
    setSuccess("");
    if (!configured) {
      setError(
        "Account services are not connected yet. Please try again later.",
      );
      return;
    }
    setGoogleBusy(true);
    try {
      if ((await googleAvailability()) === "disabled") {
        setError(googleSignInError("provider_disabled"));
        setGoogleBusy(false);
        return;
      }
      // The existing Supabase client generates and stores the PKCE verifier.
      const { data, error: providerError } =
        await authClient().auth.signInWithOAuth(
          googleSignInOptions(window.location.origin, next),
        );
      if (providerError) throw providerError;
      if (!data.url) throw new Error("Google redirect unavailable");
      window.location.assign(data.url);
    } catch (problem) {
      const code =
        problem && typeof problem === "object" && "code" in problem
          ? String(problem.code)
          : undefined;
      setError(googleSignInError(code));
      setGoogleBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (working) return;
    setError("");
    setSuccess("");
    if (!configured) {
      setError(
        "Account services are awaiting Supabase configuration. No request has been submitted.",
      );
      return;
    }
    if (hasPassword && mode !== "sign-in") {
      const result = credentialsSchema.safeParse({
        email: mode === "reset-password" ? "recovery@example.com" : email,
        password,
      });
      if (!result.success) {
        setError(result.error.issues[0].message);
        return;
      }
      if (password !== confirmation) {
        setError("The passwords do not match.");
        return;
      }
    }
    if (
      mode === "sign-up" &&
      (!fullName.trim() || fullName.trim().length > 100)
    ) {
      setError("Enter your name (up to 100 characters).");
      return;
    }
    if (!(await playPassTear("email"))) return;
    setBusy(true);
    try {
      const client = authClient();
      if (mode === "sign-in") {
        const result = await client.auth.signInWithPassword({
          email,
          password,
        });
        if (result.error) throw result.error;
        if (!result.data.session) setPassTear("idle");
        navigate(next, { replace: true });
      } else if (mode === "sign-up") {
        const result = await client.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: authRedirect("/auth/callback"),
          },
        });
        if (result.error) throw result.error;
        setPassword("");
        setConfirmation("");
        if (result.data.session) navigate("/app", { replace: true });
        else navigate("/auth/verify-email", { replace: true });
      } else if (mode === "forgot-password") {
        const result = await client.auth.resetPasswordForEmail(email, {
          redirectTo: authRedirect("/auth/reset-password"),
        });
        if (result.error) throw result.error;
        setSuccess(
          "If an account exists for this email, a recovery link is on its way. Check your inbox and spam folder.",
        );
        setCooldown(60);
      } else if (mode === "verify-email") {
        const result = await client.auth.resend({
          type: "signup",
          email,
          options: { emailRedirectTo: authRedirect("/auth/callback") },
        });
        if (result.error) throw result.error;
        setSuccess(
          "If verification is needed for this address, a new link is on its way.",
        );
        setCooldown(60);
      } else if (mode === "reset-password") {
        if (!session || !recovery) {
          setError(
            "Open a valid password recovery link in this browser first.",
          );
          return;
        }
        const result = await client.auth.updateUser({ password });
        if (result.error) throw result.error;
        const signedOut = await client.auth.signOut();
        if (signedOut.error) throw signedOut.error;
        finishRecovery();
        setPassword("");
        setConfirmation("");
        setSuccess(
          "Your password has been changed. Sign in with your new password.",
        );
      }
    } catch (e) {
      setPassTear("idle");
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  const formId = `${fieldId}-form`;
  const formFields = (
    <>
      {mode === "sign-up" && (
        <label>
          Full name
          <span className="auth-field">
            <UserRound size={18} aria-hidden="true" />
            <input
              name="full_name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
              maxLength={100}
              required
              disabled={working}
              placeholder="Your full name"
            />
          </span>
        </label>
      )}
      {mode !== "reset-password" && (
        <label>
          Email address
          <span className="auth-field">
            <Mail size={18} aria-hidden="true" />
            <input
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              maxLength={254}
              required
              disabled={working}
              placeholder="you@example.com"
            />
          </span>
        </label>
      )}
      {hasPassword && (
        <div className="auth-password-field">
          <div className="auth-field-heading">
            <label htmlFor={`${fieldId}-password`}>
              {mode === "reset-password" ? "New password" : "Password"}
            </label>
            {mode === "sign-in" && (
              <Link to="/auth/forgot-password">Forgot password?</Link>
            )}
          </div>
          <div className="password-input auth-field">
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              id={`${fieldId}-password`}
              name="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={
                mode === "sign-in" ? "current-password" : "new-password"
              }
              minLength={mode === "sign-in" ? 1 : 12}
              maxLength={128}
              required
              disabled={working}
              placeholder={
                mode === "sign-in"
                  ? "Enter your password"
                  : "Create a strong password"
              }
              aria-describedby={
                mode !== "sign-in" ? `${fieldId}-password-hint` : undefined
              }
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-controls={`${fieldId}-password`}
              aria-pressed={showPassword}
              onClick={() => setShowPassword(!showPassword)}
              disabled={working}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
      )}
      {hasPassword && mode !== "sign-in" && (
        <>
          <small className="form-hint" id={`${fieldId}-password-hint`}>
            At least 12 characters. Use a unique password.
          </small>
          <label>
            Confirm password
            <span className="auth-field">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                type="password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                autoComplete="new-password"
                required
                maxLength={128}
                disabled={working}
                placeholder="Re-enter your password"
              />
            </span>
          </label>
        </>
      )}
      {mode === "reset-password" && !recovery && !success && (
        <p className="account-notice">
          Use the recovery link from your email to unlock this form.
        </p>
      )}
      {error && !isCredential && (
        <p className="form-error" role="alert" id={`${fieldId}-form-error`}>
          {error}
        </p>
      )}
      {success && (
        <p className="form-success" role="status">
          {success}
        </p>
      )}
    </>
  );

  const submitButton = (attachedToFormId?: string) => (
    <button
      className="button button-yellow account-submit"
      form={attachedToFormId}
      disabled={
        working ||
        !configured ||
        cooldown > 0 ||
        (mode === "reset-password" && (!recovery || !session))
      }
      type="submit"
      aria-busy={busy || passTear !== "idle"}
    >
      {passTear !== "idle" || busy
        ? "Please wait…"
        : cooldown
          ? `Try again in ${cooldown}s`
          : item.action}
      <span className="auth-submit-icon" aria-hidden="true">
        {passTear !== "idle" || busy ? (
          <LoaderCircle size={17} className="auth-loading-spinner" />
        ) : (
          <ArrowUpRight size={18} />
        )}
      </span>
    </button>
  );

  const accountAccess = isCredential && (
    <nav className="auth-mode-nav" aria-label="Account access">
      <Link
        to="/auth/sign-in"
        state={{ from: next }}
        aria-current={mode === "sign-in" ? "page" : undefined}
      >
        Sign in
      </Link>
      <Link
        to="/auth/sign-up"
        state={{ from: next }}
        aria-current={mode === "sign-up" ? "page" : undefined}
      >
        Create account
      </Link>
    </nav>
  );

  return (
    <div className={`auth-page auth-premium auth-mode-${mode}`}>
      <aside className="auth-story" aria-label="The AYAN experience">
        <img
          className="auth-story-photo"
          src="/images/drive.jpg"
          alt=""
          aria-hidden="true"
          width={1600}
          height={2400}
        />
        <div className="auth-story-shade" aria-hidden="true" />
        <div className="auth-story-top">
          <Link to="/" className="account-brand" aria-label="AYAN home">
            AYAN
            <span>
              <ArrowUpRight size={23} aria-hidden="true" />
            </span>
          </Link>
          <span className="auth-edition">
            <span /> A NEW DIRECTION
          </span>
        </div>
        <div className="auth-story-copy">
          <span className="eyebrow">
            <span className="tiny-square" /> EVERY JOURNEY, SIMPLIFIED.
          </span>
          <h2>
            Go further.
            <br />
            <span>Feel electric.</span>
          </h2>
          <p>
            Your EV. Your charging stops.
            <br />
            One place to bring it all together.
          </p>
        </div>
        <div className="auth-story-bottom">
          <span className="auth-story-note">MADE FOR THE WAY YOU MOVE</span>
          <div className="auth-feature-strip">
            <span>
              <CarFront size={17} aria-hidden="true" /> Your EV
            </span>
            <span>
              <Zap size={17} aria-hidden="true" /> Your charge
            </span>
            <span>
              <Route size={17} aria-hidden="true" /> Your journey
            </span>
          </div>
        </div>
      </aside>
      <main
        className={
          showJourneyPass ? "auth-main auth-login-studio" : "auth-main"
        }
      >
        <div className="auth-main-top">
          <Link className="auth-back" to="/">
            <ArrowLeft size={15} aria-hidden="true" /> Back to AYAN
          </Link>
          <span className="auth-access-label">
            <ShieldCheck size={14} aria-hidden="true" /> YOUR AYAN ACCOUNT
          </span>
        </div>
        {showJourneyPass && (
          <div className="auth-pass-masthead" aria-hidden="true">
            <div className="auth-pass-wordmark">AYAN</div>
            <div className="auth-pass-masthead-note">
              YOUR ELECTRIC
              <br />
              EVERYDAY.
            </div>
            <span className="auth-pass-emblem">
              <ArrowUpRight size={58} strokeWidth={1.3} />
            </span>
          </div>
        )}
        <div
          className="auth-form-area"
          data-pass-tear={showJourneyPass ? passTear : undefined}
        >
          {showJourneyPass ? (
            <>
              <div className="auth-pass-body">
                <div className="auth-pass-spine" aria-hidden="true">
                  <span className="auth-pass-spine-mark">
                    <ArrowUpRight size={17} />
                  </span>
                  <span>THE AYAN JOURNEY PASS</span>
                </div>
                <div className="auth-intro-label">
                  <span className="auth-direction-mark">
                    <ArrowUpRight size={20} aria-hidden="true" />
                  </span>
                  <span className="eyebrow">{item.label}</span>
                </div>
                <h1>
                  {item.title.split("\n").map((line, i) => (
                    <span key={i}>
                      {line}
                      <br />
                    </span>
                  ))}
                </h1>
                <p className="auth-copy">{item.copy}</p>
                {accountAccess}
                {!configured && (
                  <div className="account-notice" role="status">
                    Account services are not connected yet. Supabase
                    configuration is required to continue.
                  </div>
                )}
                {sessionError && (
                  <p className="form-error" role="alert">
                    {sessionError}
                  </p>
                )}
                {isGooglePassFlow ? (
                  loading || session ? (
                    <div className="auth-pass-google-wait" role="status">
                      <GoogleMark />
                      <span>
                        {loading
                          ? "Confirming your Google account…"
                          : "Google account confirmed"}
                      </span>
                      <span className="auth-google-end" aria-hidden="true">
                        {loading ? (
                          <LoaderCircle
                            size={17}
                            className="auth-google-spinner"
                          />
                        ) : (
                          <Check size={17} />
                        )}
                      </span>
                    </div>
                  ) : (
                    <div className="callback-status">
                      <p className="account-notice">
                        Your Google sign-in session could not be restored. Please
                        sign in again.
                      </p>
                    </div>
                  )
                ) : (
                  <>
                    <div className="auth-social">
                      {error && (
                        <p
                          className="form-error auth-social-error"
                          role="alert"
                          id={`${fieldId}-form-error`}
                        >
                          {error}
                        </p>
                      )}
                      <button
                        type="button"
                        className="auth-google-button"
                        onClick={() => void continueWithGoogle()}
                        disabled={working || !configured}
                        aria-busy={googleBusy}
                      >
                        <GoogleMark />
                        <span>
                          {googleBusy
                            ? "Opening Google…"
                            : "Continue with Google"}
                        </span>
                        <span className="auth-google-end" aria-hidden="true">
                          {googleBusy && (
                            <LoaderCircle
                              size={17}
                              className="auth-google-spinner"
                            />
                          )}
                        </span>
                      </button>
                      <div className="auth-email-divider">
                        <span>or continue with email</span>
                      </div>
                    </div>
                    <form
                      id={formId}
                      onSubmit={submit}
                      className="account-form"
                      aria-busy={working}
                      aria-describedby={
                        error ? `${fieldId}-form-error` : undefined
                      }
                    >
                      {formFields}
                    </form>
                  </>
                )}
                {passTear !== "idle" && (
                  <div className="auth-pass-detached-note" role="status">
                    <span
                      className="auth-pass-detached-dot"
                      aria-hidden="true"
                    />
                    <span>
                      {tearMethod === "google"
                        ? "GOOGLE PASS VALIDATED · ENTERING WORKSPACE"
                        : mode === "sign-up"
                          ? "PASS ISSUED · ENTERING WORKSPACE"
                          : "PASS DETACHED · ENTERING WORKSPACE"}
                    </span>
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </div>
                )}
                <div
                  className="auth-pass-serration auth-pass-serration-top"
                  aria-hidden="true"
                />
              </div>
              <div className="auth-pass-stub">
                <div
                  className="auth-pass-serration auth-pass-serration-bottom"
                  aria-hidden="true"
                />
                <div className="auth-pass-stub-spine" aria-hidden="true">
                  <span className="auth-pass-spine-dots">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
                <div className="auth-pass-tear" aria-hidden="true">
                  <span className="auth-pass-tear-track" />
                  <span className="auth-pass-tear-blade" />
                  <span>READY WHEN YOU ARE.</span>
                  <ArrowUpRight size={13} />
                </div>
                {isGooglePassFlow ? (
                  loading || session ? (
                    <button
                      type="button"
                      className="button button-yellow account-submit"
                      disabled
                      aria-busy="true"
                    >
                      {loading ? "Signing in with Google…" : "Opening workspace…"}
                      <span className="auth-submit-icon" aria-hidden="true">
                        <LoaderCircle
                          size={17}
                          className="auth-loading-spinner"
                        />
                      </span>
                    </button>
                  ) : (
                    <Link
                      className="button button-yellow account-submit"
                      to="/auth/sign-in"
                      state={{ from: googleCallback.next }}
                    >
                      Back to sign in
                      <span className="auth-submit-icon" aria-hidden="true">
                        <ArrowUpRight size={18} />
                      </span>
                    </Link>
                  )
                ) : (
                  submitButton(formId)
                )}
                <div className="auth-links">
                  {isGooglePassFlow ? (
                    <Link
                      className="auth-confirmation-help"
                      to="/auth/sign-in"
                      state={{ from: googleCallback.next }}
                    >
                      <span>
                        Want to use email instead? <strong>Back to sign in</strong>
                      </span>
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>
                  ) : (
                    <Link
                      className="auth-confirmation-help"
                      to="/auth/verify-email"
                    >
                      <Mail size={15} aria-hidden="true" />
                      <span>
                        Need a confirmation email? <strong>Resend link</strong>
                      </span>
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="auth-intro-label">
                <span className="auth-direction-mark">
                  <ArrowUpRight size={20} aria-hidden="true" />
                </span>
                <span className="eyebrow">{item.label}</span>
              </div>
              <h1>
                {item.title.split("\n").map((line, i) => (
                  <span key={i}>
                    {line}
                    <br />
                  </span>
                ))}
              </h1>
              <p className="auth-copy">{item.copy}</p>
              {!configured && (
                <div className="account-notice" role="status">
                  Account services are not connected yet. Supabase configuration
                  is required to continue.
                </div>
              )}
              {sessionError && (
                <p className="form-error" role="alert">
                  {sessionError}
                </p>
              )}
              {mode === "callback" ? (
                <div className="callback-status">
                  {isGoogleCallback ? (
                    <>
                      <p className="form-error" role="alert">
                        {googleCallback.error ?? googleSignInError()}
                      </p>
                      <Link
                        className="button button-yellow"
                        to="/auth/sign-in"
                        state={{ from: googleCallback.next }}
                      >
                        Back to sign in <ArrowUpRight size={18} />
                      </Link>
                    </>
                  ) : session ? (
                    <>
                      <p className="form-success">
                        <Check size={18} /> Email verified. Your journey is
                        ready.
                      </p>
                      <Link className="button button-yellow" to="/app">
                        Continue to my account
                        <ArrowUpRight size={18} />
                      </Link>
                    </>
                  ) : (
                    <>
                      <p className="account-notice">
                        This link may have expired, already been used, or been
                        opened in a different browser. Sign in or request
                        another verification email.
                      </p>
                      <Link className="text-link" to="/auth/sign-in">
                        Sign in
                        <ArrowUpRight size={16} />
                      </Link>
                      <Link to="/auth/verify-email">Request another email</Link>
                    </>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={submit}
                  className="account-form"
                  aria-busy={working}
                  aria-describedby={error ? `${fieldId}-form-error` : undefined}
                >
                  {formFields}
                  {submitButton()}
                </form>
              )}
              <div className="auth-links">
                {!isGoogleCallback ? (
                  <Link to="/auth/sign-in" state={{ from: next }}>
                    Back to sign in{" "}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            </>
          )}
        </div>
        <div className="auth-footnote">
          <span>
            <ShieldCheck size={14} aria-hidden="true" /> Secure account access
          </span>
          <span>EVERY JOURNEY, SIMPLIFIED.</span>
        </div>
      </main>
    </div>
  );
}

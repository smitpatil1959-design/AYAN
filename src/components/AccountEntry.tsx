import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import "./AccountEntry.css";

export function AccountEntry() {
  const { session } = useAuth();
  const label = session ? "My AYAN" : "Sign in to AYAN";

  return (
    <Link
      className="account-entry"
      to={session ? "/app" : "/auth/sign-in"}
      aria-label={label}
    >
      <span className="account-entry__label">{label}</span>
      <span className="account-entry__arrow" aria-hidden="true">
        <ArrowUpRight size={18} strokeWidth={1.8} />
      </span>
    </Link>
  );
}

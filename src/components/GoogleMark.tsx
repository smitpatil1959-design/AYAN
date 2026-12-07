/** Official Google asset, served locally without third-party image requests. */
export function GoogleMark() {
  return (
    <img
      className="auth-google-mark"
      src="/images/auth/google-g.png"
      width={20}
      height={20}
      alt=""
      aria-hidden="true"
      decoding="async"
    />
  );
}

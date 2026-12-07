import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import "./LandingFooter.css";

const productLinks = [
  { label: "Find chargers", to: "/discover" },
  { label: "EV Garage", to: "/app/garage" },
  { label: "Plan a trip", to: "/app/journeys" },
  { label: "Compare costs", to: "/app/compare" },
  { label: "Trip readiness", to: "/app/journeyproof" },
];

export function LandingFooter() {
  return (
    <div className="ayan-footer-shell">
      <footer
        id="footer"
        className="ayan-footer"
        aria-labelledby="ayan-footer-title"
      >
        <div className="ayan-footer__inner">
          <div className="ayan-footer__grid">
            <div className="ayan-footer__intro">
              <span className="ayan-footer__eyebrow">
                <span aria-hidden="true" />A little charge. A lot of
                possibility.
              </span>
              <h2 id="ayan-footer-title">
                Every journey,
                <br />
                <span>simplified.</span>
              </h2>
              <p>
                Independent EV charging and trip planning for India. A clearer
                way to charge. A better way to get there.
              </p>
            </div>

            <nav className="ayan-footer__product" aria-label="AYAN product">
              <h3>Product</h3>
              <ul>
                {productLinks.map(({ label, to }) => (
                  <li key={to}>
                    <Link to={to}>
                      {label}
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <section
              className="ayan-footer__data"
              aria-labelledby="ayan-footer-data-title"
            >
              <h3 id="ayan-footer-data-title">Data</h3>
              <p>
                Station information from{" "}
                <a
                  href="https://openchargemap.org/site"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open Charge Map
                </a>{" "}
                and connected operators.
              </p>
              <p>
                Map data ©{" "}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noreferrer"
                >
                  OpenStreetMap contributors
                </a>
                . Map tiles by{" "}
                <a
                  href="https://openfreemap.org/"
                  target="_blank"
                  rel="noreferrer"
                >
                  OpenFreeMap
                </a>
                .
              </p>
              <a className="ayan-footer__about" href="#questions">
                A little more about AYAN{" "}
                <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </section>
          </div>

          <div className="ayan-footer__signature">
            <div className="ayan-footer__wordmark" aria-hidden="true">
              AYAN<span>↗</span>
            </div>
            <div className="ayan-footer__journey-line" aria-hidden="true">
              <span />
              <i />
              <span />
            </div>
            <Link
              className="ayan-footer__charge-link"
              to="/discover"
              aria-label="Find a charger"
            >
              <span>Find a charger</span>
              <span className="ayan-footer__charge-arrow" aria-hidden="true">
                <ArrowUpRight size={18} />
              </span>
            </Link>
          </div>

          <div className="ayan-footer__bottom">
            <div className="ayan-footer__legal">
              <span>
                © {new Date().getFullYear()} AYAN. Built for the journey.
              </span>
              <span className="ayan-footer__status">
                <i aria-hidden="true" />
                Independent EV platform for India
              </span>
            </div>
            <a href="#home">
              Back to the top <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

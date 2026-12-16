import {
  ArrowUpRight,
  BusFront,
  Compass,
  MapPin,
  ShieldCheck,
} from "lucide-react";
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
          <div className="ayan-footer__editorial">
            <aside className="ayan-footer__aside" aria-label="The AYAN way">
              <span className="ayan-footer__eyebrow">
                <span aria-hidden="true" /> THE AYAN WAY
              </span>
              <Compass
                className="ayan-footer__compass"
                size={58}
                strokeWidth={1.2}
                aria-hidden="true"
              />
              <span className="ayan-footer__aside-note">
                LESS FRICTION.
                <br />
                MORE FREEDOM.
              </span>
            </aside>

            <div className="ayan-footer__story">
              <h2 id="ayan-footer-title">
                Every journey,
                <br />
                <span>simplified.</span>
              </h2>
              <div className="ayan-footer__message">
                <p>
                  Independent EV charging and trip planning for India. A clearer
                  way to charge. A better way to get there.
                </p>
                <Link
                  className="ayan-footer__primary-action"
                  to="/discover"
                  aria-label="Find a charger"
                >
                  <ArrowUpRight size={24} aria-hidden="true" />
                </Link>
              </div>
              <div className="ayan-footer__principles" aria-label="AYAN principles">
                <span>
                  <MapPin size={15} aria-hidden="true" /> India first.
                </span>
                <span>
                  <BusFront size={16} aria-hidden="true" /> Every EV in the
                  vision.
                </span>
                <span>
                  <ShieldCheck size={15} aria-hidden="true" /> Clarity at the
                  core.
                </span>
              </div>
            </div>
          </div>

          <div className="ayan-footer__resources">
            <nav className="ayan-footer__product" aria-label="AYAN product">
              <h3>Product</h3>
              <ul>
                {productLinks.map(({ label, to }) => (
                  <li key={to}>
                    <Link to={to}>
                      {label}
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            <section
              className="ayan-footer__data"
              aria-labelledby="ayan-footer-data-title"
            >
              <h3 id="ayan-footer-data-title">Data &amp; maps</h3>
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

          <div className="ayan-footer__bottom">
            <a className="ayan-footer__wordmark" href="#home" aria-label="AYAN home">
              AYAN<span aria-hidden="true">↗</span>
            </a>
            <span>© {new Date().getFullYear()} AYAN. Built for the journey.</span>
            <a className="ayan-footer__back-top" href="#home">
              Back to the top <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

import { useLayoutEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import SplashLoader from "./SplashLoader.jsx";
import LandingHeader, { SECTION_LINKS } from "./LandingHeader.jsx";
import ContactSection from "./ContactSection.jsx";
import LogoArt from "../../components/LogoArt.jsx";
import CheckMark from "../../components/CheckMark.jsx";
import usePageStyles from "../../hooks/usePageStyles.js";
import usePageMeta from "../../hooks/usePageMeta.js";
import landingCss from "../../styles/landing.css?inline";
import heroWorkspace from "../../assets/img/hero-workspace.webp";
import plannerFlatlay from "../../assets/img/planner-flatlay.webp";
import notebooks from "../../assets/img/notebooks.webp";
import dashboardPreview from "../../assets/preview/dashboard.webp";

const STATS = [
  { value: "0", label: "forms to fill: Chalkpad fills it in" },
  { value: "2 h", label: "between syncs, all day" },
  { value: "1", label: "tap to see a day's classes" },
  { value: "0", label: "ads, ever" },
];

function FeatureIcon({ children }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const FEATURES = [
  { title: "Attendance from Chalkpad", tone: "",
    text: "Every subject's percentage, synced from Chalkpad every couple of hours and sorted riskiest first, with a straight answer: how many you can bunk, or how many in a row you must attend.",
    icon: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><polyline points="16 11 18 13 22 9" /></> },
  { title: "A timetable that fills itself", tone: "taupe",
    text: "Learned from the classes that actually happened in your register, not Chalkpad's out-of-date timetable page. Or import the college PDF and pick your class once a semester.",
    icon: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /><path d="m9 16 2 2 4-4" /></> },
  { title: "Plan ahead & holidays", tone: "ink",
    text: "Tap coming days to attend or bunk and watch the percentage move. Pick the days of a holiday and every subject shows where it lands after.",
    icon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></> },
  { title: "The register, readable", tone: "taupe",
    text: "Every class day by day, with the date, the weekday and a clear present or absent, instead of numbered columns that scroll sideways. Absent days are one tap away.",
    icon: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="m3 6 1 1 2-2M3 12l1 1 2-2" /><path d="M3 18h3" /></> },
  { title: "CGPA from your grade card", tone: "ink",
    text: "Your past semesters come in from Chalkpad's grade card. Credit-weighted on a 10-point scale, with a what-if for this semester's grades.",
    icon: <><path d="M22 9 12 4 2 9l10 5 10-5Z" /><path d="M6 11.5V16c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-4.5" /><path d="M22 9v5" /></> },
  { title: "Tasks, calendar & notes", tone: "",
    text: "Deadlines and classes on one calendar. Tap a day for what you attended and what's due, and keep quick notes filed by subject.",
    icon: <><path d="m9 11 3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></> },
];

const HOW_STEPS = [
  { title: "Sign in with your roll number",
    text: "Your Chalkpad roll number and password. The first time, Chalkpad emails a code to your college address to confirm it's you. No separate account to make." },
  { title: "Add a photo and a target",
    text: "Your name, course, semester and subjects come from Chalkpad, for any stream. You only pick a photo (or use your Chalkpad one), the attendance you're aiming for, and a look." },
  { title: "Open a workspace that's already full",
    text: "Attendance, timetable and grades are there from the first minute, and they keep themselves current every couple of hours. Nothing to type in, nothing to keep up." },
];

const SHOWCASES = [
  { image: plannerFlatlay, width: 1000, height: 668, flip: false, eyebrow: "Plan ahead", headingId: "showcase-title",
    alt: "A desk from above with an open weekly planner, a laptop and a small vase of flowers.",
    title: "Before you bunk, see what it costs.",
    text: "A long weekend, a fest, a trip home: pick the days and Synora counts the classes you'd miss in every subject, then shows where each one lands. No guessing, no spreadsheet.",
    points: ["Tap a day to attend, again to bunk", "A holiday planner for whole breaks", "Each subject says what it can still spare"] },
  { image: notebooks, width: 1000, height: 667, flip: true, eyebrow: "Keep it together",
    alt: "A neat stack of spiral notebooks beside a laptop and a jar of pens.",
    title: "Every class, on the day it happened.",
    text: "Chalkpad's register is a wall of numbered columns. Synora lays it out by date and weekday, puts your classes on the calendar, and keeps notes and deadlines in the same place.",
    points: ["The register by day, absent days at a tap", "Tap a calendar day to see its classes", "Tasks and notes filed by subject"] },
];

function WhyIcon({ children }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const WHY = [
  { title: "Calm by design",
    text: "No clutter, no noise, no badges begging for attention — just what you need, when you need it.",
    icon: <><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" /><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" /></> },
  { title: "Private by default",
    text: "Your workspace belongs to your account alone. No ads, no tracking. Your Chalkpad password is used only to sign in and is never stored.",
    icon: <><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></> },
  { title: "Free, with no catch",
    text: "No paid tier, no ads, and no trial that quietly turns into a subscription. No sign-up either: your Chalkpad login is enough.",
    icon: <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" /> },
];

const FAQ = [
  { q: "Is Synora free?",
    a: "Yes — completely. There's no paid tier, no trial period, and nothing locked behind an upgrade." },
  { q: "Who can use it?",
    a: "Any student whose college uses Chalkpad, in any stream, branch or semester. Synora reads your course, semester and subjects from Chalkpad, so nothing is set up for one branch only." },
  { q: "Do I need an account?",
    a: "No separate one: you sign in with your Chalkpad roll number and password. The first time, Chalkpad emails a code to your college address to confirm it's you, and your workspace is made from it, with your name, course, subjects and attendance already in." },
  { q: "How does it know my real timetable?",
    a: "From your attendance register. Every class that's marked has a date and a period, so Synora counts which subjects usually meet on which day and at what time, and builds your week from that. It follows the classes that actually happen, so it stays right when Chalkpad's own timetable page doesn't." },
  { q: "What happens to my Chalkpad password?",
    a: "Synora sends it to Chalkpad, over an encrypted connection, only to check it, the same way the Chalkpad app does. It is never stored or logged. Synora keeps only a secure hash (to let you sign in again without a new code) and the session Chalkpad hands back, encrypted, to read your attendance and grade card every couple of hours. Disconnect in Settings and that session is deleted." },
  { q: "Is Synora made by the college?",
    a: "No. It's a student project that reads Chalkpad the way its own app does. If something looks off, there's a Feedback page inside the app, and every message is read." },
  { q: "Does it work on mobile?",
    a: "Yes. Synora is built for phones first, and you can add it to your home screen so it opens like an app, full screen, with notifications before your classes. Sign in on another device and your workspace is already there." },
];

export default function Landing() {
  usePageStyles(landingCss);
  usePageMeta("Synora — Your attendance, worked out",
    "Sign in with your Chalkpad roll number: attendance for every subject, a timetable that fills itself, how many classes you can bunk, a holiday planner and your grades, in one calm workspace.");

  /* Arriving with a #section in the URL lands on that section, as the
     browser did for the static page. */
  const { hash } = useLocation();
  const [arrivalHash] = useState(hash);
  useLayoutEffect(() => {
    if (arrivalHash) document.getElementById(arrivalHash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, [arrivalHash]);

  return (
    <>
      <SplashLoader />

      {/* The soft, slowly drifting colour wash the glass panels sit on. */}
      <div className="ambient" aria-hidden="true"><i></i><i></i><i></i><i></i></div>

      <a className="skip-link" href="#main">Skip to content</a>

      <LandingHeader />

      <main id="main">
        {/* ================================================= HERO */}
        <section className="hero" id="top">
          <div className="container">
            <div className="hero-copy">
              <p className="eyebrow">Built on your Chalkpad login</p>
              <h1>Know exactly how many classes you can <em>bunk</em>.</h1>
              <p className="hero-sub">
                Sign in with your roll number and Synora fills itself in: attendance for every subject,
                your real timetable, your grades, and a plan for the days you'd rather not be there.
              </p>
              <div className="hero-actions">
                <Link className="btn btn--primary btn--lg" to="/login">Sign in with your roll number</Link>
                <a className="btn btn--ghost btn--lg" href="#features">See what it does</a>
              </div>
              <p className="hero-micro">
                <span><CheckMark size={15} />Free, no ads</span>
                <span><CheckMark size={15} />Every stream and semester</span>
                <span><CheckMark size={15} />Installs on your phone</span>
              </p>
            </div>

            <div className="hero-visual">
              <figure className="hero-photo">
                <img src={heroWorkspace}
                  alt="A tidy study desk: a laptop raised on a sage-green stand, beside a plant and headphones."
                  width="1400" height="1050" fetchPriority="high" />
              </figure>

              <div className="hero-badge" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 0 0 4.5 12.5 3.5 3.5 0 0 0 6 19Z" /><path d="m9 15 2 2 4-4" />
                </svg>
                From Chalkpad · 2 h ago
              </div>

              <div className="hero-chip hero-chip--cgpa" aria-hidden="true">
                <span className="hero-chip__label">Attendance</span>
                <strong>84.1%</strong>
                <span className="hero-chip__bar"><span style={{ width: "84%" }}></span></span>
              </div>

              <div className="hero-chip hero-chip--focus" aria-hidden="true">
                <span className="hero-chip__ring"></span>
                <span><strong>Fri off</strong><span className="hero-chip__label">Java 82.0% → 79.6%</span></span>
              </div>

              <div className="hero-card" aria-hidden="true">
                <div className="hero-card__head">
                  <strong>Attendance</strong>
                  <span>riskiest first</span>
                </div>
                <div className="task-list">
                  <div className="task task--att" style={{ "--color-status": "var(--status-high)" }}>
                    <span className="task__label">Statistics · 74.1%</span>
                    <span className="task__tag">Attend 2</span>
                  </div>
                  <div className="task task--att" style={{ "--color-status": "var(--status-medium)" }}>
                    <span className="task__label">DBMS · 79.2%</span>
                    <span className="task__tag">Bunk 6</span>
                  </div>
                  <div className="task task--att" style={{ "--color-status": "var(--status-low)" }}>
                    <span className="task__label">Java · 82.0%</span>
                    <span className="task__tag">Bunk 8</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================= STATS */}
        <section className="stats" aria-label="Synora at a glance">
          <div className="container">
            {STATS.map((s) => (
              <div className="stat" key={s.label}><strong>{s.value}</strong><span>{s.label}</span></div>
            ))}
          </div>
        </section>

        {/* ================================================= FEATURES */}
        <section className="section" id="features" aria-labelledby="features-title">
          <div className="container">
            <div className="section-head section-head--center">
              <h2 id="features-title">Attendance first. Everything else close by.</h2>
              <p>What Chalkpad knows, worked out into answers, plus the tools for the rest of your week.</p>
              <div className="rule" aria-hidden="true"></div>
            </div>

            <ul className="card-grid">
              {FEATURES.map((f) => (
                <li className="card" key={f.title}>
                  <span className={"card__icon" + (f.tone ? " card__icon--" + f.tone : "")} aria-hidden="true">
                    <FeatureIcon>{f.icon}</FeatureIcon>
                  </span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </li>
              ))}
            </ul>

            <p className="features-note">
              Plus My info straight from Chalkpad, a reminder before each class, a focus timer, ⌘K search,
              feedback built in, light &amp; dark themes, and an app you can put on your home screen.
            </p>
          </div>
        </section>

        {/* ================================================= HOW IT WORKS */}
        <section className="section section--tight how" id="how" aria-labelledby="how-title">
          <div className="container">
            <div className="section-head section-head--center">
              <h2 id="how-title">How it works</h2>
              <p>About a minute between opening Synora and seeing what you can bunk.</p>
              <div className="rule" aria-hidden="true"></div>
            </div>

            <ol className="how-steps">
              {HOW_STEPS.map((step, i) => (
                <li className="how-step" key={step.title}>
                  <span className="how-step__num" aria-hidden="true">{i + 1}</span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ================================================= SHOWCASE */}
        <section className="section" aria-labelledby="showcase-title">
          <div className="container">
            {SHOWCASES.map((s) => (
              <div className={"showcase" + (s.flip ? " showcase--flip" : "")} key={s.title}>
                <figure className="showcase__media">
                  <img src={s.image} alt={s.alt} width={s.width} height={s.height} loading="lazy" decoding="async" />
                </figure>
                <div>
                  <p className="eyebrow">{s.eyebrow}</p>
                  <h2 id={s.headingId}>{s.title}</h2>
                  <p>{s.text}</p>
                  <ul className="check-list">
                    {s.points.map((point) => <li key={point}><CheckMark /><span>{point}</span></li>)}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================= APP PREVIEW */}
        {/* One real screenshot of the running app, signed in as the demo account. */}
        <section className="section section--tight" aria-labelledby="preview-title">
          <div className="container">
            <div className="section-head section-head--center">
              <p className="eyebrow">A look inside</p>
              <h2 id="preview-title">Home is your attendance</h2>
              <p>A real screen from the sample workspace: overall attendance, every subject riskiest first
                with what it can spare, and today's classes beside it.</p>
              <div className="rule" aria-hidden="true"></div>
            </div>

            <div className="shots">
              <div className="shots__stage">
                <img src={dashboardPreview} width="1700" height="920" loading="lazy" decoding="async"
                  alt="The Synora home screen: a greeting with the student's program and semester, an overall attendance ring, each subject's attendance with how many classes it can bunk, and today's classes." />
              </div>
            </div>
          </div>
        </section>

        {/* ================================================= WHY SYNORA */}
        <section className="section why" id="why" aria-labelledby="why-title">
          <div className="container">
            <div className="section-head section-head--flush">
              <h2 id="why-title">Why Synora</h2>
              <p>Built the way a study tool should be: quiet, private, and out of your way.</p>
              <div className="rule" aria-hidden="true"></div>
            </div>

            <div className="why-grid">
              {WHY.map((w) => (
                <div className="why-item" key={w.title}>
                  <span className="why-item__icon" aria-hidden="true"><WhyIcon>{w.icon}</WhyIcon></span>
                  <h3>{w.title}</h3>
                  <p>{w.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================================================= FAQ */}
        <section className="section" id="faq" aria-labelledby="faq-title">
          <div className="container">
            <div className="section-head section-head--center">
              <h2 id="faq-title">Questions, answered</h2>
              <div className="rule" aria-hidden="true"></div>
            </div>

            {/* Native <details>: the browser opens and closes it, no state needed. */}
            <div className="faq-list">
              {FAQ.map((item) => (
                <details className="faq-item" key={item.q}>
                  <summary>
                    {item.q}
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
                      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </summary>
                  <div className="faq-answer"><p>{item.a}</p></div>
                </details>
              ))}
            </div>
          </div>
        </section>

        <ContactSection />

        {/* ================================================= CLOSING CTA */}
        <section className="section section--tight" aria-labelledby="cta-title">
          <div className="container">
            <div className="cta">
              <h2 id="cta-title">Know where you stand before the next class.</h2>
              <p>Sign in with your Chalkpad roll number: your subjects, attendance, timetable and grades come with you.</p>
              <div className="cta-actions">
                <Link className="btn btn--onDark btn--lg" to="/login">Sign in with Chalkpad</Link>
              </div>
              <p className="cta-micro">Free · Your Chalkpad roll number is all it takes</p>
            </div>
          </div>
        </section>
      </main>

      {/* ================================================= FOOTER */}
      <footer className="site-footer">
        <div className="container">
          <div className="footer-top">
            <div className="footer-brand">
              <span className="logo logo--lockup"><LogoArt variant="lockup" /></span>
              <p>A calm, private workspace for everything you're studying.</p>
            </div>

            <nav className="footer-nav" aria-label="Footer">
              {SECTION_LINKS.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
            </nav>
          </div>

          <div className="footer-bottom">
            <p>© 2026 Synora</p>
          </div>
        </div>
      </footer>
    </>
  );
}

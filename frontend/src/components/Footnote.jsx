import { DATA_SOURCE_FOOTNOTE } from '../data/baseline.js';

export default function Footnote() {
  return (
    <footer className="footnote">
      <p>
        <sup>*</sup> {DATA_SOURCE_FOOTNOTE}
      </p>
      <p className="muted">
        Prototype for CIS 3300 — Intro to AI. Scenarios are fictional; no real student data is displayed.
      </p>
    </footer>
  );
}

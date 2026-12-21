import '../styles/External.css';

// Small "External" mark. Callers decide with isExternal(agent) from lib/external.js.
export default function ExternalPill() {
  return <span className="ext-pill" title="External skill (not counted unless included)">External</span>;
}

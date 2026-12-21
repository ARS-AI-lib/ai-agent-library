import { useIncludeExternal } from '../hooks/useIncludeExternal.jsx';
import '../styles/External.css';

export default function IncludeExternalToggle({ externalCount }) {
  const [include, setInclude] = useIncludeExternal();
  return (
    <button type="button" role="switch" aria-checked={include} className="ext-toggle" onClick={() => setInclude(!include)}>
      <span className="ext-track" aria-hidden="true"><span className="ext-thumb" /></span>
      <span className="ext-label">Include External skills</span>
      {typeof externalCount === 'number' && <span className="ext-count">({externalCount})</span>}
    </button>
  );
}

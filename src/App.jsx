import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import Forecast from './components/Forecast';
import { History, Scenario } from './components/Scenario';
import Admin from './components/Admin';

const TABS = [
  ['forecast', 'Forecast'],
  ['scenario', 'Scenario'],
  ['history', 'History'],
  ['admin', 'Admin'],
];

export default function App() {
  const [tab, setTab] = useState('forecast');
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);

  const loadMeta = useCallback(() => {
    api.meta().then(setMeta).catch((e) => setError(e.message));
  }, []);

  useEffect(loadMeta, [loadMeta]);

  return (
    <>
      <header className="top">
        <h1>IWOFA</h1>
        <p>
          Intelligent Web-based Outcome-driven Farm Advisory System
          {meta && !meta.ready && ' — no model loaded'}
        </p>
        <nav>
          {TABS.map(([k, label]) => (
            <button key={k} className={tab === k ? 'active' : ''}
                    onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </nav>
      </header>

      <div className="wrap">
        {error && <div className="card"><p className="note bad">{error}</p></div>}

        {meta && !meta.ready && tab !== 'admin' && (
          <div className="card">
            <p className="note warn">
              No model is currently loaded. An administrator must run the
              pipeline on a dataset and promote the result before predictions
              are available.
            </p>
          </div>
        )}

        {tab === 'forecast' && <Forecast meta={meta} />}
        {tab === 'scenario' && <Scenario meta={meta} />}
        {tab === 'history' && <History />}
        {tab === 'admin' && <Admin onModelChanged={loadMeta} />}

        <p className="muted" style={{ textAlign: 'center', marginTop: 24 }}>
          Research prototype. Predictions are calibrated on experimental
          station records and carry the uncertainty shown; they are advisory
          and not a guarantee of yield.
        </p>
      </div>
    </>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi } from '../api';

const STATUS_CLASS = {
  succeeded: 'ok', running: 'run', queued: 'queue', failed: 'fail',
};

export default function Admin({ onModelChanged }) {
  const [token, setToken] = useState(
    () => sessionStorage.getItem('iwofa_admin') || ''
  );
  const [authed, setAuthed] = useState(false);
  const [datasets, setDatasets] = useState([]);
  const [runs, setRuns] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [fast, setFast] = useState(true);
  const [lastUpload, setLastUpload] = useState(null);
  const fileRef = useRef();
  const pollRef = useRef();

  const client = adminApi(token);

  const refresh = useCallback(async () => {
    try {
      const [d, r] = await Promise.all([client.listDatasets(), client.listRuns()]);
      setDatasets(d);
      setRuns(r);
      setAuthed(true);
      setError(null);
    } catch (e) {
      setError(e.message);
      setAuthed(false);
    }
  }, [token]);

  // Poll only while something is in flight, so an idle panel is quiet.
  useEffect(() => {
    if (!authed) return undefined;
    const active = runs.some((r) => ['queued', 'running'].includes(r.status));
    clearInterval(pollRef.current);
    if (active) pollRef.current = setInterval(refresh, 5000);
    return () => clearInterval(pollRef.current);
  }, [authed, runs, refresh]);

  async function signIn() {
    sessionStorage.setItem('iwofa_admin', token);
    await refresh();
  }

  async function upload(file) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await client.upload(file, '');
      setLastUpload(res);
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function start(datasetId) {
    setBusy(true);
    setError(null);
    try {
      await client.startRun(datasetId, fast);
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function promote(id) {
    if (!window.confirm(
      'Promote this run to the serving model? Every prediction from now on '
      + 'will use it.'
    )) return;
    setBusy(true);
    try {
      await client.promote(id);
      await refresh();
      onModelChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!authed) {
    return (
      <div className="card" style={{ maxWidth: 460, margin: '0 auto' }}>
        <h2>Administrator sign in</h2>
        <label>Admin token</label>
        <input type="password" value={token}
               onChange={(e) => setToken(e.target.value)}
               onKeyDown={(e) => e.key === 'Enter' && signIn()} />
        <button className="primary" onClick={signIn} disabled={!token}>
          Sign in
        </button>
        {error && <p className="note bad">{error}</p>}
        <p className="note">
          Prototype authentication only. Replace with Supabase Auth before any
          deployment beyond a controlled trial.
        </p>
      </div>
    );
  }

  return (
    <>
      {error && <div className="card"><p className="note bad">{error}</p></div>}

      <div className="card">
        <h2>Upload a dataset</h2>
        <div
          className={`drop${over ? ' over' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            upload(e.dataTransfer.files?.[0]);
          }}
        >
          {busy ? 'Working…' : 'Drop a CSV here, or click to choose one'}
        </div>
        <input ref={fileRef} type="file" accept=".csv" style={{ display: 'none' }}
               onChange={(e) => upload(e.target.files?.[0])} />

        {lastUpload && (
          <div style={{ marginTop: 12 }}>
            <p className="muted">
              {lastUpload.filename}: {lastUpload.n_rows?.toLocaleString()} rows,{' '}
              {lastUpload.n_columns} columns
              {lastUpload.crop ? `, ${lastUpload.crop}` : ''}
            </p>
            {lastUpload.validation?.issues?.length > 0 && (
              <div className="note bad">
                <strong>Blocking issues</strong>
                <ul>{lastUpload.validation.issues.map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            )}
            {lastUpload.validation?.warnings?.length > 0 && (
              <div className="note warn">
                <strong>Warnings</strong>
                <ul>{lastUpload.validation.warnings.map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <h2>Datasets</h2>
        <div className="row" style={{ marginBottom: 10 }}>
          <label style={{ margin: 0 }}>
            <input type="checkbox" checked={fast} style={{ width: 'auto' }}
                   onChange={(e) => setFast(e.target.checked)} />{' '}
            Fast mode (reduced hyperparameter grids)
          </label>
        </div>
        <table>
          <thead>
            <tr><th>#</th><th>File</th><th className="num">Rows</th>
                <th>Status</th><th /></tr>
          </thead>
          <tbody>
            {datasets.map((d) => {
              const blocked = d.validation?.issues?.length > 0;
              return (
                <tr key={d.id}>
                  <td>{d.id}</td>
                  <td>{d.filename}</td>
                  <td className="num">{d.n_rows?.toLocaleString() ?? '—'}</td>
                  <td>
                    {blocked
                      ? <span className="pill fail">blocked</span>
                      : <span className="pill ok">ready</span>}
                  </td>
                  <td>
                    <button className="inline" disabled={blocked || busy}
                            onClick={() => start(d.id)}>
                      Run pipeline
                    </button>
                  </td>
                </tr>
              );
            })}
            {datasets.length === 0 && (
              <tr><td colSpan={5} className="muted">No datasets yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Runs</h2>
        <table>
          <thead>
            <tr><th>#</th><th>Status</th><th className="num">Seconds</th>
                <th>Best model (RMSE)</th><th /></tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const hold = r.metrics?.holdout || [];
              const best = hold.length
                ? hold.reduce((a, b) => (b.RMSE < a.RMSE ? b : a))
                : null;
              return (
                <tr key={r.id}>
                  <td>{r.id}{r.promoted ? ' ★' : ''}</td>
                  <td>
                    <span className={`pill ${STATUS_CLASS[r.status] || 'queue'}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="num">{r.duration_s ?? '—'}</td>
                  <td>
                    {best ? `${best.Model} · ${best.RMSE}` : (r.error || '—')}
                  </td>
                  <td>
                    {r.status === 'succeeded' && !r.promoted && (
                      <button className="inline" disabled={busy}
                              onClick={() => promote(r.id)}>
                        Promote
                      </button>
                    )}
                    {r.promoted === 1 && <span className="muted">serving</span>}
                  </td>
                </tr>
              );
            })}
            {runs.length === 0 && (
              <tr><td colSpan={5} className="muted">No runs yet.</td></tr>
            )}
          </tbody>
        </table>
        <p className="note">
          A completed run does not replace the serving model until it is
          promoted. An accidental upload cannot silently change what users are
          told.
        </p>
      </div>
    </>
  );
}

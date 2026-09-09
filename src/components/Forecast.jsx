import { useEffect, useState } from 'react';
import { api } from '../api';

const TIER2 = ['season_length_days', 'germplasm_n_plots'];
const TIER3 = ['mcmds'];

export default function Forecast({ meta }) {
  const [station, setStation] = useState('');
  const [crop, setCrop] = useState('');
  const [fields, setFields] = useState({ planting_doy: 150 });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (meta?.crops?.length && !crop) setCrop(meta.crops[0]);
  }, [meta]);

  // Each crop has its own model and therefore its own set of locations.
  // Reset the station whenever the crop changes, or a maize request would
  // carry a cassava station the maize model has never seen.
  const stations = meta?.by_crop?.[crop]?.stations || [];
  useEffect(() => {
    if (!stations.length) { setStation(''); return; }
    if (!stations.some((s) => s.station_name === station)) {
      setStation(stations[0].station_name);
    }
  }, [crop, meta]);

  const set = (k) => (e) => {
    const v = e.target.value;
    setFields((f) => {
      const next = { ...f };
      if (v === '') delete next[k];
      else next[k] = parseFloat(v);
      return next;
    });
  };

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.predict({ station, crop, fields }));
    } catch (e) {
      setError(e.message);
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  // Which tier the current inputs correspond to, shown before submitting so
  // the user can see what supplying more would buy them.
  const keys = Object.keys(fields);
  const tier = keys.some((k) => TIER3.includes(k))
    ? 3
    : keys.some((k) => TIER2.includes(k))
    ? 2
    : 1;
  const half = meta?.by_crop?.[crop]?.tier_quantiles?.[String(tier)];

  return (
    <div className="grid">
      <div>
        <div className="card">
          <h2>Your field</h2>

          <label>Crop</label>
          <select value={crop} onChange={(e) => setCrop(e.target.value)}>
            {(meta?.crops || []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
            {(meta?.crops_unavailable || []).map((u) => (
              <option key={u.crop} value={u.crop} disabled>
                {u.crop} — not available
              </option>
            ))}
          </select>

          <label>Location ({stations.length} available for this crop)</label>
          <select value={station} onChange={(e) => setStation(e.target.value)}>
            {stations.map((s) => (
              <option key={s.station_name} value={s.station_name}>
                {s.station_name}
                {s.aez ? ` · ${String(s.aez).replace(/_/g, ' ')}` : ''}
              </option>
            ))}
          </select>

          {(meta?.crops_unavailable || []).length > 0 && (
            <details>
              <summary>
                Why are {meta.crops_unavailable.map((u) => u.crop).join(' and ')}{' '}
                unavailable?
              </summary>
              {meta.crops_unavailable.map((u) => (
                <p key={u.crop} className="note">
                  <strong>{u.crop}.</strong> {u.reason}
                </p>
              ))}
            </details>
          )}

          <label>Planting date (day of year)</label>
          <input
            type="number" min="1" max="366"
            value={fields.planting_doy ?? ''}
            onChange={set('planting_doy')}
          />

          <details open={tier > 1}>
            <summary>Add detail for a narrower prediction</summary>

            <label>Expected season length (days)</label>
            <input type="number" placeholder="e.g. 365"
                   value={fields.season_length_days ?? ''}
                   onChange={set('season_length_days')} />

            <label>Times this variety has been trialled</label>
            <input type="number" placeholder="leave blank if unknown"
                   value={fields.germplasm_n_plots ?? ''}
                   onChange={set('germplasm_n_plots')} />

            <label>Mosaic disease severity at 3 months (1–5)</label>
            <input type="number" step="0.1" min="1" max="5"
                   placeholder="leave blank if not assessed"
                   value={fields.mcmds ?? ''}
                   onChange={set('mcmds')} />

            <p className="muted">
              Blank fields are filled with what is typical for your location,
              and the interval widens to match. The prediction always reflects
              what you actually supplied.
            </p>
          </details>

          <p className="note">
            Currently at input tier {tier}
            {half ? ` — interval about ±${half} t/ha` : ''}.
          </p>

          <button className="primary" onClick={run} disabled={busy || !station}>
            {busy ? 'Working…' : 'Predict yield'}
          </button>
        </div>
      </div>

      <div>
        <div className="card">
          <h2>
            Prediction
            {result && <span className="tier">input tier {result.tier}</span>}
          </h2>

          {error && <p className="note bad">{error}</p>}
          {!result && !error && (
            <p className="muted">Choose a location and press Predict.</p>
          )}

          {result && <Result r={result} />}
        </div>
      </div>
    </div>
  );
}

function Result({ r }) {
  const hi = Math.max(r.upper * 1.1, 40);
  const px = (v) => ((v / hi) * 100).toFixed(1);
  const w = r.weights;
  const I = r.interpretation;

  return (
    <>
      {r.warning && <p className="note bad">{r.warning}</p>}

      {/* Plain language first. The interval, not the point estimate, is the
          message: a wide band means the model cannot tell this field apart
          from any other nearby, and the wording must say so. */}
      {I && (
        <div className={`plain plain-${I.band}`}>
          <p className="plain-lead">{I.headline}</p>
          {I.range && <p>{I.range}</p>}
          {I.comparison && <p>{I.comparison}</p>}
          {I.confidence && <p className="plain-soft">{I.confidence}</p>}
          {I.standout && <p className="plain-flag">{I.standout}</p>}
          {I.next_step && <p className="plain-next">{I.next_step}</p>}
        </div>
      )}

      <div className="result">
        <div className="big">
          {r.yield_t_ha} <span className="unit">t/ha</span>
        </div>
        <div className="range">
          90% interval {r.lower} to {r.upper} t/ha
        </div>
      </div>

      <div className="bar">
        <i style={{ left: `${px(r.lower)}%`,
                    width: `${(px(r.upper) - px(r.lower)).toFixed(1)}%` }} />
        <b style={{ left: `${px(r.yield_t_ha)}%` }} />
      </div>
      <p className="muted">
        Interval half-width at this tier: ±{r.half_width} t/ha.
      </p>

      {I?.cautions?.length > 0 && (
        <div className="cautions">
          <strong>Before you act on this</strong>
          <ul>{I.cautions.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}

      <details>
        <summary>Technical detail</summary>

        {r.drivers?.length > 0 && (
          <>
            <table>
              <thead>
                <tr>
                  <th>Factor you supplied</th>
                  <th className="num">Your value</th>
                  <th className="num">Typical here</th>
                </tr>
              </thead>
              <tbody>
                {r.drivers.map((d) => (
                  <tr key={d.feature}>
                    <td>{d.feature.replace(/_/g, ' ')}</td>
                    <td className="num">{d.value}</td>
                    <td className="num">{d.typical}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">
              These are the inputs furthest from what is typical at this
              location. They show what makes your field unusual. They are not
              SHAP attributions and do not decompose the prediction.
            </p>
          </>
        )}

        <div className="wbar">
          <span style={{ width: `${w.RF * 100}%`, background: '#b9c4b9' }} />
          <span style={{ width: `${w.XGBoost * 100}%`, background: '#7d8f7d' }} />
          <span style={{ width: `${w.SVR * 100}%`, background: '#3d4a3d' }} />
        </div>
        <table>
          <thead>
            <tr><th>Model</th><th className="num">Weight</th>
                <th className="num">Its prediction</th></tr>
          </thead>
          <tbody>
            <tr><td>Random Forest</td><td className="num">{w.RF}</td>
                <td className="num">{r.base.RF}</td></tr>
            <tr><td>XGBoost</td><td className="num">{w.XGBoost}</td>
                <td className="num">{r.base.XGBoost}</td></tr>
            <tr><td>Support Vector Regression</td><td className="num">{w.SVR}</td>
                <td className="num">{r.base.SVR}</td></tr>
            <tr style={{ fontWeight: 'bold' }}>
              <td>IWOFA (combined)</td>
              <td className="num">1.000</td>
              <td className="num">{r.yield_t_ha}</td>
            </tr>
          </tbody>
        </table>
        <p className="note">
          The figure shown above is the IWOFA prediction: the weighted
          combination in the final row. Weights are set by the agro-ecological
          context of your field and always sum to one, so the combined value
          cannot fall outside the range of the three models above. A weight
          near zero does not mean a model was ignored in general, only that
          the gate found it less reliable for this particular field.
        </p>
      </details>
    </>
  );
}

import { useEffect, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { api } from '../api';

export function Scenario({ meta }) {
  const [station, setStation] = useState('');
  const [crop, setCrop] = useState('');
  const [field, setField] = useState('planting_doy');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (meta?.crops?.length && !crop) setCrop(meta.crops[0]);
  }, [meta]);

  const stations = meta?.by_crop?.[crop]?.stations || [];
  useEffect(() => {
    if (!stations.length) { setStation(''); return; }
    if (!stations.some((s) => s.station_name === station)) {
      setStation(stations[0].station_name);
    }
  }, [crop, meta]);

  const RANGES = {
    planting_doy: { label: 'Planting day of year', from: 60, to: 330, step: 15 },
    season_length_days: { label: 'Season length (days)', from: 240, to: 420, step: 15 },
    mcmds: { label: 'Mosaic disease severity', from: 1, to: 5, step: 0.25 },
  };

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const cfg = RANGES[field];
      const values = [];
      for (let v = cfg.from; v <= cfg.to; v += cfg.step) {
        values.push(Number(v.toFixed(2)));
      }
      const r = await api.scenario({ station, crop, fields: {}, field, values });
      setData(r.points.map((p) => ({
        x: p.value, y: p.yield_t_ha, lo: p.lower, hi: p.upper,
        band: [p.lower, p.upper],
      })));
    } catch (e) {
      setError(e.message);
      setData(null);
    } finally {
      setBusy(false);
    }
  }

  const best = data?.reduce((a, b) => (b.y > a.y ? b : a), data[0]);

  return (
    <div className="grid">
      <div>
        <div className="card">
          <h2>Scenario</h2>

          <label>Crop</label>
          <select value={crop} onChange={(e) => setCrop(e.target.value)}>
            {(meta?.crops || []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <label>Location</label>
          <select value={station} onChange={(e) => setStation(e.target.value)}>
            {stations.map((s) => (
              <option key={s.station_name} value={s.station_name}>
                {s.station_name}
              </option>
            ))}
          </select>

          <label>Vary this input</label>
          <select value={field} onChange={(e) => setField(e.target.value)}>
            {Object.entries(RANGES).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>

          <button className="primary" onClick={run} disabled={busy || !station}>
            {busy ? 'Computing…' : 'Show response curve'}
          </button>

          <p className="note warn">
            This varies one input while holding every other fixed. Real
            planting dates co-vary with rainfall onset and labour, so read it
            as the model's response surface, not as agronomic advice.
          </p>
        </div>
      </div>

      <div>
        <div className="card">
          <h2>{RANGES[field].label}</h2>
          {error && <p className="note bad">{error}</p>}
          {!data && !error && <p className="muted">Press the button to compute.</p>}

          {data && (
            <>
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 22, left: 4 }}>
                  <CartesianGrid stroke="#e6e2da" />
                  <XAxis dataKey="x" tick={{ fontSize: 12 }}
                         label={{ value: RANGES[field].label, position: 'insideBottom',
                                  offset: -12, fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} width={54}
                         label={{ value: 't/ha', angle: -90, position: 'insideLeft',
                                  fontSize: 12 }} />
                  <Tooltip formatter={(v) => (Array.isArray(v) ? v.join(' – ') : v)} />
                  <Area type="monotone" dataKey="band" stroke="none"
                        fill="#cfd8cf" fillOpacity={0.6} />
                  <Line type="monotone" dataKey="y" stroke="#2f4f34"
                        strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
              {best && (
                <p className="muted">
                  Highest predicted yield at {best.x} ({best.y} t/ha). The band
                  is the 90% interval.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function History() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.history().then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="card"><p className="note bad">{error}</p></div>;
  if (!data) return <div className="card"><p className="muted">Loading…</p></div>;

  // /history returns one block per served crop: { cassava: {...}, maize: {...} }.
  const crops = Object.keys(data);
  if (!crops.length) {
    return <div className="card"><p className="muted">No history available.</p></div>;
  }

  return (
    <>
      {crops.map((c) => <CropHistory key={c} crop={c} d={data[c] || {}} />)}
    </>
  );
}

function CropHistory({ crop, d }) {
  const zones = (d.by_zone || []).map((z) => ({
    ...z, zone: z.zone.replace(/_/g, ' '),
  }));

  return (
    <>
      <div className="card">
        <h2>{crop} — mean yield by agro-ecological zone</h2>
        {zones.length === 0 ? (
          <p className="muted">No zone breakdown for this crop.</p>
        ) : (
          <>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={zones} margin={{ top: 8, right: 12, bottom: 28, left: 4 }}>
                <CartesianGrid stroke="#e6e2da" />
                <XAxis dataKey="zone" tick={{ fontSize: 11 }} interval={0} />
                <YAxis tick={{ fontSize: 12 }} width={54} />
                <Tooltip />
                <Bar dataKey="mean" fill="#7d8f7d" name="Mean t/ha" />
              </BarChart>
            </ResponsiveContainer>
            <table>
              <thead>
                <tr><th>Zone</th><th className="num">Plots</th>
                    <th className="num">Mean t/ha</th><th className="num">SD</th></tr>
              </thead>
              <tbody>
                {zones.map((z) => (
                  <tr key={z.zone}>
                    <td>{z.zone}</td>
                    <td className="num">{z.n.toLocaleString()}</td>
                    <td className="num">{z.mean}</td>
                    <td className="num">{z.sd}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {d.by_year?.length > 0 && (
        <div className="card">
          <h2>{crop} — mean yield by season</h2>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={d.by_year} margin={{ top: 8, right: 12, bottom: 22, left: 4 }}>
              <CartesianGrid stroke="#e6e2da" />
              <XAxis dataKey="year" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} width={54} />
              <Tooltip />
              <Line type="monotone" dataKey="mean" stroke="#2f4f34"
                    strokeWidth={2} dot={{ r: 3 }} name="Mean t/ha" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </>
  );
}

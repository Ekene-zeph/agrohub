import { useMemo, useState } from 'react';
import { CROP_CARE_KIND_LABEL, CROP_CARE_LIBRARY, searchCropCare } from '../lib/cropCareLibrary';
import { EmptyState } from '../components/StateViews';

const ALL_CROPS = [...new Set(CROP_CARE_LIBRARY.flatMap((e) => e.crops))].sort();

export function CropCarePage() {
  const [query, setQuery] = useState('');
  const [crop, setCrop] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const results = useMemo(() => searchCropCare(query, crop), [query, crop]);

  return (
    <div className="stack">
      <div>
        <h1 style={{ margin: 0 }}>Crop care</h1>
        <p className="text-muted" style={{ margin: 0 }}>
          Common pests, diseases, and watering problems. Works offline. Check product labels or ask an extension
          officer before using any chemical.
        </p>
      </div>

      <div className="card care-search">
        <div className="form-group">
          <label htmlFor="care-q">What do you see?</label>
          <input
            id="care-q"
            type="search"
            placeholder="e.g. yellow leaves, holes, wilting"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="form-group">
          <label htmlFor="care-crop">Crop</label>
          <select id="care-crop" value={crop} onChange={(e) => setCrop(e.target.value)}>
            <option value="">All crops</option>
            {ALL_CROPS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="section-label" style={{ margin: 0 }} aria-live="polite">
        {results.length} {results.length === 1 ? 'result' : 'results'}
      </p>

      {results.length === 0 ? (
        <EmptyState
          title="Nothing matches"
          description="Try a shorter word like “yellow” or “holes”, or choose All crops."
          action={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setQuery('');
                setCrop('');
              }}
            >
              Clear search
            </button>
          }
        />
      ) : (
        <div className="stack-sm">
          {results.map((e) => {
            const open = openId === e.id;
            return (
              <article key={e.id} className="card stack-sm">
                <button
                  type="button"
                  className="care-toggle"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : e.id)}
                >
                  <span className="stack-xs" style={{ textAlign: 'left' }}>
                    <strong style={{ fontSize: '1.0625rem' }}>{e.title}</strong>
                    <span className="text-muted" style={{ fontSize: '0.875rem' }}>
                      {e.crops.join(', ')}
                    </span>
                  </span>
                  <span className="badge badge-neutral">{CROP_CARE_KIND_LABEL[e.kind]}</span>
                </button>
                <p style={{ margin: 0 }}>
                  <strong>Signs: </strong>
                  {e.signs}
                </p>
                {open && (
                  <>
                    <p style={{ margin: 0 }}>
                      <strong>What to do now: </strong>
                      {e.action}
                    </p>
                    <p style={{ margin: 0 }}>
                      <strong>Next season: </strong>
                      {e.prevent}
                    </p>
                  </>
                )}
                {!open && (
                  <button type="button" className="view-link" style={{ alignSelf: 'flex-start' }} onClick={() => setOpenId(e.id)}>
                    What to do
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

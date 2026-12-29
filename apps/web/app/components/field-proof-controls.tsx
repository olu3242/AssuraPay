'use client';
import { useEffect, useState } from 'react';
import type { EvidenceFile } from '@assurapay/execution-orchestration';
import type { ProofCheck } from '../../lib/field-proof';
import { scopedGet, scopedRequest } from './scoped-fetch';

type Choice = {
  workItemId: string;
  deliverableId: string;
  requirementId: string;
  label: string;
  trackingRequired: boolean;
};
type Position = {
  latitude: number;
  longitude: number;
  accuracyM: number;
  capturedAt: string;
};
type Preview = {
  requirementId: string;
  photo: string;
  mimeType: 'image/jpeg' | 'image/png';
  receivedAt: string;
  check: ProofCheck;
};
function CheckSummary({ check }: { check: ProofCheck }) {
  return (
    <div role="status" className="journey-reference">
      <strong>
        {check.reviewEligible
          ? 'Checks passed — independent review required'
          : 'Evidence needs attention — cannot be positively verified'}
      </strong>
      <p>
        Photo integrity: {check.photoIntegrity ? 'matched' : 'failed'} · Device
        location: {check.locationWithinRadius ? 'inside' : 'outside'} agreed
        radius ({check.distanceM} m, ±{Math.round(check.accuracyM)} m).
      </p>
      <p>
        Capture freshness:{' '}
        {check.freshAtReceipt ? 'within window' : 'outside window'} · Tracking:{' '}
        {check.tracking.replaceAll('-', ' ')}.
      </p>
      <small>
        Device-reported GPS and file checks are not proof of physical presence
        or image authenticity. Sandbox tracking is synthetic.
      </small>
    </div>
  );
}
function base64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Photo could not be read.'));
    reader.onload = () => {
      const result = String(reader.result),
        comma = result.indexOf(',');
      if (comma < 0) reject(new Error('Photo could not be read.'));
      else resolve(result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}
export function FieldProofCapture({
  onReceipt,
}: {
  onReceipt: (choice: Choice, file: EvidenceFile) => void;
}) {
  const [choices, setChoices] = useState<Choice[]>([]);
  const [status, setStatus] = useState('Loading assigned work…');
  const [selected, setSelected] = useState('');
  const [file, setFile] = useState<File>();
  const [position, setPosition] = useState<Position>();
  const [check, setCheck] = useState<ProofCheck>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void scopedGet<Choice[]>('/api/v1/field-proof').then((result) => {
      if (!active) return;
      if (result.kind === 'ok') {
        setChoices(result.value);
        setStatus(
          result.value.length
            ? 'Select assigned work and capture a photo.'
            : 'No assigned work has a delivery photo and geocode requirement.',
        );
      } else setStatus('Field proof is restricted or unavailable.');
    });
    return () => {
      active = false;
    };
  }, []);
  const choice = choices.find(
    (item) => item.workItemId + ':' + item.requirementId === selected,
  );
  function getLocation() {
    if (!navigator.geolocation) {
      setStatus('Location is unavailable on this device.');
      return;
    }
    setPosition(undefined);
    setStatus('Requesting your permission to capture device location…');
    navigator.geolocation.getCurrentPosition(
      (result) => {
        setPosition({
          latitude: result.coords.latitude,
          longitude: result.coords.longitude,
          accuracyM: Math.max(1, result.coords.accuracy),
          capturedAt: new Date(result.timestamp).toISOString(),
        });
        setStatus('Device location captured.');
      },
      () =>
        setStatus(
          'Location was denied or unavailable. Allow location and try again.',
        ),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }
  async function capture() {
    if (!choice || !file || !position || busy) return;
    if (
      file.size > 2_000_000 ||
      !['image/jpeg', 'image/png'].includes(file.type)
    ) {
      setStatus('Choose a JPEG or PNG photo no larger than 2 MB.');
      return;
    }
    setBusy(true);
    setCheck(undefined);
    try {
      const result = await scopedRequest<{
        file: EvidenceFile;
        check: ProofCheck;
      }>('/api/v1/field-proof', {
        body: {
          workItemId: choice.workItemId,
          deliverableId: choice.deliverableId,
          requirementId: choice.requirementId,
          photo: await base64(file),
          mimeType: file.type,
          position,
        },
        idempotencyKey: crypto.randomUUID(),
      });
      if (result.kind !== 'ok') {
        setStatus(
          result.kind === 'error' &&
            result.detail.startsWith('FIELD_PROOF_STORAGE_')
            ? 'Private evidence storage is not ready. No photo receipt was created.'
            : 'Photo receipt could not be created. Check access and capture details.',
        );
        return;
      }
      setCheck(result.value.check);
      setFile(undefined);
      onReceipt(choice, result.value.file);
      setStatus(
        'Photo receipt added to evidence documents. Submit the package when all required evidence is ready.',
      );
    } catch {
      setStatus('Photo could not be captured.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="card journey-stage">
      <summary>
        <strong>Capture delivery photo & location</strong>
      </summary>
      <p>
        Location is captured only when you request it. Your photo and device
        location are stored privately for authorized reviewers.
      </p>
      <label>
        Assigned work
        <select
          value={selected}
          disabled={busy}
          onChange={(e) => {
            setSelected(e.target.value);
            setCheck(undefined);
            setFile(undefined);
            setPosition(undefined);
          }}
        >
          <option value="">Choose assigned work…</option>
          {choices.map((c) => (
            <option
              key={c.workItemId + ':' + c.requirementId}
              value={c.workItemId + ':' + c.requirementId}
            >
              {c.label}
              {c.trackingRequired ? ' · tracking required' : ''}
            </option>
          ))}
        </select>
      </label>
      {choice && (
        <>
          <label key={selected}>
            Delivery photo
            <input
              type="file"
              accept="image/jpeg,image/png"
              capture="environment"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0]);
                setCheck(undefined);
              }}
            />
          </label>
          <button
            type="button"
            className="button button--secondary"
            disabled={busy}
            onClick={getLocation}
          >
            {position ? 'Refresh device location' : 'Capture device location'}
          </button>
          <button
            type="button"
            className="button button--primary"
            disabled={!file || !position || busy}
            onClick={() => void capture()}
          >
            {busy ? 'Creating receipt…' : 'Add private photo receipt'}
          </button>
        </>
      )}
      <p role="status">{status}</p>
      {check && <CheckSummary check={check} />}
    </details>
  );
}
export function FieldProofReview({ packageId }: { packageId: string }) {
  const [preview, setPreview] = useState<Preview>();
  const [requirements, setRequirements] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  useEffect(() => {
    setPreview(undefined);
    setRequirements([]);
    setStatus('');
  }, [packageId]);
  async function review(requirement?: string) {
    setStatus('Loading private proof…');
    setPreview(undefined);
    const result = await scopedGet<{
      previews: Preview[];
      requirementIds: string[];
    }>(
      '/api/v1/field-proof/' +
        encodeURIComponent(packageId) +
        (requirement ? '?requirement=' + encodeURIComponent(requirement) : ''),
    );
    if (result.kind !== 'ok') {
      setStatus('Private photo proof is unavailable or restricted.');
      return;
    }
    setPreview(result.value.previews[0]);
    setRequirements(result.value.requirementIds);
    setStatus(
      result.value.previews.length
        ? 'Review the image and checks before entering an independent decision.'
        : 'No private field photo in this evidence package.',
    );
  }
  return (
    <details className="card journey-stage">
      <summary>
        <strong>Inspect private field evidence</strong>
      </summary>
      <button
        type="button"
        className="button button--secondary"
        disabled={!packageId}
        onClick={() => void review()}
      >
        Load submitted photo
      </button>
      {requirements.length > 1 && (
        <label>
          Photo requirement
          <select
            value={preview?.requirementId ?? ''}
            onChange={(e) => void review(e.target.value)}
          >
            {requirements.map((id, i) => (
              <option key={id} value={id}>
                Photo {i + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      <p role="status">{status}</p>
      {preview && (
        <>
          <img
            alt="Submitted delivery evidence"
            src={'data:' + preview.mimeType + ';base64,' + preview.photo}
            className="field-proof-photo"
          />
          <CheckSummary check={preview.check} />
        </>
      )}
    </details>
  );
}
export function FieldProofPolicyEditor({
  onPolicy,
}: {
  onPolicy: (description: string) => void;
}) {
  const [lat, setLat] = useState(''),
    [lon, setLon] = useState(''),
    [radius, setRadius] = useState('100'),
    [tracking, setTracking] = useState('');
  const ready =
    lat.trim() !== '' &&
    lon.trim() !== '' &&
    Number.isFinite(Number(lat)) &&
    Math.abs(Number(lat)) <= 90 &&
    Number.isFinite(Number(lon)) &&
    Math.abs(Number(lon)) <= 180 &&
    Number(radius) >= 25 &&
    Number(radius) <= 10000 &&
    (!tracking || /^[A-Za-z0-9_-]{1,100}$/.test(tracking));
  return (
    <details className="card journey-stage">
      <summary>
        <strong>Set a photo & location requirement</strong>
      </summary>
      <p>
        Enter the agreed delivery coordinates and allowed radius. Leave tracking
        empty when the commitment does not require it.
      </p>
      <label>
        Delivery latitude
        <input
          type="number"
          step="any"
          min="-90"
          max="90"
          value={lat}
          onChange={(e) => setLat(e.target.value)}
        />
      </label>
      <label>
        Delivery longitude
        <input
          type="number"
          step="any"
          min="-180"
          max="180"
          value={lon}
          onChange={(e) => setLon(e.target.value)}
        />
      </label>
      <label>
        Allowed radius (meters)
        <input
          type="number"
          min="25"
          max="10000"
          value={radius}
          onChange={(e) => setRadius(e.target.value)}
        />
      </label>
      <label>
        Tracking instance (optional)
        <input
          value={tracking}
          onChange={(e) => setTracking(e.target.value)}
          maxLength={100}
        />
      </label>
      <button
        type="button"
        className="button button--secondary"
        disabled={!ready}
        onClick={() =>
          onPolicy(
            JSON.stringify({
              latitude: Number(lat),
              longitude: Number(lon),
              radiusM: Number(radius),
              ...(tracking ? { trackingInstance: tracking } : {}),
            }),
          )
        }
      >
        Use this delivery requirement
      </button>
    </details>
  );
}

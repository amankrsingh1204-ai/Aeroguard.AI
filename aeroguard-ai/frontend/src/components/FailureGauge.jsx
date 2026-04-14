export default function FailureGauge({ value }) {
  const safeValue = Math.max(0, Math.min(100, Number(value || 0)));

  return (
    <div className="gauge-wrap">
      <div className="gauge-track">
        <div className="gauge-fill" style={{ width: `${safeValue}%` }} />
      </div>
      <p>{safeValue.toFixed(1)}% Failure Risk</p>
    </div>
  );
}

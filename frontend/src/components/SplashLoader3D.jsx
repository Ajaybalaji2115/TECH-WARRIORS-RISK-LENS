import { useEffect, useState } from 'react';
import { HeartPulse } from 'lucide-react';

export default function SplashLoader3D({ ready, onFinish }) {
  const [exiting, setExiting] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const minTimer = setTimeout(() => setMinElapsed(true), 2000);
    return () => clearTimeout(minTimer);
  }, []);

  useEffect(() => {
    if (!minElapsed || !ready) return;
    setExiting(true);
    const doneTimer = setTimeout(() => {
      onFinish();
    }, 550);
    return () => clearTimeout(doneTimer);
  }, [minElapsed, ready, onFinish]);

  function handleMouseMove(e) {
    const nx = (e.clientX / window.innerWidth - 0.5) * 18;
    const ny = (e.clientY / window.innerHeight - 0.5) * -18;
    setTilt({ x: ny, y: nx });
  }

  return (
    <div
      className={`splash-3d-overlay ${exiting ? 'splash-exit' : ''}`}
      onMouseMove={handleMouseMove}
      role="status"
      aria-live="polite"
    >
      <div
        className="splash-3d-stage"
        style={{
          transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
        }}
      >
        <div className="ring-3d-outer">
          <div className="ring-3d-outer-bevel" />
        </div>

        <div className="ring-3d-inner">
          <div className="ring-3d-inner-glow" />
        </div>

        <div className="ring-3d-orbit-dot" />

        <div className="splash-3d-core">
          <HeartPulse size={30} strokeWidth={2.2} />
        </div>
      </div>

      <div className="splash-3d-shadow" />

      <div className="splash-3d-text-group">
        <div className="splash-3d-brand">RiskLens</div>
        <div className="splash-3d-subtitle">Loading application...</div>
      </div>
    </div>
  );
}

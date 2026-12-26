/** Rings spreading from a spot, a few times. Give it a new `key` to run it again. */
export const PingMark = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <span className="lm-pingmark" style={{ left: `${(x / 100) * w}px`, top: `${(y / 100) * h}px` }} aria-hidden="true">
    <i />
    <i />
  </span>
);

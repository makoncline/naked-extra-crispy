import { stateLabelByValue, type useSpotSearch } from "../hooks/useSpotSearch";
import { states } from "../lib/states.json";

export default function StateMap({
  search,
  onPick,
}: {
  search: ReturnType<typeof useSpotSearch>;
  onPick?: () => void;
}) {
  const { filters, stateCounts, handleSelectState } = search;
  const pick = (state: string) => {
    handleSelectState(filters.state === state ? "" : state);
    onPick?.();
  };

  return (
    <div className="state-map">
      <svg viewBox="-8 0 976 616" aria-hidden="true">
        {states.map(({ code, x, y, d }) => {
          const count = stateCounts.get(code);
          return (
            <g
              key={code}
              className={count ? "has-wings" : undefined}
              data-active={filters.state === code}
              onClick={count ? () => pick(code) : undefined}
            >
              <title>{`${stateLabelByValue.get(code)} · ${count ?? 0}`}</title>
              <path d={d} />
              {count && <text x={x} y={y}>{code}</text>}
            </g>
          );
        })}
      </svg>
      <div>
        <h2>Pick a state</h2>
        <div className="state-buttons">
          {Array.from(stateCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([code, count]) => (
              <button
                key={code}
                aria-pressed={filters.state === code}
                onClick={() => pick(code)}
              >
                {stateLabelByValue.get(code) ?? code} <strong>{count}</strong>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

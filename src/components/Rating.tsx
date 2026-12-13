import React from "react";
import { Flame as FlameIcon } from "lucide-react";

export const Rating = ({
  onChange = () => {},
  displayValue,
}: {
  onChange?: (rating: number) => void;
  displayValue?: number;
}) => {
  const [rating, setRating] = React.useState(displayValue || 0);
  const maxRating = 10;
  const values = Array.from({ length: maxRating }, (_, i) => i + 1);

  const handleChange = (nextRating: number) => {
    if (!displayValue) {
      setRating(nextRating);
      onChange(nextRating);
    }
  };

  return (
    <div className="grid w-full grid-cols-10 items-end gap-1 sm:flex sm:flex-wrap sm:gap-2">
      {values.map((value) => (
        <React.Fragment key={value}>
          {displayValue ? (
            <Flame gray={value > rating} />
          ) : (
            <button
              onClick={() => handleChange(value)}
              type="button"
              disabled={Boolean(displayValue)}
              aria-pressed={value === rating}
              aria-label={`Rate ${value} out of 10`}
              className="min-w-0 rounded-sm p-0.5"
            >
              <div className="flex flex-col items-center gap-0">
                <Flame gray={value > rating} />
                <span className="text-xs text-muted-foreground">{value}</span>
              </div>
            </button>
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

const Flame = ({ gray = false }: { gray?: boolean }) => (
  <FlameIcon className="w-full max-w-7" fill={gray ? "var(--muted)" : "var(--hot)"} />
);

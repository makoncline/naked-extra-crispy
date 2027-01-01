import usePlacesAutocomplete from "use-places-autocomplete";
import React from "react";
import { Label } from "@/components/ui/label";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

type Prediction = google.maps.places.AutocompletePrediction;

export const PlacesAutocomplete = ({
  onSelectPlace,
  disabled,
}: {
  onSelectPlace: (prediction: Prediction | null) => void;
  disabled: boolean;
}) => {
  const [selected, setSelected] = React.useState<Prediction | null>(null);
  const {
    value,
    suggestions: { data, loading, status },
    setValue,
    clearSuggestions,
  } = usePlacesAutocomplete({
    requestOptions: {
      componentRestrictions: { country: "us" },
      types: ["establishment"],
    },
    cacheKey: "upa-us-establishments",
    debounce: 300,
  });

  const select = (prediction: Prediction | null) => {
    setSelected(prediction);
    onSelectPlace(prediction);
  };

  let emptyMessage: React.ReactNode = "No matching places found.";
  if (!value) {
    emptyMessage = "Type a spot name.";
  } else if (loading || !status) {
    emptyMessage = "Searching…";
  } else if (status !== "OK" && status !== "ZERO_RESULTS") {
    emptyMessage = <span role="alert">Could not search for places. Please try again.</span>;
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor="places-autocomplete">Search for a spot!</Label>
      <Combobox<Prediction>
        disabled={disabled}
        items={value ? data : []}
        value={selected}
        inputValue={value}
        onInputValueChange={(input, details) => {
          if (details.reason === "input-clear" || details.reason === "none") {
            details.cancel();
            return;
          }
          if (details.reason === "input-change") {
            select(null);
            clearSuggestions();
            setValue(input);
          }
        }}
        onValueChange={(prediction) => {
          select(prediction);
          setValue(prediction?.description ?? "", false);
        }}
        itemToStringLabel={(item) => item.description}
        itemToStringValue={(item) => item.place_id}
        isItemEqualToValue={(item, selected) => item.place_id === selected.place_id}
        filter={() => true}
      >
        <ComboboxInput
          id="places-autocomplete"
          disabled={disabled}
          className="w-full"
          placeholder="Search for a spot!"
          type="search"
          name="place-search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          showClear
        />
        <ComboboxContent>
          <ComboboxEmpty className="px-3 py-2 text-sm text-muted-foreground">
            {emptyMessage}
          </ComboboxEmpty>
          <ComboboxList>
            {(item: Prediction) => (
              <ComboboxItem key={item.place_id} value={item}>
                <div className="grid">
                  <strong>{item.structured_formatting.main_text}</strong>
                  <small className="text-muted-foreground">
                    {item.structured_formatting.secondary_text}
                  </small>
                </div>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
};

import React from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import { Search } from "lucide-react";
import { mobileLabel } from "./SpotInfo";
import { InputGroupAddon } from "@/components/ui/input-group";
import { RouterOutputs } from "../utils/trpc";
import { Label } from "@/components/ui/label";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

type AutoCompleteSpot = Pick<
  RouterOutputs["public"]["getAllSpots"][number],
  "name" | "id" | "place" | "venue"
>;

export const SpotAutocomplete = ({
  spots,
  value,
  setValue,
  onPick,
}: {
  spots: AutoCompleteSpot[];
  value: string;
  setValue: (value: string) => void;
  onPick?: (name: string) => void;
}) => {
  const router = useRouter();
  const handleSelectSpot = (selectedSpot: AutoCompleteSpot | null) => {
    if (!selectedSpot) {
      return;
    }
    if (onPick) {
      onPick(selectedSpot.name);
      return;
    }
    void router.push({
      pathname: "/spots/[id]",
      query: { id: selectedSpot.id },
    });
  };

  return (
    <div className="spot-name min-w-0">
      <Label htmlFor="spot-autocomplete" className="sr-only">Name</Label>
      <Combobox<AutoCompleteSpot>
        items={spots}
        value={null}
        inputValue={value}
        onInputValueChange={(inputValue, details) => {
          const { reason } = details;
          if (reason === "input-change" || reason === "clear-press" || reason === "escape-key") {
            setValue(inputValue);
          } else {
            // Base UI resets the input to the selection when the popup closes.
            details.cancel();
          }
        }}
        onValueChange={handleSelectSpot}
        itemToStringLabel={(item) => item.name}
        itemToStringValue={(item) => item.id}
        isItemEqualToValue={(item, selected) => item.id === selected.id}
        filter={() => true}
      >
        <ComboboxInput
          id="spot-autocomplete"
          className="w-full"
          placeholder="Search spots"
          showTrigger={false}
          type="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          name="spot-search"
          showClear
          data-lpignore="true"
          data-1p-ignore="true"
          data-form-type="other"
        >
          <InputGroupAddon align="inline-start">
            <Search />
          </InputGroupAddon>
        </ComboboxInput>
        <ComboboxContent>
          <ComboboxEmpty className="px-3 py-2 text-sm text-muted-foreground">
            No spots found. <Link href="/spots/add">Add new spot?</Link>
          </ComboboxEmpty>
          <ComboboxList>
            {(spot: AutoCompleteSpot) => {
              const mobile = spot.venue?.mobile;
              const location = mobile ? mobileLabel(mobile) : spot.place?.address;
              return (
                <ComboboxItem key={spot.id} value={spot}>
                  <div className="grid">
                    <strong>{spot.name}</strong>
                    {location && <small className="text-muted-foreground">{location}</small>}
                  </div>
                </ComboboxItem>
              );
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
};

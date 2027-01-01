import { RouterOutputs } from "../utils/trpc";
import { Card } from "./Card";
import { ImageDisplay } from "./ImageDisplay";
import { RatingDisplay } from "./RatingDisplay";
import { formatDate } from "@/lib/formatDate";

export const WingDisplay = ({
  wing,
}: {
  wing: RouterOutputs["public"]["getWing"];
}) => {
  return (
    <Card key={wing.id} id={wing.id}>
      <ImageDisplay
        imageKeys={wing.images.map((image) => image.key)}
        name={wing.spot.name}
        priority
      />
      <Card.Body>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RatingDisplay rating={wing.rating} />
          <time className="text-sm text-muted-foreground" dateTime={wing.createdAt.toISOString()}>
            {formatDate(wing.createdAt)}
          </time>
        </div>
        {wing.review.trim() && <p>{wing.review}</p>}
      </Card.Body>
    </Card>
  );
};

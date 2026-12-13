import React from "react";
import { cn } from "@/lib/utils";

type CardProps = {
  children: React.ReactNode;
  hover?: boolean;
  id?: string;
};

const Card = ({ children, hover, ...rest }: CardProps) => {
  return (
    <article
      className={cn(
        "grid min-w-0 overflow-hidden rounded-lg border-[3px] bg-card text-card-foreground shadow-[4px_4px_var(--ink)] md:grid-cols-2",
        hover && "transition-colors hover:bg-card/80"
      )}
      {...rest}
    >
      {children}
    </article>
  );
};

const Body = ({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) => {
  return (
    <div className={cn("flex min-w-0 flex-col gap-5 p-5 wrap-anywhere md:p-7", className)} {...props}>
      {children}
    </div>
  );
};

Card.Body = Body;

export { Card };

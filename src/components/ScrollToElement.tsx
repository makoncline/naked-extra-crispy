import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";

export const scrollToId = (id: string) => {
  document.getElementById(id)?.scrollIntoView();
};

export const ScrollToElement = ({ id }: { id: string }) => {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const target = document.getElementById(id);
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(!!entry && entry.boundingClientRect.top < 0);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [id]);

  return visible ? (
    <Button
      onClick={() => scrollToId(id)}
      size="icon-lg"
      className="fixed right-4 bottom-4 z-40 rounded-full shadow-lg"
      aria-label="Back to search"
    >
      <ArrowUp />
    </Button>
  ) : null;
};

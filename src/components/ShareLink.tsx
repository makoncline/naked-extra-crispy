import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackVisit } from "@/lib/guideVisit";

type ShareLinkProps = { kind: "guide" | "spot"; title: string; pending?: boolean };

export function ShareLink({ kind, title, pending }: ShareLinkProps) {
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manualUrl, setManualUrl] = useState("");

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 3000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function share() {
    setCopied(false);
    setManualUrl("");
    const { origin, pathname } = window.location;
    const url = `${origin}${pathname}?c=share-${kind}`;
    const data = { title, url };

    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
        setSharing(true);
        await navigator.share(data);
        trackVisit("share");
        return;
      }
    } catch (error) {
      if (error instanceof Error && (error.name === "AbortError" || error.name === "InvalidStateError")) return;
    } finally {
      setSharing(false);
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      trackVisit("share");
    } catch {
      setManualUrl(url);
    }
  }

  return (
    <div className="relative grid min-w-0">
      {kind === "guide" ? (
        <button type="button" className="punch disabled:pointer-events-none disabled:opacity-50" disabled={pending || sharing} onClick={share}>
          <Share2 aria-hidden="true" /> Share guide
        </button>
      ) : (
        <Button type="button" variant="outline" size="lg" disabled={sharing} onClick={share}>
          <Share2 aria-hidden="true" /> Share spot
        </Button>
      )}
      <span role="status" className="absolute top-full mt-1 w-full text-center text-xs font-semibold">
        {copied && "Link copied"}
      </span>
      {manualUrl && (
        <label className="mt-2 grid w-0 min-w-full gap-1 text-sm font-semibold">
          Copy this link
          <input
            autoFocus
            readOnly
            value={manualUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full min-w-0 rounded border bg-card p-2 font-normal"
          />
        </label>
      )}
    </div>
  );
}

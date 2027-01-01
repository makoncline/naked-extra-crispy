import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/router";

export function ContributionSignIn({ spot }: { spot?: { id: string; name: string } }) {
  const { query } = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const backHref = spot ? `/spots/${encodeURIComponent(spot.id)}` : "/spots";

  async function continueWithGoogle() {
    setPending(true);
    setFailed(false);
    try {
      await signIn("google", { callbackUrl: spot ? `${backHref}/addWing` : "/spots/add" });
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-lg gap-5">
      <Link href={backHref} className="flex w-fit items-center gap-2 font-bold underline">
        <ArrowLeft aria-hidden="true" size={18} />
        {spot ? "Back to restaurant" : "Back to spots"}
      </Link>
      {spot ? (
        <>
          <div>
            <p className="mb-2 text-sm font-black tracking-wider uppercase">Add a rating</p>
            <h1>{spot.name}</h1>
          </div>
          <p>
            You need <strong>one score from 1–10</strong> and <strong>one main wing photo</strong>.
            A written review and extra photos are optional.
          </p>
          <p className="border-t border-dashed pt-4">
            Your score, review and photos are public. Your Google profile name may
            appear publicly with your review.
          </p>
        </>
      ) : (
        <>
          <h1>Add a wing spot</h1>
          <p>Sign in to find a restaurant on Google Maps and add it to the public list of wing spots.</p>
        </>
      )}
      {(failed || query.error) && (
        <p role="alert" className="font-bold text-destructive">
          Sign-in did not finish. Try again or go back.
        </p>
      )}
      <button
        type="button"
        className="punch dice mx-1 disabled:opacity-60"
        disabled={pending}
        onClick={continueWithGoogle}
      >
        {pending ? "Opening Google…" : "Continue with Google"}
      </button>
      <p className="text-sm text-muted-foreground">
        If sign-in does not open in this app, open this page in your browser.
      </p>
    </div>
  );
}

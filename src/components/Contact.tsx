import { useForm } from "react-hook-form";
import { trpc } from "../utils/trpc";
import router from "next/router";
import { Loading } from "./Loading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Contact = ({ userEmail }: { userEmail: string | undefined }) => {
  const feedback = trpc.public.sendFeedback.useMutation({
    onSuccess: () => { void router.push("/thanks"); },
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({ defaultValues: { email: userEmail || "", message: "" } });

  const submit = handleSubmit(({ email, message }) => {
    feedback.mutate({ email: userEmail || email, message });
  });

  return (
    <details className="rounded-lg border bg-card p-4">
      <summary className="cursor-pointer font-medium">
        Have feedback? Send me a message
      </summary>
      <div className="mt-4 grid gap-4">
        <p className="text-sm text-muted-foreground">
          I&apos;m always looking to improve the site. If you have any feedback,
          please let me know!
        </p>
        <form onSubmit={submit} className="grid gap-4">
          {!userEmail ? (
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                {...register("email", { required: true })}
                type="email"
                autoComplete="email"
                spellCheck={false}
              />
              {errors.email && (
                <p className="text-sm text-destructive">This field is required</p>
              )}
            </div>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="message">Message</Label>
            <Textarea
              id="message"
              {...register("message", { required: true })}
            />
            {errors.message && (
              <p className="text-sm text-destructive">This field is required</p>
            )}
          </div>
          <Button type="submit" disabled={feedback.isPending}>
            {feedback.isPending ? <Loading scale={0.3} /> : "Send Email"}
          </Button>
          {feedback.isError && <p role="alert">Could not submit feedback. Check your email and try again.</p>}
          {Object.keys(errors).length > 0 &&
            Object.entries(errors).map(([key, error]) => (
              <div key={key}>
                <p className="text-sm text-destructive">{error.message}</p>
              </div>
            ))}
        </form>
      </div>
    </details>
  );
};

import { AuthCard } from "@/components/shell/AuthCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Clients now use the Dawnage app in the browser (the phone app's design, installable from Safari or
 * Chrome). A client who signs in here gets this page instead of the old client pages; coaches and
 * admins, including "viewing as" a client, never see it. Shown only once VITE_CLIENT_APP_URL is set.
 */
export const clientAppUrl: string | undefined = import.meta.env.VITE_CLIENT_APP_URL?.trim() || undefined;

export function ClientAppMoved({ appUrl }: { appUrl: string }) {
  const { signOut } = useAuth();
  return (
    <AuthCard
      testId="client-app-moved"
      title="Dawnage has a new home"
      subtitle="Your check-ins, training and nutrition now live in the Dawnage app. It works in this browser, and you can add it to your phone's home screen. Sign in there with the same email and password."
    >
      <div className="space-y-2">
        <Button asChild size="lg" className="w-full" data-testid="button-open-client-app">
          <a href={appUrl}>Open the Dawnage app</a>
        </Button>
        <Button type="button" variant="ghost" onClick={() => void signOut()} className="w-full font-sans font-medium text-muted-foreground underline underline-offset-4" data-testid="button-moved-sign-out">
          Sign out
        </Button>
      </div>
    </AuthCard>
  );
}

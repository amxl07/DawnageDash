import logoUrl from "@assets/logo.png";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-muted/30" data-testid="client-app-moved">
      <Card className="w-full max-w-md p-6 sm:p-8 space-y-6 rounded-3xl text-center">
        <img src={logoUrl} alt="Dawnage" className="w-28 mx-auto invert dark:invert-0" />
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">Dawnage has a new home</h1>
          <p className="text-muted-foreground">
            Your check-ins, training and nutrition now live in the Dawnage app. It works in this browser, and you can add it to your
            phone's home screen. Sign in there with the same email and password.
          </p>
        </div>
        <Button asChild size="lg" className="w-full" data-testid="button-open-client-app">
          <a href={appUrl}>Open the Dawnage app</a>
        </Button>
        <button type="button" onClick={() => void signOut()} className="text-sm text-muted-foreground underline underline-offset-4" data-testid="button-moved-sign-out">
          Sign out
        </button>
      </Card>
    </div>
  );
}

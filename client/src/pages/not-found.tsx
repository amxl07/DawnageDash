import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <Card className="w-full max-w-md p-6 text-center sm:p-8">
        <h1 className="font-display text-[28px] font-semibold leading-[34px] text-foreground">Page not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">This page doesn't exist or has moved.</p>
        <Button asChild size="lg" className="mt-6">
          <Link href="/">Go to the home page</Link>
        </Button>
      </Card>
    </div>
  );
}

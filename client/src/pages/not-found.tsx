import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center">
      <Card className="mx-4 w-full max-w-md">
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center gap-2">
            <AlertCircle className="h-8 w-8 text-destructive" aria-hidden />
            <h1 className="font-display text-2xl font-semibold text-foreground">Page not found</h1>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            This page doesn't exist or has moved.{" "}
            <Link href="/" className="font-medium text-primary underline underline-offset-2">Go to the home page</Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

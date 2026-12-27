import { Component, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { PageCodeMissing, whenBackOnline } from "@/lib/page-code";
import { noticeProblem } from "@/lib/problems";
import { watchWork, workGoing } from "@/lib/work-going";

/** Shows a message in place of a page that can't be shown, so everything around it stays. Opening another page takes the message away. */
export function PageBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <Boundary at={location}>{children}</Boundary>;
}

interface Props { at: string; children: ReactNode }
/** isNew: it hasn't been shown yet. */
interface State { error: unknown; at: string; isNew: boolean }

class Boundary extends Component<Props, State> {
  state: State = { error: null, at: this.props.at, isNew: false };
  static getDerivedStateFromError(error: unknown): Partial<State> { return { error: error ?? new Error("Unknown"), isNew: true }; }
  static getDerivedStateFromProps({ at }: Props, state: State): Partial<State> | null {
    // Something can break in the moment in which the address changes. Taking that message away would draw what is broken again, and a second
    // time in a row leaves an empty screen.
    if (state.isNew) return { at, isNew: false };
    return at === state.at ? null : { at, error: null };
  }
  componentDidCatch(error: unknown): void { noticeProblem("page", error); }
  render() { return this.state.error === null ? this.props.children : <PageProblem error={this.state.error} />; }
}

function PageProblem({ error }: { error: unknown }) {
  const saving = useSyncExternalStore(watchWork, workGoing);
  const missing = error instanceof PageCodeMissing;
  const offline = missing && error.site === "offline";
  const [back, setBack] = useState(false);   // the connection is, and the coach has something open that a reload would take away
  useEffect(() => { if (offline) return whenBackOnline(() => setBack(true)); }, [offline]);
  return (
    <section role="alert" className="mx-auto w-full max-w-xl rounded-lg bg-card p-6 text-sm shadow-raised">
      <p className="font-display text-lg font-medium text-foreground">{missing ? "Couldn't open this page" : "Something went wrong"}</p>
      <p className="mt-1 text-muted-foreground">
        {!missing ? "This page couldn't be shown. Reload it, or open another page."
          : back ? "The connection is back. Reload to open this page."
          : offline ? "Check your connection, then reload."
          : error.site === "trouble" ? "The site has a problem at the moment. Try again in a few minutes."
          : "There is a new version. Reload to open this page. If that doesn't help, try again in a few minutes."}
      </p>
      {saving ? <p className="mt-1 text-muted-foreground">Something is still being saved. You can reload once that is done.</p> : null}
      <Button className="mt-3" size="sm" variant="outline" disabled={saving} onClick={() => window.location.reload()}>Reload</Button>
    </section>
  );
}

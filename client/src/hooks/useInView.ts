import { useCallback, useEffect, useRef } from "react";
import { onThisPage } from "@/lib/leave-guard";

/** Says later whether the coach can still see this component. False once it is gone, and once they are on another page: then a message has to say how things ended. */
export function useInView(): () => boolean {
  const inView = useRef<() => boolean>(() => true);
  useEffect(() => {
    inView.current = onThisPage();
    return () => { inView.current = () => false; };
  }, []);
  return useCallback(() => inView.current(), []);
}

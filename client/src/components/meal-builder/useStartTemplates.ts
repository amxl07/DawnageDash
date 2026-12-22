import { useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useMealTemplateList } from "@/hooks/useTemplates";

/** The templates a plan can start from: the coach's own and the shared ones. null until both lists are read. */
export function useStartTemplates() {
  const { user, viewedCoachId } = useAuth();
  const own = useMealTemplateList("mine", viewedCoachId ?? user?.id);
  const shared = useMealTemplateList("global");
  const templates = useMemo(() => (own.data && shared.data ? [...own.data, ...shared.data] : null), [own.data, shared.data]);
  return {
    templates,
    failed: own.isError || shared.isError,
    refetch: () => Promise.all([own.refetch(), shared.refetch()]),
  };
}
export type StartTemplates = ReturnType<typeof useStartTemplates>;

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ChevronDown, ChevronUp, Plus, Pencil } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useClientRow } from "@/components/client/ClientHeader";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatTile } from "@/components/dash/StatTile";
import { StatusChip } from "@/components/dash/StatusChip";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { Section } from "@/components/training/Section";
import { WorkoutLogDialog } from "@/components/WorkoutLogDialog";
import { WorkoutRecordDetails } from "@/components/WorkoutRecordDetails";
import { useToday } from "@/hooks/useToday";
import { firstName } from "@/lib/client-facts";
import { factsLine, logDay, logStats, sessionFacts, weekGroups, weekTitle } from "@/lib/workout-facts";
import { readWorkoutRecord } from "@/lib/workout-record";
import { startOfWeek, format, parseISO } from "date-fns";
import { cn, userRole } from "@/lib/utils";

/** The client's own Workout logs page, and with `section="training"` the logged workouts on a coach's client page. */
export default function WorkoutLogs({ section }: { section?: 'training' } = {}) {
    const { user, viewedUserId } = useAuth();
    const targetUserId = viewedUserId || user?.id;
    const isCoach = userRole(user) === 'coach';
    const today = useToday();
    const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
    const [isLogDialogOpen, setIsLogDialogOpen] = useState(false);
    const [editDate, setEditDate] = useState<Date | undefined>(undefined);
    const [editLogId, setEditLogId] = useState<string | undefined>(undefined);
    // The client's first name, for the coach's words; the client page's header already reads this row.
    const { data: client } = useClientRow(section && targetUserId ? targetUserId : '');
    const name = firstName(client?.full_name);

    const handleEditLog = (log: { id: string; date: string }) => {
        setEditDate(parseISO(log.date));
        setEditLogId(log.id);
        setIsLogDialogOpen(true);
    };

    const handleNewLog = () => {
        setEditDate(undefined);
        setEditLogId(undefined);
        setIsLogDialogOpen(true);
    };

    const { data: logs, isError, refetch } = useQuery({
        queryKey: ['workoutLogs', targetUserId],
        queryFn: async () => {
            if (!targetUserId) return [];

            const { data, error } = await supabase
                .from('workout_logs')
                .select('*')
                .eq('user_id', targetUserId)
                .order('date', { ascending: false });

            if (error) throw error;
            return data;
        },
        enabled: !!targetUserId,
    });

    const thisWeek = format(startOfWeek(today, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const logButton = (
        <Button onClick={handleNewLog}>
            <Plus aria-hidden /> Log workout
        </Button>
    );

    let content;
    if (isError && !logs) {
        content = <CardError what={name ? `${name}'s workouts` : viewedUserId && isCoach ? "the workouts" : "your workouts"} onRetry={() => void refetch()} />;
    } else if (!logs) {
        content = <CardSkeleton label="Loading workouts" lines={5} />;
    } else if (!logs.length) {
        const Title = section ? 'h3' : 'h2';
        content = (
            <div className={cn(CARD, "text-center")}>
                <Title className="font-display text-lg font-medium text-foreground">No workouts logged yet</Title>
                <p className="mt-1 text-sm text-muted-foreground">
                    {viewedUserId && isCoach
                        ? `${name ?? 'This client'} hasn't logged any. You can log one for them.`
                        : "Workouts you log will appear here."}
                </p>
            </div>
        );
    } else {
        const stats = logStats(logs, today);
        const weeks = weekGroups(logs);
        // The client's own page has no section title above the weeks.
        const LogTitle = section ? 'h4' : 'h3';
        content = (
            <>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                    <StatTile label="Total workouts" value={stats.total} caption="All time" />
                    <StatTile label="Last 7 days" value={stats.last7} caption="Workouts" />
                    <StatTile label="Average per week" value={stats.perWeek} caption="Since the first one" />
                    <StatTile label="Total exercises" value={stats.exercises} caption="Across all workouts" />
                </div>
                {/* The box that opens cuts what sticks out of it: it is wider than the cards, for their shadows. */}
                <Accordion key={targetUserId} type="multiple" className="space-y-3" defaultValue={[weeks[0].key]}>
                    {weeks.map((week) => (
                        <AccordionItem key={week.key} value={week.key} className="-mx-4 border-0 md:-mx-6">
                            <AccordionTrigger level={section ? 'h3' : 'h2'} className="min-h-11 gap-3 px-4 py-2 text-left hover:no-underline md:px-6">
                                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                                    <span className="font-display text-lg font-medium text-foreground">{weekTitle(week.key, week.logs.length, today)}</span>
                                    {week.key === thisWeek ? <StatusChip tone="neutral" label="This week" /> : null}
                                </span>
                            </AccordionTrigger>
                            <AccordionContent className="px-4 pt-1 md:px-6">
                                <ul className="space-y-3">
                                    {week.logs.map((log) => {
                                        const isExpanded = expandedLogId === log.id;
                                        const date = logDay(log.date, today);
                                        const facts = sessionFacts(log.content);
                                        return (
                                            <li key={log.id} className={cn(CARD, "max-sm:!p-4")}>
                                                <div className="flex flex-wrap items-center justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <LogTitle className="font-display text-lg font-medium leading-6 text-foreground [overflow-wrap:anywhere]">{log.title}</LogTitle>
                                                        <p className="text-sm text-muted-foreground">{date}</p>
                                                        <p className="mt-1 text-sm tabular-nums text-foreground" title={facts.effort !== null ? "Effort is the average RPE, out of 10" : undefined}>
                                                            {/* A line may break between facts, not inside one. */}
                                                            {factsLine(facts).map((fact) => fact.replace(/ /g, '\u00a0')).join(' · ')}
                                                        </p>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <Button variant="ghost" size="sm" className="max-sm:min-h-11" onClick={() => handleEditLog(log)} aria-label={`Edit ${log.title}, ${date}`}>
                                                            <Pencil aria-hidden /> Edit
                                                        </Button>
                                                        <Button
                                                            variant="secondary"
                                                            size="sm"
                                                            className="max-sm:min-h-11"
                                                            aria-expanded={isExpanded}
                                                            aria-label={`${isExpanded ? 'Hide' : 'View'} details of ${log.title}, ${date}`}
                                                            onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                                                        >
                                                            {isExpanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
                                                            {isExpanded ? 'Hide details' : 'View details'}
                                                        </Button>
                                                    </div>
                                                </div>
                                                {isExpanded && (
                                                    <div className="mt-4">
                                                        <WorkoutRecordDetails document={readWorkoutRecord(log.content)} />
                                                    </div>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </AccordionContent>
                        </AccordionItem>
                    ))}
                </Accordion>
            </>
        );
    }

    const dialog = (
        <WorkoutLogDialog
            open={isLogDialogOpen}
            onOpenChange={setIsLogDialogOpen}
            initialDate={editDate}
            initialLogId={editLogId}
        />
    );

    if (section) {
        return (
            <>
                <Section title="Workouts logged" actions={logButton}>{content}</Section>
                {dialog}
            </>
        );
    }
    return (
        <div className="space-y-6 max-w-6xl mx-auto">
            <PageHeader title="Workout logs" actions={logButton} />
            {content}
            {dialog}
        </div>
    );
}

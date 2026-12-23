import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { Card } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Calendar, Loader2 } from "lucide-react";
import { formatDisplayDate } from "@/lib/date-utils";
import { WeeklyAnswers } from "@/components/weekly/WeeklyAnswers";

interface WeeklyCheckIn {
    id: string;
    created_at: string;
    week_start_date: string | null;
    // Weekly Overview
    overall_feeling: string | null;
    weekly_wins: string | null;
    // Nutrition
    nutrition_adherence: string | null;
    digestion: string | null;
    enjoying_meals: string | null;
    hunger_levels: string | null;
    nutrition_questions: string | null;
    // Training
    training_progress: string | null;
    enjoying_training: string | null;
    missed_sessions: string | null;
    joint_pain: string | null;
    step_count: string | null;
    training_questions: string | null;
    // Wellbeing
    recovery_issues: string | null;
    water_intake: string | null;
    stress_level: string | null;
    overall_experience: string | null;
    // Feedback
    feedback: string | null;
}

interface ClientWeeklyFeedbackViewProps {
    clientId: string;
    clientName?: string;
}

export function ClientWeeklyFeedbackView({ clientId, clientName }: ClientWeeklyFeedbackViewProps) {
    const { data: checkIns, isLoading, error } = useQuery({
        queryKey: ['clientWeeklyCheckIns', clientId],
        queryFn: async () => {
            const { data, error } = await supabase
                .from('weekly_check_ins')
                .select('*')
                .eq('user_id', clientId)
                .order('created_at', { ascending: false });

            if (error) throw error;
            return data as WeeklyCheckIn[];
        },
        enabled: !!clientId
    });

    if (isLoading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (error) {
        return (
            <Card className="p-6 text-center">
                <p className="text-destructive">Failed to load weekly feedback.</p>
            </Card>
        );
    }

    if (!checkIns || checkIns.length === 0) {
        return (
            <Card className="p-8 text-center">
                <Calendar className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                <h3 className="text-lg font-semibold mb-2">No Weekly Feedback Yet</h3>
                <p className="text-muted-foreground">
                    {clientName || "This client"} hasn't submitted any weekly feedback yet.
                </p>
            </Card>
        );
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl md:text-4xl font-bold mb-2">Weekly Feedback</h1>
                <p className="text-sm md:text-base text-muted-foreground">
                    Viewing {clientName || "client"}'s weekly check-ins ({checkIns.length} total)
                </p>
            </div>

            <Accordion type="single" collapsible className="space-y-4">
                {checkIns.map((checkIn, index) => {
                    const weekNumber = checkIns.length - index;
                    const submittedDate = formatDisplayDate(checkIn.created_at);

                    return (
                        <AccordionItem
                            key={checkIn.id}
                            value={checkIn.id}
                            className="border rounded-xl px-4 bg-card"
                        >
                            <AccordionTrigger className="hover:no-underline py-4">
                                <div className="flex items-center gap-4">
                                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
                                        W{weekNumber}
                                    </div>
                                    <div className="text-left">
                                        <div className="font-semibold">Week {weekNumber}</div>
                                        <div className="text-xs text-muted-foreground">
                                            Submitted: {submittedDate}
                                        </div>
                                    </div>
                                </div>
                            </AccordionTrigger>
                            <AccordionContent className="pb-6">
                                <div className="pt-2">
                                    <WeeklyAnswers checkIn={checkIn as unknown as Record<string, string | null>} />
                                </div>
                            </AccordionContent>
                        </AccordionItem>
                    );
                })}
            </Accordion>
        </div>
    );
}

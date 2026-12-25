import { useState, useEffect, useId } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD, PartError } from "@/components/overview/OverviewCard";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { Loader2, Save } from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface TrainingNoteProps {
    userId: string;
    noteType: 'cardio' | 'steps' | 'supplements' | 'training' | 'nutrition';
    title: string;
    isCoach: boolean;
}

export function TrainingNote({ userId, noteType, title, isCoach }: TrainingNoteProps) {
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const [noteJson, setNoteJson] = useState("");
    const titleId = useId();

    let dbColumn = 'cardio_note';
    if (noteType === 'steps') dbColumn = 'steps_note';
    if (noteType === 'supplements') dbColumn = 'supplements_note';
    if (noteType === 'training') dbColumn = 'training_note';
    if (noteType === 'nutrition') dbColumn = 'nutrition_note';

    const { data: noteData, isError, refetch } = useQuery({
        queryKey: ['trainingNote', userId, noteType],
        queryFn: async () => {
            const { data, error } = await supabase
                .from('users')
                .select(dbColumn)
                .eq('id', userId)
                .single();

            if (error) throw error;
            return (data as any)?.[dbColumn] || "";
        },
        enabled: !!userId
    });

    useEffect(() => {
        if (noteData !== undefined) {
            setNoteJson(noteData);
        }
    }, [noteData]);

    const updateNoteMutation = useMutation({
        mutationFn: async (newNote: string) => {
            const { error } = await supabase
                .from('users')
                .update({ [dbColumn]: newNote })
                .eq('id', userId);

            if (error) throw error;
            return newNote;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['trainingNote', userId, noteType] });
            toast({
                title: "Success",
                description: "Note updated successfully",
            });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.message || "Failed to update note",
                variant: "destructive",
            });
        }
    });

    const handleSave = () => {
        updateNoteMutation.mutate(noteJson);
    };

    // Without the saved note there is no box: an empty one could be saved over it.
    const unread = isError && noteData === undefined;
    const loading = !unread && noteData === undefined;
    const subject = title.toLowerCase().replace(/ notes$/, "");

    return (
        <div className={`${CARD} space-y-3`}>
            <h3 id={titleId} className="font-display text-lg font-medium leading-6 text-foreground">{title}</h3>
            {unread ? (
                <PartError what={`the ${title.toLowerCase()}`} onRetry={() => void refetch()} />
            ) : loading ? (
                <div role="status" aria-label={`Loading ${title.toLowerCase()}`}>
                    <Skeleton className="h-[140px] w-full bg-secondary" />
                </div>
            ) : (
                <Textarea
                    aria-labelledby={titleId}
                    value={noteJson}
                    onChange={(e) => setNoteJson(e.target.value)}
                    placeholder={isCoach ? `Add ${subject} notes here` : `No ${subject} notes added yet.`}
                    className="min-h-[140px] resize-y"
                    disabled={!isCoach}
                />
            )}
            {isCoach && (
                <div className="flex justify-end">
                    <Button
                        onClick={handleSave}
                        disabled={unread || loading || updateNoteMutation.isPending || noteJson === noteData}
                    >
                        {updateNoteMutation.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
                        Save notes
                    </Button>
                </div>
            )}
        </div>
    );
}

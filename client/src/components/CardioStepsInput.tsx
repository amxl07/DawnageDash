import { useState, useEffect, useId } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD, PartError } from "@/components/overview/OverviewCard";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Activity, TrendingUp, Loader2, Save } from "lucide-react";

interface CardioStepsInputProps {
    userId: string;
    isCoach: boolean;
}

export function CardioStepsInput({ userId, isCoach }: CardioStepsInputProps) {
    const { toast } = useToast();
    const queryClient = useQueryClient();
    const [cardio, setCardio] = useState("");
    const [steps, setSteps] = useState("");
    const id = useId();

    const { data, isError, refetch } = useQuery({
        queryKey: ['cardioSteps', userId],
        queryFn: async () => {
            const { data, error } = await supabase
                .from('users')
                .select('cardio_note, steps_note')
                .eq('id', userId)
                .single();

            if (error) throw error;
            return data;
        },
        enabled: !!userId
    });

    useEffect(() => {
        if (data) {
            setCardio(data.cardio_note || "");
            setSteps(data.steps_note || "");
        }
    }, [data]);

    const updateMutation = useMutation({
        mutationFn: async () => {
            const { error } = await supabase
                .from('users')
                .update({
                    cardio_note: cardio,
                    steps_note: steps
                })
                .eq('id', userId);

            if (error) throw error;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['cardioSteps', userId] });
            toast({
                title: "Success",
                description: "Cardio and steps targets updated",
            });
        },
        onError: (error: any) => {
            toast({
                title: "Error",
                description: error.message || "Failed to update",
                variant: "destructive",
            });
        }
    });

    const handleSave = () => {
        updateMutation.mutate();
    };

    const hasChanges = cardio !== (data?.cardio_note || "") || steps !== (data?.steps_note || "");

    // Without the saved targets there are no boxes: empty ones could be saved over them.
    const unread = isError && !data;
    const loading = !unread && !data;
    const field = (key: string, label: string, Icon: typeof Activity, value: string, set: (v: string) => void, example: string) => (
        <div className="min-w-0 space-y-1.5">
            <Label htmlFor={`${id}-${key}`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {label}
            </Label>
            <Input
                id={`${id}-${key}`}
                value={value}
                onChange={(e) => set(e.target.value)}
                placeholder={isCoach ? example : "Not set"}
                disabled={!isCoach}
            />
        </div>
    );

    return (
        <div className={`${CARD} space-y-3`}>
            <h3 className="font-display text-lg font-medium leading-6 text-foreground">Cardio and steps</h3>
            {unread ? (
                <PartError what="cardio and steps" onRetry={() => void refetch()} />
            ) : loading ? (
                <div role="status" aria-label="Loading cardio and steps">
                    <Skeleton className="h-11 w-full bg-secondary" />
                </div>
            ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                    {field("cardio", "Cardio", Activity, cardio, setCardio, "For example: 30 mins")}
                    {field("steps", "Steps target", TrendingUp, steps, setSteps, "For example: 10000")}
                </div>
            )}
            {isCoach && (
                <div className="flex justify-end">
                    <Button onClick={handleSave} disabled={unread || loading || updateMutation.isPending || !hasChanges}>
                        {updateMutation.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
                        Save
                    </Button>
                </div>
            )}
        </div>
    );
}


import { addDays, differenceInCalendarDays, differenceInDays, format, parseISO, startOfDay } from "date-fns";

/** Check-ins before July 2026 used capitalised values (Done, No, Rest, Cardio); compare case-insensitively. */
const workoutStatus = (status?: string | null) => (status ?? "").toLowerCase();
export const isStrengthDone = (status?: string | null) => ["done", "completed"].includes(workoutStatus(status));
export const isWorkoutDay = (status?: string | null) => isStrengthDone(status) || ["cardio_day", "cardio"].includes(workoutStatus(status));
export const isRestDay = (status?: string | null) => ["rest_day", "rest"].includes(workoutStatus(status));

// Define the shape of data as returned by Supabase (snake_case)
// We avoid using the Drizzle schema type DailyCheckIn because it uses camelCase keys
export interface RawDailyCheckIn {
    id: string;
    user_id: string;
    date: string;

    morning_weight?: string | number | null;
    sleep_hours?: string | number | null;

    workout_status?: string | null;
    workout_performance?: number | null;

    nutrition_score?: number | null;
    calorie_intake?: number | null;
    water_liters?: string | number | null;
    daily_steps?: number | null;
    protein?: string | number | null;
    carbs?: string | number | null;
    fats?: string | number | null;

    energy_level?: number | null;
    hunger_level?: number | null;
    stress_level?: number | null;
    digestion?: string | null;

    notes?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface ProcessedCheckIn {
    date: Date;
    dateString: string;
    dayNumber: number;
    status: 'done' | 'missed';
    originalCheckIn?: RawDailyCheckIn;
}

export function processCheckInHistory(checkIns: RawDailyCheckIn[], now: Date = new Date()): ProcessedCheckIn[] {
    if (!checkIns || checkIns.length === 0) {
        return [];
    }

    // Sort check-ins by date (oldest first)
    const sortedCheckIns = [...checkIns].sort((a, b) =>
        new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    const firstCheckIn = sortedCheckIns[0];
    // A date-only text is a calendar day here, not midnight in London.
    const firstDate = startOfDay(parseISO(firstCheckIn.date));

    // Up to today, or to the last check-in when that is dated ahead of this browser (a client east of the coach).
    const today = startOfDay(now);
    const last = startOfDay(parseISO(sortedCheckIns[sortedCheckIns.length - 1].date));

    const totalDays = differenceInCalendarDays(last > today ? last : today, firstDate) + 1;
    const processedHistory: ProcessedCheckIn[] = [];

    // Create a map for quick lookup of existing check-ins by date string (YYYY-MM-DD)
    const checkInMap = new Map<string, RawDailyCheckIn>();
    sortedCheckIns.forEach(checkIn => {
        // Ensure we work with the date part only string from the DB or ISO
        const dateStr = checkIn.date.slice(0, 10);
        checkInMap.set(dateStr, checkIn);
    });

    for (let i = 0; i < totalDays; i++) {
        const currentDate = addDays(firstDate, i);
        // Format to YYYY-MM-DD to match our map keys. 
        // Uses local system time logic which is what we want
        const dateKey = format(currentDate, 'yyyy-MM-dd');

        // Day number is 1-based index from start
        const dayNumber = i + 1;

        const existingCheckIn = checkInMap.get(dateKey);

        if (existingCheckIn) {
            processedHistory.push({
                date: currentDate,
                dateString: dateKey,
                dayNumber: dayNumber,
                status: 'done',
                originalCheckIn: existingCheckIn
            });
        } else {
            processedHistory.push({
                date: currentDate,
                dateString: dateKey,
                dayNumber: dayNumber,
                status: 'missed'
            });
        }
    }

    // Return in descending order (newest first) as usually expected by UI
    return processedHistory.reverse();
}

export interface WeeklyAverage {
    weekNumber: number;
    startDate: Date;
    endDate: Date;
    averageWeight: number | null;
    weightCount: number;
    checkInCount: number;
}

export function calculateWeeklyAverages(checkIns: RawDailyCheckIn[]): WeeklyAverage[] {
    if (!checkIns || checkIns.length === 0) return [];

    // Sort by date ascending to process chronologically
    const sortedCheckIns = [...checkIns].sort((a, b) =>
        new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    const firstDate = startOfDay(new Date(sortedCheckIns[0].date));
    const now = startOfDay(new Date());

    // Calculate total full weeks + current partial week
    const totalDays = differenceInDays(now, firstDate) + 1;
    const totalWeeks = Math.ceil(totalDays / 7);

    const weeks: WeeklyAverage[] = [];

    for (let i = 0; i < totalWeeks; i++) {
        const weekStart = addDays(firstDate, i * 7);
        const weekEnd = addDays(weekStart, 6); // 7 day window
        const weekNumber = i + 1;

        // Find check-ins in this window
        const weekCheckIns = sortedCheckIns.filter(c => {
            const d = new Date(c.date);
            return d >= weekStart && d < addDays(weekEnd, 1); // < next day start
        });

        // Calculate average weight
        let totalWeight = 0;
        let weightCount = 0;

        weekCheckIns.forEach(c => {
            if (c.morning_weight) {
                const w = parseFloat(c.morning_weight.toString());
                if (!isNaN(w) && w > 0) {
                    totalWeight += w;
                    weightCount++;
                }
            }
        });

        weeks.push({
            weekNumber,
            startDate: weekStart,
            endDate: weekEnd,
            averageWeight: weightCount > 0 ? parseFloat((totalWeight / weightCount).toFixed(2)) : null,
            weightCount,
            checkInCount: weekCheckIns.length
        });
    }

    return weeks.reverse(); // Newest weeks first
}

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Crown, Star, Shield, CalendarIcon } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { differenceInCalendarDays, format, parse, parseISO, isValid } from "date-fns";
import { formatDisplayDate } from "@/lib/date-utils";
import { packageEnd } from "@/lib/client-facts";
import { PACKAGE_LABEL, type PackageType } from "@/lib/packages";

export { PACKAGE_LABEL, type PackageType };

type Mode = 'claim' | 'edit' | 'renew' | 'restart';

const WORDS: Record<Mode, { title: string; confirm: string; saving: string }> = {
    claim: { title: 'Claim Client', confirm: 'Confirm & Claim', saving: 'Claiming...' },
    edit: { title: 'Edit Package', confirm: 'Update Package', saving: 'Updating...' },
    renew: { title: 'Renew package', confirm: 'Renew package', saving: 'Renewing…' },
    restart: { title: 'Start again', confirm: 'Start again', saving: 'Starting…' },
};

/** What is typed, as "2027-01-04"; null unless it is a whole date: "04-01-27" would be the year 27. */
const readDate = (text: string): string | null => {
    const parsed = /^\d{1,2}-\d{1,2}-\d{4}$/.test(text.trim()) ? parse(text.trim(), 'dd-MM-yyyy', new Date()) : null;
    return parsed && isValid(parsed) ? format(parsed, 'yyyy-MM-dd') : null;
};

interface PackageSelectDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConfirm: (packageType: PackageType, duration: number, startDate?: string) => void;
    isLoading?: boolean;
    clientName: string;
    /**
     * 'renew': the next term of a package, starting on `initialStartDate`, the day the current one ends.
     * 'restart': for someone without a coach who was in the program. `initialStartDate` is today, or the start of a package that isn't over.
     */
    mode?: Mode;
    /** Where the focus goes when the dialog closes, for a page that opens it without a trigger. */
    onCloseAutoFocus?: (event: Event) => void;
    initialPackage?: PackageType | null;
    initialDuration?: number | null;
    initialStartDate?: string | null;
}

export function PackageSelectDialog({
    open,
    onOpenChange,
    onConfirm,
    isLoading,
    clientName,
    mode = 'claim',
    initialPackage,
    initialDuration,
    initialStartDate,
    onCloseAutoFocus
}: PackageSelectDialogProps) {
    // Cast initialPackage to new type if it matches legacy strings, or default to 'standard'
    // This is a rough safety cast; ideally callers pass correct types.
    const safeInitialPackage = (
        ((initialPackage as string) === 'premium' ? 'elite' :
            (initialPackage as string) === 'intermediate' ? 'standard' :
                (initialPackage as string) === 'basic' ? 'beginner' :
                    initialPackage) as PackageType
    ) || 'standard';

    const [selectedPackage, setSelectedPackage] = useState<PackageType>(safeInitialPackage);
    const [selectedDuration, setSelectedDuration] = useState<number>(initialDuration || 3);
    const [selectedStartDate, setSelectedStartDate] = useState<string>(initialStartDate || '');
    // Separate state for the text input to allow free typing
    const [dateInputValue, setDateInputValue] = useState<string>(
        initialStartDate ? formatDisplayDate(initialStartDate) : ''
    );

    // What is wrong with the date is said once it has been left or confirmed, not while it is typed.
    const [dateLeft, setDateLeft] = useState(false);
    const dateInput = useRef<HTMLInputElement>(null);

    // Update state when open changes to true
    /* eslint-disable react-hooks/exhaustive-deps */
    const [prevOpen, setPrevOpen] = useState(open);
    if (open && !prevOpen) {
        setPrevOpen(true);
        setSelectedPackage(safeInitialPackage);
        setSelectedDuration(initialDuration || 3);
        setSelectedStartDate(initialStartDate || '');
        setDateInputValue(initialStartDate ? formatDisplayDate(initialStartDate) : '');
        setDateLeft(false);
    } else if (!open && prevOpen) {
        setPrevOpen(false);
    }

    // Handle date input change - allow free typing
    const handleDateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setDateInputValue(val);
        setDateLeft(false);
        const day = readDate(val);
        if (day) setSelectedStartDate(day);
    };

    // Handle blur - try to parse the date
    const handleDateInputBlur = () => {
        setDateLeft(true);
        if (!dateInputValue.trim()) setSelectedStartDate('');
        else if (readDate(dateInputValue)) setDateInputValue(formatDisplayDate(readDate(dateInputValue)));
    };

    // Both begin a new term from the last one: they need a start date, and keep the length there is.
    const newTerm = mode === 'renew' || mode === 'restart';

    const lastDay = mode === 'restart' ? packageEnd(selectedStartDate, selectedDuration) : null;
    const dateProblem = mode === 'claim' || !dateInputValue.trim() ? null
        : !readDate(dateInputValue) ? `Type the start date as DD-MM-YYYY, for example ${format(new Date(), 'dd-MM-yyyy')}.`
        : lastDay && differenceInCalendarDays(lastDay, new Date()) < 0 ? `A package of ${selectedDuration} ${selectedDuration === 1 ? 'month' : 'months'} from this day is over already. Choose a later one.`
        : null;

    const handleConfirm = () => {
        if (dateProblem) {
            setDateLeft(true);
            dateInput.current?.focus();
            return;
        }
        // A new term with the date field emptied would begin nothing.
        const startDate = selectedStartDate || (newTerm ? initialStartDate : '');
        onConfirm(selectedPackage, selectedDuration, startDate || undefined);
    };

    // The package they had goes on, unless a later start date is chosen.
    const began = mode === 'restart' && initialStartDate && differenceInCalendarDays(parseISO(initialStartDate), new Date()) < 0 ? parseISO(initialStartDate) : null;
    const ends = began && packageEnd(initialStartDate, initialDuration);
    const renewal = mode === 'renew' && initialStartDate ? parseISO(initialStartDate) : null;
    // Even a length there is no button for.
    const otherDuration = newTerm && initialDuration && initialDuration !== 3 && initialDuration !== 6 ? initialDuration : null;

    return (
        // Not closed while it saves: another client's dialog could take over the save that is running.
        <Dialog open={open} onOpenChange={(next) => { if (next || !isLoading) onOpenChange(next); }}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
                <DialogHeader>
                    <DialogTitle>
                        {WORDS[mode].title}: {clientName}
                    </DialogTitle>
                    <DialogDescription>
                        {mode === 'claim'
                            ? "Select a coaching package and duration for this client."
                            : mode === 'restart'
                                ? began && ends
                                    ? `Their last package isn’t over: it began on ${format(began, 'd MMM yyyy')} and ends on ${format(ends, 'd MMM yyyy')}. Keep this start date to go on with it, or choose a later one for a new package.`
                                    : "Choose the package and the day the new one starts."
                            : renewal
                                ? `The current package ${differenceInCalendarDays(renewal, new Date()) < 0 ? 'ended' : 'ends'} on ${format(renewal, 'd MMMM')}.`
                                : "Update the coaching package and duration."}
                    </DialogDescription>
                </DialogHeader>

                <div className="py-4 space-y-6">
                    <div className="space-y-3">
                        <Label className="text-xs font-semibold uppercase tracking-[0.4px] text-muted-foreground">Package Tier</Label>
                        <RadioGroup
                            value={selectedPackage}
                            onValueChange={(value) => setSelectedPackage(value as PackageType)}
                            className="space-y-3"
                        >
                            {/* Elite Package */}
                            <Label
                                htmlFor="elite"
                                className={cn(
                                    "flex items-center justify-between p-4 rounded-md border-2 cursor-pointer transition-all hover:bg-secondary",
                                    selectedPackage === 'elite'
                                        ? "border-gold bg-gold/5"
                                        : "border-border"
                                )}
                            >
                                <div className="flex items-center gap-3">
                                    <div className={cn(
                                        "p-2 rounded-full",
                                        selectedPackage === 'elite' ? "bg-gold text-background" : "bg-muted text-muted-foreground"
                                    )}>
                                        <Crown className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <div className="font-display text-base font-semibold">{PACKAGE_LABEL.elite}</div>
                                        <div className="text-xs text-muted-foreground">Full coaching suite + priority support</div>
                                    </div>
                                </div>
                                <RadioGroupItem value="elite" id="elite" className="text-gold border-gold" />
                            </Label>

                            {/* Standard Package */}
                            <Label
                                htmlFor="standard"
                                className={cn(
                                    "flex items-center justify-between p-4 rounded-md border-2 cursor-pointer transition-all hover:bg-secondary",
                                    selectedPackage === 'standard'
                                        ? "border-primary bg-primary/5"
                                        : "border-border"
                                )}
                            >
                                <div className="flex items-center gap-3">
                                    <div className={cn(
                                        "p-2 rounded-full",
                                        selectedPackage === 'standard' ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                                    )}>
                                        <Star className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <div className="font-display text-base font-semibold">{PACKAGE_LABEL.standard}</div>
                                        <div className="text-xs text-muted-foreground">Standard coaching + weekly check-ins</div>
                                    </div>
                                </div>
                                <RadioGroupItem value="standard" id="standard" />
                            </Label>

                            {/* Beginner Package */}
                            <Label
                                htmlFor="beginner"
                                className={cn(
                                    "flex items-center justify-between p-4 rounded-md border-2 cursor-pointer transition-all hover:bg-secondary",
                                    selectedPackage === 'beginner'
                                        ? "border-foreground/20 bg-muted"
                                        : "border-border"
                                )}
                            >
                                <div className="flex items-center gap-3">
                                    <div className={cn(
                                        "p-2 rounded-full",
                                        selectedPackage === 'beginner' ? "bg-foreground text-background" : "bg-muted text-muted-foreground"
                                    )}>
                                        <Shield className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <div className="font-display text-base font-semibold">{PACKAGE_LABEL.beginner}</div>
                                        <div className="text-xs text-muted-foreground">Access to plans + monthly review</div>
                                    </div>
                                </div>
                                <RadioGroupItem value="beginner" id="beginner" />
                            </Label>
                        </RadioGroup>
                    </div>

                    <div className="space-y-3">
                        <Label className="text-xs font-semibold uppercase tracking-[0.4px] text-muted-foreground">Duration</Label>
                        <RadioGroup
                            value={selectedDuration.toString()}
                            onValueChange={(value) => setSelectedDuration(parseInt(value))}
                            className="grid grid-cols-2 gap-4"
                        >
                            <Label
                                htmlFor="duration-3"
                                className={cn(
                                    "flex items-center justify-center p-4 rounded-md border-2 cursor-pointer transition-all hover:bg-secondary",
                                    selectedDuration === 3
                                        ? "border-primary bg-primary/5"
                                        : "border-border"
                                )}
                            >
                                <div className="text-center">
                                    <div className="font-display text-lg font-semibold">3 Months</div>
                                    <RadioGroupItem value="3" id="duration-3" className="sr-only" />
                                </div>
                            </Label>

                            <Label
                                htmlFor="duration-6"
                                className={cn(
                                    "flex items-center justify-center p-4 rounded-md border-2 cursor-pointer transition-all hover:bg-secondary",
                                    selectedDuration === 6
                                        ? "border-primary bg-primary/5"
                                        : "border-border"
                                )}
                            >
                                <div className="text-center">
                                    <div className="font-display text-lg font-semibold">6 Months</div>
                                    <RadioGroupItem value="6" id="duration-6" className="sr-only" />
                                </div>
                            </Label>
                            {otherDuration ? (
                                <Label
                                    htmlFor="duration-other"
                                    className={cn(
                                        "flex items-center justify-center p-4 rounded-md border-2 cursor-pointer transition-all hover:bg-secondary",
                                        selectedDuration === otherDuration
                                            ? "border-primary bg-primary/5"
                                            : "border-border"
                                    )}
                                >
                                    <div className="text-center">
                                        <div className="font-display text-lg font-semibold">{otherDuration} {otherDuration === 1 ? 'Month' : 'Months'}</div>
                                        <RadioGroupItem value={String(otherDuration)} id="duration-other" className="sr-only" />
                                    </div>
                                </Label>
                            ) : null}
                        </RadioGroup>
                    </div>

                    {/* Start Date - not asked when claiming */}
                    {mode !== 'claim' && (
                        <div className="space-y-3">
                            <Label className="text-xs font-semibold uppercase tracking-[0.4px] text-muted-foreground">{newTerm ? 'Start Date' : 'Start Date (Optional)'}</Label>
                            <div className="flex gap-2">
                                <input
                                    ref={dateInput}
                                    type="text"
                                    aria-invalid={dateLeft && dateProblem ? true : undefined}
                                    aria-describedby="start-date-help"
                                    placeholder="DD-MM-YYYY"
                                    value={dateInputValue}
                                    onChange={handleDateInputChange}
                                    onBlur={handleDateInputBlur}
                                    className="min-w-0 flex-1 rounded-md border border-input bg-sunken p-3 font-mono text-foreground shadow-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                />
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" size="icon" className="h-12 w-12 rounded-xl shrink-0" aria-label="Choose the start date">
                                            <CalendarIcon className="h-5 w-5" />
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-auto p-0" align="end">
                                        <Calendar
                                            mode="single"
                                            selected={selectedStartDate ? parse(selectedStartDate, 'yyyy-MM-dd', new Date()) : undefined}
                                            onSelect={(date) => {
                                                if (date && isValid(date)) {
                                                    setSelectedStartDate(format(date, 'yyyy-MM-dd'));
                                                    setDateInputValue(format(date, 'dd-MM-yyyy'));
                                                }
                                            }}
                                            initialFocus
                                        />
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <p id="start-date-help" role={dateLeft && dateProblem ? 'alert' : undefined} className={cn("text-xs", dateLeft && dateProblem ? "font-medium text-danger" : "text-muted-foreground")}>
                                {(dateLeft && dateProblem) || 'Type the date (DD-MM-YYYY) or click the calendar icon to select.'}
                            </p>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>Cancel</Button>
                    <Button onClick={handleConfirm} disabled={isLoading}>
                        {isLoading ? WORDS[mode].saving : WORDS[mode].confirm}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

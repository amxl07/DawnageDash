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
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { differenceInCalendarDays, format, parse, parseISO, isValid } from "date-fns";
import { formatDisplayDate } from "@/lib/date-utils";

export type PackageType = 'elite' | 'standard' | 'beginner';

/** The packages by the names the dialog gives them. */
export const PACKAGE_LABEL: Record<PackageType, string> = { elite: 'Elite Package', standard: 'Standard Package', beginner: 'Student Package' };

interface PackageSelectDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConfirm: (packageType: PackageType, duration: number, startDate?: string) => void;
    isLoading?: boolean;
    clientName: string;
    /** 'renew': the next term of a package, starting on `initialStartDate`, the day the current one ends. */
    mode?: 'claim' | 'edit' | 'renew';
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

    // Update state when open changes to true
    /* eslint-disable react-hooks/exhaustive-deps */
    const [prevOpen, setPrevOpen] = useState(open);
    if (open && !prevOpen) {
        setPrevOpen(true);
        setSelectedPackage(safeInitialPackage);
        setSelectedDuration(initialDuration || 3);
        setSelectedStartDate(initialStartDate || '');
        setDateInputValue(initialStartDate ? formatDisplayDate(initialStartDate) : '');
    } else if (!open && prevOpen) {
        setPrevOpen(false);
    }

    // Handle date input change - allow free typing
    const handleDateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value;
        setDateInputValue(val);

        // Try to parse when it looks like a complete DD-MM-YYYY date
        if (/^\d{2}-\d{2}-\d{4}$/.test(val)) {
            const parsed = parse(val, 'dd-MM-yyyy', new Date());
            if (isValid(parsed)) {
                setSelectedStartDate(format(parsed, 'yyyy-MM-dd'));
            }
        }
    };

    // Handle blur - try to parse the date
    const handleDateInputBlur = () => {
        if (!dateInputValue) {
            setSelectedStartDate('');
            return;
        }
        const parsed = parse(dateInputValue, 'dd-MM-yyyy', new Date());
        if (isValid(parsed)) {
            setSelectedStartDate(format(parsed, 'yyyy-MM-dd'));
            setDateInputValue(format(parsed, 'dd-MM-yyyy'));
        }
    };

    const handleConfirm = () => {
        // A renewal with the date field emptied would renew nothing.
        const startDate = selectedStartDate || (mode === 'renew' ? initialStartDate : '');
        onConfirm(selectedPackage, selectedDuration, startDate || undefined);
    };

    const renewal = mode === 'renew' && initialStartDate ? parseISO(initialStartDate) : null;
    // A renewal keeps the length there is, even one there is no button for.
    const otherDuration = mode === 'renew' && initialDuration && initialDuration !== 3 && initialDuration !== 6 ? initialDuration : null;

    return (
        // Not closed while it saves: another client's dialog could take over the save that is running.
        <Dialog open={open} onOpenChange={(next) => { if (next || !isLoading) onOpenChange(next); }}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
                <DialogHeader>
                    <DialogTitle>
                        {mode === 'claim' ? `Claim Client: ${clientName}` : mode === 'renew' ? `Renew package: ${clientName}` : `Edit Package: ${clientName}`}
                    </DialogTitle>
                    <DialogDescription>
                        {mode === 'claim'
                            ? "Select a coaching package and duration for this client."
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
                            <Label className="text-xs font-semibold uppercase tracking-[0.4px] text-muted-foreground">{mode === 'renew' ? 'Start Date' : 'Start Date (Optional)'}</Label>
                            <div className="flex gap-2">
                                <input
                                    type="text"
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
                            <p className="text-xs text-muted-foreground">Type the date (DD-MM-YYYY) or click the calendar icon to select.</p>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>Cancel</Button>
                    <Button onClick={handleConfirm} disabled={isLoading}>
                        {isLoading
                            ? (mode === 'claim' ? "Claiming..." : mode === 'renew' ? "Renewing…" : "Updating...")
                            : (mode === 'claim' ? "Confirm & Claim" : mode === 'renew' ? "Renew package" : "Update Package")}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

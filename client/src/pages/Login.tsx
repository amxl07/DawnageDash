import { useState, useEffect, useMemo } from "react";
import { useLocation } from "wouter";
import { AuthCard, PasswordInput } from "@/components/shell/AuthCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { Loader2, ArrowRight, ArrowLeft, Check, ChevronDown } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { allCountryCodes, getCodeByCountry } from "@/lib/countryCodes";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";

export default function Login() {
  const [, setLocation] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [selectedCountry, setSelectedCountry] = useState<typeof allCountryCodes[0] | null>(null);
  const [countryCode, setCountryCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [isCoachSignup, setIsCoachSignup] = useState(false);
  const [accessKey, setAccessKey] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");

  const [showVerificationMessage, setShowVerificationMessage] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);

  // Wizard Step: 1 for Identity, 2 for Security
  const [step, setStep] = useState(1);

  const { toast } = useToast();
  const { user, passwordRecoveryPending } = useAuth();

  // Memoized filtered countries for performance
  const filteredCountries = useMemo(() => {
    if (!countrySearch) return allCountryCodes;
    const search = countrySearch.toLowerCase();
    return allCountryCodes.filter(c =>
      c.country.toLowerCase().includes(search) ||
      c.code.includes(search)
    );
  }, [countrySearch]);

  useEffect(() => {
    if (user && passwordRecoveryPending) {
      setLocation("/reset-password");
    } else if (user && !showVerificationMessage && !passwordRecoveryPending) {
      setLocation("/");
    }
  }, [user, setLocation, showVerificationMessage, passwordRecoveryPending]);

  // Reset step when toggling between Login/Signup
  useEffect(() => {
    setStep(1);
    setShowVerificationMessage(false);
    setIsForgotPassword(false);
    setResetEmailSent(false);
  }, [isSignUp]);

  // The second click of a double click lands on the button that has just taken this one's place. Enter is a click of 0.
  const secondClick = (e: React.MouseEvent) => e.detail > 1;

  const handleNextStep = (e: React.MouseEvent) => {
    if (secondClick(e)) return;
    // Validate Step 1
    if (!fullName.trim()) {
      toast({ title: "Name required", description: "Please enter your full name", variant: "destructive" });
      return;
    }
    if (!selectedCountry) {
      toast({ title: "Country required", description: "Please select your country", variant: "destructive" });
      return;
    }
    if (!phoneNumber.trim()) {
      toast({ title: "Phone required", description: "Please enter your phone number", variant: "destructive" });
      return;
    }
    setStep(2);
  };

  const handleBack = (e: React.MouseEvent) => {
    if (!secondClick(e)) setStep(1);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast({ title: "Email required", description: "Please enter your email address", variant: "destructive" });
      return;
    }
    setIsLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setResetEmailSent(true);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to send reset email",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      if (isSignUp) {
        if (password.length < 6) throw new Error("Password must be at least 6 characters");
        if (password !== confirmPassword) throw new Error("Passwords do not match");

        const coachAccessKey = import.meta.env.VITE_COACH_ACCESS_KEY;
        if (isCoachSignup && (!coachAccessKey || accessKey !== coachAccessKey)) {
          throw new Error("Invalid Coach Access Key");
        }

        const fullPhoneNumber = `${countryCode}${phoneNumber}`;

        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              phone_number: fullPhoneNumber,
              country: selectedCountry?.country || '',
              role: isCoachSignup ? 'coach' : 'client',
            }
          }
        });

        if (error) throw error;

        toast({
          title: "Success! Please check your email.",
          description: isCoachSignup
            ? "We've sent a verification link. An admin will approve your coach access; until then you'll see the client view."
            : "We've sent a verification link to your inbox.",
        });

        setShowVerificationMessage(true);
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        toast({ title: "Welcome back!", description: "Successfully logged in." });
        setLocation("/");
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "An error occurred",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  // The two states that only say where to look.
  const backToSignIn = (onClick: () => void) => (
    <Button type="button" size="lg" onClick={onClick} className="w-full">Back to sign in</Button>
  );

  if (showVerificationMessage) {
    return (
      <AuthCard
        eyebrow="One more step"
        title="Check your email"
        subtitle={<>We've sent a verification link to <span className="font-semibold text-foreground">{email}</span>. Please check your inbox and confirm your email to access the dashboard.</>}
      >
        <div className="space-y-4">
          {backToSignIn(() => setIsSignUp(false))}
          <p className="text-center text-xs text-muted-foreground">
            Didn't receive the email? Check your spam folder or try signing up again.
          </p>
        </div>
      </AuthCard>
    );
  }

  if (resetEmailSent) {
    return (
      <AuthCard
        eyebrow="Forgotten password"
        title="Check your email"
        subtitle={<>We've sent a password reset link to <span className="font-semibold text-foreground">{email}</span>. Click the link in the email to set a new password.</>}
      >
        <div className="space-y-4">
          {backToSignIn(() => { setIsForgotPassword(false); setResetEmailSent(false); })}
          <p className="text-center text-xs text-muted-foreground">
            Didn't receive the email? Check your spam folder or try again.
          </p>
        </div>
      </AuthCard>
    );
  }

  const mismatch = !!confirmPassword && password !== confirmPassword;

  return (
    <AuthCard
      eyebrow={isForgotPassword ? "Forgotten password" : isSignUp ? `Step ${step} of 2` : "Your account"}
      title={isForgotPassword ? "Reset password" : isSignUp ? (step === 1 ? "Let's get started" : "Secure your account") : "Welcome back"}
      subtitle={isForgotPassword
        ? "Enter your email and we'll send you a reset link"
        : isSignUp
          ? (step === 1 ? "Tell us a bit about yourself" : "Create your credentials")
          : "Enter your credentials to access your account"}
      footer={!isForgotPassword && (
        <Button type="button" variant="ghost" onClick={() => setIsSignUp(!isSignUp)} className="h-auto w-full whitespace-normal font-sans font-medium">
          <span>
            {isSignUp ? "Already have an account?" : "New to Dawnage?"}{" "}
            <span className="font-semibold text-brand-ink">{isSignUp ? "Sign in" : "Create an account"}</span>
          </span>
        </Button>
      )}
    >
      {isSignUp && !isForgotPassword && (
        <Tabs
          defaultValue="client"
          value={isCoachSignup ? "coach" : "client"}
          onValueChange={(v) => setIsCoachSignup(v === "coach")}
          className="w-full"
        >
          <TabsList aria-label="Account type" className="grid h-auto w-full grid-cols-2">
            <TabsTrigger value="client" className="min-h-11">Client</TabsTrigger>
            <TabsTrigger value="coach" className="min-h-11">Coach</TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      <form onSubmit={isForgotPassword ? handleForgotPassword : handleSubmit}>
        {isForgotPassword && !isSignUp ? (
          <div key="forgot" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <Button type="submit" size="lg" disabled={isLoading} className="w-full">
              {isLoading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                  Sending...
                </>
              ) : (
                "Send reset link"
              )}
            </Button>

            <Button type="button" variant="ghost" onClick={() => setIsForgotPassword(false)} className="w-full text-muted-foreground">
              <ArrowLeft aria-hidden />
              Back to sign in
            </Button>
          </div>
        ) : isSignUp && step === 1 ? (
          <div key="step1" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">Full name</Label>
              <Input
                id="fullName"
                autoComplete="name"
                placeholder="John Doe"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoFocus
              />
            </div>

            {/* Country Selection - Searchable Combobox */}
            <div className="space-y-2">
              <Label htmlFor="country">Country</Label>
              <Popover open={countryOpen} onOpenChange={setCountryOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="country"
                    variant="outline"
                    role="combobox"
                    aria-expanded={countryOpen}
                    className="w-full justify-between rounded-md border-input bg-sunken px-4 font-sans text-base font-normal shadow-sunken md:text-sm"
                  >
                    {selectedCountry ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="text-xl">{selectedCountry.flag}</span>
                        <span className="truncate font-medium">{selectedCountry.country}</span>
                        <span className="text-muted-foreground text-sm">({selectedCountry.code})</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Select your country...</span>
                    )}
                    <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0 rounded-md" align="start">
                  <Command>
                    <CommandInput
                      placeholder="Search country or code..."
                      value={countrySearch}
                      onValueChange={setCountrySearch}
                      className="h-11"
                    />
                    <CommandList className="max-h-[280px]">
                      <CommandEmpty>No country found.</CommandEmpty>
                      <CommandGroup>
                        {filteredCountries.slice(0, 50).map((item) => (
                          <CommandItem
                            key={`${item.country}-${item.code}`}
                            value={`${item.country} ${item.code}`}
                            onSelect={() => {
                              setSelectedCountry(item);
                              setCountryCode(item.code);
                              setCountryOpen(false);
                              setCountrySearch("");
                            }}
                            className="flex min-h-11 items-center gap-3 px-3 py-2.5 cursor-pointer"
                          >
                            <span className="text-xl">{item.flag}</span>
                            <span className="flex-1 font-medium">{item.country}</span>
                            <span className="text-muted-foreground text-sm font-mono">{item.code}</span>
                            <Check
                              className={cn(
                                "ml-auto h-4 w-4",
                                selectedCountry?.country === item.country
                                  ? "opacity-100 text-primary"
                                  : "opacity-0"
                              )}
                            />
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">WhatsApp number</Label>
              <div className="flex gap-2">
                {/* Country Code Edit - Auto populated but editable */}
                <Input
                  aria-label="Country code"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-[72px] shrink-0 px-2 text-center font-mono"
                  placeholder="+00"
                />
                <Input
                  id="phone"
                  type="tel"
                  autoComplete="tel-national"
                  placeholder="Enter your number"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value.replace(/\D/g, ''))}
                  className="min-w-0 flex-1 px-3"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                We'll use this to connect you with your AI coach on WhatsApp
              </p>
            </div>

            <Button type="button" size="lg" onClick={handleNextStep} className="w-full">
              Continue <ArrowRight aria-hidden />
            </Button>
          </div>
        ) : (
          // Step 2 or Login View
          <div key="step2" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus={!isSignUp}
              />
            </div>

            <div className="space-y-2">
              <div className="flex min-h-5 items-center justify-between">
                <Label htmlFor="password">Password</Label>
                {!isSignUp && (
                  <button type="button" onClick={() => setIsForgotPassword(true)} className="-my-3 inline-flex min-h-11 min-w-11 items-center justify-end rounded-full text-sm font-semibold text-brand-ink underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Forgot?</button>
                )}
              </div>
              <PasswordInput
                id="password"
                autoComplete={isSignUp ? "new-password" : "current-password"}
                visible={showPassword}
                onToggle={() => setShowPassword(!showPassword)}
                placeholder={isSignUp ? "Create a password" : "Enter your password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>

            {isSignUp && (
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  aria-invalid={mismatch || undefined}
                  aria-describedby={mismatch ? "confirm-error" : undefined}
                  required
                  minLength={6}
                />
                {mismatch && (
                  <p id="confirm-error" className="text-xs font-medium text-danger">Passwords do not match</p>
                )}
              </div>
            )}

            {isSignUp && isCoachSignup && (
              <div className="space-y-2 rounded-md bg-secondary p-4">
                <Label htmlFor="accessKey">Coach access key</Label>
                <Input
                  id="accessKey"
                  type="password"
                  placeholder="Verification Key"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  required
                />
              </div>
            )}

            <div className="flex gap-3">
              {isSignUp && (
                <Button type="button" variant="secondary" size="lg" onClick={handleBack} className="w-12 shrink-0 px-0" title="Back" aria-label="Back">
                  <ArrowLeft aria-hidden />
                </Button>
              )}
              <Button
                type="submit"
                size="lg"
                className="min-w-0 flex-1"
                onClick={(e) => { if (isSignUp && secondClick(e)) e.preventDefault(); }}
                disabled={isLoading || (isSignUp && password !== confirmPassword)}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                    Processing...
                  </>
                ) : (
                  isSignUp ? "Create my account" : "Sign in to Dawnage"
                )}
              </Button>
            </div>
          </div>
        )}
      </form>
    </AuthCard>
  );
}

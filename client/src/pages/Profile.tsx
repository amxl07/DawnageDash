import { useState, useEffect, useId, useRef, type ChangeEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD, CardError } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { dismissAbout, useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QuestionnaireWizard } from "@/components/QuestionnaireWizard";

import { answerText, parseAnswers, changedAnswers, hasAnswer } from '@/lib/questionnaire-data';
import { profileSettled, saveClientProfile } from '@/lib/client-profile-save';
import { firstName, packageDates } from '@/lib/client-facts';
import { sameSignIn } from '@/lib/signed-in';
import { withinTime } from '@/lib/time-limit';
import { useInView } from '@/hooks/useInView';
import { cn } from '@/lib/utils';

/** The assessment's other health questions. A client may have answered these and left their medical conditions empty. */
const HEALTH_QUESTIONS = [['q62', 'Current health issues'], ['q61', 'Hormonal or vitamin deficiencies'], ['q68', 'Medications']];

export default function Profile() {
  const { user, viewedUserId } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const inView = useInView();
  const [isEditing, setIsEditing] = useState(false);
  const [tab, setTab] = useState("details");
  /** The assessment's sections to open with it; unset, its first. Cleared on the way back, not on every change: focusing a tab selects it too. */
  const [openSections, setOpenSections] = useState<string[]>();
  const assessmentTab = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  /** Which of those are answered. Only shown: the answers are read on the Assessment tab. */
  const [healthAnswered, setHealthAnswered] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const targetUserId = viewedUserId || user?.id;

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    country: "",
    timezone: "",
    goal: "",
    injuries: "",
    allergies: "",
    workoutDays: "",
    medicalCondition: "",
    joined: "",
    startDate: "",
    packageEndDate: "", // Calculated
  });

  const baseline = useRef(formData);
  /** Cancel is reading the profile again: the button that had the focus is gone until it is read. */
  const focusEdit = useRef(false);
  const identity = useRef(targetUserId);
  const epoch = useRef(0);
  if (identity.current !== targetUserId) { identity.current = targetUserId; epoch.current++; focusEdit.current = false; }
  const [loadError,setLoadError] = useState(false);
  const [loadAttempt,setLoadAttempt] = useState(0);
  const [ready,setReady] = useState(false);
  /** A save failed since the last read: part of it may be in the database, so `baseline` can't be trusted. */
  const saveFailed = useRef(false);
  useEffect(() => {
    if (!ready || !focusEdit.current) return;
    focusEdit.current = false;
    if (document.activeElement === document.body) editButton.current?.focus();   // not if they have gone on to something else
  }, [ready]);
  // Fetch user profile data from DB and questionnaire
  useEffect(() => {
    async function fetchProfile() {
      if (!targetUserId) return;
      const generation = ++epoch.current;
      const active = () => identity.current === targetUserId && epoch.current === generation;
      setReady(false); setLoadError(false); setIsEditing(false); setIsLoading(false); setTab("details"); setOpenSections(undefined);
      saveFailed.current = false;
      try {
        // A save that is still on its way for this person comes first: before that, half of it can be read.
        await withinTime(10_000, () => profileSettled(targetUserId));
        // Fetch user data
        const { data, error } = await supabase
          .from('users')
          .select('*')
          .eq('id', targetUserId)
          .single();

        if (!active()) return;
        if (error || !data) throw error ?? new Error('Profile missing');

        // Fetch questionnaire data
        const { data: questionnaireData, error: assessmentError } = await supabase
          .from('onboarding_questionnaire')
          .select('answers')
          .eq('user_id', targetUserId)
          .order('created_at', { ascending: false }).limit(1);   // no unique key on user_id: take the latest row

        if (!active()) return;
        if (assessmentError) throw assessmentError;
        const questionnaireAnswers = parseAnswers(questionnaireData?.[0]?.answers);

        if (data) {
          const profileData = data.profile_data || {};

          // @ts-ignore
          const pkgStart = data.package_start_date;
          // @ts-ignore
          const dates = packageDates(pkgStart, data.package_duration);

          // Sync logic: prefer questionnaire answers, fallback to profile_data
          const next = {
            ...baseline.current,
            name: data.full_name || "",
            email: data.email || "",
            phone: data.phone_number || "",
            country: data.country || "",
            timezone: profileData.timezone || "",
            goal: answerText(questionnaireAnswers,'q14',profileData.goal),
            injuries: answerText(questionnaireAnswers,'q56',profileData.injuries),
            allergies: answerText(questionnaireAnswers,'q64',profileData.allergies),
            workoutDays: answerText(questionnaireAnswers,'q33',profileData.workoutDays),
            medicalCondition: profileData.medicalCondition || "",
            joined: data.created_at ? format(new Date(data.created_at), "d MMM yyyy") : "",
            startDate: dates.start,
            packageEndDate: dates.end,
          };
          setHealthAnswered(HEALTH_QUESTIONS.filter(([id]) => hasAnswer(questionnaireAnswers[id])).map(([, label]) => label));
          baseline.current = next; setFormData(next); setReady(true);
        }
      } catch (err) {
        if (active()) setLoadError(true);
      }
    }

    void fetchProfile();
    return () => { epoch.current++; };
  }, [targetUserId,loadAttempt]);

  const handleSave = async () => {
    if (!targetUserId || !ready || isLoading) return;
    const userId = targetUserId; const generation = epoch.current;
    // Whether this form is still there, and whether anyone sees it. The save itself doesn't depend on either.
    const mounted = () => identity.current === userId && epoch.current === generation;
    const seen = () => mounted() && inView();
    const signedIn = sameSignIn();
    const snapshot = {...formData}; const before = baseline.current;
    const overlap = (form: typeof formData) => ({q14:form.goal,q56:form.injuries,q64:form.allergies,q33:form.workoutDays});
    const extra = (form: typeof formData) => ({timezone:form.timezone,goal:form.goal,injuries:form.injuries,allergies:form.allergies,workoutDays:form.workoutDays,medicalCondition:form.medicalCondition});
    setIsLoading(true);
    try {
      await saveClientProfile(userId, {
        ownName: !viewedUserId && snapshot.name !== before.name ? snapshot.name : undefined,
        fields: changedAnswers({full_name:before.name,phone_number:before.phone,country:before.country},{full_name:snapshot.name,phone_number:snapshot.phone,country:snapshot.country}),
        data: changedAnswers(extra(before),extra(snapshot)),
        answers: changedAnswers(overlap(before),overlap(snapshot)),
      }, queryClient);
      dismissAbout(`profile:${userId}`);
      if (mounted()) { baseline.current=snapshot; saveFailed.current=false; setIsEditing(false); }
      if (seen()) toast({title:'Saved',description:'Profile saved to your account.'});
    } catch {
      if (mounted()) saveFailed.current = true;
      if (seen()) toast({title:'Could not finish saving',description:'Your edits are still here. Retry to finish updating your profile and assessment.',variant:'destructive'});
      else {
        const whose = !signedIn() ? 'a' : viewedUserId ? `${firstName(snapshot.name) ?? 'the client'}'s` : 'your';
        const warnings = snapshot.allergies !== before.allergies ? 'Allergy warnings may still use the old answer. ' : '';
        toast({about:`profile:${userId}`,title:`Couldn't finish saving ${whose} profile.`,description:`${warnings}Open Profile again, enter the changes and save.`,variant:'destructive',duration:Infinity});
      }
    } finally { if (mounted()) setIsLoading(false); }
  };

  // Writes nothing. After a failed save it reads the profile again, to show what was in fact saved.
  const cancel = () => {
    setFormData(baseline.current); setIsEditing(false); editButton.current?.focus();
    if (saveFailed.current) { focusEdit.current = true; setLoadAttempt(n => n + 1); }
  };

  // In a client's workspace it is as wide as their header and the other tabs.
  const width = viewedUserId ? undefined : "max-w-4xl";

  if (loadError) return <CardError className={width} what="this profile" onRetry={()=>setLoadAttempt(n=>n+1)} />;
  if (!ready) return (
    <div role="status" aria-label="Loading profile" className={cn(width, "space-y-4")}>
      <Skeleton className="h-11 w-40 bg-secondary" />
      {[4, 5, 3].map((rows, i) => (
        <div key={i} className={CARD}>
          <Skeleton className="h-6 w-1/3 bg-secondary" />
          {Array.from({ length: rows }, (_, n) => <Skeleton key={n} className="mt-3 h-8 w-full bg-secondary" />)}
        </div>
      ))}
    </div>
  );

  // A client's page has their header card above it, so there the title is a section's. A coach or admin reads about them.
  const Title = viewedUserId ? 'h2' : 'h1';
  const Group = viewedUserId ? 'h3' : 'h2';
  const owner = viewedUserId ? firstName(baseline.current.name) ?? 'The client' : undefined;

  const field = (key: TextField, extra?: { multiline?: boolean }) => {
    const Box = extra?.multiline ? Textarea : Input;
    return isEditing ? (
      <Box
        id={key}
        value={formData[key]}
        onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFormData({ ...formData, [key]: e.target.value })}
        data-testid={`input-${key}`}
      />
    ) : <Value text={formData[key]} />;
  };
  const labelFor = (key: string) => (isEditing ? key : undefined);

  return (
    <div className={cn(width, "space-y-4")}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Title className={cn("font-display text-foreground", viewedUserId ? "text-[21px] font-medium leading-7" : "text-[28px] font-semibold leading-[34px]")} data-testid="text-profile-title">Profile</Title>
          {viewedUserId ? null : <p className="mt-1 text-sm text-muted-foreground">Manage your personal information and complete your onboarding assessment</p>}
        </div>
        {tab === "details" ? (
          <div className="flex flex-wrap gap-2">
            {isEditing ? <Button type="button" variant="outline" onClick={cancel} disabled={isLoading}>Cancel</Button> : null}
            <Button
              ref={editButton}
              onClick={() => isEditing ? handleSave() : setIsEditing(true)}
              data-testid="button-edit-profile"
              disabled={isLoading}
            >
              {isLoading ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {isEditing ? 'Save changes' : 'Edit profile'}
            </Button>
          </div>
        ) : null}
      </div>

      <Tabs value={tab} onValueChange={(next) => { if (next === "details") setOpenSections(undefined); setTab(next); }}>
        <TabsList className="h-auto max-w-full">
          <TabsTrigger value="details" className="min-h-11 sm:min-h-9">Basic details</TabsTrigger>
          <TabsTrigger ref={assessmentTab} value="questionnaire" className="min-h-11 sm:min-h-9">Assessment</TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="mt-4 space-y-4">
          <Card title="Contact" heading={Group}>
            <Row label="Full name" htmlFor={labelFor("name")}>{field("name")}</Row>
            <Row label="Email"><Value text={formData.email} /></Row>
            <Row label="Phone number" htmlFor={labelFor("phone")}>{field("phone")}</Row>
            <Row label="Country" htmlFor={labelFor("country")}>{field("country")}</Row>
          </Card>

          <Card title="Goals and health" heading={Group}>
            <Row label="Primary goal" htmlFor={labelFor("goal")}>{field("goal", { multiline: true })}</Row>
            <Row label="Injuries" htmlFor={labelFor("injuries")}>{field("injuries", { multiline: true })}</Row>
            <Row label="Medical conditions" htmlFor={labelFor("medicalCondition")}>
              {field("medicalCondition", { multiline: true })}
              {healthAnswered.length ? (
                <div className="mt-2">
                  <p className="text-muted-foreground">The assessment also answers: {healthAnswered.join(", ")}.</p>
                  <Button type="button" variant="ghost" className="-ml-3 min-h-11 px-3 text-brand-ink underline underline-offset-2" onClick={() => { setOpenSections(["health_medical"]); setTab("questionnaire"); assessmentTab.current?.focus(); }}>Open assessment</Button>
                </div>
              ) : null}
            </Row>
            <Row label="Food allergies" htmlFor={labelFor("allergies")}>{field("allergies", { multiline: true })}</Row>
            <Row label="Workout days per week" htmlFor={labelFor("workoutDays")}>
              {isEditing ? (
                <Select value={formData.workoutDays} onValueChange={(val) => setFormData({ ...formData, workoutDays: val })}>
                  <SelectTrigger id="workoutDays" data-testid="input-workoutDays">
                    <SelectValue placeholder="Select workout days" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1-2 days">1-2 days</SelectItem>
                    <SelectItem value="3-4 days">3-4 days</SelectItem>
                    <SelectItem value="5-6 days">5-6 days</SelectItem>
                    <SelectItem value="Every day">Every day</SelectItem>
                  </SelectContent>
                </Select>
              ) : <Value text={formData.workoutDays} />}
            </Row>
          </Card>

          <Card title="Program" heading={Group}>
            <Row label="Joined"><Value text={formData.joined} /></Row>
            <Row label="Start date"><Value text={formData.startDate} /></Row>
            <Row label="End date"><Value text={formData.packageEndDate} /></Row>
          </Card>
        </TabsContent>

        <TabsContent value="questionnaire" className="mt-4">
          <QuestionnaireWizard owner={owner} open={openSections} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

type TextField = "name" | "phone" | "country" | "goal" | "injuries" | "medicalCondition" | "allergies";

function Card({ title, heading: Heading, children }: { title: string; heading: "h2" | "h3"; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={CARD}>
      <Heading id={id} className="mb-1 font-display text-lg font-medium leading-6 text-foreground">{title}</Heading>
      <dl className="divide-y divide-border">{children}</dl>
    </section>
  );
}

/** One fact: the label beside its value, above it on a phone. With `htmlFor` the value's place holds that input. */
function Row({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
      <dt className={cn("text-[13px] leading-5 text-muted-foreground", htmlFor && "sm:pt-3")}>
        {htmlFor ? <Label htmlFor={htmlFor} className="text-[13px] font-normal">{label}</Label> : label}
      </dt>
      <dd className="min-w-0 text-sm leading-5 text-foreground">{children}</dd>
    </div>
  );
}

function Value({ text }: { text: string }) {
  return text.trim()
    ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</span>
    : <span className="text-muted-foreground">Not filled in</span>;
}

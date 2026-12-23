import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { User, Mail, Phone, MapPin, Target, Calendar, Activity, Loader2, AlertCircle, Dumbbell, HeartPulse } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { dismissAbout, useToast } from "@/hooks/use-toast";
import { formatDisplayDate } from "@/lib/date-utils";
import { format } from "date-fns";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QuestionnaireWizard } from "@/components/QuestionnaireWizard";

import { answerText, parseAnswers, changedAnswers, hasAnswer } from '@/lib/questionnaire-data';
import { profileSettled, saveClientProfile } from '@/lib/client-profile-save';
import { firstName } from '@/lib/client-facts';
import { sameSignIn } from '@/lib/signed-in';
import { withinTime } from '@/lib/time-limit';
import { useInView } from '@/hooks/useInView';

/** The assessment's other health questions. A client may have answered these and left their medical conditions empty. */
const HEALTH_QUESTIONS = [['q62', 'Current health issues'], ['q61', 'Hormonal or vitamin deficiencies'], ['q68', 'Medications']];

export default function Profile() {
  const { user, viewedUserId } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const inView = useInView();
  const [isEditing, setIsEditing] = useState(false);
  const [tab, setTab] = useState("details");
  const assessmentTab = useRef<HTMLButtonElement>(null);
  /** Which of those are answered. Only shown: the answers are read on the Detailed Assessment tab. */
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
  const identity = useRef(targetUserId);
  const epoch = useRef(0);
  if (identity.current !== targetUserId) { identity.current = targetUserId; epoch.current++; }
  const [loadError,setLoadError] = useState(false);
  const [loadAttempt,setLoadAttempt] = useState(0);
  const [ready,setReady] = useState(false);
  // Fetch user profile data from DB and questionnaire
  useEffect(() => {
    async function fetchProfile() {
      if (!targetUserId) return;
      const generation = ++epoch.current;
      const active = () => identity.current === targetUserId && epoch.current === generation;
      setReady(false); setLoadError(false); setIsEditing(false); setIsLoading(false); setTab("details");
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

          // Calculate End Date
          let endDateStr = "";
          // @ts-ignore
          const pkgStart = data.package_start_date;
          // @ts-ignore
          const pkgDuration = data.package_duration;

          if (pkgStart && pkgDuration) {
            const start = new Date(pkgStart);
            const end = new Date(start.setMonth(start.getMonth() + pkgDuration));
            endDateStr = formatDisplayDate(end);
          }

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
            joined: data.created_at ? format(new Date(data.created_at), "d MMMM yyyy") : "",
            startDate: formatDisplayDate(pkgStart),
            packageEndDate: endDateStr,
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
      if (mounted()) { baseline.current=snapshot; setIsEditing(false); }
      if (seen()) toast({title:'Saved',description:'Profile saved to your account.'});
    } catch {
      if (seen()) toast({title:'Could not finish saving',description:'Your edits are still here. Retry to finish updating your profile and assessment.',variant:'destructive'});
      else {
        const whose = !signedIn() ? 'a' : viewedUserId ? `${firstName(snapshot.name) ?? 'the client'}'s` : 'your';
        const warnings = snapshot.allergies !== before.allergies ? 'Allergy warnings may still use the old answer. ' : '';
        toast({about:`profile:${userId}`,title:`Couldn't finish saving ${whose} profile.`,description:`${warnings}Open Profile again, enter the changes and save.`,variant:'destructive',duration:Infinity});
      }
    } finally { if (mounted()) setIsLoading(false); }
  };

  if (loadError) return <Card className="p-6"><p>Could not load your profile.</p><Button onClick={()=>setLoadAttempt(n=>n+1)}>Retry</Button></Card>;
  if (!ready) return <p>Loading profile…</p>;

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl md:text-4xl font-bold mb-2" data-testid="text-profile-title">Client Profile</h1>
        <p className="text-sm md:text-base text-muted-foreground">Manage your personal information and complete your onboarding assessment</p>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="grid w-full grid-cols-2 mb-8 rounded-xl p-1 h-auto bg-muted/50">
          <TabsTrigger value="details" className="rounded-lg py-3 text-base">Basic Details</TabsTrigger>
          <TabsTrigger ref={assessmentTab} value="questionnaire" className="rounded-lg py-3 text-base">Detailed Assessment</TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="space-y-8">
          <div className="flex justify-end mb-4">
            <Button
              onClick={() => isEditing ? handleSave() : setIsEditing(true)}
              className="rounded-xl"
              data-testid="button-edit-profile"
              disabled={isLoading}
            >
              {isLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              {isEditing ? 'Save Changes' : 'Edit Profile'}
            </Button>
          </div>

          <Card className="p-4 sm:p-8 rounded-2xl">
            <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6 mb-6 sm:mb-8 text-center sm:text-left">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <User className="w-8 h-8 sm:w-12 sm:h-12 text-primary" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-bold mb-1">{formData.name || "User"}</h2>
              </div>
            </div>

            <Separator className="mb-8" />

            <div className="space-y-8">
              <div>
                <h3 className="text-lg font-semibold mb-4 uppercase text-xs tracking-wide text-muted-foreground">Contact Information</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="name">Full Name</Label>
                    <div className="flex items-center gap-3">
                      <User className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Input
                          id="name"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          className="rounded-xl flex-1"
                          data-testid="input-name"
                        />
                      ) : (
                        <span className="text-foreground">{formData.name || "-"}</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <div className="flex items-center gap-3">
                      <Mail className="w-5 h-5 text-muted-foreground" />
                      <span className="text-foreground">{formData.email}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone Number</Label>
                    <div className="flex items-center gap-3">
                      <Phone className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Input
                          id="phone"
                          value={formData.phone}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          className="rounded-xl flex-1"
                          data-testid="input-phone"
                        />
                      ) : (
                        <span className="text-foreground">{formData.phone || "-"}</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="country">Country</Label>
                    <div className="flex items-center gap-3">
                      <MapPin className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Input
                          id="country"
                          value={formData.country}
                          onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                          className="rounded-xl flex-1"
                          data-testid="input-country"
                        />
                      ) : (
                        <span className="text-foreground">{formData.country || "-"}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              <div>
                <h3 className="text-lg font-semibold mb-4 uppercase text-xs tracking-wide text-muted-foreground">Fitness Information</h3>
                <div className="grid grid-cols-1 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="goal">Primary Goal</Label>
                    <div className="flex items-center gap-3">
                      <Target className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Textarea
                          id="goal"
                          value={formData.goal}
                          onChange={(e) => setFormData({ ...formData, goal: e.target.value })}
                          className="rounded-xl flex-1"
                          data-testid="input-goal"
                        />
                      ) : (
                        <span className="text-foreground">{formData.goal}</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="injuries">Injuries</Label>
                    <div className="flex items-center gap-3">
                      <Activity className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Textarea
                          id="injuries"
                          value={formData.injuries}
                          onChange={(e) => setFormData({ ...formData, injuries: e.target.value })}
                          className="rounded-xl flex-1"
                          data-testid="input-injuries"
                        />
                      ) : (
                        <span className="text-foreground">{formData.injuries}</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="medicalCondition">Medical conditions</Label>
                    <div className="flex items-center gap-3">
                      <HeartPulse className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Textarea
                          id="medicalCondition"
                          value={formData.medicalCondition}
                          onChange={(e) => setFormData({ ...formData, medicalCondition: e.target.value })}
                          className="rounded-xl flex-1"
                          data-testid="input-medicalCondition"
                        />
                      ) : (
                        <span className="text-foreground">{formData.medicalCondition || "Not filled in"}</span>
                      )}
                    </div>
                    {healthAnswered.length ? (
                      <div className="pl-8 text-sm">
                        <p className="text-muted-foreground">The assessment also answers: {healthAnswered.join(", ")}.</p>
                        <Button type="button" variant="ghost" className="-ml-3 min-h-11 px-3 text-brand-ink underline underline-offset-2" onClick={() => { setTab("questionnaire"); assessmentTab.current?.focus(); }}>Open Detailed Assessment</Button>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="allergies">Food Allergies</Label>
                    <div className="flex items-center gap-3">
                      <AlertCircle className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Textarea
                          id="allergies"
                          value={formData.allergies}
                          onChange={(e) => setFormData({ ...formData, allergies: e.target.value })}
                          className="rounded-xl flex-1"
                          data-testid="input-allergies"
                        />
                      ) : (
                        <span className="text-foreground">{formData.allergies || "None reported"}</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="workoutDays">Workout Days Per Week</Label>
                    <div className="flex items-center gap-3">
                      <Dumbbell className="w-5 h-5 text-muted-foreground" />
                      {isEditing ? (
                        <Select value={formData.workoutDays} onValueChange={(val) => setFormData({ ...formData, workoutDays: val })}>
                          <SelectTrigger className="rounded-xl flex-1" data-testid="input-workoutDays">
                            <SelectValue placeholder="Select workout days" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1-2 days">1-2 days</SelectItem>
                            <SelectItem value="3-4 days">3-4 days</SelectItem>
                            <SelectItem value="5-6 days">5-6 days</SelectItem>
                            <SelectItem value="Every day">Every day</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-foreground">{formData.workoutDays || "-"}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              <div>
                <h3 className="text-lg font-semibold mb-4 uppercase text-xs tracking-wide text-muted-foreground">Program Details</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="joined">Joined</Label>
                    <div className="flex items-center gap-3">
                      <Calendar className="w-5 h-5 text-muted-foreground" />
                      <span className="text-foreground">{formData.joined || "—"}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="startDate">Start Date</Label>
                    <div className="flex items-center gap-3">
                      <Calendar className="w-5 h-5 text-muted-foreground" />
                      <span className="text-foreground">{formData.startDate}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="packageEnd">End Date</Label>
                    <div className="flex items-center gap-3">
                      <Calendar className="w-5 h-5 text-muted-foreground" />
                      <span className="text-foreground">{formData.packageEndDate || "-"}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="questionnaire">
          <QuestionnaireWizard />
        </TabsContent>
      </Tabs>
    </div>
  );
}

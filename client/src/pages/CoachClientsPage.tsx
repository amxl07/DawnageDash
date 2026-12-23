import { useAuth } from "@/contexts/AuthContext";
import { useCoachRosterData } from "@/hooks/useCoachRoster";
import { useClientChanges } from "@/hooks/useClientChanges";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users } from "lucide-react";
import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { PackageSelectDialog, PackageType } from "@/components/PackageSelectDialog";
import { CoachClientTable } from "@/components/CoachClientTable";
import { ClientDetailsSheet } from "@/components/ClientDetailsSheet";
import { mapLegacyPackage } from "@/lib/coach-utils";
import { clientPath } from "@/lib/client-routes";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function CoachClientsPage() {
  const { user, viewedCoachId } = useAuth();
  const effectiveCoachId = viewedCoachId || user?.id || null;
  const { savePackage, unassign, saveNote } = useClientChanges();
  const [, setLocation] = useLocation();

  // Sheet state
  const [sheetClient, setSheetClient] = useState<any>(null);
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  // Edit package state
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editClientId, setEditClientId] = useState<string | null>(null);
  const [editClientName, setEditClientName] = useState("");
  const [editInitialValues, setEditInitialValues] = useState<{
    package: PackageType;
    duration: number;
    startDate?: string | null;
  } | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  // Unassign state
  const [clientToUnassign, setClientToUnassign] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isUnassignDialogOpen, setIsUnassignDialogOpen] = useState(false);
  const [isUnassigning, setIsUnassigning] = useState(false);

  const roster = useCoachRosterData(effectiveCoachId);
  const { data: clients, isLoading: clientsLoading } = roster.clients;
  const checkInsData = roster.checkIns.data;
  const weeklyData = roster.weekly.data;
  const measurementsData = roster.measurements.data;
  const progressPhotosData = roster.photos.data;

  // Coach notes state
  const [savingNoteFor, setSavingNoteFor] = useState<string | null>(null);

  const handleSaveNote = async (clientId: string, note: string) => {
    setSavingNoteFor(clientId);
    await saveNote(clientId, note);
    setSavingNoteFor(null);
  };

  // Group check-ins by user_id
  const checkInsByClient = useMemo(() => {
    const map: Record<string, any[]> = {};
    (checkInsData || []).forEach((c: any) => {
      if (!map[c.user_id]) map[c.user_id] = [];
      map[c.user_id].push(c);
    });
    return map;
  }, [checkInsData]);

  const weeklyByClient = useMemo(() => {
    const map: Record<string, any[]> = {};
    (weeklyData || []).forEach((w: any) => {
      if (!map[w.user_id]) map[w.user_id] = [];
      map[w.user_id].push(w);
    });
    return map;
  }, [weeklyData]);

  const measurementsByClient = useMemo(() => {
    const map: Record<string, any[]> = {};
    (measurementsData || []).forEach((m: any) => {
      if (!map[m.user_id]) map[m.user_id] = [];
      map[m.user_id].push(m);
    });
    return map;
  }, [measurementsData]);

  const photosByClient = useMemo(() => {
    const map: Record<string, any[]> = {};
    (progressPhotosData || []).forEach((p: any) => {
      if (!map[p.user_id]) map[p.user_id] = [];
      map[p.user_id].push(p);
    });
    return map;
  }, [progressPhotosData]);

  // Handlers
  const handleRowClick = (client: any) => {
    setSheetClient(client);
    setIsSheetOpen(true);
  };

  const handleViewDashboard = (clientId: string) => {
    setLocation(clientPath(clientId));
  };

  const handleEditPackage = (client: any) => {
    setEditClientId(client.id);
    setEditClientName(client.full_name || "Client");
    const mapped = mapLegacyPackage(client.package_type);
    setEditInitialValues({
      package: mapped,
      duration: client.package_duration || 3,
      startDate: client.package_start_date || null,
    });
    setIsEditDialogOpen(true);
  };

  const handleEditConfirmation = async (
    packageType: PackageType,
    duration: number,
    startDate?: string
  ) => {
    if (!editClientId) return;
    setIsUpdating(true);
    if (await savePackage({ id: editClientId, name: editClientName }, { package: packageType, duration, startDate })) setIsEditDialogOpen(false);
    setIsUpdating(false);
  };

  const handleUnassignClick = (client: any) => {
    setClientToUnassign({
      id: client.id,
      name: client.full_name || "Client",
    });
    setIsUnassignDialogOpen(true);
  };

  const handleUnassign = async () => {
    if (!clientToUnassign || !effectiveCoachId) return;
    setIsUnassigning(true);
    if (await unassign(clientToUnassign)) {
      setIsUnassignDialogOpen(false);
      setClientToUnassign(null);
    }
    setIsUnassigning(false);
  };

  if (clientsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading clients...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">My Clients</h1>
        <p className="text-muted-foreground mt-1">
          Manage and monitor your assigned clients
        </p>
      </div>

      {/* Stats */}
      <Card className="rounded-2xl w-fit">
        <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
          <CardTitle className="text-sm font-medium">Active Clients</CardTitle>
          <Users className="w-4 h-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{clients?.length || 0}</div>
          <p className="text-xs text-muted-foreground">In your roster</p>
        </CardContent>
      </Card>

      {/* Client Table */}
      <CoachClientTable
        clients={clients || []}
        checkIns={checkInsByClient}
        weeklyCheckIns={weeklyByClient}
        bodyMeasurements={measurementsByClient}
        progressPhotos={photosByClient}
        onRowClick={handleRowClick}
        onViewDashboard={handleViewDashboard}
        onEditPackage={handleEditPackage}
        onUnassign={handleUnassignClick}
        onSaveNote={handleSaveNote}
        savingNoteFor={savingNoteFor}
      />

      {/* Client Details Sheet */}
      <ClientDetailsSheet
        client={sheetClient}
        open={isSheetOpen}
        onOpenChange={setIsSheetOpen}
        onOpenDashboard={handleViewDashboard}
      />

      {/* Edit Package Dialog */}
      <PackageSelectDialog
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        onConfirm={handleEditConfirmation}
        isLoading={isUpdating}
        clientName={editClientName}
        mode="edit"
        initialPackage={editInitialValues?.package}
        initialDuration={editInitialValues?.duration}
        initialStartDate={editInitialValues?.startDate}
      />

      {/* Unassign Confirmation */}
      <AlertDialog
        open={isUnassignDialogOpen}
        onOpenChange={setIsUnassignDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unassign Client</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove{" "}
              <strong>{clientToUnassign?.name}</strong> from your roster? They
              will become available for other coaches to claim.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleUnassign}
              className="bg-destructive hover:bg-destructive/90"
            >
              {isUnassigning ? "Unassigning..." : "Unassign Client"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

import * as Haptics from '@/lib/haptics';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { usePhotoMutation, type PhotoPayload, type PhotoRow } from '@/hooks/useProgressPhotos';
import { ANGLES, MAX_SOURCE_BYTES, uploadPhoto, type AngleKey } from '@/lib/photos';
import { clearPhotoTempFiles } from '@/lib/photoTempFiles';

export type SlotState = {
  /** Canonical object reference, never a signed display URL. */
  url: string | null;
  uploading: boolean;
  error: string | null;
  /** Omitted error kinds are treated as upload failures for existing callers. */
  errorKind?: 'selection' | 'upload' | null;
  /** Kept on failure so retry never requires another photo selection. */
  pendingUri: string | null;
  pendingDims?: { width: number; height: number };
};

const emptySlots = (): Record<AngleKey, SlotState> =>
  Object.fromEntries(
    ANGLES.map((a) => [
      a.key,
      { url: null, uploading: false, error: null, errorKind: null, pendingUri: null },
    ]),
  ) as Record<AngleKey, SlotState>;

type Operation = { id: number; session: number };

export type PhotoSetEditorInput = {
  visible: boolean;
  onClose: () => void;
  date: string;
  existing: PhotoRow | null;
  /** Replaces closing on a successful save (the v2 sheet shows "Uploaded" first). */
  onSaved?: () => void;
};

/**
 * The photo sheet's selection, upload, save and retry logic, shared by the v1 and v2 sheets (Phase 5b).
 * One session per opened date and owner; late results from a closed session or another account are ignored.
 */
export function usePhotoSetEditor({ visible, onClose, date, existing, onSaved }: PhotoSetEditorInput) {
  const { user } = useAuth();
  const mutation = usePhotoMutation();

  const [slots, setSlots] = useState<Record<AngleKey, SlotState>>(emptySlots);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [failedPersistence, setFailedPersistence] = useState<PhotoPayload | null>(null);
  const [interactionLocked, setInteractionLocked] = useState(false);
  const slotsRef = useRef(slots);
  const acknowledgedPhotosRef = useRef(false);
  const failedPersistenceRef = useRef<PhotoPayload | null>(null);
  const sessionRef = useRef(0);
  const operationRef = useRef(0);
  const inFlightRef = useRef(false);
  const wasVisibleRef = useRef(false);
  const sessionDateRef = useRef<string | null>(null);
  const sessionOwnerRef = useRef<string | null>(null);
  const currentOwnerRef = useRef(user?.id);
  currentOwnerRef.current = user?.id;

  useEffect(
    () => () => {
      sessionRef.current += 1;
      operationRef.current += 1;
      inFlightRef.current = false;
    },
    [],
  );

  useEffect(() => {
    if (!visible) {
      if (wasVisibleRef.current) {
        sessionRef.current += 1;
        operationRef.current += 1;
        void clearPhotoTempFiles(); // the closed session's picks are discarded or already uploaded
      }
      wasVisibleRef.current = false;
      sessionDateRef.current = null;
      inFlightRef.current = false;
      setInteractionLocked(false);
      return;
    }

    if (wasVisibleRef.current && sessionDateRef.current === date && sessionOwnerRef.current === user?.id) return;
    wasVisibleRef.current = true;
    sessionDateRef.current = date;
    sessionOwnerRef.current = user?.id ?? null;
    sessionRef.current += 1;
    operationRef.current += 1;
    inFlightRef.current = false;
    setInteractionLocked(false);

    const next = emptySlots();
    if (existing && existing.user_id === user?.id) {
      next.front.url = existing.front_url;
      next.back.url = existing.back_url;
      next.side_left.url = existing.side_left_url;
      next.side_right.url = existing.side_right_url;
    }
    acknowledgedPhotosRef.current = Object.values(next).some((slot) => slot.url !== null);
    slotsRef.current = next;
    setSlots(next);
    setDirty(false);
    setSaveError(null);
    failedPersistenceRef.current = null;
    setFailedPersistence(null);
  }, [date, existing, user?.id, visible]);

  const patch = (key: AngleKey, fields: Partial<SlotState>) => {
    const next = {
      ...slotsRef.current,
      [key]: { ...slotsRef.current[key], ...fields },
    };
    slotsRef.current = next;
    setSlots(next);
  };

  const canMutateSlots = () => !inFlightRef.current && !mutation.isPending;

  const beginOperation = (): Operation | null => {
    if (!canMutateSlots()) return null;
    const operation = { id: operationRef.current + 1, session: sessionRef.current };
    operationRef.current = operation.id;
    inFlightRef.current = true;
    setInteractionLocked(true);
    return operation;
  };

  const isCurrentOperation = (operation: Operation) =>
    operation.id === operationRef.current && operation.session === sessionRef.current && user?.id === currentOwnerRef.current;

  const finishOperation = (operation: Operation) => {
    if (!isCurrentOperation(operation)) return;
    inFlightRef.current = false;
    setInteractionLocked(false);
  };

  const closeSession = () => {
    sessionRef.current += 1;
    operationRef.current += 1;
    inFlightRef.current = false;
    setInteractionLocked(false);
    onClose();
  };

  const succeed = () => (onSaved ? onSaved() : closeSession());

  const ensurePermission = async (mode: 'camera' | 'library'): Promise<boolean> => {
    const req =
      mode === 'camera'
        ? ImagePicker.requestCameraPermissionsAsync
        : ImagePicker.requestMediaLibraryPermissionsAsync;
    const { granted, canAskAgain } = await req();
    if (granted) return true;
    Alert.alert(
      mode === 'camera' ? 'Camera access needed' : 'Photo access needed',
      canAskAgain
        ? 'Allow access to add your progress photo.'
        : 'Enable access in Settings to add your progress photo.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings() },
      ],
    );
    return false;
  };

  const pick = async (key: AngleKey, mode: 'camera' | 'library') => {
    if (!canMutateSlots()) return;
    const session = sessionRef.current;
    if (!(await ensurePermission(mode))) return;
    if (!canMutateSlots() || session !== sessionRef.current) return;
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
    };
    const result =
      mode === 'camera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
    if (!canMutateSlots() || session !== sessionRef.current) return;
    if (result.canceled || !result.assets?.length) return;

    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > MAX_SOURCE_BYTES) {
      patch(key, {
        error: 'That image is over 10MB. Pick a smaller one.',
        errorKind: 'selection',
      });
      return;
    }
    patch(key, {
      pendingUri: asset.uri,
      pendingDims: { width: asset.width, height: asset.height },
      error: null,
      errorKind: null,
    });
    failedPersistenceRef.current = null;
    setFailedPersistence(null);
    setSaveError(null);
    setDirty(true);
    void Haptics.selectionAsync();
  };

  const chooseSource = (key: AngleKey) => {
    if (!canMutateSlots()) return;
    Alert.alert(ANGLES.find((a) => a.key === key)!.label, 'Add a photo', [
      { text: 'Take photo', onPress: () => void pick(key, 'camera') },
      { text: 'Choose from library', onPress: () => void pick(key, 'library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const requestClose = () => {
    if (inFlightRef.current || mutation.isPending) {
      setSaveError('Saving photos. Please wait for saving to finish.');
      Alert.alert('Saving photos', 'Please wait for saving to finish.', [{ text: 'OK' }]);
      return;
    }
    if (!dirty) {
      closeSession();
      return;
    }
    Alert.alert('Discard photo changes?', acknowledgedPhotosRef.current
      ? 'Saved photos will stay saved. Unsaved photo changes will be discarded.'
      : 'These photo changes are not saved to your progress record. Discarding closes this editor without saving them.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: closeSession },
    ]);
  };

  const uploadAngle = async (key: AngleKey, operation: Operation) => {
    const angle = ANGLES.find((candidate) => candidate.key === key);
    const slot = slotsRef.current[key];
    const pendingUri = slot.pendingUri;
    if (!angle || !pendingUri) return 'skipped' as const;

    patch(key, { uploading: true, error: null, errorKind: null });
    try {
      const { objectPath } = await uploadPhoto(
        pendingUri,
        user!.id,
        date,
        angle.label,
        slot.pendingDims,
      );
      if (
        !isCurrentOperation(operation) ||
        slotsRef.current[key].pendingUri !== pendingUri
      ) {
        return 'stale' as const;
      }

      patch(key, {
        url: objectPath,
        uploading: false,
        pendingUri: null,
        pendingDims: undefined,
        error: null,
        errorKind: null,
      });
      return 'success' as const;
    } catch {
      if (
        !isCurrentOperation(operation) ||
        slotsRef.current[key].pendingUri !== pendingUri
      ) {
        return 'stale' as const;
      }

      patch(key, {
        uploading: false,
        error: 'Upload failed. Your selected photo is still here.',
        errorKind: 'upload',
      });
      return 'failed' as const;
    }
  };

  const payloadForCurrentSlots = (): PhotoPayload => {
    const current = slotsRef.current;
    return {
      date,
      front_url: current.front.url,
      back_url: current.back.url,
      side_left_url: current.side_left.url,
      side_right_url: current.side_right.url,
    };
  };

  const persistPhotoReferences = async (operation: Operation, payload: PhotoPayload) => {
    if (!isCurrentOperation(operation)) return false;
    await mutation.mutateAsync(payload);
    if (!isCurrentOperation(operation)) return false;
    acknowledgedPhotosRef.current = [payload.front_url, payload.back_url, payload.side_left_url, payload.side_right_url].some(Boolean);
    return true;
  };

  const save = async () => {
    if (!user?.id) return;
    const operation = beginOperation();
    if (!operation) return;
    setSaveError(null);
    failedPersistenceRef.current = null;
    setFailedPersistence(null);
    let persistencePayload: PhotoPayload | null = null;

    try {
      const pendingAngles = ANGLES.filter((angle) => slotsRef.current[angle.key].pendingUri);
      const uploadResults = await Promise.all(
        pendingAngles.map((angle) => uploadAngle(angle.key, operation)),
      );
      if (!isCurrentOperation(operation) || uploadResults.includes('stale')) return;

      if (uploadResults.includes('failed')) {
        setSaveError("Couldn't upload every photo. Retry each failed photo when you're ready.");
        return;
      }

      persistencePayload = payloadForCurrentSlots();
      if (!(await persistPhotoReferences(operation, persistencePayload))) return;

      failedPersistenceRef.current = null;
      setFailedPersistence(null);
      setDirty(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      succeed();
    } catch {
      if (isCurrentOperation(operation)) {
        failedPersistenceRef.current = persistencePayload;
        setFailedPersistence(persistencePayload);
        setSaveError("Couldn't save. Check your connection and try again.");
      }
    } finally {
      finishOperation(operation);
    }
  };

  const retry = async (key: AngleKey) => {
    if (!user?.id) return;
    const slot = slotsRef.current[key];
    if (!slot.pendingUri || !slot.error || slot.errorKind === 'selection') return;

    const operation = beginOperation();
    if (!operation) return;
    setSaveError(null);
    failedPersistenceRef.current = null;
    setFailedPersistence(null);
    let persistencePayload: PhotoPayload | null = null;

    try {
      const uploadResult = await uploadAngle(key, operation);
      if (!isCurrentOperation(operation) || uploadResult === 'stale') return;
      if (uploadResult === 'failed') {
        setSaveError("Couldn't upload that photo. Your selection is still here.");
        return;
      }

      persistencePayload = payloadForCurrentSlots();
      if (!(await persistPhotoReferences(operation, persistencePayload))) return;

      failedPersistenceRef.current = null;
      setFailedPersistence(null);
      const hasUnsentSelections = Object.values(slotsRef.current).some(
        (candidate) => candidate.pendingUri,
      );
      setDirty(hasUnsentSelections);
      if (hasUnsentSelections) {
        setSaveError('That photo is saved. Other selected photos still need attention.');
        return;
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      succeed();
    } catch {
      if (isCurrentOperation(operation)) {
        failedPersistenceRef.current = persistencePayload;
        setFailedPersistence(persistencePayload);
        setSaveError("Couldn't save. Check your connection and try again.");
      }
    } finally {
      finishOperation(operation);
    }
  };

  const retryPersistence = async () => {
    const payload = failedPersistenceRef.current;
    if (!user?.id || !payload) return;
    const operation = beginOperation();
    if (!operation) return;
    setSaveError(null);

    try {
      if (!(await persistPhotoReferences(operation, payload))) return;

      failedPersistenceRef.current = null;
      setFailedPersistence(null);
      const hasUnsentSelections = Object.values(slotsRef.current).some(
        (candidate) => candidate.pendingUri,
      );
      setDirty(hasUnsentSelections);
      if (hasUnsentSelections) {
        setSaveError('Uploaded photos are saved. Other selected photos still need attention.');
        return;
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      succeed();
    } catch {
      if (isCurrentOperation(operation)) {
        failedPersistenceRef.current = payload;
        setFailedPersistence(payload);
        setSaveError("Couldn't save. Check your connection and try again.");
      }
    } finally {
      finishOperation(operation);
    }
  };

  const remove = (key: AngleKey) => {
    if (!canMutateSlots()) return;
    patch(key, {
      url: null,
      pendingUri: null,
      pendingDims: undefined,
      error: null,
      errorKind: null,
    });
    failedPersistenceRef.current = null;
    setFailedPersistence(null);
    setSaveError(null);
    setDirty(true);
  };

  /** Drops a selection that hasn't uploaded yet; the saved photo stays (v2 "Retake"). */
  const clearPending = (key: AngleKey) => {
    if (!canMutateSlots()) return;
    patch(key, { pendingUri: null, pendingDims: undefined, error: null, errorKind: null });
    failedPersistenceRef.current = null;
    setFailedPersistence(null);
    setSaveError(null);
    setDirty(Object.values(slotsRef.current).some((slot) => slot.pendingUri));
  };

  const uploading = Object.values(slots).some((s) => s.uploading);
  const saving = interactionLocked || mutation.isPending;

  return {
    slots, dirty, saving, uploading, pending: mutation.isPending, saveError, failedPersistence,
    pick, chooseSource, remove, clearPending, save, retry, retryPersistence, requestClose,
  };
}

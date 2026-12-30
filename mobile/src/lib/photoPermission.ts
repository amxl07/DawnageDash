import * as ImagePicker from 'expo-image-picker';
import { Alert, Linking } from 'react-native';

/** Asks for the camera or the photos. Without a yes it says so and shows the way to Settings. `what` is what the client is adding: "your progress photo". */
export async function mayAddPhoto(source: 'camera' | 'library', what: string): Promise<boolean> {
  const { granted, canAskAgain } = await (source === 'camera' ? ImagePicker.requestCameraPermissionsAsync() : ImagePicker.requestMediaLibraryPermissionsAsync());
  if (granted) return true;
  Alert.alert(
    source === 'camera' ? 'Camera access needed' : 'Photo access needed',
    canAskAgain ? `Allow access to add ${what}.` : `Enable access in Settings to add ${what}.`,
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => void Linking.openSettings() }],
  );
  return false;
}

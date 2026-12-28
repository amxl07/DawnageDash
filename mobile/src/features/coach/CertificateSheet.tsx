import { Image } from 'expo-image';
import { useRef, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DesignSheet, Text, useDesignTheme } from '@/design';
import type { PhotoUrl } from '@/features/photos/signPhotos';
import { focusHeader } from '@/lib/focusHeader';
import { useMotion } from '@/theme';
import { designMotion } from '@/theme/tokens';
import type { ShownCertificate } from '../../../../shared/coach-profile';
import { Checked } from './CoachProfileView';
import { CopyValue } from './CopyValue';
import { PictureViewer, type PictureSize } from './PictureViewer';
import { useCoachMedia } from './useCoachMedia';

/** One certificate, over the profile it belongs to: its picture, its ID and the seal, each only if it is there. */
export function CertificateSheet({ certificate, coachId, visible, onClose, returnFocusRef }: {
  /** The one that was opened last; its words stay while the sheet closes. */
  certificate: ShownCertificate | null; coachId: string | undefined; visible: boolean; onClose: () => void; returnFocusRef: RefObject<View | null>;
}) {
  const picture = certificate?.picture ?? null;
  const media = useCoachMedia(coachId, [picture]);
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Certificate" smallTitle ground="canvas" over returnFocusRef={returnFocusRef}>
      {certificate ? (
        <View testID="certificate" key={certificate.id} style={{ gap: 16 }}>
          {picture ? <Picture key={picture} photo={media[picture]} name={certificate.name} /> : null}
          <View style={{ gap: 4 }}>
            <Text variant="section" accessibilityRole="header">{certificate.name}</Text>
            {certificate.detail ? <Text tone="muted" style={{ fontSize: 14, lineHeight: 20 }}>{certificate.detail}</Text> : null}
          </View>
          {certificate.credentialId ? <CopyValue label="Credential ID" value={certificate.credentialId} action="Copy ID" /> : null}
          {certificate.checked ? <Checked>{`Checked by Dawnage on ${certificate.checked}`}</Checked> : null}
        </View>
      ) : null}
    </DesignSheet>
  );
}

/** The picture whole, never cut. A quiet place while it loads; without it nothing. */
function Picture({ photo, name }: { photo: PhotoUrl | null | undefined; name: string }) {
  const { colors, shadow } = useDesignTheme();
  const { reduced } = useMotion();
  const button = useRef<View>(null);
  const [size, setSize] = useState<PictureSize | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [large, setLarge] = useState(false);
  if (photo === null || (photo && failed === photo.url)) return null;
  const close = () => { setLarge(false); focusHeader(button.current); };
  return (
    <>
      <Pressable ref={button} testID="certificate-picture" onPress={() => setLarge(true)} disabled={!size} accessible={Boolean(size)}
        accessibilityRole={size ? 'button' : undefined} accessibilityLabel={size ? 'Open the picture large' : undefined}
        style={({ pressed }) => ({ aspectRatio: 1.36, borderRadius: 24, padding: 16, backgroundColor: colors.sunken, boxShadow: shadow.inset, opacity: pressed ? 0.7 : 1 })}>
        {photo ? (
          <View style={{ flex: 1 }}>
            <Image source={{ uri: photo.url, cacheKey: photo.cacheKey }} cachePolicy="memory" contentFit="contain" transition={reduced ? 0 : designMotion.duration.rise} alt=""
              onLoad={({ source }) => setSize({ width: source.width, height: source.height })} onError={() => setFailed(photo.url)} style={StyleSheet.absoluteFill} />
          </View>
        ) : null}
      </Pressable>
      {large && photo && size ? <PictureViewer photo={photo} size={size} label={`${name}, certificate`} onClose={close} /> : null}
    </>
  );
}

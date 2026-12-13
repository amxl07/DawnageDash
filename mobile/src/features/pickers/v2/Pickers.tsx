import { BottomSheetFlatList, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { memo, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { DesignSheet, Icon, Text, useDesignTheme } from '@/design';
import { allCountryCodes } from '@/lib/countryCodes';
import { listTimezones } from '@/lib/timezones';
import { designType } from '@/theme/tokens';
import { fieldFont } from '@/design/fieldFont';

export type Country = (typeof allCountryCodes)[number];
const ROW = 52;

export const filterCountries = (search: string) => {
  const q = search.trim().toLowerCase();
  return q ? allCountryCodes.filter((c) => c.country.toLowerCase().includes(q) || c.code.includes(q)) : allCountryCodes;
};
/** v1's match: spaces stand for the underscores in zone names. */
export const filterZones = (zones: string[], search: string) => {
  const q = search.trim().toLowerCase().replace(/\s/g, '_');
  return q ? zones.filter((zone) => zone.toLowerCase().includes(q)) : zones;
};

function SearchField({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View style={{ height: 50, borderRadius: 18, marginHorizontal: 20, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, backgroundColor: colors.sunken, boxShadow: shadow.inset }}>
      <Icon name="search" size={18} color={colors.muted} />
      <BottomSheetTextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.muted} accessibilityLabel={placeholder}
        autoCorrect={false} autoCapitalize="none" style={fieldFont({ flex: 1, ...designType.input, fontSize: 12, color: colors.ink })} />
    </View>
  );
}

const Row = memo(function Row({ label, detail, selected, onPress }: { label: string; detail?: string; selected: boolean; onPress: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label} accessibilityState={{ selected }}
      style={({ pressed }) => ({ height: ROW, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, borderTopWidth: 1, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
      <Text numberOfLines={1} style={{ flex: 1 }}>{label}</Text>
      {detail ? <Text variant="bodyStrong">{detail}</Text> : null}
      <View style={{ width: 24, alignItems: 'flex-end' }}>{selected ? <Icon name="check" size={17} /> : null}</View>
    </Pressable>
  );
});

const layout = (_: unknown, index: number) => ({ length: ROW, offset: ROW * index, index });

/** Country by name, as Profile stores it (Phase 6 Ruling 11). */
export function CountryPickerV2({ visible, onClose, selected, onSelect }: { visible: boolean; onClose: () => void; selected: string | null; onSelect: (country: Country) => void }) {
  const [search, setSearch] = useState('');
  const data = useMemo(() => filterCountries(search), [search]);
  const close = () => { setSearch(''); onClose(); };
  return (
    <DesignSheet list visible={visible} onClose={close} title="Country">
      <SearchField value={search} onChange={setSearch} placeholder="Search country" />
      <BottomSheetFlatList data={data} keyExtractor={(item, index) => `${item.country}-${item.code}-${index}`} getItemLayout={layout} keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <Row label={item.country} detail={item.code} selected={item.country === selected} onPress={() => { onSelect(item); close(); }} />} />
    </DesignSheet>
  );
}

export function TimezonePickerV2({ visible, onClose, selected, onSelect }: { visible: boolean; onClose: () => void; selected: string; onSelect: (zone: string) => void }) {
  const [search, setSearch] = useState('');
  const zones = useMemo(() => listTimezones(), []);
  const data = useMemo(() => filterZones(zones, search), [zones, search]);
  const close = () => { setSearch(''); onClose(); };
  return (
    <DesignSheet list visible={visible} onClose={close} title="Timezone">
      <SearchField value={search} onChange={setSearch} placeholder="Search timezone" />
      <BottomSheetFlatList data={data} keyExtractor={(zone) => zone} getItemLayout={layout} keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <Row label={item.replace(/_/g, ' ')} selected={item === selected} onPress={() => { onSelect(item); close(); }} />} />
    </DesignSheet>
  );
}

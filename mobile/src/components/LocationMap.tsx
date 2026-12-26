import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';
import { AppButton } from './AppButton';
import { AppModal } from './AppModal';
import { AppText } from './AppText';
import { AppIcon } from './AppIcon';
import { useAppTheme } from '../design/theme';

const template = process.env.EXPO_PUBLIC_SOUQAK_MAP_TILES;
const tileSize = 256;
const mapHeight = 244;
const defaultPoint = { lat: 15.3694, lng: 44.191 };
const maxLatitude = 85.05112878;
const bounded = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
type Point = { lat: number; lng: number };

function project({ lat, lng }: Point, scale: number) {
  const radians = bounded(lat, -maxLatitude, maxLatitude) * Math.PI / 180;
  return { x: (lng + 180) / 360 * scale, y: (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 * scale };
}

function coordinates(x: number, y: number, scale: number): Point {
  return {
    lng: bounded(x / scale * 360 - 180, -180, 180),
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * bounded(y / scale, 0, 1)))) * 180 / Math.PI,
  };
}

type Props = { lat?: string; lng?: string; disabled?: boolean; onSelect: (lat: string, lng: string) => void };

export function LocationMap(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <AppButton label="اختيار الموقع على الخريطة" tone="secondary" disabled={props.disabled} onPress={() => setOpen(true)} />
    {open && <AppModal title="اختيار الموقع" open onClose={() => setOpen(false)}>
      {template?.startsWith('https://') && ['{z}', '{x}', '{y}'].every((key) => template.includes(key))
        ? <MapPicker {...props} url={template} onSelect={(lat, lng) => { props.onSelect(lat, lng); setOpen(false); }} />
        : <AppText>الخريطة غير متاحة في هذه النسخة. يمكنك إدخال الإحداثيات في حقول الموقع.</AppText>}
    </AppModal>}
  </>;
}

function MapPicker({ lat, lng, onSelect, url }: Props & { url: string }) {
  const initial = lat?.trim() && lng?.trim() && Math.abs(Number(lat)) <= maxLatitude && Math.abs(Number(lng)) <= 180
    ? { lat: Number(lat), lng: Number(lng) } : null;
  const [center, setCenter] = useState(initial ?? defaultPoint);
  const [selected, setSelected] = useState(initial);
  const [zoom, setZoom] = useState(initial ? 14 : 7);
  const [width, setWidth] = useState(0);
  const { colors } = useAppTheme();
  const count = 2 ** zoom;
  const scale = tileSize * count;
  const origin = project(center, scale);
  const left = origin.x - width / 2;
  const top = origin.y - mapHeight / 2;
  const marker = selected && project(selected, scale);
  const tiles = [];
  for (let x = Math.max(0, Math.floor(left / tileSize)); width > 0 && x < Math.min(count, Math.ceil((left + width) / tileSize)); x++) {
    for (let y = Math.max(0, Math.floor(top / tileSize)); y < Math.min(count, Math.ceil((top + mapHeight) / tileSize)); y++) {
      tiles.push(<Image key={`${zoom}/${x}/${y}`} source={{ uri: url.replace('{z}', String(zoom)).replace('{x}', String(x)).replace('{y}', String(y)), headers: { 'User-Agent': 'SouqakNative/0.1 (https://souqak-yem.com)' } }}
        style={{ position: 'absolute', left: x * tileSize - left, top: y * tileSize - top, width: tileSize, height: tileSize }} />);
    }
  }
  const move = (dx: number, dy: number) => setCenter(coordinates(origin.x + dx, origin.y + dy, scale));
  return <>
    <Pressable accessibilityLabel="الخريطة. استخدم أزرار الاتجاهات لتحريكها." onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onPress={({ nativeEvent }) => setSelected(coordinates(left + nativeEvent.locationX, top + nativeEvent.locationY, scale))}
      style={{ direction: 'ltr', height: mapHeight, overflow: 'hidden', backgroundColor: colors.tint }}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {tiles}
        {marker && <View style={{ position: 'absolute', left: marker.x - left - 12, top: marker.y - top - 24 }}><AppIcon name="location" /></View>}
      </View>
    </Pressable>
    <AppText accessibilityRole="link" onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})}>© OpenStreetMap contributors</AppText>
    <View style={styles.controls}>
      <AppButton label="شمال" tone="secondary" onPress={() => move(0, -100)} />
      <AppButton label="جنوب" tone="secondary" onPress={() => move(0, 100)} />
      <AppButton label="شرق" tone="secondary" onPress={() => move(100, 0)} />
      <AppButton label="غرب" tone="secondary" onPress={() => move(-100, 0)} />
      <AppButton label="تكبير" tone="secondary" disabled={zoom >= 18} onPress={() => setZoom(zoom + 1)} />
      <AppButton label="تصغير" tone="secondary" disabled={zoom <= 4} onPress={() => setZoom(zoom - 1)} />
    </View>
    <AppButton label="تحديد وسط الخريطة" tone="secondary" onPress={() => setSelected(center)} />
    {selected && <AppText>{selected.lat.toFixed(6)}, {selected.lng.toFixed(6)}</AppText>}
    <AppButton label="اعتماد الإحداثيات" disabled={!selected} onPress={() => selected && onSelect(selected.lat.toFixed(6), selected.lng.toFixed(6))} />
  </>;
}

const styles = StyleSheet.create({ controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 } });

import properties from '../lively/LivelyProperties.json';

export interface Settings {
  latitude: number;
  longitude: number;
  /** 0 to 100 */
  ribbonIntensity: number;
  /** 0 to 100 */
  animationSpeed: number;
  telemetry: boolean;
  /** Index into PALETTES */
  palette: number;
}

export const settings: Settings = {
  latitude: Number(properties.latitude.value),
  longitude: Number(properties.longitude.value),
  ribbonIntensity: properties.ribbonIntensity.value,
  animationSpeed: properties.animationSpeed.value,
  telemetry: properties.telemetry.value,
  palette: properties.palette.value,
};

const PALETTE_NAMES = ['classic', 'violet', 'mono'];

/** Undefined for anything that is not a number, including half-typed text such as "-". */
function parseNumber(value: unknown): number | undefined {
  // Accept a decimal comma, which many Windows locales type by default.
  const text = String(value ?? '').trim().replace(',', '.');
  const number = Number(text);
  return text !== '' && Number.isFinite(number) ? number : undefined;
}

/** Applies one setting from Lively or the address. Returns false if it was unknown or invalid. */
export function applySetting(name: string, value: unknown): boolean {
  const number = parseNumber(value);
  switch (name) {
    case 'latitude':
    case 'longitude': {
      if (number === undefined || Math.abs(number) > (name === 'latitude' ? 90 : 180)) return false;
      settings[name] = number;
      return true;
    }
    case 'ribbonIntensity':
    case 'animationSpeed':
      if (number === undefined) return false;
      settings[name] = Math.min(100, Math.max(0, number));
      return true;
    case 'telemetry':
      settings.telemetry = !/^(false|0|off|no)$/i.test(String(value));
      return true;
    case 'palette': {
      const index = number ?? PALETTE_NAMES.indexOf(String(value).toLowerCase());
      if (!Number.isInteger(index) || index < 0 || index >= PALETTE_NAMES.length) return false;
      settings.palette = index;
      return true;
    }
    default:
      return false;
  }
}

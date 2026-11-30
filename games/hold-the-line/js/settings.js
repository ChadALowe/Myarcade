// Player settings, saved per device. Quality presets control resolution, shadows and ragdoll budget.
import { isTouch } from './input.js';

export const QUALITY = {
  low: { label: 'LOW', pr: 0.85, shadows: false, shadowSize: 512, ragdolls: 5 },
  medium: { label: 'MEDIUM', pr: 1.25, shadows: true, shadowSize: 1024, ragdolls: 8 },
  high: { label: 'HIGH', pr: 1.75, shadows: true, shadowSize: 2048, ragdolls: 14 },
};
const DEFAULTS = { sens: 1, adsSens: 1, invert: false, fov: 75, volume: 0.8, quality: isTouch ? 'medium' : 'high', fps: false };
export const settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem('htl_settings') || '{}')); } catch (_) {}
if (!QUALITY[settings.quality]) settings.quality = DEFAULTS.quality;
export function saveSettings() { try { localStorage.setItem('htl_settings', JSON.stringify(settings)); } catch (_) {} }
export const quality = () => QUALITY[settings.quality];

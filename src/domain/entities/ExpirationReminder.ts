import {
  DEFAULT_REMINDER_DAYS_BEFORE,
  DEFAULT_REMINDER_HOUR,
  DEFAULT_REMINDER_MINUTE,
  MAX_REMINDER_DAYS_BEFORE,
  MIN_REMINDER_DAYS_BEFORE,
  MS_PER_DAY,
  REMINDER_SCHEDULE_HORIZON_DAYS,
} from '../constants/pantryConstants';
import { ValidationError } from '../errors/AppError';
import { InventoryItem, isIsoDateString } from './InventoryItem';

export interface ReminderPreferences {
  readonly enabled: boolean;
  readonly daysBefore: number;
  readonly notifyHour: number;
  readonly notifyMinute: number;
}

export interface DailyExpirationDigest {
  readonly triggerDateIso: string;
  readonly notifyHour: number;
  readonly notifyMinute: number;
  readonly title: string;
  readonly body: string;
  readonly itemIds: readonly string[];
}

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  enabled: true,
  daysBefore: DEFAULT_REMINDER_DAYS_BEFORE,
  notifyHour: DEFAULT_REMINDER_HOUR,
  notifyMinute: DEFAULT_REMINDER_MINUTE,
};

export function validateReminderPreferences(prefs: ReminderPreferences): ReminderPreferences {
  if (
    !Number.isInteger(prefs.daysBefore) ||
    prefs.daysBefore < MIN_REMINDER_DAYS_BEFORE ||
    prefs.daysBefore > MAX_REMINDER_DAYS_BEFORE
  ) {
    throw new ValidationError(
      `La anticipación debe estar entre ${MIN_REMINDER_DAYS_BEFORE} y ${MAX_REMINDER_DAYS_BEFORE} días.`,
      'INVALID_REMINDER_DAYS',
    );
  }

  if (!Number.isInteger(prefs.notifyHour) || prefs.notifyHour < 0 || prefs.notifyHour > 23) {
    throw new ValidationError('La hora de aviso debe estar entre 0 y 23.', 'INVALID_REMINDER_HOUR');
  }

  if (!Number.isInteger(prefs.notifyMinute) || prefs.notifyMinute < 0 || prefs.notifyMinute > 59) {
    throw new ValidationError(
      'Los minutos de aviso deben estar entre 0 y 59.',
      'INVALID_REMINDER_MINUTE',
    );
  }

  return {
    enabled: Boolean(prefs.enabled),
    daysBefore: prefs.daysBefore,
    notifyHour: prefs.notifyHour,
    notifyMinute: prefs.notifyMinute,
  };
}

function daysBetweenIsoDates(fromDateIso: string, toDateIso: string): number {
  const fromMs = Date.parse(`${fromDateIso}T00:00:00Z`);
  const toMs = Date.parse(`${toDateIso}T00:00:00Z`);
  return Math.floor((toMs - fromMs) / MS_PER_DAY);
}

function addDaysIso(baseDateIso: string, daysToAdd: number): string {
  const baseMs = Date.parse(`${baseDateIso}T00:00:00Z`);
  return new Date(baseMs + daysToAdd * MS_PER_DAY).toISOString().slice(0, 10);
}

function formatDuePhrase(diffDays: number): string {
  if (diffDays < 0) {
    return 'ya venció';
  }
  if (diffDays === 0) {
    return 'vence hoy';
  }
  if (diffDays === 1) {
    return 'vence mañana';
  }
  return `vence en ${diffDays} días`;
}

function formatGroupedDigestBody(
  entries: readonly { readonly item: InventoryItem; readonly diffDays: number }[],
): string {
  const labels = entries.map(({ item, diffDays }) => `${item.name} (${formatDuePhrase(diffDays)})`);

  if (labels.length === 1) {
    return `${labels[0]}. Tocalo para revisarlo en Mi cocina.`;
  }
  if (labels.length === 2) {
    return `${labels[0]} y ${labels[1]}.`;
  }
  const remainingCount = labels.length - 2;
  return `${labels[0]}, ${labels[1]} y ${remainingCount} más.`;
}

export function buildExpirationDigestForDate(
  items: readonly InventoryItem[],
  targetDateIso: string,
  prefs: ReminderPreferences,
  includeAlreadyExpired = false,
): DailyExpirationDigest | null {
  if (!isIsoDateString(targetDateIso)) {
    throw new ValidationError('Fecha de referencia inválida.', 'INVALID_DATE');
  }

  const matching = items
    .filter((item) => item.status === 'active' && item.expirationDate !== null && isIsoDateString(item.expirationDate))
    .map((item) => ({
      item,
      diffDays: daysBetweenIsoDates(targetDateIso, item.expirationDate!),
    }))
    .filter(({ diffDays }) => {
      const minBound = includeAlreadyExpired ? -30 : 0;
      return diffDays >= minBound && diffDays <= prefs.daysBefore;
    })
    .sort((a, b) => a.diffDays - b.diffDays || a.item.name.localeCompare(b.item.name));

  if (matching.length === 0) {
    return null;
  }

  const title =
    matching.length === 1
      ? 'Tenés 1 alimento para usar pronto'
      : `Tenés ${matching.length} alimentos para usar pronto`;

  return {
    triggerDateIso: targetDateIso,
    notifyHour: prefs.notifyHour,
    notifyMinute: prefs.notifyMinute,
    title,
    body: formatGroupedDigestBody(matching),
    itemIds: matching.map(({ item }) => item.id),
  };
}

export function buildUpcomingDailyDigests(
  items: readonly InventoryItem[],
  startDateIso: string,
  prefs: ReminderPreferences,
  horizonDays = REMINDER_SCHEDULE_HORIZON_DAYS,
): readonly DailyExpirationDigest[] {
  if (!prefs.enabled) {
    return [];
  }

  const digests: DailyExpirationDigest[] = [];
  for (let offset = 0; offset < horizonDays; offset += 1) {
    const dateIso = addDaysIso(startDateIso, offset);
    const digest = buildExpirationDigestForDate(items, dateIso, prefs, offset === 0);
    if (digest) {
      digests.push(digest);
    }
  }
  return digests;
}

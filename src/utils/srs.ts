import type { MasteryStatus, SRSData, SRSRating, VocabularyItem } from '../types/vocab';

export const SRS_INTERVAL_STEPS = [0, 1, 3, 7, 14, 30] as const;

export function addDaysIso(baseDate: Date, days: number): string {
  const next = new Date(baseDate.getTime());
  if (days === 0) {
    // Same-day review in 10 minutes
    next.setMinutes(next.getMinutes() + 10);
  } else {
    next.setDate(next.getDate() + days);
  }
  return next.toISOString();
}

export function reviewCard(
  current: SRSData,
  rating: SRSRating,
  now: Date = new Date()
): SRSData {
  let easeFactor = current.easeFactor || 2.5;
  let repetitions = current.repetitions || 0;
  let lapses = current.lapses || 0;
  let intervalDays = current.intervalDays || 0;
  let status: MasteryStatus = current.status;

  if (rating === 'again') {
    repetitions = 0;
    lapses += 1;
    intervalDays = 0; // Same day
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
    status = 'learning';
  } else if (rating === 'hard') {
    repetitions = Math.max(1, repetitions);
    if (intervalDays === 0) {
      intervalDays = 1;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * 1.2));
    }
    easeFactor = Math.max(1.3, Number((easeFactor - 0.15).toFixed(2)));
    status = intervalDays >= 14 ? 'mastered' : 'learning';
  } else if (rating === 'good') {
    repetitions += 1;
    if (repetitions === 1) {
      intervalDays = 1;
    } else if (repetitions === 2) {
      intervalDays = 3;
    } else if (repetitions === 3) {
      intervalDays = 7;
    } else if (repetitions === 4) {
      intervalDays = 14;
    } else if (repetitions === 5) {
      intervalDays = 30;
    } else {
      intervalDays = Math.min(180, Math.round(intervalDays * easeFactor));
    }
    status = intervalDays >= 14 ? 'mastered' : intervalDays >= 3 ? 'reviewing' : 'learning';
  } else if (rating === 'easy') {
    repetitions += 1;
    easeFactor = Math.min(3.0, Number((easeFactor + 0.15).toFixed(2)));
    if (repetitions === 1) {
      intervalDays = 3;
    } else if (repetitions === 2) {
      intervalDays = 7;
    } else if (repetitions === 3) {
      intervalDays = 14;
    } else {
      intervalDays = Math.min(180, Math.round(Math.max(intervalDays, 14) * easeFactor * 1.15));
    }
    status = intervalDays >= 14 ? 'mastered' : 'reviewing';
  }

  const nextReviewAt = addDaysIso(now, intervalDays);
  const nowIso = now.toISOString();

  return {
    status,
    intervalDays,
    easeFactor,
    repetitions,
    lapses,
    nextReviewAt,
    lastReviewedAt: nowIso,
    history: [
      ...current.history.slice(-29),
      {
        date: nowIso,
        rating,
        intervalDays,
      },
    ],
  };
}

export function isDueForReview(item: VocabularyItem, now: Date = new Date()): boolean {
  if (item.srs.status === 'new') {
    return true;
  }
  const nextTime = new Date(item.srs.nextReviewAt).getTime();
  return Number.isNaN(nextTime) || nextTime <= now.getTime();
}

export function getSRSCounts(items: VocabularyItem[], now: Date = new Date()) {
  let newCount = 0;
  let learningCount = 0;
  let reviewingCount = 0;
  let masteredCount = 0;
  let dueCount = 0;
  let difficultCount = 0;

  for (const item of items) {
    if (item.srs.status === 'new') newCount += 1;
    else if (item.srs.status === 'learning') learningCount += 1;
    else if (item.srs.status === 'reviewing') reviewingCount += 1;
    else if (item.srs.status === 'mastered') masteredCount += 1;

    if (isDueForReview(item, now)) dueCount += 1;
    if (item.isDifficult || item.srs.lapses >= 2) difficultCount += 1;
  }

  return {
    newCount,
    learningCount,
    reviewingCount,
    masteredCount,
    dueCount,
    difficultCount,
  };
}

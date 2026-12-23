import { computeAnalytics, hydrateHouseholds } from './analytics';
import { RAW_EAST_HOUSEHOLDS } from './raw_east';
import { RAW_MIDDLE_HOUSEHOLDS } from './raw_middle';
import { RAW_WEST_HOUSEHOLDS } from './raw_west';
import type { HouseholdRecord, RawHouseholdRecord } from './types';

export const RAW_ALL_HOUSEHOLDS: RawHouseholdRecord[] = [
  ...RAW_EAST_HOUSEHOLDS,
  ...RAW_MIDDLE_HOUSEHOLDS,
  ...RAW_WEST_HOUSEHOLDS,
].sort((a, b) => a.id - b.id);

export const ALL_HOUSEHOLDS: HouseholdRecord[] = hydrateHouseholds(RAW_ALL_HOUSEHOLDS);

export const HOUSEHOLD_BY_ID = new Map<number, HouseholdRecord>(
  ALL_HOUSEHOLDS.map((h) => [h.id, h]),
);

export const GOVERNANCE_ANALYTICS = computeAnalytics(ALL_HOUSEHOLDS);

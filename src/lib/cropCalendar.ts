import { addDaysToDate } from './format';

export interface CropGuide {
  name: string;
  /** Typical days from planting (or transplanting for nursery crops) to first harvest. */
  daysToHarvest: number;
  /** Shown under the date so the farmer knows what the count starts from. */
  basis: string;
}

/**
 * Typical durations for common Nigerian crops and varieties. Real dates vary with
 * variety, rain, and soil, so the harvest date stays editable.
 */
export const CROP_GUIDES: CropGuide[] = [
  { name: 'Maize (grain)', daysToHarvest: 110, basis: 'from sowing, dry grain' },
  { name: 'Maize (green cobs)', daysToHarvest: 75, basis: 'from sowing, fresh cobs' },
  { name: 'Rice', daysToHarvest: 120, basis: 'from sowing' },
  { name: 'Sorghum', daysToHarvest: 120, basis: 'from sowing' },
  { name: 'Millet', daysToHarvest: 90, basis: 'from sowing' },
  { name: 'Cowpea (beans)', daysToHarvest: 75, basis: 'from sowing, dry pods' },
  { name: 'Groundnut', daysToHarvest: 100, basis: 'from sowing' },
  { name: 'Soybean', daysToHarvest: 110, basis: 'from sowing' },
  { name: 'Cassava', daysToHarvest: 300, basis: 'from planting cuttings' },
  { name: 'Yam', daysToHarvest: 240, basis: 'from planting setts' },
  { name: 'Sweet potato', daysToHarvest: 120, basis: 'from planting vines' },
  { name: 'Tomato', daysToHarvest: 75, basis: 'from transplanting' },
  { name: 'Pepper', daysToHarvest: 90, basis: 'from transplanting' },
  { name: 'Okra', daysToHarvest: 60, basis: 'from sowing, first pick' },
  { name: 'Onion', daysToHarvest: 120, basis: 'from transplanting' },
  { name: 'Cucumber', daysToHarvest: 55, basis: 'from sowing, first pick' },
  { name: 'Watermelon', daysToHarvest: 85, basis: 'from sowing' },
];

export function findCropGuide(name: string): CropGuide | undefined {
  return CROP_GUIDES.find((g) => g.name === name);
}

export function harvestDateFor(guide: CropGuide, plantedOn: string): string {
  return addDaysToDate(plantedOn, guide.daysToHarvest);
}

/** Days before the expected harvest date when the home screen starts reminding. */
export const HARVEST_REMINDER_DAYS = 14;

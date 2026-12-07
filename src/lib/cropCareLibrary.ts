export type CropCareKind = 'pest' | 'disease' | 'watering' | 'soil' | 'storage';

export interface CropCareEntry {
  id: string;
  title: string;
  kind: CropCareKind;
  crops: string[];
  /** What the farmer sees in the field. */
  signs: string;
  /** What to do now. */
  action: string;
  /** How to avoid it next season. */
  prevent: string;
}

/**
 * Fixed MVP library: common problems on Nigerian farms. Static content, so it
 * works offline. Photo-based detection comes later.
 */
export const CROP_CARE_LIBRARY: CropCareEntry[] = [
  {
    id: 'fall-armyworm',
    title: 'Fall armyworm',
    kind: 'pest',
    crops: ['Maize', 'Sorghum', 'Millet'],
    signs: 'Ragged holes in young leaves, wet sawdust-like droppings in the funnel (whorl), caterpillars with a pale upside-down "Y" on the head.',
    action: 'Check 20 plants in a W pattern each week. Crush egg masses and caterpillars by hand on small plots. If many plants are hit, spray an approved insecticide into the funnel early in the morning or late afternoon.',
    prevent: 'Plant early at the start of the rains, keep the field weed-free, and rotate with legumes.',
  },
  {
    id: 'maize-streak',
    title: 'Maize streak virus',
    kind: 'disease',
    crops: ['Maize'],
    signs: 'Thin broken yellow streaks running along the leaves; plants stay short and cobs are small.',
    action: 'Pull out and destroy badly infected young plants. There is no spray that cures the virus.',
    prevent: 'Plant streak-resistant varieties and avoid late planting next to older maize.',
  },
  {
    id: 'nitrogen-deficiency',
    title: 'Yellow lower leaves (nitrogen shortage)',
    kind: 'soil',
    crops: ['Maize', 'Sorghum', 'Rice', 'Millet'],
    signs: 'Older, lower leaves turn yellow first, often in a V shape starting from the leaf tip.',
    action: 'Top-dress with urea or NPK beside the plants (not touching stems) when the soil is moist, then cover lightly.',
    prevent: 'Split fertiliser into two or three doses and rotate with cowpea, groundnut, or soybean.',
  },
  {
    id: 'tomato-early-blight',
    title: 'Tomato early blight',
    kind: 'disease',
    crops: ['Tomato', 'Pepper'],
    signs: 'Brown spots with rings like a target on older leaves; leaves yellow and drop from the bottom up.',
    action: 'Remove and burn spotted leaves. Spray an approved copper or mancozeb fungicide and repeat as the label says.',
    prevent: 'Water at the base, not over the leaves. Stake plants and leave space for air. Do not plant tomato or pepper in the same bed two seasons in a row.',
  },
  {
    id: 'tuta-absoluta',
    title: 'Tomato leaf miner (Tuta absoluta)',
    kind: 'pest',
    crops: ['Tomato'],
    signs: 'Pale winding tunnels and blotches inside leaves; small holes in fruit; whole fields can dry up fast.',
    action: 'Pick and destroy mined leaves and fruit. Use pheromone traps to catch moths. Spray only approved products and rotate them.',
    prevent: 'Use clean seedlings, clear old tomato plants after harvest, and leave a break before replanting.',
  },
  {
    id: 'bacterial-wilt',
    title: 'Bacterial wilt',
    kind: 'disease',
    crops: ['Tomato', 'Pepper', 'Irish potato'],
    signs: 'Plant wilts suddenly in the heat of the day while leaves are still green. A cut stem placed in clear water releases a milky stream.',
    action: 'Uproot and destroy wilted plants with the soil around the roots. Do not compost them. No spray cures it.',
    prevent: 'Rotate for at least three seasons with maize or other grains, and avoid waterlogged beds.',
  },
  {
    id: 'cassava-mosaic',
    title: 'Cassava mosaic disease',
    kind: 'disease',
    crops: ['Cassava'],
    signs: 'Leaves mottled yellow and green, twisted and smaller than normal; plants stunted.',
    action: 'Remove and destroy badly affected plants early. Do not take cuttings from them.',
    prevent: 'Plant cuttings only from healthy plants and use resistant improved varieties.',
  },
  {
    id: 'rice-blast',
    title: 'Rice blast',
    kind: 'disease',
    crops: ['Rice'],
    signs: 'Diamond-shaped grey spots with brown edges on leaves; the neck below the panicle can rot so grains stay empty.',
    action: 'Stop extra nitrogen fertiliser. Spray an approved fungicide early if spots spread quickly.',
    prevent: 'Plant tolerant varieties and use balanced fertiliser in split doses.',
  },
  {
    id: 'cowpea-pod-borer',
    title: 'Cowpea pod borer (Maruca)',
    kind: 'pest',
    crops: ['Cowpea (beans)'],
    signs: 'Flowers and young pods stuck together with webbing; holes in pods with caterpillars inside.',
    action: 'Spray an approved insecticide at the start of flowering and again at pod formation.',
    prevent: 'Plant on time and intercrop with maize or sorghum.',
  },
  {
    id: 'aphids',
    title: 'Aphids',
    kind: 'pest',
    crops: ['Cowpea (beans)', 'Pepper', 'Okra', 'Tomato', 'Groundnut'],
    signs: 'Clusters of small green or black insects under leaves and on shoots; leaves curl and feel sticky.',
    action: 'Spray mild soapy water or neem seed extract under the leaves. Use an approved insecticide only for heavy attacks.',
    prevent: 'Avoid too much nitrogen and keep ladybirds and other helpful insects by not overspraying.',
  },
  {
    id: 'termites',
    title: 'Termites',
    kind: 'pest',
    crops: ['Maize', 'Groundnut', 'Yam', 'Sorghum'],
    signs: 'Plants wilt and fall over; soil tunnels and chewed roots or stem bases.',
    action: 'Remove and destroy damaged plants. Treat badly hit spots with an approved soil product.',
    prevent: 'Clear crop residue and dead wood near the field, and harvest on time.',
  },
  {
    id: 'blossom-end-rot',
    title: 'Black bottom on tomato fruit (blossom end rot)',
    kind: 'watering',
    crops: ['Tomato', 'Pepper', 'Watermelon'],
    signs: 'Dark, sunken, leathery patch at the bottom of the fruit.',
    action: 'Water regularly so the soil does not swing between very dry and very wet. Remove affected fruit.',
    prevent: 'Mulch beds to keep moisture steady and add lime where soils are acidic.',
  },
  {
    id: 'dry-season-watering',
    title: 'Dry-season watering',
    kind: 'watering',
    crops: ['Tomato', 'Pepper', 'Onion', 'Okra', 'Cucumber', 'Watermelon'],
    signs: 'Leaves droop at midday and do not recover by evening; soil is dry a finger-length down.',
    action: 'Water early in the morning or late afternoon, at the base of plants. Water deeply less often instead of a little every day.',
    prevent: 'Mulch with dry grass or straw and use drip lines or watering cans to save water.',
  },
  {
    id: 'waterlogging',
    title: 'Waterlogging',
    kind: 'watering',
    crops: ['Maize', 'Cassava', 'Yam', 'Groundnut', 'Tomato'],
    signs: 'Water stands on the field after rain; leaves turn yellow and roots rot.',
    action: 'Open drainage channels to lead water off the field.',
    prevent: 'Plant on ridges or mounds in low areas during the rainy season.',
  },
  {
    id: 'stored-grain-weevils',
    title: 'Weevils in stored grain',
    kind: 'storage',
    crops: ['Maize', 'Cowpea (beans)', 'Sorghum', 'Rice'],
    signs: 'Small holes in grains, fine powder in bags, and live insects in the store.',
    action: 'Sieve and sun-dry the grain. Move it into airtight bags (such as triple-layer hermetic bags) or sealed drums.',
    prevent: 'Dry grain well before storage and clean the store before the new harvest comes in.',
  },
];

export const CROP_CARE_KIND_LABEL: Record<CropCareKind, string> = {
  pest: 'Pest',
  disease: 'Disease',
  watering: 'Watering',
  soil: 'Soil',
  storage: 'Storage',
};

export function searchCropCare(query: string, crop: string): CropCareEntry[] {
  const q = query.trim().toLowerCase();
  return CROP_CARE_LIBRARY.filter((e) => {
    if (crop && !e.crops.some((c) => c.toLowerCase().startsWith(crop.toLowerCase()))) return false;
    if (!q) return true;
    return [e.title, e.signs, e.action, e.prevent, ...e.crops].some((t) => t.toLowerCase().includes(q));
  });
}

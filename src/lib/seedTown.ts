import { createRng, pick, range } from './random';
import type { ResidentProfile, SlotId, SlotRecord } from './types';

export const CURRENT_USER_ID = 'me';

export function slotIdFor(row: number, col: number): SlotId {
  return `r${row}c${col}`;
}

const STREETS = [
  'ვაზის ქ.',
  'ლეღვის ქ.',
  'ბროწეულის ქ.',
  'ატამის ქ.',
  'კაკლის ქ.',
  'ალუბლის ქ.',
  'თუთის ქ.',
  'ნუშის ქ.',
  'მსხლის ქ.',
  'ტყემლის ქ.',
];

const FIRST_NAMES = [
  'ნინო', 'გიორგი', 'მარიამ', 'ლუკა', 'ანა', 'დავით', 'თამარ', 'ნიკა', 'სალომე', 'ირაკლი',
  'ელენე', 'ლევან', 'ქეთევან', 'ზურაბ', 'მაკა', 'საბა', 'ნათია', 'ალექსანდრე', 'ეკა', 'დემეტრე',
];

const LAST_NAMES = [
  'ბერიძე', 'კაპანაძე', 'გელაშვილი', 'მაისურაძე', 'ლომიძე', 'ჯავახიშვილი', 'ცინცაძე',
  'ხარაიშვილი', 'აბაშიძე', 'ნოზაძე', 'წერეთელი', 'კვარაცხელია',
];

const INTERESTS = [
  'არქიტექტურა', 'ჯაზი', 'ველოსიპედი', 'კერამიკა', 'ფოტოგრაფია', 'ღვინის კულტურა',
  'ბაღჩა', 'დიზაინი', 'ლაშქრობა', 'კულინარია', 'წიგნები', 'ჭადრაკი', 'ცეკვა', 'კინო',
];

const BUSINESSES = [
  'კუთხის საცხობი „ტონე“',
  'დიზაინ-სტუდია „ფიქრი“',
  'ველოსახელოსნო „ბორბალი“',
  'ყავის ბარი „დილა“',
  'ყვავილების მაღაზია „იასამანი“',
  'წიგნის სახლი „ფურცელი“',
  'კერამიკის სახელოსნო „თიხა“',
  'ფოტოსტუდია „კადრი“',
  'ღვინის ბარი „ქვევრი“',
  'პროგრამული სტუდია „ნაკადი“',
];

const INTERIOR_STYLES = [
  'თბილი სკანდინავიური', 'ძველი თბილისური აივნით', 'ლოფტი აგურის კედლებით',
  'მინიმალისტური მუხა', 'ხმელთაშუაზღვისპირა', 'ვინტაჟური ბიბლიოთეკით',
];

const BIOS = [
  'მიყვარს დილის ყავა აივანზე და მეზობლებთან საუბარი.',
  'ვაშენებ პატარა ბიზნესს და ვეძებ თანამოაზრეებს უბანში.',
  'შაბათობით ეზოში პატარა ბაზრობას ვაწყობ.',
  'ვაგროვებ ძველ რუკებს და ქალაქის ისტორიებს.',
  'ჩემი კარი ყოველთვის ღიაა კარგი იდეებისთვის.',
  'საღამოობით ფანჯრიდან ქუჩის განათებას ვუყურებ.',
];

/** Slots the current user owns in the seeded district. */
const MY_SLOTS = new Set<SlotId>(['r4c2', 'r5c7', 'r1c6', 'r8c3']);

function makeResident(rng: () => number): ResidentProfile {
  const interests = new Set<string>();
  const count = 3 + Math.floor(rng() * 3);
  while (interests.size < count) interests.add(pick(rng, INTERESTS));
  return {
    displayName: `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`,
    bio: pick(rng, BIOS),
    interests: [...interests],
    business: pick(rng, BUSINESSES),
    interiorStyle: pick(rng, INTERIOR_STYLES),
    connections: 4 + Math.floor(rng() * 80),
    fluxScore: Math.round(range(rng, 120, 980)),
  };
}

export function seedTownSlots(rows: number, cols: number, seed = 1337): Record<SlotId, SlotRecord> {
  const rng = createRng(seed);
  const slots: Record<SlotId, SlotRecord> = {};
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const id = slotIdFor(row, col);
      const mine = MY_SLOTS.has(id);
      const forSale = !mine && rng() < 0.24;
      const resident = forSale ? null : makeResident(rng);
      if (resident && mine) resident.displayName = 'შენ';
      slots[id] = {
        id,
        row,
        col,
        address: `${STREETS[row % STREETS.length]} ${col + 1}`,
        ownerId: forSale ? null : mine ? CURRENT_USER_ID : `resident-${id}`,
        resident,
        price: Math.round(range(rng, 180, 640)) * 1000,
        notes: {},
      };
    }
  }
  return slots;
}

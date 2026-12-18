// Indian Automobile OEM -> Segment -> Models catalog (2025-2026)
// Mirrors frontend/src/config/oemCatalog.js

const SEGMENTS = [
  { value: '2W', label: 'Two-Wheeler (2W)' },
  { value: '3W', label: 'Three-Wheeler (3W)' },
  { value: '4W', label: 'Four-Wheeler (4W)' },
  { value: 'CV', label: 'Commercial Vehicle (CV)' },
  { value: 'general', label: 'General / Non-Vehicle' }
];

const OEM_SEGMENTS = {
  Hero: ['2W'],
  Yamaha: ['2W'],
  Suzuki: ['2W', '4W'],
  Honda: ['2W', '4W'],
  Bajaj: ['2W', '3W'],
  TVS: ['2W', '3W'],
  Atul: ['3W'],
  Piaggio: ['3W'],
  Hyundai: ['4W'],
  Toyota: ['4W'],
  Tata: ['4W', 'CV'],
  Mahindra: ['4W', '3W', 'CV'],
  Bmw: ['4W', '2W'],
  Other: ['2W', '3W', '4W', 'CV', 'general']
};

const OEM_MODELS = {
  Hero: {
    '2W': [
      'Splendor Plus', 'Splendor+ XTEC', 'HF Deluxe', 'Passion+', 'Glamour',
      'Super Splendor', 'Xtreme 125R', 'Xtreme 160R', 'Xpulse 200 4V',
      'Karizma XMR', 'Mavrick 440', 'Pleasure+', 'Destini 125', 'Xoom 110', 'Vida V1 / V2 (EV)'
    ]
  },
  Honda: {
    '2W': [
      'Activa 6G', 'Activa 125', 'Dio', 'Dio 125', 'Shine 100', 'Shine 125',
      'SP 125', 'SP 160', 'Unicorn', 'Hornet 2.0', 'NX200', 'CB350 / H\'ness CB350'
    ],
    '4W': ['Amaze', 'City', 'City e:HEV', 'Elevate']
  },
  Bajaj: {
    '2W': [
      'Platina 100', 'Platina 110', 'CT 110X', 'CT 125X', 'Pulsar 125',
      'Pulsar N150', 'Pulsar N160', 'Pulsar NS160', 'Pulsar NS200', 'Pulsar N250',
      'Pulsar RS200', 'Avenger 160 / 220', 'Dominar 250 / 400', 'Freedom 125 (CNG)', 'Chetak (EV)'
    ],
    '3W': [
      'RE Compact (Petrol / CNG / LPG)', 'RE Optima', 'Maxima Z', 'Maxima X Wide',
      'Maxima C (Cargo)', 'GoGo EV'
    ]
  },
  TVS: {
    '2W': [
      'Sport', 'Radeon', 'Star City+', 'Raider 125', 'Apache RTR 160 / 4V',
      'Apache RTR 200 4V', 'Apache RR 310', 'Ronin', 'Jupiter 110', 'Jupiter 125',
      'Ntorq 125', 'XL100', 'iQube (EV)', 'TVS X (EV)'
    ],
    '3W': ['TVS King Deluxe', 'TVS King Duramax', 'TVS King EV Max', 'TVS King Kargo']
  },
  Suzuki: {
    '2W': [
      'Access 125', 'Burgman Street / EX', 'Avenis 125', 'Gixxer 150 / SF',
      'Gixxer 250 / SF 250', 'V-Strom SX'
    ],
    '4W': [
      'Alto K10', 'WagonR', 'Swift', 'Dzire', 'Baleno', 'Fronx',
      'Brezza', 'Grand Vitara', 'Ertiga', 'XL6', 'Jimny', 'Invicto'
    ]
  },
  Yamaha: {
    '2W': [
      'Fascino 125 Fi Hybrid', 'RayZR 125 Fi Hybrid', 'Aerox 155',
      'FZ-S FI', 'FZ-X', 'MT-15 V2', 'R15 V4 / R15M'
    ]
  },
  Atul: {
    '3W': ['Atul Gem (Cargo / Pax)', 'Atul Shakti', 'Atul Rik', 'Atul Elite (EV)', 'Atul Mobili / Energie (EV)']
  },
  Piaggio: {
    '3W': ['Ape City+', 'Ape Auto DX', 'Ape Xtra LDX', 'Ape E-City (EV)', 'Ape E-Xtra (Cargo EV)']
  },
  Hyundai: {
    '4W': [
      'Grand i10 Nios', 'i20 / i20 N Line', 'Aura', 'Exter', 'Venue',
      'Creta', 'Creta N Line', 'Creta Electric', 'Alcazar', 'Verna', 'Tucson', 'Ioniq 5'
    ]
  },
  Tata: {
    '4W': [
      'Tiago', 'Tiago EV', 'Tigor', 'Tigor EV', 'Altroz', 'Punch', 'Punch EV',
      'Nexon', 'Nexon EV', 'Curvv / Curvv EV', 'Harrier', 'Safari'
    ],
    'CV': ['Ace Gold / Ace EV', 'Intra V10 / V30 / V50', 'Yodha', 'Magic', 'Winger']
  },
  Mahindra: {
    '4W': [
      'Bolero', 'Bolero Neo', 'XUV 3XO', 'XUV400 (EV)', 'Thar', 'Thar Roxx',
      'Scorpio Classic', 'Scorpio-N', 'XUV700', 'BE 6', 'XEV 9e'
    ],
    '3W': ['Treo / Treo Yaari (EV)', 'Treo Zor / Zor Grand (EV)', 'Alfa'],
    'CV': ['Jeeto', 'Bolero Pik-Up / Maxx', 'Supro']
  },
  Toyota: {
    '4W': [
      'Glanza', 'Urban Cruiser Taisor', 'Rumion', 'Urban Cruiser Hyryder',
      'Innova Crysta', 'Innova Hycross', 'Hilux', 'Fortuner', 'Legender', 'Camry'
    ]
  },
  Bmw: {
    '4W': ['2 Series Gran Coupe', '3 Series', '5 Series', 'X1', 'X3', 'X5', 'iX1', 'i4'],
    '2W': ['G 310 R', 'G 310 RR', 'G 310 GS', 'C 400 GT', 'CE 04 (EV)']
  }
};

function getSegmentsForOem(oem) {
  const allowed = OEM_SEGMENTS[oem] || OEM_SEGMENTS.Other;
  return SEGMENTS.filter(s => allowed.includes(s.value));
}

function getDefaultSegmentForOem(oem) {
  const segs = getSegmentsForOem(oem);
  return segs.length === 1 ? segs[0].value : (segs[0]?.value || '4W');
}

function getModelsFor(oem, segment) {
  if (!oem || !segment) return [];
  return OEM_MODELS[oem]?.[segment] || [];
}

module.exports = {
  SEGMENTS,
  OEM_SEGMENTS,
  OEM_MODELS,
  getSegmentsForOem,
  getDefaultSegmentForOem,
  getModelsFor
};

// Delta Green Agent generator — pure engine.
//
// Same contract as cthulhu.js: no DOM, no global side effects, and every bit of
// randomness flows through an injectable `rng`. Covers creation (stats,
// profession, bonus skills, damaged veterans, bonds) and the handful of
// at-the-table rules the digital sheet automates (tests, SAN loss, damage,
// lethality, end-of-session improvement).

import { die, roll, pick } from './cthulhu.js';

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

export const STATS = ['STR', 'CON', 'DEX', 'INT', 'POW', 'CHA'];
export const STAT_NAMES = {
  STR: 'Strength', CON: 'Constitution', DEX: 'Dexterity',
  INT: 'Intelligence', POW: 'Power', CHA: 'Charisma',
};
export const STAT_MIN = 3;
export const STAT_MAX = 18;
export const STAT_POINTS = 72;
export const STAT_ARRAYS = [
  { name: 'Well-rounded', values: [13, 13, 12, 12, 11, 11] },
  { name: 'Focused', values: [15, 14, 12, 11, 10, 10] },
  { name: 'Highly focused', values: [17, 14, 13, 10, 10, 8] },
];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const sum = (a) => a.reduce((x, y) => x + y, 0);

/** 4d6, drop the lowest. */
export function rollStat(rng = Math.random) {
  const { total, faces } = roll(4, 6, rng);
  return total - Math.min(...faces);
}

export function rollStats(rng = Math.random) {
  return Object.fromEntries(STATS.map((k) => [k, rollStat(rng)]));
}

/** Hand out `values` best-first to the profession's key stats, the rest at random. */
export function assignStats(values, recommended = [], rng = Math.random) {
  const sorted = [...values].sort((a, b) => b - a);
  const order = [...recommended, ...shuffle(STATS.filter((s) => !recommended.includes(s)), rng)];
  return Object.fromEntries(order.map((k, i) => [k, sorted[i]]));
}

export function statPointsRemaining(stats) {
  return STAT_POINTS - sum(STATS.map((k) => stats[k]));
}

export function damageBonus(str) {
  if (str <= 4) return -2;
  if (str <= 8) return -1;
  if (str <= 12) return 0;
  if (str <= 16) return 1;
  return 2;
}

/** Values that always follow from the stats. SAN and BP drift in play, so they live on the agent. */
export function derive(stats) {
  return {
    hpMax: Math.ceil((stats.STR + stats.CON) / 2),
    wpMax: stats.POW,
    sanStart: stats.POW * 5,
    damageBonus: damageBonus(stats.STR),
  };
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export const SKILL_BASES = {
  Accounting: 10, Alertness: 20, Anthropology: 0, Archeology: 0, Artillery: 0,
  Athletics: 30, Bureaucracy: 10, 'Computer Science': 0, Criminology: 10,
  Demolitions: 0, Disguise: 10, Dodge: 30, Drive: 20, Firearms: 20,
  'First Aid': 10, Forensics: 0, 'Heavy Machinery': 10, 'Heavy Weapons': 0,
  History: 10, HUMINT: 10, Law: 0, Medicine: 0, 'Melee Weapons': 30,
  Navigate: 10, Occult: 10, Persuade: 20, Pharmacy: 0, Psychotherapy: 10,
  Ride: 10, Search: 20, SIGINT: 0, Stealth: 10, Surgery: 0, Survival: 10,
  Swim: 20, 'Unarmed Combat': 40, Unnatural: 0,
};

/** Skills that must name a specialty, with suggestions. All start at 0%. */
export const SPECIALTIES = {
  Art: ['Photography', 'Journalism', 'Creative Writing', 'Painting', 'Film', 'Music', 'Acting'],
  Craft: ['Electrician', 'Mechanic', 'Carpentry', 'Locksmithing', 'Gunsmithing', 'Microelectronics', 'Plumbing', 'Welding'],
  'Foreign Language': ['Spanish', 'Arabic', 'Russian', 'Mandarin', 'French', 'Farsi', 'Pashto', 'German', 'Portuguese', 'Korean', 'Latin', 'Turkish'],
  'Military Science': ['Land', 'Air', 'Sea'],
  Pilot: ['Airplane', 'Helicopter', 'Small Boat', 'Ship', 'Drone'],
  Science: ['Biology', 'Chemistry', 'Physics', 'Mathematics', 'Geology', 'Astronomy', 'Genetics', 'Botany', 'Meteorology'],
};

export const PROFESSION_CAP = 80;
export const HARD_CAP = 90;
export const BONUS_PICKS = 8;
export const BONUS_STEP = 20;

/** 'Science (Biology)' → 'Science'; 'Law' → 'Law'. */
export const skillType = (name) => name.replace(/\s*\(.*\)$/, '');
export const skillBase = (name) => SKILL_BASES[name] ?? 0;

// ---------------------------------------------------------------------------
// Professions. "Name NN" strings keep the table easy to check against the book;
// "(?)" marks a specialty the player chooses.
// ---------------------------------------------------------------------------

const list = (s) => s.split(',').map((x) => {
  const m = x.trim().match(/^(.*) (\d+)$/);
  return { name: m[1], value: Number(m[2]) };
});
const choose = (n, s) => ({ n, from: list(s) });
const prof = (name, stats, bonds, blurb, employers, skills, ...choices) =>
  ({ name, stats, bonds, blurb, employers, skills: list(skills), choices });

export const PROFESSIONS = [
  prof('Anthropologist or Historian', ['INT'], 4, 'You know what people used to believe, and how many of them died of it.',
    ['State university', 'The Smithsonian', 'A private museum'],
    'Bureaucracy 40, Foreign Language (?) 50, Foreign Language (?) 30, History 60, Occult 40, Persuade 40',
    choose(1, 'Anthropology 50, Archeology 50'),
    choose(2, 'Anthropology 40, Archeology 40, HUMINT 50, Navigate 50, Ride 50, Search 60, Survival 50')),
  prof('Computer Scientist or Engineer', ['INT'], 3, 'Every system has a flaw. You used to find that comforting.',
    ['Defense contractor', 'NSA', 'A cloud security startup'],
    'Computer Science 60, Craft (Electrician) 30, Craft (Mechanic) 30, Craft (Microelectronics) 40, Science (Mathematics) 40, SIGINT 40',
    choose(4, 'Accounting 50, Bureaucracy 50, Craft (?) 40, Foreign Language (?) 40, Heavy Machinery 50, Law 40, Science (?) 40')),
  prof('Federal Agent', ['CON', 'POW', 'CHA'], 3, 'A badge, a caseload, and one file that never made it into the system.',
    ['FBI', 'ATF', 'DEA', 'U.S. Marshals Service', 'Homeland Security Investigations'],
    'Alertness 50, Bureaucracy 40, Criminology 50, Drive 50, Firearms 50, Forensics 30, HUMINT 60, Law 30, Persuade 50, Search 50, Unarmed Combat 60',
    choose(1, 'Accounting 60, Computer Science 50, Foreign Language (?) 50, Heavy Weapons 50, Pharmacy 50')),
  prof('Physician', ['INT', 'POW', 'DEX'], 3, 'You signed a death certificate you knew was a lie.',
    ['CDC', 'A county hospital', 'Army Medical Corps', "The medical examiner's office"],
    'Bureaucracy 50, First Aid 60, Medicine 60, Persuade 40, Pharmacy 50, Science (Biology) 60, Search 40',
    choose(2, 'Forensics 50, Psychotherapy 60, Science (?) 50, Surgery 50')),
  prof('Scientist', ['INT'], 4, 'The results were reproducible. That was the problem.',
    ['A national laboratory', 'USGS', 'State university', 'A biotech firm'],
    'Bureaucracy 40, Computer Science 40, Science (?) 60, Science (?) 50, Science (?) 50',
    choose(3, 'Accounting 50, Craft (?) 40, Foreign Language (?) 40, Forensics 40, Law 40, Pharmacy 40')),
  prof('Special Operator', ['STR', 'CON', 'POW'], 2, 'You were trained for everything except what was in the cave.',
    ['Army Special Forces', 'Naval Special Warfare', 'Marine Raiders', 'FBI Hostage Rescue Team'],
    'Alertness 60, Athletics 60, Demolitions 40, Firearms 60, Heavy Weapons 50, Melee Weapons 50, Military Science (Land) 60, Navigate 50, Stealth 50, Survival 50, Swim 50, Unarmed Combat 60'),
  prof('Criminal', ['STR', 'DEX'], 4, 'Somebody made your charges vanish. Now they call when they need a door opened.',
    ['Self-employed', 'A regional crew', 'A bail bond office, on paper'],
    'Alertness 50, Criminology 60, Dodge 40, Drive 50, Firearms 40, Law 40, Melee Weapons 40, Persuade 50, Stealth 50, Unarmed Combat 50',
    choose(2, 'Craft (Locksmithing) 40, Demolitions 40, Disguise 50, Foreign Language (?) 40, Forensics 40, HUMINT 50, Navigate 50, Occult 50, Pharmacy 40')),
  prof('Firefighter', ['STR', 'DEX', 'CON'], 3, 'You went back in for a voice. It was not a person.',
    ['City fire department', 'U.S. Forest Service', 'County arson unit'],
    'Alertness 50, Athletics 60, Craft (Electrician) 40, Craft (Mechanic) 40, Demolitions 50, Drive 50, First Aid 50, Forensics 40, Heavy Machinery 50, Navigate 50, Search 40'),
  prof('Foreign Service Officer', ['INT', 'CHA'], 3, 'Diplomatic pouches are never searched. You wish yours had been.',
    ['State Department', 'USAID'],
    'Accounting 40, Anthropology 40, Bureaucracy 60, Foreign Language (?) 50, Foreign Language (?) 50, Foreign Language (?) 40, History 40, HUMINT 50, Law 40, Persuade 50'),
  prof('Intelligence Analyst', ['INT'], 3, 'You connected the reports. Then the reports were pulled.',
    ['CIA', 'NSA', 'Defense Intelligence Agency', 'FBI field intelligence'],
    'Anthropology 40, Bureaucracy 50, Computer Science 40, Criminology 40, Foreign Language (?) 50, Foreign Language (?) 50, Foreign Language (?) 40, History 40, HUMINT 50, SIGINT 40'),
  prof('Intelligence Case Officer', ['INT', 'POW', 'CHA'], 2, 'You recruit people into danger for a living. One of them keeps writing.',
    ['CIA', 'Defense Intelligence Agency'],
    'Alertness 50, Bureaucracy 40, Criminology 50, Disguise 50, Drive 40, Firearms 40, Foreign Language (?) 50, Foreign Language (?) 40, HUMINT 60, Persuade 60, Stealth 50, Unarmed Combat 50'),
  prof('Lawyer or Business Executive', ['INT', 'CHA'], 4, 'You can make a problem disappear with one phone call. You owe someone for that.',
    ['A Beltway law firm', 'Department of Justice', 'A holding company'],
    'Accounting 50, Bureaucracy 50, HUMINT 40, Persuade 60',
    choose(4, 'Computer Science 50, Criminology 60, Foreign Language (?) 50, Law 50, Pharmacy 50')),
  prof('Media Specialist', ['INT', 'CHA'], 4, 'You had the story of a lifetime. You buried it yourself.',
    ['A metro newspaper', 'Freelance', 'A public radio station'],
    'Art (?) 60, History 40, HUMINT 40, Persuade 50',
    choose(5, 'Anthropology 40, Archeology 40, Art (?) 40, Bureaucracy 50, Computer Science 40, Criminology 50, Foreign Language (?) 40, Law 40, Military Science (?) 40, Occult 50, Science (?) 40')),
  prof('Nurse or Paramedic', ['INT', 'POW', 'CHA'], 4, 'The patient had no pulse for the entire ride, and talked the whole way.',
    ['City EMS', 'A VA hospital', 'A flight rescue service'],
    'Alertness 40, Bureaucracy 40, First Aid 60, HUMINT 40, Medicine 40, Persuade 40, Pharmacy 40, Science (Biology) 40',
    choose(2, 'Drive 60, Forensics 40, Navigate 50, Psychotherapy 50, Search 60')),
  prof('Pilot or Sailor', ['DEX', 'INT'], 3, 'The flight plan says you landed somewhere else.',
    ['U.S. Coast Guard', 'U.S. Air Force', 'U.S. Navy', 'A charter outfit'],
    'Alertness 60, Bureaucracy 30, Craft (Electrician) 40, Craft (Mechanic) 40, Navigate 50, Pilot (?) 60, Science (Meteorology) 40, Swim 40',
    choose(2, 'Foreign Language (?) 50, Pilot (?) 50, Heavy Weapons 50, Military Science (?) 50')),
  prof('Police Officer', ['STR', 'CON', 'POW'], 3, 'You worked the scene before the men in unmarked cars took it away.',
    ['A big-city police department', "A county sheriff's office", 'State police'],
    'Alertness 60, Bureaucracy 40, Criminology 40, Drive 50, Firearms 40, First Aid 30, HUMINT 50, Law 30, Melee Weapons 50, Navigate 40, Persuade 40, Search 40, Unarmed Combat 60',
    choose(1, 'Forensics 50, Heavy Machinery 60, Heavy Weapons 50, Ride 60')),
  prof('Program Manager', ['INT', 'CHA'], 4, 'You found a budget line for something that should not need feeding.',
    ['General Services Administration', 'Department of Energy', 'An aid foundation'],
    'Accounting 60, Bureaucracy 60, Computer Science 50, Criminology 30, Foreign Language (?) 50, History 40, Law 40, Persuade 50',
    choose(1, 'Anthropology 30, Art (?) 30, Craft (?) 30, Science (?) 30')),
  prof('Soldier or Marine', ['STR', 'CON'], 4, 'Your whole squad gave the same statement. None of you wrote it.',
    ['U.S. Army', 'U.S. Marine Corps', 'National Guard'],
    'Alertness 50, Athletics 50, Bureaucracy 30, Drive 40, Firearms 40, First Aid 40, Military Science (Land) 40, Navigate 40, Persuade 30, Unarmed Combat 50',
    choose(3, 'Artillery 40, Computer Science 40, Craft (?) 40, Demolitions 40, Foreign Language (?) 40, Heavy Machinery 50, Heavy Weapons 40, Search 60, SIGINT 40, Swim 60')),
];

export const professionByName = (name) => PROFESSIONS.find((p) => p.name === name) || null;

/** Every "(?)" entry of a profession: fixed ones are 'f<i>', optional ones 'c<group>.<i>'. */
export function specialtySlots(p) {
  const out = [];
  p.skills.forEach((s, i) => s.name.includes('(?)') && out.push({ id: `f${i}`, ...s }));
  p.choices.forEach((c, g) => c.from.forEach((s, i) =>
    s.name.includes('(?)') && out.push({ id: `c${g}.${i}`, ...s })));
  return out;
}

export function randomSpecs(p, rng = Math.random) {
  const used = new Set([...p.skills, ...p.choices.flatMap((c) => c.from)].map((s) => s.name));
  const specs = {};
  for (const { id, name } of specialtySlots(p)) {
    const type = skillType(name);
    const spec = pick(SPECIALTIES[type].filter((s) => !used.has(`${type} (${s})`)), rng);
    used.add(`${type} (${spec})`);
    specs[id] = spec;
  }
  return specs;
}

/** Random optional picks, never the same skill from two groups. */
export function randomChoices(p, rng = Math.random) {
  const taken = new Set();
  return p.choices.map(({ n, from }) => {
    const open = from.map((_, i) => i).filter((i) => from[i].name.includes('(?)') || !taken.has(from[i].name));
    const got = shuffle(open, rng).slice(0, n).sort((a, b) => a - b);
    got.forEach((i) => taken.add(from[i].name));
    return got;
  });
}

const named = (skill, spec) => skill.name.replace('?', spec || 'unspecified');

/** Profession skills as [{name, value}] in book order, given picks and specialties. */
export function professionSkills(p, choices = [], specs = {}) {
  return [
    ...p.skills.map((s, i) => ({ name: named(s, specs[`f${i}`]), value: s.value })),
    ...p.choices.flatMap((c, g) => (choices[g] || []).map((i) =>
      ({ name: named(c.from[i], specs[`c${g}.${i}`]), value: c.from[i].value }))),
  ];
}

// ---------------------------------------------------------------------------
// Damaged veterans
// ---------------------------------------------------------------------------

export const VETERANS = [
  { id: '', name: 'Not yet damaged', effect: 'No changes. Give it time.' },
  { id: 'violence', name: 'Extreme violence', effect: 'Occult +10%, SAN −5, CHA −3 (and so each Bond −3). Adapted to violence.' },
  { id: 'captivity', name: 'Captivity or imprisonment', effect: 'Occult +10%, SAN −5, POW −3. Adapted to helplessness.' },
  { id: 'hard', name: 'Hard experience', effect: 'Occult +10%, four other skills +10% (up to 90%), SAN −5, one fewer Bond.' },
  { id: 'unnatural', name: 'Things no one was meant to know', effect: 'Unnatural +10%, Occult +20%, SAN reduced by POW, and a disorder.' },
];

// ---------------------------------------------------------------------------
// Flavor tables (original text)
// ---------------------------------------------------------------------------

const FIRST = {
  feminine: ['Dana', 'Marisol', 'Renee', 'Tamika', 'Claire', 'Priya', 'Joanna', 'Leah', 'Monique', 'Erin', 'Soo-jin', 'Valeria', 'Ruth', 'Nadia'],
  masculine: ['Marcus', 'Daniel', 'Hector', 'Tom', 'Andre', 'Vikram', 'Paul', 'Isaac', 'Ray', 'Kevin', 'Minh', 'Owen', 'Luis', 'Stephen'],
  neutral: ['Alex', 'Jordan', 'Casey', 'Morgan', 'Sam', 'Robin', 'Taylor', 'Quinn', 'Jamie', 'Reese', 'Avery', 'Drew'],
};
const LAST = ['Alvarez', 'Becker', 'Calloway', 'Dietrich', 'Espinoza', 'Farrow', 'Grady', 'Hollis', 'Iverson', 'Jeong',
  'Kowalski', 'Lindqvist', 'Mbeki', 'Navarro', 'Okafor', 'Pruitt', 'Quintero', 'Rasmussen', 'Sandoval', 'Tran',
  'Underhill', 'Varga', 'Whitlock', 'Yazzie', 'Zielinski', 'Patel', 'Boone', 'Castellano'];

export const BONDS = ['Spouse, who has stopped asking where you go', 'Ex-spouse and co-parent', 'Teenage child',
  'Young child who draws what you will not describe', 'Aging father with failing memory', 'Mother, who calls every Sunday',
  'Sibling who still owes you money', 'Partner from your first posting', 'Your old squad, on a group chat',
  'Best friend from high school', 'Sponsor from the Tuesday meeting', 'Therapist you mostly lie to',
  'Priest who heard one confession too many', 'Neighbor who feeds the dog', 'Mentor who retired early and will not say why',
  'Coworkers who cover for you', 'Widow of someone you could not save', 'Someone new, three dates in'];

export const MOTIVATIONS = ['No one else should have to see it.', 'Finding out what really happened to my partner.',
  'My kids growing up in a normal world.', 'Faith, or what is left of it.', 'Restoring an old truck, one part at a time.',
  'The oath meant something when I took it.', 'I am good at this and nothing else.', 'Fly fishing where there is no signal.',
  'Proving the official report wrong.', 'Coaching on Saturdays.', 'Curiosity. God help me.', 'Paying back the person who pulled me out.',
  'Twelve years sober, one day at a time.', 'Finishing the book.', 'Somebody has to remember their names.', 'Sunday dinner, whenever I can make it.'];

export const RECRUITMENTS = ['You pulled a body out of a reservoir. The dental records were from 1931.',
  'A traffic stop. The trunk was much deeper than the car.', 'Your team cleared a farmhouse with one more room inside than outside.',
  'You translated a recording, then slept for four days.', 'An autopsy subject had your own fingerprints.',
  'A missing child came home. Two weeks later, so did the other one.', 'You traced a radio signal to a grave.',
  'Everyone on the night shift dreamed the same address. You drove there.', 'A suspect told you what you would say next, for an hour.',
  'You burned the evidence before anyone told you to. That impressed someone.'];

export const DISORDERS = ['Addiction', 'Amnesia', 'Depersonalization', 'Depression', 'Dissociative identity', 'Fugues',
  'Intermittent explosive disorder', 'Megalomania', 'Obsession', 'Paranoia', 'Phobia', 'PTSD', 'Sleep disorder'];

export const WEAPONS = [
  { name: 'Unarmed attack', skill: 'Unarmed Combat', damage: '1D4-1', lethality: 0, range: 'Touch', melee: true },
  { name: 'Knife', skill: 'Melee Weapons', damage: '1D4', lethality: 0, range: 'Touch', melee: true },
  { name: 'Light pistol', skill: 'Firearms', damage: '1D8', lethality: 0, range: '10 m', melee: false },
  { name: 'Medium pistol', skill: 'Firearms', damage: '1D10', lethality: 0, range: '15 m', melee: false },
  { name: 'Heavy pistol', skill: 'Firearms', damage: '1D12', lethality: 0, range: '20 m', melee: false },
  { name: 'Shotgun (shot)', skill: 'Firearms', damage: '2D10', lethality: 0, range: '50 m', melee: false },
  { name: 'Rifle or carbine', skill: 'Firearms', damage: '1D12', lethality: 0, range: '100 m', melee: false },
];

const GEAR = ['Burner phone, battery out', 'Flashlight and spare cells', 'Nitrile gloves', 'Evidence bags, unlabeled',
  'First aid kit', 'Road flares', 'Cash in small bills', 'Bolt cutters', 'Digital camera with no network',
  'Go-bag with a change of clothes', 'Paper maps', 'Notebook with pages torn out', 'Thermos', 'Box of heavy-duty trash bags'];

export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function rollName(rng = Math.random, gender) {
  const g = FIRST[gender] ? gender : pick(Object.keys(FIRST), rng);
  return `${pick(FIRST[g], rng)} ${pick(LAST, rng)}`;
}

// ---------------------------------------------------------------------------
// Creation. A "draft" is the plain set of decisions; buildAgent() turns it into
// a sheet. The wizard edits a draft, the instant generator randomizes one.
// ---------------------------------------------------------------------------

const cappedAdd = (value, add, cap) => Math.max(value, Math.min(cap, value + add));

/** name → percentage after profession and bonus picks (before veteran changes). */
export function draftSkills(draft) {
  const p = professionByName(draft.profession);
  const skills = new Map(Object.entries(SKILL_BASES));
  for (const n of draft.extra || []) if (!skills.has(n)) skills.set(n, 0);
  if (p) {
    for (const { name, value } of professionSkills(p, draft.choices, draft.specs)) {
      skills.set(name, Math.max(value, skills.get(name) ?? 0));
    }
  }
  for (const n of (draft.bonus || []).slice(0, BONUS_PICKS)) {
    if (n !== 'Unnatural' && skills.has(n)) skills.set(n, cappedAdd(skills.get(n), BONUS_STEP, PROFESSION_CAP));
  }
  return skills;
}

/** Mostly shore up what the Agent already does; sometimes a life outside the job. */
export function randomBonus(draft, rng = Math.random) {
  const p = professionByName(draft.profession);
  const own = professionSkills(p, draft.choices, draft.specs).map((s) => s.name);
  const anyone = ['Alertness', 'Athletics', 'Dodge', 'Drive', 'Firearms', 'First Aid', 'HUMINT', 'Persuade', 'Search',
    'Stealth', 'Survival', 'Occult', 'History', 'Swim', 'Unarmed Combat'];
  const bonus = [];
  while (bonus.length < BONUS_PICKS) {
    const now = draftSkills({ ...draft, bonus });
    // Prefer picks that get the full +20.
    const open = (names) => names.filter((n) => now.get(n) <= PROFESSION_CAP - BONUS_STEP);
    const mine = open(own);
    const pool = mine.length && rng() < 0.55 ? mine : open(anyone);
    bonus.push(pick(pool.length ? pool : mine, rng));
  }
  return bonus;
}

export const bondCount = (draft) =>
  Math.max(0, (professionByName(draft.profession)?.bonds ?? 0) - (draft.veteran === 'hard' ? 1 : 0));

export function randomDraft(opts = {}, rng = Math.random) {
  const p = professionByName(opts.profession) || pick(PROFESSIONS, rng);
  const values = STATS.map(() => rollStat(rng));
  const draft = {
    stats: assignStats(values, p.stats, rng),
    profession: p.name,
    choices: randomChoices(p, rng),
    specs: randomSpecs(p, rng),
    extra: [],
    veteran: opts.veteran === 'random' ? pick(VETERANS, rng).id : opts.veteran || '',
    name: rollName(rng, opts.gender),
    age: 26 + die(15, rng) + die(12, rng),
    employer: pick(p.employers, rng),
    nationality: 'American',
    bonds: shuffle(BONDS, rng).slice(0, p.bonds),
    motivations: shuffle(MOTIVATIONS, rng).slice(0, 5),
    recruitment: pick(RECRUITMENTS, rng),
    disorder: pick(DISORDERS, rng),
  };
  draft.bonus = randomBonus(draft, rng);
  draft.hard = randomHard(draft, rng);
  draft.gear = shuffle(GEAR, rng).slice(0, 5).join('\n');
  return draft;
}

/** Four distinct skills for the "hard experience" veteran, taken from the strongest. */
export function randomHard(draft, rng = Math.random) {
  const best = [...draftSkills(draft)].filter(([n]) => n !== 'Unnatural' && n !== 'Occult')
    .sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n]) => n);
  return shuffle(best, rng).slice(0, 4);
}

export function buildAgent(draft) {
  const stats = { ...draft.stats };
  const skills = draftSkills(draft);
  const bump = (n, by) => skills.set(n, cappedAdd(skills.get(n) ?? 0, by, HARD_CAP));
  let san = stats.POW * 5; // Set before any veteran POW loss, which does not lower SAN.
  const vet = draft.veteran;
  if (vet) bump('Occult', vet === 'unnatural' ? 20 : 10);
  if (vet === 'unnatural') { bump('Unnatural', 10); san -= stats.POW; } else if (vet) san -= 5;
  if (vet === 'violence') stats.CHA = Math.max(1, stats.CHA - 3);
  if (vet === 'captivity') stats.POW = Math.max(1, stats.POW - 3);
  if (vet === 'hard') {
    [...new Set(draft.hard || [])].filter((n) => skills.has(n) && n !== 'Unnatural' && n !== 'Occult')
      .slice(0, 4).forEach((n) => bump(n, 10));
  }

  const armed = skills.get('Firearms') >= 40;
  return normalizeAgent({
    name: draft.name, profession: draft.profession, employer: draft.employer,
    nationality: draft.nationality, age: draft.age, stats,
    hp: derive(stats).hpMax, wp: stats.POW, san, bp: Math.max(0, san - stats.POW),
    violence: vet === 'violence' ? 3 : 0, helplessness: vet === 'captivity' ? 3 : 0,
    skills: [...skills].map(([name, value]) => ({ name, value, failed: false })),
    bonds: Array.from({ length: bondCount(draft) }, (_, i) => ({ name: draft.bonds?.[i] || '', score: stats.CHA })),
    motivations: draft.motivations, disorders: vet === 'unnatural' ? [draft.disorder || DISORDERS[0]] : [],
    weapons: [WEAPONS[0], ...(armed ? [WEAPONS[3]] : [])],
    background: [draft.recruitment, vet && `Damaged veteran: ${VETERANS.find((v) => v.id === vet).name}.`].filter(Boolean).join('\n'),
    gear: draft.gear, wounds: '', notes: '',
  });
}

export function makeAgent(opts = {}) {
  const rng = opts.rng || Math.random;
  return buildAgent(randomDraft(opts, rng));
}

/** Problems that stop a draft being legal; empty means ready. */
export function statProblems(draft) {
  const out = [];
  if (!STATS.every((k) => draft.stats[k] >= STAT_MIN && draft.stats[k] <= STAT_MAX)) out.push('Every stat must be 3 to 18.');
  if (draft.method === 'points') {
    const left = statPointsRemaining(draft.stats);
    if (left) out.push(left > 0 ? `${left} stat points left to spend.` : `${-left} stat points over budget.`);
  }
  return out;
}

export function professionProblems(draft) {
  const p = professionByName(draft.profession);
  if (!p) return ['Choose a profession.'];
  const out = [];
  p.choices.forEach(({ n }, g) => {
    const got = (draft.choices[g] || []).length;
    if (got !== n) out.push(`Choose ${n} optional ${n === 1 ? 'skill' : 'skills'} (${got} chosen).`);
  });
  const names = professionSkills(p, draft.choices, draft.specs).map((s) => s.name.toLowerCase());
  if (names.some((n) => n.includes('(unspecified)'))) out.push('Name every specialty.');
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) out.push(`“${dup}” appears twice. Pick something different.`);
  return out;
}

// ---------------------------------------------------------------------------
// Sheet data: anything loaded from storage or a file passes through here.
// ---------------------------------------------------------------------------

export function normalizeAgent(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const str = (v, max = 4000) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
  const int = (v, lo, hi, dflt) => {
    const n = v === '' || v == null ? NaN : Number(v);
    return Number.isFinite(n) ? clamp(Math.round(n), lo, hi) : dflt;
  };
  const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
  const rows = (v, max) => arr(v, max).filter((x) => x && typeof x === 'object');
  const stats = Object.fromEntries(STATS.map((k) => [k, int(o.stats?.[k], 0, 99, 10)]));
  const d = derive(stats);
  const san = int(o.san, 0, 99, Math.min(99, d.sanStart));
  return {
    kind: 'delta-green-agent', version: 1,
    name: str(o.name, 120), profession: str(o.profession, 120), employer: str(o.employer, 120),
    nationality: str(o.nationality, 120), age: str(o.age, 20), stats,
    hp: int(o.hp, 0, 99, d.hpMax), wp: int(o.wp, 0, 99, d.wpMax), san,
    bp: int(o.bp, 0, 99, Math.max(0, san - stats.POW)),
    lastLoss: int(o.lastLoss, 0, 99, 0),
    violence: int(o.violence, 0, 3, 0), helplessness: int(o.helplessness, 0, 3, 0),
    skills: rows(o.skills, 200).map((s) => ({ name: str(s.name, 80), value: int(s.value, 0, 99, 0), failed: s.failed === true })),
    bonds: rows(o.bonds, 20).map((b) => ({ name: str(b.name, 200), score: int(b.score, 0, 99, 0) })),
    motivations: arr(o.motivations, 20).map((m) => str(m, 300)),
    disorders: arr(o.disorders, 20).map((m) => str(m, 300)),
    weapons: rows(o.weapons, 30).map((w) => ({
      name: str(w.name, 80), skill: str(w.skill, 80), damage: str(w.damage, 20),
      lethality: int(w.lethality, 0, 99, 0), range: str(w.range, 20), melee: w.melee === true,
    })),
    background: str(o.background), gear: str(o.gear), wounds: str(o.wounds), notes: str(o.notes),
  };
}

// ---------------------------------------------------------------------------
// At the table
// ---------------------------------------------------------------------------

/** Percentile test: roll at or under. Doubles are critical (either way); 01 and 100 always are. */
export function judge(rolled, target) {
  const t = clamp(target, 0, 99);
  const success = rolled === 1 || (rolled !== 100 && rolled <= t);
  const matched = rolled === 100 || rolled === 1 || rolled % 11 === 0;
  return { rolled, target: t, success, critical: matched, label: success ? (matched ? 'Critical success' : 'Success') : (matched ? 'Fumble' : 'Failure') };
}

export const test = (target, rng = Math.random) => judge(die(100, rng), target);

/** Roll '2D6+1', '1d4', '3'. Returns null when the text is not a dice expression. */
export function rollDice(expr, rng = Math.random) {
  const s = String(expr).replace(/\s+/g, '').replace(/[−–]/g, '-').toLowerCase();
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(s)) return null;
  let total = 0;
  for (const [, sign, term] of s.matchAll(/([+-]?)(\d*d\d+|\d+)/g)) {
    let v = Number(term);
    if (term.includes('d')) {
      const [n, sides] = term.split('d');
      if (Number(n || 1) > 100 || Number(sides) < 1 || Number(sides) > 1000) return null;
      v = roll(Number(n || 1), Number(sides), rng).total;
    }
    total += sign === '-' ? -v : v;
  }
  return total;
}

/** Weapon damage; Strength only helps in melee. Never below 0. */
export function rollDamage(weapon, stats, rng = Math.random) {
  const base = rollDice(weapon.damage, rng);
  return base == null ? null : Math.max(0, base + (weapon.melee ? damageBonus(stats.STR) : 0));
}

/** At or under the rating kills outright; otherwise the two dice are added as damage. */
export function rollLethality(rating, rng = Math.random) {
  const tens = die(10, rng) % 10, ones = die(10, rng) % 10;
  const rolled = tens * 10 + ones || 100;
  return { rolled, lethal: rolled <= rating, damage: (tens || 10) + (ones || 10) };
}

/** Lose SAN and work out what it does. Returns a new agent; BP only resets once a disorder is taken. */
export function loseSan(agent, amount, kind = 'unnatural') {
  const lost = Math.min(agent.san, Math.max(0, amount));
  const san = agent.san - lost;
  const next = { ...agent, san, lastLoss: lost };
  const temporary = lost >= 5;
  const broke = lost > 0 && san <= agent.bp;
  let adapted = false;
  if ((kind === 'violence' || kind === 'helplessness') && lost > 0 && agent[kind] < 3) {
    // Three hardening incidents in a row adapt you; cracking starts the count over.
    next[kind] = temporary || broke ? 0 : agent[kind] + 1;
    adapted = next[kind] === 3;
  }
  return { agent: next, lost, temporary, broke, adapted };
}

/** A full SAN test such as 1/1D6. Agents adapted to the threat always succeed. */
export function sanTest(agent, { ok = '0', bad = '1', kind = 'unnatural' }, rng = Math.random) {
  const auto = agent[kind] === 3;
  const t = auto ? null : test(agent.san, rng);
  const success = auto || t.success;
  const amount = rollDice(success ? ok : bad, rng);
  if (amount == null) return null;
  return { ...loseSan(agent, amount, kind), test: t, auto, success };
}

export function resetBreakingPoint(agent) {
  return { ...agent, bp: Math.max(0, agent.san - agent.stats.POW) };
}

/** Project onto a Bond: 1D4 WP and Bond, buying back that much of the last SAN loss. */
export function projectOntoBond(agent, i, rng = Math.random) {
  const bond = agent.bonds[i];
  if (!bond || bond.score < 1 || agent.wp < 1 || agent.lastLoss < 1) return null;
  const cost = die(4, rng);
  const saved = Math.min(cost, agent.lastLoss);
  return {
    cost, saved,
    agent: {
      ...agent, wp: Math.max(0, agent.wp - cost), san: agent.san + saved, lastLoss: 0,
      bonds: agent.bonds.map((b, j) => (j === i ? { ...b, score: Math.max(0, b.score - cost) } : b)),
    },
  };
}

/** End of session: every ticked skill gains 1D4 and is cleared. Unnatural never improves this way. */
export function improveSkills(agent, rng = Math.random) {
  const gains = [];
  const skills = agent.skills.map((s) => {
    if (!s.failed) return s;
    if (s.name === 'Unnatural') return { ...s, failed: false };
    const value = Math.min(99, s.value + die(4, rng));
    gains.push({ name: s.name, from: s.value, to: value });
    return { ...s, value, failed: false };
  });
  return { agent: { ...agent, skills }, gains };
}

export function agentText(a) {
  const d = derive(a.stats);
  const lines = (title, body) => (body.length ? ['', title, ...body] : []);
  const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
  return [
    `${a.name || 'Unnamed Agent'}: ${a.profession}`,
    [a.employer, a.nationality, a.age && `age ${a.age}`].filter(Boolean).join(', '),
    ...lines('STATISTICS', [STATS.map((k) => `${k} ${a.stats[k]} (${a.stats[k] * 5}%)`).join('  ')]),
    ...lines('DERIVED', [`HP ${a.hp}/${d.hpMax}  WP ${a.wp}/${d.wpMax}  SAN ${a.san}  Breaking Point ${a.bp}  Damage bonus ${signed(d.damageBonus)}`]),
    ...lines('SKILLS', a.skills.filter((s) => s.value > 0).map((s) => `  ${s.name} ${s.value}%${s.failed ? ' *' : ''}`)),
    ...lines('BONDS', a.bonds.map((b) => `  ${b.name || '(unnamed)'}: ${b.score}`)),
    ...lines('MOTIVATIONS', a.motivations.filter(Boolean).map((m) => `  ${m}`)),
    ...lines('DISORDERS', a.disorders.filter(Boolean).map((m) => `  ${m}`)),
    ...lines('WEAPONS', a.weapons.map((w) => `  ${w.name}: ${w.skill}, ${w.damage}${w.lethality ? `, lethality ${w.lethality}%` : ''}, ${w.range}`)),
    ...['background', 'gear', 'wounds', 'notes'].flatMap((k) => (a[k] ? lines(k.toUpperCase(), [a[k]]) : [])),
  ].join('\n');
}

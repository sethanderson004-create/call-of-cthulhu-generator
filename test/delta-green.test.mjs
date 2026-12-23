import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as dg from '../src/delta-green.js';

function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** rng that makes die(sides) return the given faces in order. */
const faces = (...fs) => () => { const [f, s] = fs.shift(); return (f - 0.5) / s; };
const skill = (a, n) => a.skills.find((s) => s.name === n)?.value;

test('4d6 drop lowest', () => {
  assert.equal(dg.rollStat(faces([6, 6], [1, 6], [5, 6], [4, 6])), 15);
  const rng = seeded(1);
  for (let i = 0; i < 2000; i++) { const v = dg.rollStat(rng); assert.ok(v >= 3 && v <= 18); }
});

test('arrays all cost the point budget', () => {
  for (const { values } of dg.STAT_ARRAYS) assert.equal(values.reduce((a, b) => a + b), dg.STAT_POINTS);
});

test('damage bonus bands and derived attributes', () => {
  assert.deepEqual([4, 5, 8, 9, 12, 13, 16, 17].map(dg.damageBonus), [-2, -1, -1, 0, 0, 1, 1, 2]);
  const d = dg.derive({ STR: 12, CON: 13, DEX: 10, INT: 10, POW: 11, CHA: 9 });
  assert.equal(d.hpMax, 13); assert.equal(d.wpMax, 11); assert.equal(d.sanStart, 55);
});

test('every profession references real skills and enough options', () => {
  for (const p of dg.PROFESSIONS) {
    for (const s of [...p.skills, ...p.choices.flatMap((c) => c.from)]) {
      assert.ok(s.name in dg.SKILL_BASES || dg.skillType(s.name) in dg.SPECIALTIES, `${p.name}: ${s.name}`);
      assert.ok(s.value > 0 && s.value <= 60);
    }
    for (const c of p.choices) assert.ok(c.from.length >= c.n);
    assert.ok(p.stats.every((s) => dg.STATS.includes(s)));
  }
});

test('random agents are legal for every profession and background', () => {
  for (const p of dg.PROFESSIONS) for (const v of dg.VETERANS) for (let i = 0; i < 25; i++) {
    const rng = seeded(i);
    const draft = dg.randomDraft({ profession: p.name, veteran: v.id }, rng);
    assert.deepEqual([...dg.statProblems(draft), ...dg.professionProblems(draft)], [], p.name);
    assert.equal(draft.bonus.length, 8);
    assert.ok([...dg.draftSkills(draft).values()].every((x) => x <= 80));
    const a = dg.buildAgent(draft);
    assert.ok(a.skills.every((s) => s.value <= 90));
    assert.equal(a.bonds.length, p.bonds - (v.id === 'hard' ? 1 : 0));
    assert.ok(a.bonds.every((b) => b.score === a.stats.CHA && b.name));
    assert.equal(a.bp, a.san - a.stats.POW);
  }
});

test('same seed, same agent', () => {
  assert.deepEqual(dg.makeAgent({ rng: seeded(7) }), dg.makeAgent({ rng: seeded(7) }));
});

test('damaged veteran effects', () => {
  const base = { ...dg.randomDraft({ profession: 'Special Operator' }, seeded(3)), bonus: [],
    stats: { STR: 12, CON: 12, DEX: 12, INT: 12, POW: 12, CHA: 12 }, hard: ['Firearms', 'Dodge', 'Stealth', 'Alertness'] };
  const mk = (veteran) => dg.buildAgent({ ...base, veteran });
  const plain = mk('');
  assert.deepEqual([plain.san, plain.bp, skill(plain, 'Occult')], [60, 48, 10]);
  const v = mk('violence');
  assert.deepEqual([v.san, v.stats.CHA, v.bonds[0].score, v.violence, skill(v, 'Occult')], [55, 9, 9, 3, 20]);
  const c = mk('captivity');
  assert.deepEqual([c.san, c.stats.POW, c.wp, c.bp, c.helplessness], [55, 9, 9, 46, 3]);
  const h = mk('hard');
  assert.deepEqual([h.san, skill(h, 'Firearms'), skill(h, 'Dodge'), h.bonds.length], [55, 70, 40, 1]);
  const u = mk('unnatural');
  assert.deepEqual([u.san, u.bp, skill(u, 'Unnatural'), skill(u, 'Occult'), u.disorders.length], [48, 36, 10, 30, 1]);
});

test('bonus picks stack, cap at 80 and never touch Unnatural', () => {
  const d = { ...dg.randomDraft({ profession: 'Federal Agent' }, seeded(2)), bonus: ['HUMINT', 'HUMINT', 'Unnatural', 'Dodge', 'Dodge'] };
  const s = dg.draftSkills(d);
  assert.deepEqual([s.get('HUMINT'), s.get('Unnatural'), s.get('Dodge')], [80, 0, 70]);
});

test('illegal drafts are explained', () => {
  const d = dg.randomDraft({ profession: 'Scientist' }, seeded(4));
  assert.equal(dg.professionProblems({ ...d, choices: [[0]] }).length, 1);
  assert.match(dg.professionProblems({ ...d, specs: { ...d.specs, f2: 'Physics', f3: 'physics' } })[0], /twice/);
  assert.match(dg.professionProblems({ ...d, specs: { ...d.specs, f2: '' } })[0], /specialty/);
});

test('percentile results', () => {
  const l = (r, t) => dg.judge(r, t).label;
  assert.equal(l(50, 50), 'Success'); assert.equal(l(51, 50), 'Failure');
  assert.equal(l(44, 50), 'Critical success'); assert.equal(l(55, 50), 'Fumble');
  assert.equal(l(1, 0), 'Critical success'); assert.equal(l(100, 120), 'Fumble');
});

test('dice expressions', () => {
  assert.equal(dg.rollDice('2D6+1', faces([3, 6], [4, 6])), 8);
  assert.equal(dg.rollDice('1d4−1', faces([1, 4])), 0);
  assert.equal(dg.rollDice('3'), 3);
  for (const bad of ['', 'x', '1d', '1d0', '999d6', '1+']) assert.equal(dg.rollDice(bad), null, bad);
});

test('damage bonus applies to melee only, floor 0', () => {
  const stats = { STR: 4 };
  assert.equal(dg.rollDamage({ damage: '1', melee: true }, stats), 0);
  assert.equal(dg.rollDamage({ damage: '1', melee: false }, stats), 1);
});

test('lethality', () => {
  assert.deepEqual(dg.rollLethality(10, faces([10, 10], [7, 10])), { rolled: 7, lethal: true, damage: 17 });
  assert.deepEqual(dg.rollLethality(10, faces([4, 10], [7, 10])), { rolled: 47, lethal: false, damage: 11 });
  assert.equal(dg.rollLethality(10, faces([10, 10], [10, 10])).rolled, 100);
});

test('SAN loss: temporary insanity, breaking point, adaptation', () => {
  const a = dg.normalizeAgent({ stats: { POW: 12 }, san: 60, bp: 48, violence: 2 });
  let r = dg.loseSan(a, 2, 'violence');
  assert.deepEqual([r.agent.san, r.adapted, r.temporary, r.broke], [58, true, false, false]);
  r = dg.loseSan(a, 5, 'violence');
  assert.deepEqual([r.temporary, r.agent.violence], [true, 0]);
  r = dg.loseSan(a, 12);
  assert.ok(r.broke);
  assert.equal(dg.resetBreakingPoint(r.agent).bp, 36);
  const hard = dg.sanTest({ ...a, violence: 3 }, { ok: '0', bad: '1D6', kind: 'violence' });
  assert.deepEqual([hard.auto, hard.lost], [true, 0]);
});

test('projecting onto a bond refunds at most the last loss', () => {
  const a = dg.normalizeAgent({ stats: { POW: 12 }, san: 50, wp: 10, lastLoss: 2, bonds: [{ name: 'x', score: 9 }] });
  const r = dg.projectOntoBond(a, 0, faces([4, 4]));
  assert.deepEqual([r.agent.san, r.agent.wp, r.agent.bonds[0].score], [52, 6, 5]);
  assert.equal(dg.projectOntoBond(r.agent, 0), null);
});

test('improvement clears ticks and skips Unnatural', () => {
  const a = dg.normalizeAgent({ skills: [{ name: 'Law', value: 98, failed: true }, { name: 'Unnatural', value: 5, failed: true }, { name: 'Swim', value: 20 }] });
  const { agent, gains } = dg.improveSkills(a, faces([4, 4]));
  assert.deepEqual(agent.skills.map((s) => s.value), [99, 5, 20]);
  assert.ok(agent.skills.every((s) => !s.failed));
  assert.equal(gains.length, 1);
});

test('normalizeAgent survives junk and round-trips', () => {
  for (const junk of [null, 3, [], { skills: 'x', bonds: [null, 1], stats: { STR: 'NaN' } }]) assert.ok(dg.normalizeAgent(junk));
  const a = dg.makeAgent({ rng: seeded(9), veteran: 'unnatural' });
  assert.deepEqual(dg.normalizeAgent(JSON.parse(JSON.stringify(a))), a);
  assert.match(dg.agentText(a), /SKILLS/);
});

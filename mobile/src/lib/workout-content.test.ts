import {
  countSets,
  maxWeightFor,
  parseWorkoutContent,
  serializeWorkoutContent,
  totalVolume,
} from './workout-content';

describe('workout log content', () => {
  it('continues parsing the current array format', () => {
    const parsed = parseWorkoutContent(
      '[{"exercise":"Squat","sets":[{"setNumber":1,"reps":"5","weight":"80","rpe":"8"}]}]',
    );

    expect(parsed).toMatchObject({
      kind: 'exercises',
      exercises: [
        {
          name: 'Squat',
          tracking: 'weight-reps',
          sets: [{ setNumber: 1, reps: '5', weight: '80', rpe: '8', completed: true }],
        },
      ],
    });
  });

  it('round-trips version two metadata and explicit completion', () => {
    const content = serializeWorkoutContent({
      planDayNumber: 2,
      exercises: [
        {
          name: 'Squat',
          tracking: 'weight-reps',
          sets: [{ setNumber: 1, reps: '5', weight: '80', rpe: '8', completed: true }],
        },
      ],
    });

    expect(parseWorkoutContent(content)).toEqual({
      kind: 'exercises',
      version: 2,
      planDayNumber: 2,
      exercises: [
        {
          name: 'Squat',
          tracking: 'weight-reps',
          sets: [{ setNumber: 1, reps: '5', weight: '80', rpe: '8', completed: true }],
        },
      ],
    });
  });

  it('keeps explicit false completion in version two content', () => {
    const parsed = parseWorkoutContent(
      JSON.stringify({
        version: 2,
        planDayNumber: null,
        exercises: [
          {
            name: 'Bench Press',
            sets: [{ setNumber: 1, reps: '5', weight: '80', rpe: '8', completed: false }],
          },
        ],
      }),
    );

    expect(parsed).toMatchObject({
      kind: 'exercises',
      version: 2,
      planDayNumber: null,
      exercises: [{ sets: [{ completed: false }] }],
    });
  });

  it('round-trips blank-rep strength sets without serializing duration or misclassifying tracking', () => {
    const content = serializeWorkoutContent({
      planDayNumber: 1,
      exercises: [
        {
          name: 'Heavy hold',
          tracking: 'weight-reps',
          sets: [
            {
              setNumber: 1,
              reps: '',
              weight: '100',
              rpe: '',
              completed: false,
              duration: '',
              kind: 'work',
            },
          ],
        },
      ],
    });

    expect(JSON.parse(content).exercises[0].sets[0]).not.toHaveProperty('duration');
    expect(parseWorkoutContent(content)).toMatchObject({
      kind: 'exercises',
      exercises: [{ tracking: 'weight-reps', sets: [{ weight: '100' }] }],
    });
  });

  it('round-trips a blank unsaved duration workout through an explicit tracking contract', () => {
    const content = serializeWorkoutContent({
      planDayNumber: 2,
      exercises: [
        {
          name: 'Plank',
          tracking: 'duration',
          sets: [
            {
              setNumber: 1,
              reps: '',
              weight: '',
              rpe: '',
              completed: false,
              duration: '',
              kind: 'work',
            },
          ],
        },
      ],
    });

    expect(JSON.parse(content).exercises[0].sets[0]).toHaveProperty('duration', '');
    expect(parseWorkoutContent(content)).toMatchObject({
      kind: 'exercises',
      exercises: [{ tracking: 'duration', sets: [{ duration: '' }] }],
    });
  });

  it('does not infer duration from a stale blank duration field on a weight-bearing set', () => {
    expect(
      parseWorkoutContent(
        JSON.stringify({
          version: 2,
          planDayNumber: null,
          exercises: [
            {
              name: 'Carry',
              sets: [
                {
                  setNumber: 1,
                  reps: '',
                  weight: '40',
                  rpe: '',
                  completed: false,
                  duration: '',
                },
              ],
            },
          ],
        }),
      ),
    ).toMatchObject({
      kind: 'exercises',
      exercises: [{ tracking: 'weight-reps' }],
    });
  });

  it('infers duration for historical v2 content with a meaningful duration-only shape', () => {
    expect(
      parseWorkoutContent(
        JSON.stringify({
          version: 2,
          planDayNumber: null,
          exercises: [
            {
              name: 'Plank',
              sets: [
                {
                  setNumber: 1,
                  reps: '',
                  weight: '',
                  rpe: '',
                  completed: true,
                  duration: '45',
                },
              ],
            },
          ],
        }),
      ),
    ).toMatchObject({
      kind: 'exercises',
      exercises: [{ tracking: 'duration', sets: [{ duration: '45' }] }],
    });
  });

  it('infers completion only for historical rows with reps and weight or explicit true', () => {
    const parsed = parseWorkoutContent(
      JSON.stringify([
        {
          exercise: 'Squat',
          sets: [
            { reps: '5', weight: '80' },
            { reps: '5', weight: '' },
            { reps: '', weight: '80' },
            { reps: '', weight: '', completed: true },
          ],
        },
      ]),
    );

    expect(parsed).toMatchObject({
      kind: 'exercises',
      exercises: [{ sets: [{ completed: true }, { completed: false }, { completed: false }, { completed: true }] }],
    });
  });

  it('retains legacy objects and non-JSON strings without crashing', () => {
    expect(parseWorkoutContent('[{"Exercise":"Row","Sets":"3","Reps":"10","Weight":"50"}]')).toMatchObject({
      kind: 'exercises',
      exercises: [{ name: 'Row', sets: [], legacy: { sets: '3', reps: '10', weight: '50' } }],
    });
    expect(parseWorkoutContent('old handwritten workout')).toEqual({ kind: 'text', text: 'old handwritten workout' });
  });

  it('keeps malformed JSON values renderable as text instead of throwing', () => {
    expect(parseWorkoutContent('{"version":2,"exercises":"not-an-array"}')).toEqual({
      kind: 'text',
      text: '{"version":2,"exercises":"not-an-array"}',
    });
  });

  it('derives set count, volume, and max weight from completed finite numeric sets only', () => {
    const exercises = parseWorkoutContent(
      JSON.stringify({
        version: 2,
        planDayNumber: 1,
        exercises: [
          {
            name: 'Deadlift',
            sets: [
              { reps: '5', weight: '100', completed: true },
              { reps: '3', weight: '120', completed: false },
              { reps: '5x', weight: '90', completed: true },
              { reps: '2', weight: 'Infinity', completed: true },
              { reps: '1', weight: '140', completed: true },
            ],
          },
        ],
      }),
    );

    if (exercises.kind !== 'exercises') throw new Error('expected exercises');

    expect(countSets(exercises.exercises)).toBe(4);
    expect(totalVolume(exercises.exercises)).toBe(640);
    expect(maxWeightFor(exercises.exercises[0].sets)).toBe(140);
  });
});

describe('coach compatibility handoff fixtures', () => {
  const fixtures = require('../features/workout/fixtures/coach-compatibility.json') as { name: string; content: unknown }[];
  it.each(fixtures)('keeps the $name fixture readable on mobile', ({ content }) => {
    const parsed = parseWorkoutContent(typeof content === 'string' ? content : JSON.stringify(content));
    expect(['text', 'exercises']).toContain(parsed.kind);
    if (parsed.kind === 'exercises') {
      const roundTrip = parseWorkoutContent(serializeWorkoutContent({ planDayNumber: parsed.planDayNumber ?? null, exercises: parsed.exercises }));
      expect(roundTrip.kind).toBe('exercises');
      if (roundTrip.kind === 'exercises') expect(roundTrip.exercises.map((exercise) => exercise.name)).toEqual(parsed.exercises.map((exercise) => exercise.name));
      if (parsed.version === 2) expect(roundTrip).toEqual(parsed);
    } else expect(parsed.text).toBe(content);
  });
});

describe('session and set details (decision 7)', () => {
  const detailed = JSON.stringify({
    version: 2, planDayNumber: 2, startedAt: '2026-12-02T06:00:00.000Z', finishedAt: '2026-12-02T06:52:14.000Z', durationSeconds: 3134, sessionEffort: 8,
    exercises: [{ name: 'Back squat', tracking: 'weight-reps', sets: [
      { setNumber: 1, reps: '5', weight: '100', rpe: '', completed: true, kind: 'work', effort: 'hard', completedAt: '2026-12-02T06:10:00.000Z' },
      { setNumber: 2, reps: '5', weight: '100', rpe: '', completed: false, kind: 'work' },
    ] }],
  });

  it('reads session and set details from version 2', () => {
    const parsed = parseWorkoutContent(detailed);
    expect(parsed).toMatchObject({ kind: 'exercises', session: { startedAt: '2026-12-02T06:00:00.000Z', finishedAt: '2026-12-02T06:52:14.000Z', durationSeconds: 3134, sessionEffort: 8 } });
    if (parsed.kind !== 'exercises') throw new Error('expected exercises');
    expect(parsed.exercises[0].sets[0]).toMatchObject({ effort: 'hard', completedAt: '2026-12-02T06:10:00.000Z' });
    expect(parsed.exercises[0].sets[1]).not.toHaveProperty('effort');
  });

  it('drops invalid details instead of guessing', () => {
    const junk = JSON.stringify({ version: 2, startedAt: 'yesterday-ish', durationSeconds: -5, sessionEffort: 11, exercises: [{ name: 'Row', tracking: 'weight-reps', sets: [{ setNumber: 1, reps: '8', weight: '40', rpe: '', completed: true, effort: 'very hard', completedAt: '2026-13-45' }] }] });
    const parsed = parseWorkoutContent(junk);
    if (parsed.kind !== 'exercises') throw new Error('expected exercises');
    expect(parsed.session).toBeUndefined();
    expect(parsed.exercises[0].sets[0]).not.toHaveProperty('effort');
    expect(parsed.exercises[0].sets[0]).not.toHaveProperty('completedAt');
    expect(parseWorkoutContent(JSON.stringify({ version: 2, sessionEffort: 7.5, exercises: [] }))).not.toHaveProperty('session');
  });

  it('round-trips the details through serialize and parse', () => {
    const parsed = parseWorkoutContent(detailed);
    if (parsed.kind !== 'exercises' || !parsed.session) throw new Error('expected details');
    const again = parseWorkoutContent(serializeWorkoutContent({ planDayNumber: 2, exercises: parsed.exercises, session: parsed.session }));
    expect(again).toEqual(parsed);
    expect(JSON.parse(serializeWorkoutContent({ planDayNumber: 2, exercises: parsed.exercises, session: parsed.session }))).toMatchObject({ version: 2, sessionEffort: 8, durationSeconds: 3134 });
    expect(JSON.parse(serializeWorkoutContent({ planDayNumber: null, exercises: [] }))).not.toHaveProperty('sessionEffort');
  });

  it('legacy arrays and plain version 2 parse exactly as before', () => {
    const legacy = '[{"exercise":"Bench Press","sets":[{"setNumber":1,"reps":"8","weight":"60","rpe":"7"},{"setNumber":2,"reps":"","weight":"","rpe":""}]}]';
    expect(parseWorkoutContent(legacy)).toEqual({ kind: 'exercises', exercises: [{ name: 'Bench Press', tracking: 'weight-reps', sets: [
      { setNumber: 1, reps: '8', weight: '60', rpe: '7', completed: true },
      { setNumber: 2, reps: '', weight: '', rpe: '', completed: false },
    ] }] });
    const plain = '{"version":2,"planDayNumber":1,"exercises":[{"name":"Row","tracking":"weight-reps","sets":[{"setNumber":1,"reps":"8","weight":"40","rpe":"","completed":true}]}]}';
    expect(parseWorkoutContent(plain)).toEqual({ kind: 'exercises', version: 2, planDayNumber: 1, exercises: [{ name: 'Row', tracking: 'weight-reps', sets: [{ setNumber: 1, reps: '8', weight: '40', rpe: '', completed: true }] }] });
  });

  it('a coach edit through the web serializer keeps the new fields', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const web = require('../../../client/src/lib/workout-record') as typeof import('../../../client/src/lib/workout-record');
    const record = web.readWorkoutRecord(detailed);
    expect(record.editable).toBe(true);
    const exercises = record.exercises.map((exercise) => ({ ...exercise, sets: exercise.sets.map((set, index) => index === 0 ? { ...set, reps: '6' } : set) }));
    const edited = parseWorkoutContent(web.serializeWorkoutRecord(record, exercises));
    if (edited.kind !== 'exercises') throw new Error('expected exercises');
    expect(edited.exercises[0].sets[0]).toMatchObject({ reps: '6', effort: 'hard', completedAt: '2026-12-02T06:10:00.000Z' });
    expect(edited.session).toMatchObject({ sessionEffort: 8, durationSeconds: 3134 });
  });
});

describe('the shared number rule (migration 17 uses the same)', () => {
  const { workoutNumber } = require('./workout-content') as typeof import('./workout-content');
  it('reads up to 6 digits and 2 decimals, optionally negative', () => {
    expect(['72.5', ' 8 ', '-32', '0', '999999.99'].map((value) => workoutNumber(value))).toEqual([72.5, 8, -32, 0, 999999.99]);
    expect(['', '.5', '60.', '62.125', '1e2', '0x10', '20kg', 'I0', '1234567'].map((value) => workoutNumber(value))).toEqual(Array(9).fill(null));
  });
  it('volume skips assistance, unreadable values and fractional reps, as the database does', () => {
    const set = (weight: string, reps: string) => ({ setNumber: 1, weight, reps, rpe: '', completed: true });
    const exercises = [{ name: 'Row', sets: [set('50', '10'), set('-30', '8'), set('20kg', '10'), set('.5', '10'), set('40', '8.5'), set('1e2', '2')] }];
    expect(totalVolume(exercises as never)).toBe(500);
  });
});

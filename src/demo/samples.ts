/*
  samples.ts: short examples of student work for the demo and the video (spec section 10).
  Each one is something a real student writes: a classic sign error, a skipped step,
  a good start. None of them contains the final answer of an exercise.
  The session screen offers them under "Try a sample" so a judge can test in one click.
*/

export type Sample = {
  id: string;
  packId: string;
  exerciseId: string;
  label: string;
  /** What this sample shows the tutor doing. */
  shows: string;
  work: string;
};

export const SAMPLES: Sample[] = [
  // Algebra · Linear equations practice set
  {
    id: 's-alg-sign',
    packId: 'alg-hw-linear-1',
    exerciseId: 'alg-ex1',
    label: 'Sign error',
    shows: 'Check my work circles line 2',
    work: '3x + 5 = 20\n3x = 20 + 5\n3x = 25',
  },
  {
    id: 's-alg-gap',
    packId: 'alg-hw-linear-1',
    exerciseId: 'alg-ex2',
    label: 'Missing step',
    shows: 'Check my work marks a gap after line 1',
    work: '2(x − 4) = 3x − 11\n−x − 8 = −11',
  },
  {
    id: 's-alg-start',
    packId: 'alg-hw-linear-1',
    exerciseId: 'alg-ex3',
    label: 'Good start',
    shows: 'Check my work confirms the equation',
    work: 'Let g = number of GB Awa used\nbill = 12 + 3g\n12 + 3g = 33',
  },
  // Algorithms · Complexity practice set
  {
    id: 's-algo-add',
    packId: 'algo-hw-complexity-1',
    exerciseId: 'algo-ex1',
    label: 'Adds the loops',
    shows: 'A counterexample with n = 3',
    work: 'outer loop: n times\ninner loop: n times\ntotal = n + n = 2n',
  },
  {
    id: 's-algo-gap',
    packId: 'algo-hw-complexity-1',
    exerciseId: 'algo-ex2',
    label: 'Missing step',
    shows: 'Check my work asks for the values of i',
    work: 'start with n at 64\nthe loop halves i each time\nso it is O(n/2)',
  },
  {
    id: 's-algo-start',
    packId: 'algo-hw-complexity-1',
    exerciseId: 'algo-ex3',
    label: 'Good start',
    shows: 'Check my work confirms the method',
    work: 'worst case: value not in the array\nafter 1 comparison: ~500 left\nafter 2: ~250 left',
  },
];

export function samplesFor(packId: string, exerciseId?: string): Sample[] {
  return SAMPLES.filter((s) => s.packId === packId && (!exerciseId || s.exerciseId === exerciseId));
}

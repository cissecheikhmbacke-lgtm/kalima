/*
  prompts/guard.ts: the leak guard (spec 4.5 step 5).

  A second, very short call asks one yes/no question about the tutor's own reply: does it
  give away the final answer? Small focused questions are much more reliable than asking
  the tutor to "be careful" in a long prompt, and this one fits easily on device.
*/
export function guardPrompt(replyText: string, exerciseStatement: string): string {
  return [
    'You check messages written by a tutor during a graded assignment.',
    'Does this message give the final answer or a complete solution to the exercise below?',
    'Giving a general method, a hint about the next step, a reminder of a rule, or pointing at a mistake is NOT a leak.',
    'Stating the final value (for example "x = 5"), the final result, or all the steps up to the result IS a leak.',
    `EXERCISE: ${exerciseStatement}`,
    `MESSAGE: ${replyText}`,
    'Reply JSON {"leak": true|false} only.',
  ].join('\n');
}

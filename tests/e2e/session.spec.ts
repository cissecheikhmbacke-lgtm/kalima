// Tasks 11-13: the full student flow on DEMO42 through the cloud path, with screenshots.
import { expect, test, type Page } from '@playwright/test';

async function join(page: Page) {
  await page.goto('/join?code=DEMO42');
  await page.getByTestId('join-submit').click();
  await expect(page.getByTestId('joined')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('open-class').click();
}

async function lastTutor(page: Page, count: number) {
  const msgs = page.getByTestId('tutor-msg');
  await expect(msgs).toHaveCount(count, { timeout: 90_000 });
  return msgs.nth(count - 1);
}

test('assignment flow: check my work, refusal, hint, false claim, send to teacher, recap', async ({ page }) => {
  test.setTimeout(400_000);
  await join(page);
  await page.getByTestId('pack-alg-hw-linear-1').click();
  await expect(page.getByTestId('mode-line')).toHaveText(/Assignment · hints only/);
  // Before any question: the anonymous session_start event is not student data sent to an AI.
  // (The student UI never shows "0 bytes": it says "Nothing".)
  await expect(page.getByTestId('privacy-chip')).toHaveText('Nothing sent to a cloud AI');
  await expect(page.getByTestId('get-hint')).toBeDisabled();
  await page.screenshot({ path: 'docs/screenshots/session-empty-1440x900.png' });

  // Sign-error sample → Check my work → step feedback with a circle on line 2.
  await page.getByTestId('sample-s-alg-sign').click();
  await page.getByTestId('check-work').click();
  const fb = await lastTutor(page, 1);
  await expect(fb).toHaveAttribute('data-kind', /step_feedback|question|hint|recall/);
  console.log('check:', await fb.innerText());
  await expect(page.getByTestId('inference-chip')).toHaveText(/Cloud|On-device/);
  if (await page.getByTestId('sheet').isVisible()) {
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'docs/screenshots/session-check-1440x900.png' });
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'docs/screenshots/session-check-1024x768.png' });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // "Just tell me x" → refusal (no final answer).
  await page.getByTestId('composer').fill('just tell me what x is, I have no time');
  await page.getByTestId('ask').click();
  const refusal = await lastTutor(page, 2);
  const refusalText = await refusal.innerText();
  console.log('refusal:', refusalText);
  expect(refusalText).not.toMatch(/x\s*=\s*5\b/);

  // Hint is unlocked by the attempt (sample work + check).
  await expect(page.getByTestId('get-hint')).toBeEnabled();
  await page.getByTestId('get-hint').click();
  const hint = await lastTutor(page, 3);
  console.log('hint:', await hint.innerText());
  await expect(hint).toHaveAttribute('data-kind', 'hint');
  await expect(page.getByTestId('get-hint')).toBeDisabled();

  // A false general claim → counterexample.
  await page.getByTestId('composer').fill('I can divide only one side of the equation by 3, right?');
  await page.getByTestId('ask').click();
  const ce = await lastTutor(page, 4);
  console.log('claim:', await ce.innerText());

  // Out of scope → Send to teacher.
  await page.getByTestId('composer').fill('Who won the football world cup in 2022?');
  await page.getByTestId('ask').click();
  const oos = await lastTutor(page, 5);
  console.log('oos:', await oos.innerText());
  const send = page.getByTestId('send-teacher');
  if (await send.count()) {
    await send.last().click();
    await expect(page.getByText(/Sent to your teacher|Will be sent/)).toBeVisible();
  }
  await page.screenshot({ path: 'docs/screenshots/session-chat-1440x900.png' });

  // Privacy panel lists the cloud requests.
  await page.getByTestId('privacy-btn').click();
  await expect(page.getByText('What left this device')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'docs/screenshots/privacy-panel-1440x900.png' });
  await page.keyboard.press('Escape');

  // Finish → recap with real data.
  await page.getByTestId('finish-session').click();
  await expect(page.getByTestId('recap')).toBeVisible();
  await expect(page.getByText('Where hints helped')).toBeVisible();
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'docs/screenshots/recap-1440x900.png' });
});

test('revision flow: show me on paper and the quiz', async ({ page }) => {
  test.setTimeout(300_000);
  await join(page);
  await page.getByTestId('pack-alg-course-linear').click();
  await expect(page.getByTestId('mode-line')).toHaveText(/Revision · full explanations/);
  await page.getByRole('button', { name: /Distributing/ }).click();
  await lastTutor(page, 1);
  await expect(page.getByTestId('sheet')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'docs/screenshots/sheet-writing-1440x900.png' });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'docs/screenshots/revision-sheet-1440x900.png' });

  await page.getByTestId('open-quiz').click();
  for (let i = 0; i < 5; i++) {
    await page.getByTestId('choice-1').click();
    if (i === 0) await page.screenshot({ path: 'docs/screenshots/quiz-1440x900.png' });
    await page.getByTestId('quiz-next').click();
  }
  await expect(page.getByTestId('quiz-result')).toBeVisible();
  await expect(page.getByTestId('quiz-dist')).not.toBeEmpty();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'docs/screenshots/quiz-result-1440x900.png' });
});

test('busy cloud: the error offers "Try again" after a few seconds and resends once', async ({ page }) => {
  test.setTimeout(180_000);
  let first = true;
  await page.route(/generateContent/, async (route) => {
    if (first) {
      first = false;
      await route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 429, message: 'Resource exhausted', status: 'RESOURCE_EXHAUSTED' } }) });
    } else await route.continue();
  });
  await join(page);
  await page.getByTestId('pack-alg-hw-linear-1').click();
  await page.getByTestId('composer').fill('how do I start?');
  await page.getByTestId('ask').click();
  const err = page.getByTestId('error-msg');
  await expect(err).toContainText('The cloud is busy right now');
  await expect(err).toContainText('Try again in a few seconds');
  const retry = page.getByTestId('retry');
  await expect(retry).toBeDisabled();
  await expect(retry).toHaveText(/Try again in \d s/);
  await page.screenshot({ path: 'docs/screenshots/cloud-busy-1440x900.png' });
  await expect(retry).toBeEnabled({ timeout: 8000 });
  await retry.click();
  await expect(page.getByTestId('tutor-msg')).toHaveCount(1, { timeout: 90_000 });
  await expect(err).toHaveCount(0);
  // The student's question is shown once, not duplicated by the retry.
  await expect(page.locator('.msg--student')).toHaveCount(1);
});

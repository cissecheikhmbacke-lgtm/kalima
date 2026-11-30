// Tasks 14-16: teacher flows through the cloud path.
import { expect, test } from '@playwright/test';

const EXERCISES = `1. Solve 5x - 7 = 18. Show each step.
2. Solve 4(x + 2) = 2x + 20. Show each step.
3. A taxi charges a fixed fee of $3 plus $2 per kilometre. A ride cost $19. Write an equation and find the distance.`;

test('create, review, publish an assignment; a student joins and uses it', async ({ page, browser }) => {
  test.setTimeout(400_000);
  await page.goto('/teach');
  await page.getByTestId('new-class').click();
  await page.getByLabel('Class name').fill('Algebra 2 · Period 1');
  await page.getByLabel('Your name, as students see it').fill('Mr. Sarr');
  await page.getByTestId('create-class').click();
  await expect(page.getByTestId('class-code')).toBeVisible({ timeout: 30_000 });
  const code = (await page.locator('.code-display__code').innerText()).trim();
  console.log('class code', code);

  await page.getByTestId('new-pack').click();
  await page.getByLabel('Title').fill('Equations practice');
  await page.getByTestId('source-text').fill(EXERCISES);
  await page.screenshot({ path: 'docs/screenshots/teacher-create-1440x900.png' });
  await page.getByTestId('generate').click();
  await expect(page.getByTestId('rules')).toBeVisible({ timeout: 180_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'docs/screenshots/teacher-review-1440x900.png' });
  const flagged = await page.getByText('May give the final answer').count();
  console.log('flagged hints', flagged);
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('pack-row')).toHaveCount(1, { timeout: 30_000 });
  await page.screenshot({ path: 'docs/screenshots/teacher-class-1440x900.png' });

  // A student in another browser context joins with the new code and asks a question.
  const student = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const sp = await student.newPage();
  await sp.goto(`/join?code=${code}`);
  await sp.getByTestId('join-submit').click();
  await expect(sp.getByTestId('joined')).toBeVisible({ timeout: 30_000 });
  await sp.getByTestId('open-class').click();
  await sp.locator('[data-testid^="pack-"]').first().click();
  await sp.getByTestId('composer').fill('How do I start exercise 1?');
  await sp.getByTestId('ask').click();
  await expect(sp.getByTestId('tutor-msg')).toHaveCount(1, { timeout: 90_000 });
  console.log('student got:', await sp.getByTestId('tutor-msg').innerText());
  await student.close();
});

test('demo class: report with sample data and a cloud summary', async ({ page }) => {
  test.setTimeout(200_000);
  await page.goto('/teach');
  await page.getByTestId('open-demo').click();
  // The demo class shows no code (no code in the demo path): wait for its packs instead.
  await expect(page.getByTestId('test-tutor-link').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'docs/screenshots/teacher-demo-1440x900.png' });
  await page.getByRole('tab', { name: /Report/ }).click();
  await page.getByTestId('sample-data').check();
  await page.getByTestId('write-summary').click();
  await expect(page.getByTestId('summary')).toBeVisible({ timeout: 90_000 });
  console.log('summary:', await page.getByTestId('summary').innerText());
  await page.screenshot({ path: 'docs/screenshots/report-1440x900.png', fullPage: true });
});

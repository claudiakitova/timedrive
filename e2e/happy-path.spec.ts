import { expect, test, type Page } from '@playwright/test';

// A fixed morning, so the evening view never changes what the tests see, and
// no share sheet, so Export saves a download as it does on a computer.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00'));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
});

// Past the first pages and the three first-day questions, answering none.
async function skipStart(page: Page, skip = 'Skip') {
  for (let k = 0; k < 4; k++) await page.getByRole('button', { name: skip }).last().click();
}

// One day with the planner: get past the intro, add tasks, pick the frog and
// the main task, tick things off, write in the memoir, export, and reload to
// check everything is still there.
test('plan a day, tick it off, and keep it after a reload', async ({ page }) => {
  await page.goto('/');

  await skipStart(page);
  await expect(page.getByText('Choose the main task of the day')).toBeVisible();

  // A rigid task from the + button
  await page.getByRole('button', { name: 'New task' }).click();
  await page.getByLabel('Enter the task name').fill('Dentist');
  await page.getByRole('radio', { name: 'Rigid task' }).click();
  await page.getByLabel('Start').fill('15:30');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Dentist')).toBeVisible();
  await expect(page.getByText('15:30–16:30')).toBeVisible();

  // The frog of the day, made right in the picker
  await page.getByText('Choose the frog of the day').click();
  await page.getByLabel('Enter the task name').fill('Call the tax office');
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('button', { name: 'Choose the frog of the day' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Frog of the day Call the tax office' })).toBeVisible();

  // A flexible task marked as the task of the day
  await page.getByRole('button', { name: 'New task' }).click();
  await page.getByLabel('Enter the task name').fill('Finish the report');
  await page.getByRole('switch', { name: 'Main task of the day' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Main task of the day Finish the report' })).toBeVisible();

  // Tick the frog
  await page.getByRole('checkbox', { name: 'Call the tax office' }).first().click();
  await expect(page.getByRole('checkbox', { name: 'Call the tax office' }).first()).toHaveAttribute('aria-checked', 'true');

  // A daily task, added in Lists, appears on the plan and can be ticked
  await page.getByRole('button', { name: 'Lists' }).click();
  await page.getByPlaceholder('For example: reading').fill('Stretch');
  await page.getByPlaceholder('For example: reading').press('Enter');
  await page.getByRole('button', { name: 'Plan' }).click();
  await page.getByRole('checkbox', { name: 'Stretch' }).click();
  await expect(page.getByRole('checkbox', { name: 'Stretch' })).toHaveAttribute('aria-checked', 'true');

  // An elephant with two steaks; send one to today
  await page.getByRole('button', { name: 'Goals' }).click();
  await page.getByRole('button', { name: 'New goal' }).click();
  await page.getByLabel('What is the big goal?').fill('Run a half marathon');
  await page.getByRole('button', { name: 'Save' }).click();
  // Each step is waited for before the next is typed, and Do today is the
  // one named for the first step: with the clock fixed both steps have the
  // same creation time, so if they ever shared a place either could come
  // first and Do today would land on Run 3 km.
  const dialog = page.getByRole('dialog');
  await page.getByPlaceholder('A small concrete step').fill('Buy running shoes');
  await page.getByPlaceholder('A small concrete step').press('Enter');
  await expect(dialog.getByRole('checkbox', { name: 'Buy running shoes' })).toBeVisible();
  await page.getByPlaceholder('A small concrete step').fill('Run 3 km');
  await page.getByPlaceholder('A small concrete step').press('Enter');
  await expect(dialog.getByRole('checkbox', { name: 'Run 3 km' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Do today: Buy running shoes' }).click();
  await expect(dialog.getByRole('button', { name: 'Do today: Buy running shoes' })).toHaveCount(0);
  await dialog.getByRole('checkbox', { name: 'Buy running shoes' }).click();
  await expect(dialog.getByRole('checkbox', { name: 'Buy running shoes' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('1 of 2').first()).toBeVisible();
  await page.keyboard.press('Escape');

  // The memoir
  await page.getByRole('button', { name: 'Memoir' }).click();
  await page.getByRole('textbox', { name: 'What went well today?' }).fill('Finally called the tax office');
  await page.getByRole('textbox', { name: 'What went well today?' }).press('Enter');
  await expect(page.getByText('Finally called the tax office')).toBeVisible();

  // Export produces a file with everything in it
  await page.getByRole('button', { name: 'More' }).click();
  const download = page.waitForEvent('download');
  await page.getByText('Export all data').click();
  const file = await download;
  // The export is a page you can read; the data the app loads back sits inside it.
  expect(file.suggestedFilename()).toMatch(/\.html$/);
  const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString());
  const json = JSON.parse(text.match(/id="timedrive-data">([\s\S]*?)<\/script>/)![1]);
  expect(json.app).toBe('timedrive');
  expect(json.data.tasks.map((t: { title: string }) => t.title)).toEqual(
    expect.arrayContaining(['Dentist', 'Call the tax office', 'Finish the report', 'Buy running shoes', 'Run 3 km']),
  );

  // The steak is on today and done before the reload, so a miss after it
  // means it was lost, not late.
  await page.getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByRole('checkbox', { name: 'Buy running shoes' })).toHaveAttribute('aria-checked', 'true');

  // Everything survives a reload
  await page.reload();
  await page.getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByText('Dentist')).toBeVisible();
  await expect(page.getByText('Finish the report').first()).toBeVisible();
  await expect(page.getByText('Buy running shoes')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Buy running shoes' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('checkbox', { name: 'Stretch' })).toHaveAttribute('aria-checked', 'true');
});

test('switches to Russian', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Русский' }).click();
  await skipStart(page, 'Пропустить');
  await expect(page.getByText('Выберите главное дело дня')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Жёсткие задачи' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Мемуары' })).toBeVisible();
});

test('a PIN locks the app and the right PIN opens it', async ({ page }) => {
  const type = async (pin: string) => {
    for (const d of pin) await page.getByRole('button', { name: d, exact: true }).click();
  };
  await page.goto('/');
  await skipStart(page);
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('button', { name: 'Turn on PIN' }).click();
  await type('2468');
  await expect(page.getByText('Enter it again')).toBeVisible();
  await type('2468');
  await expect(page.getByRole('button', { name: 'Change PIN' })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Enter your PIN')).toBeVisible();
  await type('1111');
  await expect(page.getByText('Wrong PIN')).toBeVisible();
  await type('2468');
  await expect(page.getByRole('button', { name: 'Change PIN' })).toBeVisible();

  await page.getByRole('button', { name: 'Turn off PIN' }).click();
  await type('2468');
  await expect(page.getByRole('button', { name: 'Turn on PIN' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Enter your PIN')).toHaveCount(0);
});

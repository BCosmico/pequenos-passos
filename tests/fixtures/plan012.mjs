// Shared helpers for the plan 012 page: filters live in a closed panel, search behind a header button.
export const lisbonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date());
// Calendar arithmetic on the Lisbon date, so a daylight-saving change never moves a fixture by a day.
export const day = (n) => new Date(Date.parse(lisbonToday() + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export async function openPanel(page) {
  if (await page.locator('#filters-panel').isHidden()) await page.click('#filters-toggle');
  await page.locator('#filters-panel').waitFor({ state: 'visible' });
}
export async function openSearch(page) {
  if (await page.locator('#q').isHidden()) await page.click('#search-toggle');
}
export async function openAmenities(page) {
  await openPanel(page);
  const summary = page.locator('#amenities summary');
  if (await summary.count() && !(await page.locator('#amenities').evaluate((el) => el.open))) await summary.click();
}

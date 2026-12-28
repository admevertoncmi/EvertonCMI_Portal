import {test,expect} from '../playwright-fixture'

for(const path of ['/admin/dashboard?tab=planejamento','/editor','/planner']) {
  test('sem sessão, '+path+' volta ao login',async ({page})=>{
    const response = await page.goto(path)
    expect(response?.ok()).toBeTruthy()
    await expect(page).toHaveURL('/')
    await expect(page.locator('#email')).toBeVisible()
    await expect(page.locator('#password')).toBeVisible()
  })
}

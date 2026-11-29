const {test,expect}=require('@playwright/test');
require('./helpers/verified-chart.cjs')(test);

test('分析AIは空の質問で回答枠を表示せず、有効な質問には回答する',async({page,browserName})=>{
  if(browserName==='webkit'){
    await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
      await route.fulfill({response,body});
    });
  }
  await page.goto('/Index.html');
  const toggle=page.locator('#aiAnalysisToggle');
  await toggle.click();
  const input=page.locator('#aiAnalysisQuestion');
  const answer=page.locator('#aiAnalysisAnswer');
  const send=page.getByRole('button',{name:'質問',exact:true});
  await expect(input).toBeVisible();
  await expect(page.locator('.ai-analysis-question-card textarea')).toHaveCount(1);
  await expect(answer).toBeHidden();

  await send.click();
  await expect(answer).toBeHidden();
  await input.fill('  　');
  await input.press('Enter');
  await expect(answer).toBeHidden();
  await expect(answer).toHaveText('');

  await page.getByRole('button',{name:'分析AIを閉じる'}).click();
  await toggle.click();
  await expect(answer).toBeHidden();
  await input.fill('廃棄は改善している？');
  await input.press('Enter');
  await expect(answer).toBeVisible();
  await expect(answer).not.toHaveText('質問を入力してください。');

  await input.fill('');
  await send.click();
  await expect(answer).toBeHidden();
  await expect(answer).toHaveText('');
});

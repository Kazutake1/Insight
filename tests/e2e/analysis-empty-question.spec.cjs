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

test('分析AIの見出しは「確認事項」で、通常の文末は短いまま表示する',async({page,browserName})=>{
  if(browserName==='webkit'){
    await page.route('**/Index.html*',async route=>{
      const response=await route.fetch();
      const body=(await response.text()).replace(/;?\s*upgrade-insecure-requests/g,'');
      await route.fulfill({response,body});
    });
  }
  await page.goto('/Index.html');
  await page.locator('#aiAnalysisToggle').click();
  const card=page.locator('.ai-analysis-card').filter({has:page.locator('#aiAnalysisChecks')});
  const title=card.locator('.ai-analysis-card-title');
  const checks=page.locator('#aiAnalysisChecks');
  await expect(title).toHaveText('確認事項');

  await page.evaluate(()=>{
    InsightAIVisual.renderLines('aiAnalysisChecks',[
      '廃棄カテゴリーと納品・販売差を確認してください。',
      '同曜日の客数と客単価を比較してください。',
      '曜日別の客数を確認し、天候・イベントが重なった日を照合してください。',
      '比較してください。その結果は記録済みです。',
      '追加で確認すべき項目はありません。'
    ],'',document);
    InsightAIVisual.renderLines('aiAnalysisSummary',['【結論】今月は客数を確認してください。'],'',document);
  });
  await expect(checks.locator('.ai-check-text')).toHaveText([
    '廃棄カテゴリーと納品・販売差を確認',
    '同曜日の客数と客単価を比較',
    '曜日別の客数を確認し、天候・イベントが重なった日を照合',
    '比較してください。その結果は記録済みです。',
    '追加で確認すべき項目はありません。'
  ]);
  await expect(page.locator('#aiAnalysisSummary')).toContainText('今月は客数を確認してください。');

  await page.evaluate(()=>{
    InsightAIVisual.renderLines('aiAnalysisChecks',[],'対象期間の入力データを確認してください。',document);
  });
  await expect(checks).toHaveText('対象期間の入力データを確認');

  await page.evaluate(()=>{
    const remove=InsightHooks.on('ai:render:after','fixture-next-check',()=>{
      const node=document.createElement('p');
      node.className='ai-analysis-comment';
      node.id='fixture-check-line';
      node.textContent='該当日の入力と照合してください。';
      document.getElementById('aiAnalysisChecks').appendChild(node);
    },31);
    InsightHooks.emit('ai:render:after',{state:{aiOpsHandledNoComparison:true}});
    remove();
  });
  await expect(checks.locator('#fixture-check-line')).toHaveText('該当日の入力と照合');

  await page.locator('[data-analysis-period="history"]').click();
  await expect(title).toHaveText('確認事項');
  await expect(checks).toHaveAttribute('data-ai-checks-style','legacy');
  await page.evaluate(()=>{
    InsightAIVisual.renderLines('aiAnalysisChecks',['履歴を比較してください。'],'',document);
  });
  await expect(checks.locator('.ai-check-text')).toHaveText('履歴を比較してください。');
  await page.locator('[data-analysis-period="month"]').click();
  await expect(title).toHaveText('確認事項');
  await expect(checks).toHaveAttribute('data-ai-checks-style','concise');
});

const {test,expect}=require('@playwright/test');
const fs=require('node:fs/promises');
require('./helpers/verified-chart.cjs')(test);
const {resolve}=require('node:path');
const release='https://kazutake1.github.io/Insight/';
const markerKey='insight_indexeddb_adoption_v1';
const sourceKey='insight_v11';

async function openFirstStart(page,context){
  await context.route(release+'**',async route=>{
    const url=new URL(route.request().url());
    const path=url.pathname.slice('/Insight/'.length)||'Index.html';
    await route.fulfill({path:resolve(__dirname,'../..',path)});
  });
  await page.goto(release+'Index.html');
  await expect(page.getByRole('heading',{name:'暗号化バックアップから復元'})).toBeVisible();
}

test('first start saves, reopens, backs up and restores without the Chart.js CDN',async({page,context})=>{
  test.setTimeout(65000);
  await page.clock.setFixedTime(new Date('2026-11-23T03:00:00Z'));
  await page.addInitScript(()=>{if(!localStorage.getItem('fixture_other_app'))localStorage.setItem('fixture_other_app','keep');});
  let chartCdnRequests=0;
  await page.route('https://cdnjs.cloudflare.com/**',route=>{
    chartCdnRequests++;
    return route.abort('failed');
  });
  const chartReady=page.waitForResponse(release+'vendor/chartjs-4.4.1/chart.umd.min.js?v=4.4.1');
  await openFirstStart(page,context);
  expect((await chartReady).ok()).toBe(true);
  expect(await page.evaluate(()=>window.Chart.version)).toBe('4.4.1');
  const skip=page.getByRole('button',{name:'スキップ',exact:true});
  const closed=page.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'});
  await skip.click();
  await expect(closed).toBeFocused();
  await closed.check();
  page.once('dialog',dialog=>dialog.dismiss());
  await skip.click();
  await expect(skip).toBeEnabled();
  expect(await page.evaluate(async()=>[localStorage.length,(await indexedDB.databases()).map(db=>db.name)])).toEqual([1,[]]);
  page.once('dialog',dialog=>dialog.accept());
  await skip.click();
  await page.waitForFunction(()=>window.InsightIndexedDBCandidateV1?.isAdopted()&&!document.body.inert);
  const before=await page.evaluate(()=>InsightIndexedDBStorageV1.read());
  expect(before).toEqual({
    revision:0,snapshot:await page.evaluate(()=>InsightInitialSnapshotV1.createCommitted('2026'))
  });
  await expect(page.locator('#qi_売上')).toBeVisible();
  await page.locator('#qi_売上').fill('432');
  await page.locator('#quickSaveBtn').click();
  await expect(page.locator('#quickSaveBtn')).toHaveText('✓ 保存しました');
  expect(await page.evaluate(async()=>(await InsightIndexedDBStorageV1.read()).revision)).toBe(1);
  await page.reload();
  await page.waitForFunction(()=>window.InsightIndexedDBCandidateV1?.isAdopted()&&!document.body.inert);
  await expect(page.locator('#qi_売上')).toHaveValue('432');

  const password='Fixture456';
  const dialog=page.locator('#insightIndexedDBBackupDialog');
  async function backup(){
    await page.locator('#navSettings').click();
    await page.locator('#backupBtn').click();
    await dialog.getByLabel('バックアップ用パスワード').fill(password);
    await dialog.getByLabel('パスワードの確認').fill(password);
    const [file]=await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'バックアップを作成'}).click()]);
    const content={name:file.suggestedFilename(),mimeType:'application/json',buffer:await fs.readFile(await file.path())};
    await dialog.getByRole('button',{name:'閉じる'}).click();
    return content;
  }
  const target=await backup();
  await page.locator('#nav0').click();
  await page.locator('#qi_売上').fill('876');
  await page.locator('#quickSaveBtn').click();
  await expect(page.locator('#quickSaveBtn')).toHaveText('✓ 保存しました');
  expect(await page.evaluate(async()=>(await InsightIndexedDBStorageV1.read()).revision)).toBe(2);
  const safety=await backup();
  await page.locator('#restoreBtn').click();
  await dialog.getByLabel('復元するバックアップ',{exact:true}).setInputFiles(target);
  await dialog.getByLabel('復元前のバックアップ',{exact:true}).setInputFiles(safety);
  await dialog.getByLabel('復元するバックアップのパスワード',{exact:true}).fill(password);
  await dialog.getByLabel('復元前のパスワード',{exact:true}).fill(password);
  await dialog.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
  await dialog.getByRole('button',{name:'内容を表示'}).click();
  await dialog.getByRole('button',{name:'復元する',exact:true}).click();
  await expect(page.locator('#qi_売上')).toHaveValue('432');
  expect(await page.evaluate(key=>[localStorage.getItem(key),localStorage.getItem('fixture_other_app')],sourceKey))
    .toEqual([null,'keep']);
  expect(chartCdnRequests).toBe(0);
});

for(const [fault,resume] of [
  ['history-add',false],['history-readback',true],['marker',true],['writing',true],
  ['snapshot-open',false],['snapshot-add',false],['snapshot-readback',true],
  ['completion',true],['active',true]
]){
  test('first start interruption '+fault+' '+(resume?'allows verified resume':'stays held'),async({page,context})=>{
    await page.addInitScript(({fault,markerKey})=>{
      const add=IDBObjectStore.prototype.add,put=IDBObjectStore.prototype.put,get=IDBObjectStore.prototype.get;
      const open=IDBFactory.prototype.open,set=Storage.prototype.setItem;
      let fail=sessionStorage.getItem('fixture_faulted')!==fault;
      let historyAdded=false,snapshotAdded=false;
      function abort(){
        if(!fail)return;
        fail=false;
        sessionStorage.setItem('fixture_faulted',fault);
        throw new DOMException('Fixture interruption','QuotaExceededError');
      }
      IDBObjectStore.prototype.add=function(record,...args){
        if(record.initialization){
          if(fault==='history-add')abort();
          historyAdded=true;
        }
        if(Object.hasOwn(record,'sourceRaw')){
          if(fault==='snapshot-add')abort();
          snapshotAdded=true;
        }
        return add.call(this,record,...args);
      };
      IDBObjectStore.prototype.get=function(...args){
        if(fault==='history-readback'&&historyAdded&&this.transaction.db.name==='insight-migration-history-v1')abort();
        if(fault==='snapshot-readback'&&snapshotAdded&&this.transaction.db.name==='insight-store-snapshots-v1')abort();
        return get.apply(this,args);
      };
      IDBObjectStore.prototype.put=function(record,...args){
        if(fault==='writing'&&record.initialization?.state==='writing')abort();
        if(fault==='completion'&&record.initialization?.state==='complete')abort();
        return put.call(this,record,...args);
      };
      IDBFactory.prototype.open=function(name,...args){
        if(fault==='snapshot-open'&&name==='insight-store-snapshots-v1'&&
           localStorage.getItem(markerKey)?.includes('empty-start-v1'))abort();
        return open.call(this,name,...args);
      };
      Storage.prototype.setItem=function(key,value){
        if(key===markerKey&&((fault==='marker'&&JSON.parse(value).state==='preparing')||
           (fault==='active'&&JSON.parse(value).state==='active')))abort();
        return set.call(this,key,value);
      };
    },{fault,markerKey});
    await openFirstStart(page,context);
    const skip=page.getByRole('button',{name:'スキップ',exact:true});
    await page.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
    page.once('dialog',dialog=>dialog.accept());
    await skip.click();
    await expect(page.getByRole('status')).toContainText('初期設定を確認できませんでした');
    await expect(skip).toBeDisabled();
    expect(await page.evaluate(key=>localStorage.getItem(key),sourceKey)).toBeNull();
    await page.reload();
    const restart=page.getByRole('button',{name:'初期設定を再開',exact:true});
    if(resume){
      await expect(restart).toBeVisible();
      await page.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
      page.once('dialog',dialog=>dialog.accept());
      await restart.click();
      await page.waitForFunction(()=>window.InsightIndexedDBCandidateV1?.isAdopted()&&!document.body.inert);
      await expect(page.locator('#qi_売上')).toBeVisible();
      expect(await page.evaluate(async()=>(await InsightIndexedDBStorageV1.read()).revision)).toBe(0);
    }else{
      await expect(page.getByRole('status')).toContainText('保存を停止');
      await expect(restart).toHaveCount(0);
      await expect(skip).toHaveCount(0);
    }
    expect(await page.evaluate(key=>localStorage.getItem(key),sourceKey)).toBeNull();
  });
}

test('first start rechecks competing legacy storage and a missing completed marker stays held',async({page,context})=>{
  await openFirstStart(page,context);
  const controls=page.getByRole('button',{name:'スキップ',exact:true});
  await expect(controls).toBeVisible();
  await page.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
  await page.evaluate(key=>{
    window.confirm=()=>{
      localStorage.setItem(key,'fictional legacy record');
      return true;
    };
  },sourceKey);
  await controls.click();
  await expect(page.getByRole('status')).toContainText('初期設定を確認できませんでした');
  expect(await page.evaluate(async key=>[localStorage.getItem(key),(await indexedDB.databases()).length],sourceKey))
    .toEqual(['fictional legacy record',0]);

  // Model a new, independent initial state inside this test's disposable context.
  await page.evaluate(key=>localStorage.removeItem(key),sourceKey);
  await page.reload();
  await expect(controls).toBeVisible();
  await page.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
  page.once('dialog',dialog=>dialog.accept());
  await controls.click();
  await page.waitForFunction(()=>window.InsightIndexedDBCandidateV1?.isAdopted()&&!document.body.inert);
  await expect(page.locator('#qi_売上')).toBeVisible();
  await page.evaluate(key=>localStorage.removeItem(key),markerKey);
  await page.reload();
  await expect(page.getByRole('status')).toContainText('保存を停止');
  await expect(controls).toHaveCount(0);
  await expect(page.getByRole('button',{name:'初期設定を再開'})).toHaveCount(0);
});

test('first start allows only one commit from two tabs and holds after snapshot loss',async({page,context})=>{
  await openFirstStart(page,context);
  const second=await context.newPage();
  await second.goto(release+'Index.html');
  const tabs=[page,second];
  for(const tab of tabs){
    await tab.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
    tab.once('dialog',dialog=>dialog.accept());
  }
  await Promise.all(tabs.map(tab=>tab.getByRole('button',{name:'スキップ',exact:true}).click()));
  const outcomes=await Promise.all(tabs.map(async tab=>{
    const input=tab.locator('#qi_売上');
    const rejected=tab.getByRole('status').filter({hasText:'初期設定を確認できませんでした'});
    await expect(input.or(rejected)).toBeVisible();
    return input.isVisible();
  }));
  expect(outcomes.filter(Boolean)).toHaveLength(1);
  const active=tabs[outcomes.indexOf(true)];
  await active.waitForFunction(()=>window.InsightIndexedDBCandidateV1?.isAdopted()&&!document.body.inert);
  expect(await active.evaluate(async()=>[localStorage.getItem('insight_v11'),
    (await InsightIndexedDBStorageV1.read()).revision])).toEqual([null,0]);
  await active.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.deleteDatabase('insight-store-snapshots-v1');
    request.onsuccess=resolve;
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Fixture snapshot deletion was blocked'));
  }));
  await active.reload();
  await expect(active.getByRole('status')).toContainText('保存を停止');
  await expect(active.getByRole('button',{name:'スキップ',exact:true})).toHaveCount(0);
  await expect(active.getByRole('button',{name:'初期設定を再開',exact:true})).toHaveCount(0);
});

for(const mode of ['offline','build','worker','other-insight-evidence','unreadable-inventory','locked']){
  test('first start preserves storage when '+mode,async({page,context})=>{
    await openFirstStart(page,context);
    const skip=page.getByRole('button',{name:'スキップ',exact:true});
    await expect(skip).toBeVisible();
    await page.getByRole('checkbox',{name:'旧版のInsightをすべて閉じました'}).check();
    await page.evaluate(async mode=>{
      switch(mode){
        case 'offline': Object.defineProperty(navigator,'onLine',{value:false});break;
        case 'build': window.__INSIGHT_SHELL_VERSION__='fixture-other-build';break;
        case 'worker': navigator.serviceWorker.getRegistration=async()=>({scope:'https://example.test/'});break;
        case 'other-insight-evidence': localStorage.setItem('insight_dark','1');break;
        case 'unreadable-inventory': indexedDB.databases=async()=>{throw Error('fixture unreadable');};break;
        case 'locked':
          await new Promise(resolve=>{
            navigator.locks.request('insight-store-snapshots-v1',()=>new Promise(release=>{
              window.releaseTestLock=release;resolve();
            }));
          });
          break;
      }
    },mode);
    page.once('dialog',dialog=>dialog.accept());
    await skip.click();
    await expect(page.getByRole('status')).toContainText('初期設定を確認できませんでした');
    if(mode==='unreadable-inventory')await page.evaluate(()=>delete indexedDB.databases);
    if(mode==='locked')await page.evaluate(()=>releaseTestLock());
    expect(await page.evaluate(async key=>[localStorage.getItem(key),(await indexedDB.databases()).length],markerKey))
      .toEqual([null,0]);
    if(mode==='other-insight-evidence')expect(await page.evaluate(()=>localStorage.getItem('insight_dark'))).toBe('1');
  });
}

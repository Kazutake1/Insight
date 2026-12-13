/* STEP7: on-demand management analysis, using only the committed local snapshot. */
(function(root){
'use strict';
const DAY = 86400000, JST = 9 * 3600000;
const READY = Object.freeze({confirmed:true,pending:false,held:false,conflict:false,dirty:false});
const ABSENT = 'noRegistration', PRESENT = 'registered';
const iso = ms => new Date(ms).toISOString().slice(0,10);
const own = (obj,key) => obj && Object.hasOwn(obj,key) ? obj[key] : undefined;
// 2024: Embassy of Japan in Malaysia (Cabinet Office table).
// https://www.my.emb-japan.go.jp/itpr_ja/shukujitsu.html
// 2025: statutory holidays and substitute days (Cabinet Office).
// 2026–27: https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html
const HOLIDAYS = Object.freeze({
  2024:'0101 0108 0211 0212 0223 0320 0429 0503 0504 0505 0506 0715 0811 0812 0916 0922 0923 1014 1103 1104 1123',
  2025:'0101 0113 0211 0223 0224 0320 0429 0503 0504 0505 0506 0721 0811 0915 0923 1013 1103 1123 1124',
  2026:'0101 0112 0211 0223 0320 0429 0503 0504 0505 0506 0720 0811 0921 0922 0923 1012 1103 1123',
  2027:'0101 0111 0211 0223 0321 0322 0429 0503 0504 0505 0719 0811 0920 0923 1011 1103 1123',
});
const holidaySets = Object.fromEntries(Object.entries(HOLIDAYS).map(([y,days])=>[y,new Set(days.split(' '))]));
const KPI = Object.freeze({salesYen:'売上',customers:'客数',wasteYen:'廃棄金額',categorySales:'販売数'});
const WEEKDAYS = ['日','月','火','水','木','金','土'];

function masterRows(snapshot) {
  return Array.isArray(snapshot?.salesCountManagement?.categories) ? snapshot.salesCountManagement.categories : [];
}
function saleTargets(sale, master) {
  const refs = Array.isArray(sale?.targets) && sale.targets.length ? sale.targets : [sale];
  const ids = [];
  for (const ref of refs) {
    if (!ref) return null;
    const matches = master.filter(c=>ref.categoryId ? c?.id===ref.categoryId :
      typeof ref.category==='string' && (c?.name===ref.category ||
        (Array.isArray(c?.aliases) && c.aliases.includes(ref.category))));
    if (matches.length!==1 || typeof matches[0].id!=='string' || !matches[0].id) return null;
    ids.push(matches[0].id);
  }
  return [...new Set(ids)];
}

function calendarFor(snapshot,id,nowMs,eventsApi) {
  const cutoff = Math.floor((nowMs+JST)/DAY)*DAY-DAY;
  const first = cutoff-735*DAY;
  const days = Object.create(null);
  let events = null;
  try {
    eventsApi.validate(snapshot);
    events = eventsApi.list(snapshot,id,iso(first),iso(cutoff));
  } catch (_) { /* Unknown registrations are not normal days. */ }
  const master = masterRows(snapshot);
  const byDay = new Map();
  for (const event of events??[]) {
    const start = Math.max(first,Date.parse(event.startDate));
    const end = Math.min(cutoff,Date.parse(event.endDate));
    const sales = event.type==='sale' ? saleTargets(event.snapshot?.sale,master) : undefined;
    for (let day=start;day<=end;day+=DAY) {
      if (!byDay.has(day)) byDay.set(day,[]);
      byDay.get(day).push({event,sales});
    }
  }
  for (let day=first;day<=cutoff;day+=DAY) {
    const date = iso(day), dayEvents = byDay.get(day)??[];
    const holidays = own(holidaySets,date.slice(0,4));
    const result = holidays ? {holiday:holidays.has(date.slice(5).replace('-',''))} : {};
    if (events) {
      const sales = dayEvents.filter(e=>e.event.type==='sale');
      const other = dayEvents.filter(e=>e.event.type!=='sale');
      result.event = other.length ? PRESENT : ABSENT;
      result.sale = sales.length ? PRESENT : ABSENT;
      if (other.length) result.eventKeys = other.map(e=>e.event.id);
      if (sales.length) result.saleKeys = sales.map(e=>e.event.id);
      if (sales.length && sales.every(e=>e.sales!==null)) {
        result.saleCategoryIds = [...new Set(sales.flatMap(e=>e.sales))];
        result.saleKeysByCategory = Object.fromEntries(result.saleCategoryIds.map(cid=>
          [cid,sales.filter(e=>e.sales.includes(cid)).map(e=>e.event.id)]));
      }
    }
    days[date] = result;
  }
  return {[id]:days};
}

function savedMonthlyWasteBudget(shop, businessDate) {
  const raw = shop?.haikibudget?.total;
  if (typeof raw!=='number' && !(typeof raw==='string' && /^\d+$/.test(raw))) return null;
  const daily = Number(raw);
  if (!Number.isSafeInteger(daily) || daily<=0) return null;
  // businessDate represents the JST calendar using UTC fields.
  const monthEnd = new Date(businessDate);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth()+1,0);
  const monthly = daily*monthEnd.getUTCDate();
  return Number.isSafeInteger(monthly) ? monthly : null;
}

function analyze(snapshot,id,nowMs,api) {
  const shop = own(snapshot?.stores,id);
  if (!shop || !Number.isFinite(nowMs)) throw Error('analysis_source');
  const master = masterRows(snapshot);
  const ids = master.filter(c=>c?.hidden!==true && typeof c?.id==='string' && c.id &&
    master.filter(v=>v?.id===c.id).length===1).map(c=>c.id);
  // A blank legacy zero is not proof of a closed day or zero waste. No zero evidence is invented.
  const input = {snapshot,readiness:READY,storeIds:[id],categoryIds:ids,nowMs,
    calendar:calendarFor(snapshot,id,nowMs,api.events)};
  const condition = {condition:'weather',baseline:'晴系',target:'雨系',
    weatherLabels:{'快晴':'晴系','晴':'晴系','小雨':'雨系','雨':'雨系','大雨':'雨系'}};
  const businessDate = new Date(nowMs+JST);
  const month = iso(businessDate).slice(0,7), budget = savedMonthlyWasteBudget(shop,businessDate);
  // Evaluate parts independently. A missing category registry cannot suppress the KPI forecast.
  let failed = 0, attempted = 0;
  const safe = fn => {
    attempted++;
    try {
      const result = fn();
      if (result != null && result.status !== 'unavailableDependency' && result.status !== 'unavailableSnapshot') return result;
    } catch (_) { /* Keep the other independent results available. */ }
    failed++;
    return null;
  };
  return {
    kpi:safe(()=>api.kpi.compare({...input,...condition})),
    category:ids.length?safe(()=>api.category.compare({...input,...condition})):null,
    discovery:ids.length?safe(()=>api.discovery.discover(input)):null,
    reliability:ids.length?safe(()=>api.reliability.evaluate(input)):null,
    outlook:safe(()=>api.outlook.project({...input,
      targets:budget===null?{}:{[id]:{[month]:{wasteBudgetYen:budget}}}})),
    hasCategories:ids.length>0,
    analysisState:failed===0?'complete':failed===attempted?'failed':'partial',
    names:Object.fromEntries(master.filter(c=>typeof c?.id==='string').map(c=>[c.id,c.name])),
  };
}

function stableLegacy(storage) {
  const s = storage?.reportState?.();
  if (!s || s.pending!==0 || s.held!==false || s.conflict!==false ||
      storage.snapshotWritesHeld?.()!==false) throw Error('analysis_source');
  return s;
}
async function readConfirmed(env) {
  const storage = env.InsightStorage;
  const candidate = env.InsightIndexedDBCandidateV1;
  if (candidate?.isAdopted?.()===true) {
    const result = await env.InsightIndexedDBSalesInputPreviewV1?.readCommittedView?.();
    if (!result?.snapshot) throw Error('analysis_source');
    return result.snapshot;
  }
  // Unknown migration state is not permission to fall back to an older copy.
  if (env.localStorage.getItem('insight_indexeddb_adoption_v1')!==null) throw Error('analysis_source');
  const before = stableLegacy(storage);
  const snapshot = storage.readSnapshot();
  if (stableLegacy(storage).revision!==before.revision || !snapshot) throw Error('analysis_source');
  return snapshot;
}

const amount = (n,unit) => Number.isFinite(n) ? n.toLocaleString('ja-JP',{maximumFractionDigits:1})+unit : '—';
const delta = (n,unit) => (n>0?'+':'')+amount(n,unit);
const days = (a,b) => '比較日数 '+a+'日 / '+b+'日';
const names = (c,data) => own(data.names,c.categoryId) || 'カテゴリー';
function label(c) {
  switch(c.condition){
    case 'weather': return c.commonWeekday===undefined?'晴系 → 雨系':WEEKDAYS[c.commonWeekday]+'曜の晴系 → 雨系';
    case 'weekday': return WEEKDAYS[c.baseline]+'曜 → '+WEEKDAYS[c.target]+'曜';
    case 'tempMaxC': return c.baseline.min+'℃以上'+c.baseline.max+'℃未満 → '+c.target.min+'℃以上'+c.target.max+'℃未満';
    case 'holiday': return '祝日以外 → 祝日';
    case 'consecutiveHoliday': return '連休以外 → 連休';
    case 'sale': return 'セール登録なし → 登録あり';
    default: return '条件比較';
  }
}

// Explicit allowlist: never serialize the snapshot, store, names or yen amounts.
function wasteChatSummary(outlook) {
  if (outlook?.status!=='evaluated'||outlook.rangeKind!=='observedWeekdayScenario'||
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(outlook.month)||
    !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(outlook.throughDate)||
    !Array.isArray(outlook.stores)||outlook.stores.length!==1) return '';
  const cutoff = Date.parse(outlook.throughDate);
  // On the first of the month yesterday is the previous month's last day.
  if (!Number.isFinite(cutoff) || iso(cutoff)!==outlook.throughDate ||
      iso(cutoff+DAY).slice(0,7)!==outlook.month) return '';
  const waste = outlook.stores[0]?.metrics?.wasteYen;
  if (waste?.unit!=='yen') return '';
  const lines = ['廃棄の月末見通し（Insight）','対象月：'+outlook.month,'実績の締め日：'+outlook.throughDate];
  if(waste.status==='insufficientData') lines.push('見通し：データ不足');
  else if(waste.status==='estimated') {
    const budget=waste.alert?.target;
    if(!Number.isSafeInteger(budget)||budget<=0) lines.push('予算比：算出不可（有効な予算設定なし）');
    else {
      const {low,estimate,high}=waste.monthEnd??{};
      if(![low,estimate,high].every(n=>Number.isSafeInteger(n)&&n>=0)||low>estimate||estimate>high)return '';
      // Round the endpoints outward so the displayed band cannot overstate certainty.
      const b=BigInt(budget), scaled=n=>BigInt(n)*1000n;
      const percent=n=>String(n/10n)+'.'+String(n%10n)+'％';
      lines.push('予算：100％','月末見込み：'+percent((2n*scaled(estimate)+b)/(2n*b)),
        '参考幅：'+percent(scaled(low)/b)+'〜'+percent((scaled(high)+b-1n)/b),
        '参考幅は曜日別の実績に基づく目安で、確率ではありません。');
    }
  } else return '';
  return lines.join('\n');
}

function mount(container,panel) {
  if (!container || !panel || container.querySelector('#aiManagementWorkspace')) return;
  const doc = container.ownerDocument;
  const make = (tag,text,cls) => {
    const el = doc.createElement(tag);
    if (text!==undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const card = make('section',undefined,'ai-analysis-card');
  card.id = 'aiManagementWorkspace';
  const title = make('h3','経営の傾向・見通し','ai-analysis-card-title');
  title.id = 'aiManagementHeading';
  card.setAttribute('aria-labelledby',title.id);
  const button = make('button','保存済みデータを分析','imw-analyze');
  button.type = 'button';
  const status = make('p','', 'imw-status');
  status.setAttribute('role','status');
  const body = make('div');
  const prompt = '選択中の店舗の保存済み実績を分析します。月末見込みは今月分です。';
  card.append(title,make('p',prompt,'imw-note'),button,status,body);
  container.append(card);
  const chooser = doc.getElementById('storeSel');
  let request = 0;
  function clear() {
    request++;
    button.disabled = false;
    body.replaceChildren();
    status.textContent = '';
  }
  chooser?.addEventListener('change',clear);
  if (chooser) new root.MutationObserver(clear).observe(chooser,{childList:true});
  root.addEventListener('storage',clear);
  new root.MutationObserver(()=>{if(panel.getAttribute('aria-hidden')==='true')clear();})
    .observe(panel,{attributes:true,attributeFilter:['aria-hidden']});
  for (const event of ['input:save:after','quick:save:after','quick:preview:committed','salesCounts:save:after']) {
    root.InsightHooks?.on(event,'management-workspace-invalidate',clear,120);
  }

  function group(titleText,items,empty='データ不足') {
    const part = make('details',undefined,'imw-detail');
    part.append(make('summary',titleText));
    if (!items.length) part.append(make('p',empty,'ai-analysis-comment'));
    else {
      const ul = make('ul');
      items.forEach(item=>{
        const li=make('li',undefined,'ai-analysis-comment');
        if(typeof item==='string') li.textContent=item;
        else {
          const statusLabel=make('span',item.status,'imw-badge');
          if (item.status==='同傾向') statusLabel.classList.add('imw-badge-confirmed');
          li.append(statusLabel,doc.createTextNode(item.text));
        }
        ul.append(li);
      });
      part.append(ul);
    }
    body.append(part);
  }
  function appendChatCopy(text) {
    if(!text)return;
    const token=request, id=chooser?.value;
    const area=make('div',undefined,'imw-chat-copy');
    const control=make('button','Chat用の集計をコピー','imw-chat-copy-btn');
    control.type='button';
    const message=make('p','','imw-note imw-chat-copy-status');
    message.setAttribute('role','status');
    message.setAttribute('aria-label','コピー状況');
    const manual=make('textarea',undefined,'imw-chat-copy-fallback');
    manual.setAttribute('aria-label','手動でコピーするChat用集計');
    manual.readOnly=true;
    manual.rows=6;
    manual.hidden=true;
    const current=()=>token===request && chooser?.value===id && area.isConnected &&
      panel.getAttribute('aria-hidden')!=='true';
    area.append(control,make('p','廃棄の予算比だけ。店名・金額・明細は含めず、自動送信しません。','imw-note'),message,manual);
    body.append(area);
    control.addEventListener('click',async()=>{
      if(control.disabled||!current())return;
      control.disabled=true;
      manual.hidden=true;
      message.textContent='';
      try {
        if(typeof root.navigator?.clipboard?.writeText!=='function')throw Error('clipboard unavailable');
        await root.navigator.clipboard.writeText(text);
        if(current())message.textContent='コピーしました。Chatに貼り付けられます。';
      } catch(_) {
        if(current()){
          manual.value=text;
          manual.hidden=false;
          message.textContent='自動でコピーできなかったため、下のテキストを手動でコピーできます。';
          manual.focus();
          manual.select();
        }
      } finally {
        if(current())control.disabled=false;
      }
    });
  }

  function render(data) {
    const failedText = '分析できませんでした';
    const outlook = data.outlook, projected = outlook?.stores?.[0]?.metrics ?? {};
    const title = make('h4','今月の月末見込み','imw-section-title');
    body.append(title);
    const waste = projected.wasteYen?.alert;
    if (waste?.status==='warning' || waste?.status==='uncertain') {
      const urgent = waste.status==='warning';
      const notice = make('div',undefined,'imw-notice'+(urgent?' imw-notice-warning':''));
      notice.append(make('strong',urgent?'要確認：廃棄予算超過のおそれ':'廃棄予算：超過は未確定'));
      notice.append(make('p',urgent?'予算 '+amount(waste.target,'円')+'。'+waste.proposal:
        '予算 '+amount(waste.target,'円')+' は見込みの参考範囲内です。'));
      body.append(notice);
    }

    const forecast = make('dl',undefined,'imw-metrics');
    const reasons = {
      incompleteMonthActuals:'当月の未入力・未確定の実績があります',
      tooEarlyInMonth:'月初は7日分の実績がそろうまで保留',
      weekdayCoverage:'比較に使える同じ曜日の記録が不足',
      definitionMismatch:'廃棄金額の集計方法をそろえられません',
      numericRange:'金額または件数の範囲を確認してください',
    };
    for (const key of ['salesYen','customers','wasteYen']) {
      const m=projected[key], block=make('div',undefined,'imw-metric');
      block.dataset.metric=key;
      block.append(make('dt',KPI[key],'imw-metric-label'));
      const info=make('dd',undefined,'imw-metric-info');
      if (m?.status==='estimated') {
        const unit=m.unit==='people'?'人':'円', band=m.monthEnd;
        info.append(make('strong',amount(band.estimate,unit),'imw-metric-value'));
        info.append(make('span','参考幅 '+(band.low===band.high?amount(band.low,unit):
          amount(band.low,unit)+'〜'+amount(band.high,unit)),'imw-metric-note'));
        if (Number.isFinite(m.priorYearChangePercent)) {
          info.append(make('span','前年同月比 '+delta(m.priorYearChangePercent,'%'),'imw-metric-note'));
        }
      } else {
        info.append(make('strong',outlook?'データ不足':failedText,'imw-metric-value imw-metric-insufficient'));
        if (m?.reason) info.append(make('span',own(reasons,m.reason)??'必要な実績を確認してください','imw-metric-note'));
        if (m?.progress?.elapsedDays>0) info.append(make('span',
          '確認済み '+m.progress.observedDays+' / '+m.progress.elapsedDays+' 日','imw-metric-note'));
      }
      block.append(info);
      forecast.append(block);
    }
    body.append(forecast);
    if(outlook?.throughDate) body.append(make('p','実績は '+outlook.throughDate+
      ' まで。曜日別の参考見込みです。天気・祝日・催事は含みません。','imw-note'));
    appendChatCopy(wasteChatSummary(outlook));

    const metrics = data.kpi?.stores?.[0]?.metrics ?? {};
    const comparisons = Object.keys(KPI).filter(key=>key!=='categorySales').map(key=>{
      const m=metrics[key], unit=key==='customers'?'人':'円';
      if (!data.kpi) return KPI[key]+'：'+failedText;
      return KPI[key]+'：'+(m?.status==='descriptive'?delta(m.difference,unit)+'（'+days(m.counts.baseline.matched,m.counts.target.matched)+'）':'データ不足');
    });
    const counts = data.category?.stores?.[0]?.categories ?? [];
    for (const c of counts) {
      const sales=c.daily.sales;
      if(sales.status==='descriptive')comparisons.push(names({categoryId:c.id},data)+'の販売数：'+
        delta(sales.difference,'個')+'（'+days(sales.counts.baseline.matched,sales.counts.target.matched)+'）');
    }
    if (!counts.some(c=>c.daily.sales.status==='descriptive')) comparisons.push(
      data.hasCategories && !data.category ? 'カテゴリー別販売数：'+failedText : 'カテゴリー別販売数：比較できるデータが不足しています。');
    if (data.kpi?.startDate && data.category?.startDate) comparisons.push(
      '集計範囲：売上・客数・廃棄 '+data.kpi.startDate+'〜'+data.kpi.endDate+
      '／カテゴリー '+data.category.startDate+'〜'+data.category.endDate);
    group('晴系と雨系の比較（1日平均）',comparisons);

    const candidates = data.discovery?.stores?.[0]?.candidates ?? [];
    group('自動で見つけた傾向',candidates.map(c=>
      (c.categoryId?names(c,data)+'の販売数':KPI[c.metric])+'｜'+label(c)+' '+delta(c.difference,c.unit)+
      '（'+days(c.baselineDays,c.targetDays)+'）'),data.hasCategories && !data.discovery ? failedText : 'データ不足');
    const evaluated = data.reliability?.stores?.[0]?.evaluations ?? [];
    group('別期間でも同じ傾向か',evaluated.map(e=>{
      const c=e.candidate;
      return {status:e.status,text:(c.categoryId?names(c,data)+'の販売数':KPI[c.metric])+'・'+label(c)+
        '（最近 '+e.recent.startDate+'〜'+e.recent.endDate+'：'+days(e.recent.baselineDays,e.recent.targetDays)+'）'};
    }),data.hasCategories && !data.reliability ? failedText : '別期間で確かめられる候補がありません。');
    body.append(make('p','条件をそろえた比較です。増減の原因を示すものではありません。','imw-note'));
  }

  button.addEventListener('click',async()=>{
    const token = ++request, id = chooser?.value;
    button.disabled = true;
    body.replaceChildren();
    status.textContent = '保存済みデータを確認中…';
    const current = () => token===request && chooser?.value===id && panel.getAttribute('aria-hidden')!=='true';
    let message = '保存状態を確認できません。店舗と保存状態を確認してから、再度お試しください。';
    try {
      // Let the browser paint the status before the on-demand computations.
      await new Promise(resolve=>root.setTimeout(resolve,0));
      if(!current())return;
      const snapshot = await readConfirmed(root);
      if (!current()) return;
      if (!id || snapshot.current!==id || !own(snapshot.stores,id)) throw Error('analysis_store');
      message = '分析できませんでした。もう一度お試しください。';
      const data = analyze(snapshot,id,Date.now(),{
        events:root.InsightEvents,kpi:root.InsightKpiConditionComparison,
        category:root.InsightCategoryConditionComparison,discovery:root.InsightTrendDiscovery,
        reliability:root.InsightTrendReliability,outlook:root.InsightManagementOutlook,
      });
      if (!current()) return;
      if (data.analysisState==='failed') { status.textContent = message; return; }
      message = '分析結果を表示できませんでした。もう一度お試しください。';
      render(data);
      status.textContent = data.analysisState==='partial'
        ? '一部の分析ができませんでした。もう一度お試しください。'
        : '分析を更新しました。';
    } catch (_) {
      if (current()){
        body.replaceChildren();
        status.textContent = message;
      }
    } finally {
      if (token===request) button.disabled = false;
    }
  });
}
const api = Object.freeze({mount,analyze,readConfirmed,calendarFor,wasteChatSummary});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.InsightManagementWorkspace=api;
})(globalThis);

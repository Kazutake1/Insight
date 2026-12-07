/* 販売数入力 v1: 全店舗共通カテゴリーマスターと店舗別・日別・便別実績 */
(function(root){
  'use strict';
  var DEFAULT_CATEGORIES=[
    {id:'cat_onigiri',name:'おにぎり',hidden:false,aliases:[],activeTrips:[true,true,true]},
    {id:'cat_sandwich',name:'サンドイッチ',hidden:false,aliases:[],activeTrips:[true,true,true]},
    {id:'cat_noodles',name:'麺類',hidden:false,aliases:[],activeTrips:[true,true,true]}
  ];
  var WEEKDAYS=['日','月','火','水','木','金','土'];
  function copy(v){return JSON.parse(JSON.stringify(v));}
  function object(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
  function activeTrips(category){var value=category&&Array.isArray(category.activeTrips)&&category.activeTrips.length===3?category.activeTrips:[true,true,true];return value.map(function(v){return v!==false;});}
  function tripActive(category,index){return activeTrips(category)[index]!==false;}
  function validDateKey(value){var match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);if(!match)return false;var year=Number(match[1]),month=Number(match[2]),day=Number(match[3]),date=new Date(Date.UTC(year,month-1,day));return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;}
  function uniqueSaleRecords(rows){var dates=new Set();return rows.filter(function(row){if(!row||dates.has(row.date))return false;dates.add(row.date);return true;}).map(function(row){return row.record;});}
  function ensure(all){
    if(!object(all.salesCountManagement))all.salesCountManagement={version:1,categories:copy(DEFAULT_CATEGORIES)};
    if(!Array.isArray(all.salesCountManagement.categories))all.salesCountManagement.categories=copy(DEFAULT_CATEGORIES);
    all.salesCountManagement.categories.forEach(function(category){if(!Array.isArray(category.aliases))category.aliases=[];if(!Array.isArray(category.activeTrips)||category.activeTrips.length!==3)category.activeTrips=[true,true,true];else category.activeTrips=category.activeTrips.map(function(v){return v!==false;});});
    Object.keys(all.stores||{}).forEach(function(id){if(!object(all.stores[id].salesCounts))all.stores[id].salesCounts={};});
    return all;
  }
  function categoriesForSale(all,sale){
    ensure(all);if(!sale)return [];
    var refs=Array.isArray(sale.targets)&&sale.targets.length?sale.targets:[{categoryId:sale.categoryId,category:sale.category}],found=[],ids=new Set();
    refs.forEach(function(ref){var category;if(ref.categoryId)category=all.salesCountManagement.categories.find(function(c){return c.id===ref.categoryId;});if(!category)category=all.salesCountManagement.categories.find(function(c){return c.name===ref.category||(c.aliases||[]).indexOf(ref.category)>=0;});if(category&&!ids.has(category.id)){ids.add(category.id);found.push(category);}});return found;
  }
  function categoryForSale(all,sale){return categoriesForSale(all,sale)[0]||null;}
  function emptyRecord(){return {trips:[{delivery:null,sales:null},{delivery:null,sales:null},{delivery:null,sales:null}]};}
  function normalizeRecord(value){var out=emptyRecord(),src=value&&Array.isArray(value.trips)?value.trips:[];for(var i=0;i<3;i++){var t=src[i]||{};out.trips[i].delivery=t.delivery===null||t.delivery===undefined?null:Number(t.delivery);out.trips[i].sales=t.sales===null||t.sales===undefined?null:Number(t.sales);}return out;}
  function wasteRecordAt(all,storeId,date,categoryId){
    var store=all&&all.stores&&all.stores[storeId];
    return store&&store.wasteCounts&&store.wasteCounts[date]&&store.wasteCounts[date][categoryId]||null;
  }
  function emptyWasteRecord(){return {trips:[null,null,null]};}
  function normalizeWasteRecord(value){
    var raw=value&&Array.isArray(value.trips)?value.trips:[];
    return {trips:[0,1,2].map(function(i){return raw[i]===undefined?null:raw[i];})};
  }
  function validateWasteCounts(all){
    var ids=new Set((all.salesCountManagement&&all.salesCountManagement.categories||[]).map(function(c){return c.id;}));
    Object.keys(all.stores||{}).forEach(function(storeId){
      var waste=all.stores[storeId].wasteCounts;
      if(waste===undefined)return;
      if(!object(waste))throw new Error('廃棄数の保存形式が不正です');
      Object.keys(waste).forEach(function(date){
        if(!validDateKey(date)||!object(waste[date]))throw new Error('廃棄数の日付データが不正です');
        Object.keys(waste[date]).forEach(function(categoryId){
          if(!ids.has(categoryId))throw new Error('廃棄数カテゴリーの識別番号が不正です');
          var rec=waste[date][categoryId];
          if(!object(rec)||!Array.isArray(rec.trips)||rec.trips.length!==3||
            rec.trips.some(function(v){return v!==null&&(!Number.isSafeInteger(v)||v<0);}))
            throw new Error('廃棄数の便データが不正です');
        });
      });
    });
    return all;
  }
  // Without a dated trip history, present settings cannot prove that older trips were excluded.
  function localTodayKey(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
  function wasteTripStatus(mask,date,index,today){
    var active=Array.isArray(mask)&&mask.length===3?mask:[true,true,true];
    if(active[index]!==false)return 'active';
    if(validDateKey(date)&&date<(today||localTodayKey()))return 'unverified';
    return 'inactive';
  }
  function wasteSummary(value,mask,date,today){
    var rec=normalizeWasteRecord(value),active=Array.isArray(mask)&&mask.length===3?mask:[true,true,true];
    var indexes=[0,1,2].filter(function(i){
      return (date?wasteTripStatus(active,date,i,today)!=='inactive':active[i]!==false)||rec.trips[i]!==null;
    });
    var present=indexes.filter(function(i){return rec.trips[i]!==null;});
    return {total:present.length?present.reduce(function(sum,i){return sum+rec.trips[i];},0):null,
      complete:indexes.length>0&&present.length===indexes.length};
  }
  function average(records,key,mask){
    mask=Array.isArray(mask)&&mask.length===3?mask:[true,true,true];
    var trips=[0,1,2].map(function(i){if(mask[i]===false)return null;var a=records.map(function(r){return r.trips[i][key];}).filter(function(v){return v!==null;});return a.length?a.reduce(function(s,v){return s+v;},0)/a.length:null;});
    var active=[0,1,2].filter(function(i){return mask[i]!==false;});
    var totals=records.filter(function(r){return active.every(function(i){return r.trips[i][key]!==null;});}).map(function(r){return active.reduce(function(sum,i){return sum+r.trips[i][key];},0);});
    return {trips:trips,total:totals.length?totals.reduce(function(s,v){return s+v;},0)/totals.length:null};
  }
  // Saved records only; use the same all-event exclusion as impact analyses.
  function dayTypeRecords(records,categoryId,prefix,eventsForDate,holidayForDate,withDates){
    var groups={weekday:[],sundayHoliday:[]};
    Object.keys(records||{}).sort().forEach(function(date){
      if(!validDateKey(date)||date.slice(0,7)!==prefix||!records[date][categoryId])return;
      if(eventsForDate(date).length)return;
      var parts=date.split('-').map(Number),wd=new Date(parts[0],parts[1]-1,parts[2]).getDay();
      var holiday=holidayForDate(parts[0],parts[1],parts[2]);
      var record=normalizeRecord(records[date][categoryId]);
      var value=withDates?{date:date,record:record}:record;
      if(wd===0||holiday)groups.sundayHoliday.push(value);
      else if(wd>=1&&wd<=5)groups.weekday.push(value);
    });
    return groups;
  }
  function validate(all){
    ensure(all);var m=all.salesCountManagement,ids=new Set(),names=new Set(),labels=new Set();
    if(!object(m)||m.version!==1||!Array.isArray(m.categories)||!m.categories.length||!m.categories.some(function(c){return object(c)&&c.hidden===false;}))throw new Error('販売数カテゴリーマスターが不正です');
    m.categories.forEach(function(c){if(!object(c)||typeof c.id!=='string'||!c.id||ids.has(c.id)||typeof c.name!=='string'||!c.name.trim()||names.has(c.name)||typeof c.hidden!=='boolean'||!Array.isArray(c.aliases)||!Array.isArray(c.activeTrips)||c.activeTrips.length!==3||c.activeTrips.some(function(v){return typeof v!=='boolean';})||!c.activeTrips.some(Boolean))throw new Error('販売数カテゴリーが不正です');var values=[c.name].concat(c.aliases);if(values.some(function(v){return typeof v!=='string'||!v.trim()||labels.has(v);}))throw new Error('販売数カテゴリーの名称履歴が重複しています');values.forEach(function(v){labels.add(v);});ids.add(c.id);names.add(c.name);});
    Object.keys(all.stores||{}).forEach(function(storeId){var data=all.stores[storeId].salesCounts;if(!object(data))throw new Error('販売数データが不正です');Object.keys(data).forEach(function(date){if(!validDateKey(date)||!object(data[date]))throw new Error('販売数の日付データが不正です');Object.keys(data[date]).forEach(function(catId){if(!ids.has(catId))throw new Error('販売数カテゴリーの識別番号が不正です');var r=data[date][catId];if(!object(r)||!Array.isArray(r.trips)||r.trips.length!==3)throw new Error('販売数の便データが不正です');r.trips.forEach(function(t){if(!object(t))throw new Error('販売数の便データが不正です');['delivery','sales'].forEach(function(k){var v=t[k];if(v!==null&&(!Number.isSafeInteger(v)||v<0))throw new Error('販売数の入力値が不正です');});});});});});
    validateWasteCounts(all);
    return all;
  }

  // 過去の保存済み日別天気を参照するだけの純粋関数。補完・保存・外部取得は行わない。
  function historicalWeather(all,storeId,date){
    var empty={weather:'—',icon:'—',max:'—',min:'—'};
    if(!all||!all.stores||!all.stores[storeId]||!validDateKey(date))return empty;
    var year=date.slice(0,4),month=Number(date.slice(5,7)),day=Number(date.slice(8,10));
    var data=all.stores[storeId].data,rows=data&&data[year]&&data[year][month+'月'],entry=Array.isArray(rows)?rows[day-1]:null;
    if(!entry||typeof entry!=='object'||String(entry.d)!==String(day))return empty;
    var symbols={'快晴':'☀️','晴':'🌤️','晴曇':'⛅','曇':'☁️','小雨':'🌦️','雨':'🌧️','大雨':'⛈️','みぞれ':'🌨️','雪':'❄️'};
    var wx=typeof entry.weather==='string'?entry.weather:'';
    function temp(value){if(value===null||value===undefined||value===''||!Number.isFinite(Number(value)))return '—';return String(Math.trunc(Number(value)));}
    return {weather:wx||'—',icon:Object.prototype.hasOwnProperty.call(symbols,wx)?symbols[wx]:'—',max:temp(entry.tempMaxC),min:temp(entry.tempMinC)};
  }
  var model={ensure:ensure,validate:validate,categoryForSale:categoryForSale,categoriesForSale:categoriesForSale,emptyRecord:emptyRecord,normalizeRecord:normalizeRecord,emptyWasteRecord:emptyWasteRecord,normalizeWasteRecord:normalizeWasteRecord,validateWasteCounts:validateWasteCounts,wasteSummary:wasteSummary,wasteRecordAt:wasteRecordAt,wasteTripStatus:wasteTripStatus,average:average,activeTrips:activeTrips,tripActive:tripActive,validDateKey:validDateKey,uniqueSaleRecords:uniqueSaleRecords,dayTypeRecords:dayTypeRecords,historicalWeather:historicalWeather};
  // STEP4 GATE-3: only the two registered sales save callbacks are observed.
  // No data, storage snapshot, editor cleanliness, or AI authorization is exposed.
  var forecastOperationObserver=null,forecastOperationFault=false,forecastOperationActive=0;
  function initForecastOperationObserver(){
    try{
      var factory=root.InsightOperationObserverV0&&root.InsightOperationObserverV0.createOperationObserver;
      if(typeof factory!=='function')return;
      var candidate=factory();
      if(!candidate||['initialize','begin','end','invalidate','status'].some(function(name){
        return typeof candidate[name]!=='function';
      })||candidate.initialize()!==true){
        forecastOperationFault=true;return;
      }
      forecastOperationObserver=candidate;
      var initial=observedOperationStatus();
      if(initial.state!=='IDLE_OBSERVED'||initial.activeCount!==0||initial.epoch<1)
        forecastOperationFault=true;
    }catch(_){forecastOperationFault=true;}
  }
  function observedOperationStatus(){
    var unavailable={scope:'registered-operations-only',state:'UNAVAILABLE',activeCount:null,epoch:null};
    var held={scope:'registered-operations-only',state:'HELD',activeCount:null,epoch:null};
    if(forecastOperationFault)return Object.freeze(held);
    if(!forecastOperationObserver)return Object.freeze(unavailable);
    try{
      var state=forecastOperationObserver.status();
      if(!state||state.scope!=='registered-operations-only'||
        ['UNAVAILABLE','IDLE_OBSERVED','ACTIVE','HELD'].indexOf(state.state)<0||
        !Number.isSafeInteger(state.activeCount)||state.activeCount<0||
        !Number.isSafeInteger(state.epoch)||state.epoch<0||
        state.state==='UNAVAILABLE'||
        (state.state==='IDLE_OBSERVED'&&state.activeCount!==0)||
        (state.state==='ACTIVE'&&state.activeCount===0)||
        state.activeCount<forecastOperationActive||
        (forecastOperationActive>0&&state.state!=='ACTIVE'&&state.state!=='HELD'))
        throw new Error('operation observer status invalid');
      return Object.freeze({scope:'registered-operations-only',state:state.state,
        activeCount:state.activeCount,epoch:state.epoch});
    }catch(_){forecastOperationFault=true;return Object.freeze(held);}
  }
  model.getForecastOperationStatus=observedOperationStatus;
  // The adapter count is a fault witness for registered callbacks only.
  // It must never be interpreted as an app-wide clean or model authorization signal.
  // The observer must never suppress, retry, replace the exception from, or
  // change the return value of the pre-existing business callback.
  function observeForecastOperation(kind,operation,asyncPreview){
    var observer=forecastOperationObserver,ticket=null,outcome='unknown',registered=false;
    if(observer&&!forecastOperationFault){
      try{
        ticket=observer.begin(kind);
        if(!ticket||typeof ticket!=='object'||forecastOperationActive>=Number.MAX_SAFE_INTEGER){
          forecastOperationFault=true;
        }else{
          forecastOperationActive+=1;
          registered=true;
          if(observedOperationStatus().state!=='ACTIVE')forecastOperationFault=true;
        }
      }catch(_){forecastOperationFault=true;}
    }
    function finish(){
      if(!registered)return;
      try{if(observer.end(ticket,outcome)!==true)forecastOperationFault=true;}
      catch(_){forecastOperationFault=true;}
      forecastOperationActive-=1;
      if(!forecastOperationFault)observedOperationStatus();
    }
    function mark(result){outcome=result;}
    if(asyncPreview){
      try{return Promise.resolve(operation(mark)).finally(finish);}
      catch(error){finish();throw error;}
    }
    try{return operation(mark);}
    finally{finish();}
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=model;
  if(!root.document)return;
  root.InsightSalesCount=model;
  if(root.document.currentScript?.dataset?.insightRecoveryModel==="true")return;

  function init(){
    if(root.__insightSalesCountV1)return;root.__insightSalesCountV1=true;ensure(allStores);initForecastOperationObserver();
    var doc=root.document,state={year:String(new Date().getFullYear()),month:new Date().getMonth()+1,categoryId:null,draft:{},wasteDraft:{},wasteTouched:{},dirty:false};
    var preview=null,categoryDialog=null,categoryDraftChanged=null;
    function el(tag,text,cls){var n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
    function pad(v){return String(v).padStart(2,'0');}
    function monthPrefix(){return state.year+'-'+pad(state.month);}
    function daysInMonth(){return new Date(Number(state.year),state.month,0).getDate();}
    function categories(){return allStores.salesCountManagement.categories;}
    function activeCategories(){return categories().filter(function(c){return !c.hidden;});}
    function selectedCategory(){return categories().find(function(c){return c.id===state.categoryId;})||null;}
    function setDirty(v){state.dirty=!!v;var mark=doc.getElementById('scDirty'),save=doc.getElementById('scSave');if(mark){mark.textContent=v?'未保存':'保存済み';mark.className='sc-status '+(v?'dirty':'saved');}if(save)save.disabled=!v;}
    function confirmLeave(){return !state.dirty||confirm('販売数入力に未保存の変更があります。\n保存せずに移動しますか？');}
    function yearRegistered(year){return !!(store&&Array.isArray(store.years)&&/^\d{4}$/.test(String(year))&&store.years.some(function(value){return String(value)===String(year);}));}
    function ensureRegisteredYear(year){var y=String(year);if(yearRegistered(y))return true;if(preview)return false;if(!root.InsightYearManager||typeof root.InsightYearManager.promoteCurrent!=='function'){alert('この年度を追加する機能を使用できません。');return false;}if(!confirm(y+'年度はダッシュボードに登録されていません。\n年度を追加して販売数を入力しますか？\n\n既にある過去データは保持したまま、未入力日を正常な空データで補完します。'))return false;try{root.InsightYearManager.promoteCurrent(y);store=allStores.stores[allStores.current];if(typeof renderYearPills==='function')renderYearPills();if(typeof showToast==='function')showToast('✓ '+y+'年度を追加しました','#15803d','#f0fdf4');return true;}catch(error){alert('年度を追加できませんでした。\n'+(error&&error.message?error.message:error));return false;}}
    function readMonth(){state.draft={};var prefix=monthPrefix(),data=store.salesCounts||{};Object.keys(data).forEach(function(date){if(date.slice(0,7)===prefix&&data[date][state.categoryId])state.draft[date]=normalizeRecord(data[date][state.categoryId]);});var waste=store.wasteCounts||{};state.wasteDraft={};state.wasteTouched={};Object.keys(waste).forEach(function(date){if(date.slice(0,7)===prefix&&waste[date][state.categoryId])state.wasteDraft[date]=normalizeWasteRecord(waste[date][state.categoryId]);});setDirty(false);}
    function record(date){return state.draft[date]||(state.draft[date]=emptyRecord());}
    function total(r,key,mask){mask=Array.isArray(mask)&&mask.length===3?mask:activeTrips(selectedCategory());var indexes=[0,1,2].filter(function(i){return mask[i]!==false;});var values=indexes.map(function(i){return r.trips[i][key];});return values.every(function(v){return v===null;})?null:values.reduce(function(sum,v){return sum+(v===null?0:v);},0);}
    function fmt(v){return v===null?'—':Number(v).toFixed(1).replace(/\.0$/,'');}
    function persistTransaction(next){if(!root.InsightStorage)throw new Error('保存機能を初期化できませんでした。');validate(next);root.InsightStorage.writeSnapshot(next);allStores.salesCountManagement=next.salesCountManagement;Object.keys(next.stores).forEach(function(id){allStores.stores[id].salesCounts=next.stores[id].salesCounts;if(Object.prototype.hasOwnProperty.call(next.stores[id],'wasteCounts'))allStores.stores[id].wasteCounts=next.stores[id].wasteCounts;});store=allStores.stores[allStores.current];}
    function applyCountDraft(next,storeId,prefix,categoryId,draft,wasteDraft,wasteTouched){
      var nextStore=next.stores[storeId],counts=nextStore.salesCounts;
      Object.keys(counts).forEach(function(date){
        if(date.slice(0,7)!==prefix||!counts[date][categoryId])return;
        delete counts[date][categoryId];
        if(!Object.keys(counts[date]).length)delete counts[date];
      });
      Object.keys(draft).forEach(function(date){
        if(date.slice(0,7)!==prefix)throw new Error('販売数の対象月が一致しません。');
        var row=normalizeRecord(draft[date]);
        if(!row.trips.some(function(trip){return trip.delivery!==null||trip.sales!==null;}))return;
        if(!counts[date])counts[date]={};
        counts[date][categoryId]=row;
      });
      if(!Object.keys(wasteTouched).length)return;
      var savedWaste=nextStore.wasteCounts||{};
      Object.keys(wasteTouched).forEach(function(date){
        if(date.slice(0,7)!==prefix)throw new Error('廃棄数の対象月が一致しません。');
        var row=normalizeWasteRecord(wasteDraft[date]);
        if(row.trips.some(function(value){return value!==null;})){
          if(!savedWaste[date])savedWaste[date]={};
          savedWaste[date][categoryId]=row;
        }else if(savedWaste[date]){
          delete savedWaste[date][categoryId];
          if(!Object.keys(savedWaste[date]).length)delete savedWaste[date];
        }
      });
      nextStore.wasteCounts=savedWaste;
    }
    function finishSave(){
      state.wasteTouched={};setDirty(false);
      renderAnalysis();
    }
    function draftFingerprint(){
      return JSON.stringify([state.draft,state.wasteDraft,state.wasteTouched]);
    }
    function savePreview(markOutcome,target){
      var storeId=target.storeId,prefix=target.prefix,categoryId=target.categoryId;
      var captured=target.draft,values=JSON.parse(captured);
      var button=doc.getElementById('scSave'),label=doc.getElementById('scDirty');
      var commit=preview.prepareSave({
        storeId:storeId,year:target.year,
        unchanged:function(){
          return monthPrefix()===prefix&&state.categoryId===categoryId&&state.dirty&&
            draftFingerprint()===captured&&!doc.querySelector('#pageSalesCount input:invalid');
        },
        apply:function(next){
          applyCountDraft(next,storeId,prefix,categoryId,values[0],values[1],values[2]);
          validate(next);
        }
      });
      if(!commit){markOutcome('cancelled_before_mutation');return;}
      button.setAttribute('aria-disabled','true');
      return commit().then(function(saved){
        if(saved){finishSave();markOutcome('completed');}
        else{
          button.disabled=true;
          label.textContent='保存結果を確認できないため、追加の保存を停止しました。';
          markOutcome('unknown');
        }
      }).finally(function(){button.removeAttribute('aria-disabled');});
    }
    function save(){
      if(preview&&(!preview.canEdit()||categoryDialog?.open||!state.dirty))return;
      return observeForecastOperation('sales_count_save',function(markOutcome){
      if(!ensureRegisteredYear(state.year)){if(preview)markOutcome('cancelled_before_mutation');return;}
      var invalid=doc.querySelector('#pageSalesCount input:invalid');if(invalid){invalid.reportValidity();invalid.focus();if(preview)markOutcome('cancelled_before_mutation');return;}
      var target=preview?{
        storeId:allStores.current,year:state.year,prefix:monthPrefix(),categoryId:state.categoryId,draft:draftFingerprint()
      }:null;
      var mask=activeTrips(selectedCategory()),large=[];Object.keys(state.draft).forEach(function(date){state.draft[date].trips.forEach(function(t,i){if(mask[i]===false)return;['delivery','sales'].forEach(function(k){if(t[k]>=1000)large.push(date+' '+(i+1)+'便 '+(k==='delivery'?'納品':'販売')+' '+t[k]);});});});
      Object.keys(state.wasteTouched).forEach(function(date){var rec=state.wasteDraft[date];if(!rec)return;rec.trips.forEach(function(v,i){if(v!==null&&v>=1000)large.push(date+' '+(i+1)+'便 廃棄 '+v);});});if(large.length&&!confirm('4桁以上の入力があります。内容を確認して保存しますか？\n\n'+large.slice(0,8).join('\n')+(large.length>8?'\nほか '+(large.length-8)+'件':''))){if(preview)markOutcome('cancelled_before_mutation');return;}
      if(preview)return savePreview(markOutcome,target);
      try{
        var next=copy(allStores);ensure(next);
        applyCountDraft(next,allStores.current,monthPrefix(),state.categoryId,state.draft,state.wasteDraft,state.wasteTouched);
        persistTransaction(next);finishSave();markOutcome('completed');
      }catch(e){markOutcome('failed');alert('販売数を保存できませんでした。\n'+e.message);}
      },!!preview);
    }
    function notifyPeriodChange(){
      try{root.dispatchEvent(new CustomEvent('insight:sales-count-period-change',{detail:{year:state.year,month:state.month}}));}catch(_){}
    }
    function setPeriod(year,month,confirmed){
      if(preview&&(!preview.canEdit()||categoryDialog?.open))return false;
      var y=Number(year),m=Number(month);
      if(!Number.isInteger(y)||y<1000||!Number.isInteger(m)||m<1||m>12)return false;
      // A no-op route sync only displays the period; it must not attempt year registration.
      if(String(y)===state.year&&m===state.month)return true;
      if(preview&&!yearRegistered(y)){
        var management=root.InsightIndexedDBSalesInputPreviewV1;
        if(management?.managesYears()){
          void management.promoteForPeriod(y,'salesCounts','販売数',()=>setPeriod(y,m,true));
        }
        return false;
      }
      if(!confirmed&&!confirmLeave())return false;
      // Observe the outermost period change: year promotion can persist before
      // readMonth/render finish. Unknown early exits remain HELD, never CLEAN.
      return observeForecastOperation('sales_period_change',function(markOutcome){
        if(!ensureRegisteredYear(y))return false;
        state.year=String(y);state.month=m;readMonth();render();notifyPeriodChange();
        markOutcome('completed');return true;
      });
    }
    function changePeriod(delta){var d=new Date(Number(state.year),state.month-1+delta,1);setPeriod(d.getFullYear(),d.getMonth()+1);}
    function changeCategory(id){if(preview&&(!preview.canEdit()||categoryDialog?.open)){doc.getElementById('scCategory').value=state.categoryId;return;}if(id===state.categoryId)return;if(!confirmLeave()){doc.getElementById('scCategory').value=state.categoryId;return;}state.categoryId=id;readMonth();render();}
    function normalizeEditableCountInput(input){
      // Only strip redundant leading zeroes from complete, safe non-negative integers.
      // Keep blank/invalid/intermediate input intact for the existing validation flow.
      if(/^0+\d+$/.test(input.value)){
        var count=Number(input.value);
        if(Number.isSafeInteger(count))input.value=String(count);
      }
    }
    function buildInput(date,r,trip,key){var i=el('input');if(!tripActive(selectedCategory(),trip)){var saved=r.trips[trip][key];i.type='text';i.value=saved===null?'／':String(saved);i.readOnly=true;i.tabIndex=-1;i.className='sc-not-applicable';i.setAttribute('aria-readonly','true');i.setAttribute('aria-label',date+' '+(trip+1)+'便 '+(key==='delivery'?'納品数':'販売数')+' 対象外'+(saved===null?'':'（保存済み・編集不可）'));return i;}i.type='text';i.inputMode='numeric';i.pattern='[0-9]*';i.value=r.trips[trip][key]===null?'':String(r.trips[trip][key]);i.classList.toggle('has-val',i.value!=='');i.setAttribute('aria-label',date+' '+(trip+1)+'便 '+(key==='delivery'?'納品数':'販売数'));i.oninput=function(){normalizeEditableCountInput(i);if(!state.draft[date])state.draft[date]=r;i.setCustomValidity('');if(i.value===''){r.trips[trip][key]=null;}else{var n=Number(i.value);if(!/^[0-9]+$/.test(i.value)||!Number.isSafeInteger(n)){i.setCustomValidity('0以上の整数を入力してください');setDirty(true);return;}r.trips[trip][key]=n;}i.classList.toggle('has-val',i.value!=='');setDirty(true);updateTotals(i.closest('.sc-day'),r);renderAverages();};return i;}
    function updateTotals(card,r,mask){var vals=card.querySelectorAll('[data-total]');vals.forEach(function(n){var v=total(r,n.dataset.total,mask);n.textContent=v===null?'—':String(v);});}
    function buildReadOnlyInput(date,r,trip,key,category,historyMask){
      var i=el('input'),hasHistory=Array.isArray(historyMask)&&historyMask.length===3,
        status=hasHistory?historyMask[trip]:activeTrips(category||selectedCategory())[trip],
        saved=r.trips[trip][key];
      // Historical read-only cards must never hide a saved count (including zero).
      if(status===false&&saved===null){
        i.type='text';i.value='／';i.readOnly=true;i.tabIndex=-1;i.className='sc-not-applicable';
        i.setAttribute('aria-readonly','true');i.setAttribute('aria-label',date+' '+(trip+1)+'便 対象外');return i;
      }
      if(status===null&&saved===null){
        i.type='text';i.value='ー';i.readOnly=true;i.tabIndex=-1;i.className='sc-waste-unverified';
        i.setAttribute('aria-readonly','true');i.setAttribute('aria-label',date+' '+(trip+1)+'便 '+(key==='delivery'?'納品数':'販売数')+'（対象便未確認）');return i;
      }
      i.type='number';i.min='0';i.step='1';i.inputMode='numeric';i.value=saved===null?'':String(saved);
      i.classList.toggle('has-val',i.value!=='');i.readOnly=true;i.tabIndex=-1;
      i.setAttribute('aria-readonly','true');i.setAttribute('aria-label',date+' '+(trip+1)+'便 '+(key==='delivery'?'納品数':'販売数')+(status===false?' 対象外（保存済み・編集不可）':''));return i;
    }

    function buildReadOnlyWasteInput(date,record,index,category){
      var input=el('input'),value=record.trips[index];
      var status=wasteTripStatus(activeTrips(category||selectedCategory()),date,index);
      input.type='text';
      input.value=value===null?(status==='inactive'?'／':status==='unverified'?'ー':''):String(value);
      input.readOnly=true;input.tabIndex=-1;
      input.setAttribute('aria-readonly','true');
      input.setAttribute('aria-label',date+' '+(index+1)+'便 廃棄数'+(status==='unverified'?'（過去の対象便は未確認）':''));
      if(status==='inactive'&&value===null)input.classList.add('sc-not-applicable');
      else if(status==='unverified'&&value===null)input.classList.add('sc-waste-unverified');
      else input.classList.toggle('has-val',value!==null);
      return input;
    }

    function createHistoricalWeatherRow(date,storeId,snapshot=allStores){
      var info=historicalWeather(snapshot,storeId||snapshot.current,date);
      var line=el('div',undefined,'sc-history-weather');
      line.setAttribute('aria-label','天気 '+info.weather+'、最高気温 '+info.max+'℃、最低気温 '+info.min+'℃');
      var icon=el('span',undefined,'sc-history-icon');
      if(root.InsightWeatherIconCompat&&typeof root.InsightWeatherIconCompat.render==='function'){
        root.InsightWeatherIconCompat.render(icon,info.weather);
      }
      if(!icon.firstChild&&!icon.textContent)icon.textContent=info.icon;
      line.append(icon,el('span',info.max+'°','sc-history-high'),
        el('span',' / ','sc-history-divider'),el('span',info.min+'°','sc-history-low'));
      return line;
    }
    function createReadOnlyDayCard(date,value,category,waste,historyMask,source){
      var r=normalizeRecord(value),mask=Array.isArray(historyMask)&&historyMask.length===3?historyMask:activeTrips(category||selectedCategory()),parts=date.split('-'),
        year=Number(parts[0]),month=Number(parts[1]),day=Number(parts[2]),
        wd=new Date(year,month-1,day).getDay(),
        holiday=typeof isHoliday==='function'&&isHoliday(year,month,day),red=wd===0||holiday,
        saturdayBlue=wd===6&&!(source?.forPrint&&holiday),
        withWaste=arguments.length>=4,
        card=el('div',undefined,'sc-day '+(saturdayBlue?'sat-card':red?'sun-card':'')+(withWaste?' sc-readonly-waste':''));
      var head=el('div',undefined,'sc-day-title'),
        num=el('strong',month+'/'+day+'（'+WEEKDAYS[wd]+'）','sc-day-num '+(saturdayBlue?'sat':red?'sun':''));
      head.append(num);
      if(!source?.forPrint)head.append(holiday?el('small','祝日'):el('span'));
      card.append(head,createHistoricalWeatherRow(date,source?.storeId,source?.snapshot));
      var labels=el('div',undefined,'sc-col-head');
      labels.innerHTML='<span>1便</span><span>2便</span><span>3便</span>';
      card.append(labels);
      var delivery=el('div',undefined,'sc-trip sc-delivery-row'),
        salesRow=el('div',undefined,'sc-trip sc-sales-row');
      delivery.append(buildReadOnlyInput(date,r,0,'delivery',category,historyMask),buildReadOnlyInput(date,r,1,'delivery',category,historyMask),buildReadOnlyInput(date,r,2,'delivery',category,historyMask));
      salesRow.append(buildReadOnlyInput(date,r,0,'sales',category,historyMask),buildReadOnlyInput(date,r,1,'sales',category,historyMask),buildReadOnlyInput(date,r,2,'sales',category,historyMask));
      card.append(delivery,salesRow);
      var wasteRecord;
      if(withWaste){
        wasteRecord=normalizeWasteRecord(waste);
        var wasteRow=el('div',undefined,'sc-trip sc-waste-row');
        wasteRow.append(buildReadOnlyWasteInput(date,wasteRecord,0,category),buildReadOnlyWasteInput(date,wasteRecord,1,category),buildReadOnlyWasteInput(date,wasteRecord,2,category));
        card.append(wasteRow);
      }
      var totals=el('div',undefined,'sc-totals');
      totals.innerHTML='<b class="sc-total-delivery" data-total="delivery"></b><b class="sc-total-sales" data-total="sales"></b>'+(withWaste?'<b class="sc-total-waste"></b>':'');
      card.append(totals);updateTotals(card,r,mask);
      if(Array.isArray(historyMask)&&historyMask.length===3){
        // Read-only historical totals require all confirmed active trips to have values.
        // An unknown trip or a missing active value must never become a partial total.
        totals.querySelectorAll('[data-total]').forEach(function(node){
          var key=node.dataset.total;
          var complete=mask.every(function(active,index){
            return active===false||(active===true&&r.trips[index][key]!==null);
          });
          if(!complete){node.textContent='—';node.title='過去の対象便が未確認、または対象便の実績が未入力です';}
        });
      }
      if(withWaste){
        var summary=wasteSummary(wasteRecord,mask,date),target=totals.querySelector('.sc-total-waste');
        target.textContent=summary.total===null?'—':String(summary.total)+(summary.complete?'':'※');
        target.classList.toggle('has-val',summary.total!==null);
        target.setAttribute('aria-label',summary.total===null?'廃棄数未入力':summary.complete?'廃棄合計 '+summary.total+'個':'廃棄入力済み合計 '+summary.total+'個。一部未入力');
      }
      return card;
    }
    function buildWasteInput(date,index){
      var rec=state.wasteDraft[date]||emptyWasteRecord(),value=rec.trips[index],input=el('input');
      // Follow the same current category trip mask as delivery/sales for editing.
      // A saved waste count must remain visible and preserved, even when the trip is now excluded.
      if(!tripActive(selectedCategory(),index)){
        input.type='text';input.value=value===null?'／':String(value);input.readOnly=true;input.tabIndex=-1;input.className='sc-not-applicable';
        input.setAttribute('aria-readonly','true');input.setAttribute('aria-label',date+' '+(index+1)+'便 廃棄 対象外'+(value===null?'':'（保存済み・編集不可）'));return input;
      }
      input.type='text';input.inputMode='numeric';input.pattern='[0-9]*';
      input.value=value===null?'':String(value);input.classList.toggle('has-val',value!==null);
      input.setAttribute('aria-label',date+' '+(index+1)+'便 廃棄数');
      input.oninput=function(){
        normalizeEditableCountInput(input);
        input.setCustomValidity('');
        var nextValue=null;
        if(input.value!==''){
          nextValue=Number(input.value);
          if(!/^[0-9]+$/.test(input.value)||!Number.isSafeInteger(nextValue)){
            input.setCustomValidity('0以上の整数を入力してください');setDirty(true);return;
          }
        }
        var draft=state.wasteDraft[date]||(state.wasteDraft[date]=emptyWasteRecord());
        draft.trips[index]=nextValue;state.wasteTouched[date]=true;
        input.classList.toggle('has-val',nextValue!==null);setDirty(true);
        updateWasteTotal(input.closest('.sc-day'),date);
      };
      return input;
    }
    function updateWasteTotal(card,date){
      if(!card)return;
      var target=card.querySelector('.sc-total-waste');if(!target)return;
      var summary=wasteSummary(state.wasteDraft[date]||emptyWasteRecord(),activeTrips(selectedCategory()),date);
      target.textContent=summary.total===null?'—':String(summary.total)+(summary.complete?'':'※');
        target.classList.toggle('has-val',summary.total!==null);
      target.setAttribute('aria-label',summary.total===null?'廃棄数未入力':summary.complete?'廃棄合計 '+summary.total+'個':'廃棄入力済み合計 '+summary.total+'個。一部未入力');
    }
    function renderCalendar(){var grid=doc.getElementById('scCalendar');grid.replaceChildren();WEEKDAYS.forEach(function(w,i){var h=el('div',w,'sc-weekhead '+(i===0?'sun':i===6?'sat':''));grid.append(h);});var first=new Date(Number(state.year),state.month-1,1).getDay(),col=first;for(var b=0;b<first;b++)grid.append(el('div',undefined,'sc-day empty'));var days=daysInMonth();for(var day=1;day<=days;day++){var date=monthPrefix()+'-'+pad(day),r=state.draft[date]||emptyRecord(),wd=new Date(Number(state.year),state.month-1,day).getDay(),holiday=typeof isHoliday==='function'&&isHoliday(Number(state.year),state.month,day),red=wd===0||holiday,card=el('div',undefined,'sc-day '+(wd===6?'sat-card':red?'sun-card':''));var head=el('div',undefined,'sc-day-title'),num=el('strong',String(day),'sc-day-num '+(wd===6?'sat':red?'sun':''));head.append(num,el('span'));card.append(head);var labels=el('div',undefined,'sc-col-head');labels.innerHTML='<span>1便</span><span>2便</span><span>3便</span>';card.append(labels);var delivery=el('div',undefined,'sc-trip sc-delivery-row'),salesRow=el('div',undefined,'sc-trip sc-sales-row'),wasteRow=el('div',undefined,'sc-trip sc-waste-row');delivery.append(buildInput(date,r,0,'delivery'),buildInput(date,r,1,'delivery'),buildInput(date,r,2,'delivery'));salesRow.append(buildInput(date,r,0,'sales'),buildInput(date,r,1,'sales'),buildInput(date,r,2,'sales'));wasteRow.append(buildWasteInput(date,0),buildWasteInput(date,1),buildWasteInput(date,2));card.append(delivery,salesRow,wasteRow);var totals=el('div',undefined,'sc-totals');totals.innerHTML='<b class="sc-total-delivery" data-total="delivery"></b><b class="sc-total-sales" data-total="sales"></b><b class="sc-total-waste"></b>';card.append(totals);updateTotals(card,r);updateWasteTotal(card,date);grid.append(card);col=(col+1)%7;if(wd===6&&day<days){grid.append(el('div',undefined,'sc-week-sep'));col=0;}}if(col>0){for(var x=col;x<7;x++)grid.append(el('div',undefined,'sc-day empty'));}}
    // Only historical averages use month-specific trip evidence; editing and current settings are unchanged.
    function datedAverage(rows,key){
      var month=monthPrefix(),mask=activeTrips(selectedCategory());
      if(month>=localTodayKey().slice(0,7)){
        var ordinary=average(rows.map(function(row){return row.record;}),key,mask);
        return {trips:ordinary.trips,total:ordinary.total,mask:mask,recordDays:rows.length};
      }
      var resolver=root.InsightTripHistoryResolver;
      if(!resolver||typeof resolver.monthly!=='function'||typeof resolver.averageByDate!=='function')
        throw new Error('過去の対象便集計機能を読み込めませんでした。');
      var report=resolver.monthly(allStores,allStores.current,state.categoryId,month);
      var calculated=resolver.averageByDate(allStores,allStores.current,state.categoryId,rows,key);
      return {trips:calculated.trips,total:calculated.total,recordDays:rows.length,
        mask:report.trips.map(function(item){return item.status==='active'?true:item.status==='inactive'?false:null;})};
    }
    function weekdayRecords(key){
      var groups=[[],[],[],[],[],[],[]];
      Object.keys(state.draft).forEach(function(date){
        groups[new Date(date+'T12:00:00').getDay()].push({date:date,record:state.draft[date]});
      });
      return groups.map(function(group){return datedAverage(group,key);});
    }
    function averageTable(title,key){var box=el('section',undefined,'sc-card'),h=el('h3',title),table=el('table'),mask=activeTrips(selectedCategory());table.innerHTML='<thead><tr><th>曜日</th><th>1便平均</th><th>2便平均</th><th>3便平均</th><th>1日合計平均</th></tr></thead>';var body=el('tbody'),values=weekdayRecords(key);values.forEach(function(a,i){var tr=el('tr');tr.innerHTML='<th>'+WEEKDAYS[i]+'</th><td>'+(mask[0]===false?'／':a.trips[0]===null?'':fmt(a.trips[0]))+'</td><td>'+(mask[1]===false?'／':a.trips[1]===null?'':fmt(a.trips[1]))+'</td><td>'+(mask[2]===false?'／':a.trips[2]===null?'':fmt(a.trips[2]))+'</td><td>'+fmt(a.total)+'</td>';body.append(tr);});table.append(body);box.append(h,table);return box;}
    function eventMatches(e){if(!e||e.type!=='sale'||!e.snapshot||!e.snapshot.sale)return false;return categoriesForSale(allStores,e.snapshot.sale).some(function(c){return c.id===state.categoryId;});}
    function eventsFor(storeId,date){try{return root.InsightEvents?root.InsightEvents.list(allStores,storeId,date).filter(eventMatches):[];}catch(_){return [];}}
    function analysisData(){var saleRows=[],normal=[],saleWeekdays=new Set(),days=daysInMonth(),storeId=allStores.current,st=allStores.stores[storeId];if(!st)return {sales:saleRows,normal:normal};for(var d=1;d<=days;d++){var date=monthPrefix()+'-'+pad(d),evs=eventsFor(storeId,date),r=st.salesCounts&&st.salesCounts[date]&&st.salesCounts[date][state.categoryId]?normalizeRecord(st.salesCounts[date][state.categoryId]):null;if(evs.length){saleWeekdays.add(new Date(date+'T12:00:00').getDay());evs.forEach(function(e){saleRows.push({date:date,store:st.name,event:e,record:r||emptyRecord()});});}}for(var n=1;n<=days;n++){var normalDate=monthPrefix()+'-'+pad(n),wd=new Date(normalDate+'T12:00:00').getDay();if(saleWeekdays.has(wd)&&eventsFor(storeId,normalDate).length===0){var normalRecord=st.salesCounts&&st.salesCounts[normalDate]&&st.salesCounts[normalDate][state.categoryId];if(normalRecord)normal.push(normalizeRecord(normalRecord));}}return {sales:saleRows,normal:normal};}

    function reloadFromStore(){
      if(preview&&(!preview.canEdit()||categoryDialog?.open||state.dirty))return false;
      ensure(allStores);
      store=allStores.stores[allStores.current];
      if(!store)return false;
      var active=activeCategories();
      if(!active.length&&categories().length){categories()[0].hidden=false;active=activeCategories();}
      if(!selectedCategory()||selectedCategory().hidden)state.categoryId=active[0]&&active[0].id||null;
      readMonth();
      render();
      return true;
    }

    // Read-only snapshot for automatic AI comments; reuse the page's calculations.
    model.connectIndexedDBPreview=function(adapter){
      if(preview)throw new Error('Sales count preview is already active');
      preview=adapter;
    };
    model.getPeriod=function(){return {year:state.year,month:state.month};};
    model.setPeriod=function(year,month,confirmed){
      return setPeriod(year,month,confirmed&&preview&&root.InsightIndexedDBSalesInputPreviewV1?.managesYears());
    };
    model.reloadFromStore=reloadFromStore;
    model.getDraftSignature=function(){return JSON.stringify([state.year,state.month,state.categoryId,state.draft,state.wasteDraft,state.wasteTouched]);};
    model.refreshCommittedStore=function(){
      if(!preview)throw new Error('No committed sales-count session');
      store=allStores.stores[allStores.current];
      readMonth();render();
    };
    model.confirmLeave=confirmLeave;
    model.createReadOnlyDayCard=createReadOnlyDayCard;
    model.createHistoricalWeatherRow=createHistoricalWeatherRow;
    model.createAverageCard=createAverageCard;

    model.hasUnsavedInput=function(){return state.dirty||!!categoryDraftChanged?.();};
    model.getCategoryDialog=function(){return categoryDialog;};
    model.getAnalysisContext=function(){
      var data=analysisData(),records=Object.keys(state.draft).sort().map(function(date){
        var r=state.draft[date],mask=activeTrips(selectedCategory());
        return {date:date,delivery:total(r,'delivery',mask),sales:total(r,'sales',mask)};
      });
      var saleRecords=uniqueSaleRecords(data.sales);
      return copy({
        year:state.year,month:state.month,category:selectedCategory(),dirty:state.dirty,
        activeTrips:activeTrips(selectedCategory()),
        daily:records,delivery:average(Object.values(state.draft),'delivery',activeTrips(selectedCategory())),
        sales:average(Object.values(state.draft),'sales',activeTrips(selectedCategory())),
        weekdays:{delivery:weekdayRecords('delivery'),sales:weekdayRecords('sales')},
        sale:{delivery:average(saleRecords,'delivery',activeTrips(selectedCategory())),sales:average(saleRecords,'sales',activeTrips(selectedCategory()))},
        normal:{delivery:average(data.normal,'delivery',activeTrips(selectedCategory())),sales:average(data.normal,'sales',activeTrips(selectedCategory()))},
        events:data.sales.map(function(row){return {date:row.date,summary:root.InsightEvents.summary(row.event.snapshot)};})
      });
    };

    function comparisonTable(records,title){
      var d=datedAverage(records,'delivery'),s=datedAverage(records,'sales'),
        box=el('section',undefined,'sc-card'),table=el('table'),mask=d.mask;
      box.append(el('h3',title));
      function v(value,index){
        return mask[index]===false?'／':mask[index]===null&&value===null&&records.length?'ー':value===null?'':fmt(value);
      }
      table.innerHTML='<thead><tr><th></th><th>1便</th><th>2便</th><th>3便</th><th>1日</th></tr></thead>'+
        '<tbody><tr><th>平均納品</th><td>'+v(d.trips[0],0)+'</td><td>'+v(d.trips[1],1)+'</td><td>'+v(d.trips[2],2)+'</td><td>'+fmt(d.total)+'</td></tr>'+
        '<tr><th>平均販売</th><td>'+v(s.trips[0],0)+'</td><td>'+v(s.trips[1],1)+'</td><td>'+v(s.trips[2],2)+'</td><td>'+fmt(s.total)+'</td></tr></tbody>';
      box.append(table);return box;
    }
    function appendDayTypeComparisons(comps){
      var groups=dayTypeRecords(store.salesCounts,state.categoryId,monthPrefix(),function(date){
        return root.InsightEvents.list(allStores,allStores.current,date);
      },function(year,month,day){return typeof isHoliday==='function'&&isHoliday(year,month,day);},true);
      [
        {records:groups.weekday,title:'平日平均'},
        {records:groups.sundayHoliday,title:'日曜日・祝日平均'}
      ].forEach(function(group){
        var card=comparisonTable(group.records,group.title);
        card.classList.add('sc-day-type-card');
        card.querySelector('thead th:last-child').textContent='1日合計';
        comps.append(card);
      });
    }
    function renderAnalysis(){var area=doc.getElementById('scAnalysis');if(!area)return;area.replaceChildren();var comps=el('div',undefined,'sc-comparisons');appendDayTypeComparisons(comps);area.append(comps);}
    function disp(t,index){return tripActive(selectedCategory(),index)?dispValue(t.delivery)+' / '+dispValue(t.sales):'対象外';}function dispValue(v){return v===null?'—':String(v);}
    function buildAverageInput(value,label,enabled){
      var i=el('input');
      if(enabled===false){i.type='text';i.value='／';i.readOnly=true;i.tabIndex=-1;i.className='sc-not-applicable';i.setAttribute('aria-readonly','true');i.setAttribute('aria-label',label+' 対象外');return i;}
      if(enabled===null&&value===null){i.type='text';i.value='ー';i.readOnly=true;i.tabIndex=-1;i.className='sc-waste-unverified';i.setAttribute('aria-readonly','true');i.setAttribute('aria-label',label+' 対象便未確認');return i;}
      i.type='number';i.value=value===null?'':fmt(value);i.readOnly=true;i.tabIndex=-1;i.setAttribute('aria-readonly','true');i.setAttribute('aria-label',label);i.classList.toggle('has-val',value!==null);return i;
    }
    function createAverageCard(label,deliveryAverage,salesAverage,tone,category,historyMask){var mask=Array.isArray(historyMask)&&historyMask.length===3?historyMask:activeTrips(category||selectedCategory());deliveryAverage=deliveryAverage||{trips:[null,null,null],total:null};salesAverage=salesAverage||{trips:[null,null,null],total:null};var card=el('section',undefined,'sc-day sc-average-card '+(tone==='sun'?'sun-card':tone==='sat'?'sat-card':'')),title=el('div',undefined,'sc-day-title'),num=el('strong',label,'sc-day-num '+(tone==='sun'?'sun':tone==='sat'?'sat':'')),head=el('div',undefined,'sc-col-head'),delivery=el('div',undefined,'sc-trip sc-delivery-row'),salesRow=el('div',undefined,'sc-trip sc-sales-row'),totals=el('div',undefined,'sc-totals');title.append(num,el('span'));head.innerHTML='<span>1便</span><span>2便</span><span>3便</span>';delivery.append(buildAverageInput(deliveryAverage.trips[0],label+' 1便 平均納品',mask[0]),buildAverageInput(deliveryAverage.trips[1],label+' 2便 平均納品',mask[1]),buildAverageInput(deliveryAverage.trips[2],label+' 3便 平均納品',mask[2]));salesRow.append(buildAverageInput(salesAverage.trips[0],label+' 1便 平均販売',mask[0]),buildAverageInput(salesAverage.trips[1],label+' 2便 平均販売',mask[1]),buildAverageInput(salesAverage.trips[2],label+' 3便 平均販売',mask[2]));totals.innerHTML='<b class="sc-total-delivery">'+fmt(deliveryAverage.total)+'</b><b class="sc-total-sales">'+fmt(salesAverage.total)+'</b>';card.append(title,head,delivery,salesRow,totals);return card;}
    function renderAverages(){
      var a=doc.getElementById('scAverages');a.replaceChildren();
      a.append(el('h3','曜日別平均','sc-average-title'));
      var grid=el('div',undefined,'sc-average-grid'),
        deliveries=weekdayRecords('delivery'),salesValues=weekdayRecords('sales');
      function v(value,index,mask,recordDays){
        return '<b'+(mask[index]===false?' class="sc-not-applicable"':'')+'>'+
          (mask[index]===null&&value===null&&recordDays?'ー':mask[index]===false?'／':value===null?'':fmt(value))+'</b>';
      }
      WEEKDAYS.forEach(function(day,i){
        var card=el('section',undefined,'sc-average-day '+(i===0?'sun-card':i===6?'sat-card':'')),
          title=el('div',day+'曜日','sc-average-day-title '+(i===0?'sun':i===6?'sat':'')),
          head=el('div',undefined,'sc-average-head'),delivery=el('div',undefined,'sc-average-row sc-average-delivery'),
          salesRow=el('div',undefined,'sc-average-row sc-average-sales'),totals=el('div',undefined,'sc-average-totals'),
          d=deliveries[i],s=salesValues[i],mask=d.mask;
        head.innerHTML='<span>1便</span><span>2便</span><span>3便</span>';
        delivery.innerHTML=v(d.trips[0],0,mask,d.recordDays)+v(d.trips[1],1,mask,d.recordDays)+v(d.trips[2],2,mask,d.recordDays);
        salesRow.innerHTML=v(s.trips[0],0,mask,s.recordDays)+v(s.trips[1],1,mask,s.recordDays)+v(s.trips[2],2,mask,s.recordDays);
        totals.innerHTML='<b class="sc-total-delivery">'+fmt(d.total)+'</b><b class="sc-total-sales">'+fmt(s.total)+'</b>';
        card.append(title,head,delivery,salesRow,totals);grid.append(card);
      });
      a.append(grid);
    }
    function render(){var title=doc.getElementById('scPeriod');title.textContent=state.year+'年 '+state.month+'月';var sel=doc.getElementById('scCategory');sel.replaceChildren();activeCategories().forEach(function(c){var o=el('option',c.name);o.value=c.id;sel.append(o);});if(!selectedCategory()||selectedCategory().hidden)state.categoryId=activeCategories()[0]&&activeCategories()[0].id;sel.value=state.categoryId||'';renderCalendar();renderAverages();renderAnalysis();}
    function manageCategories(){var d=el('dialog',undefined,'sc-dialog'),draft=copy(categories());draft.forEach(function(c){c.activeTrips=activeTrips(c);});d.innerHTML='<header><h2>カテゴリー管理</h2><button type="button">閉じる</button></header><div class="sc-category-list"></div><div class="sc-dialog-actions"><button type="button" data-add>＋ カテゴリーを追加</button><button type="button" class="primary" data-save>保存する</button></div>';doc.body.append(d);
      var list=d.querySelector('.sc-category-list'),saveButton=d.querySelector('[data-save]'),feedback=el('span');
      if(preview){
        categoryDialog=d;
        var initial=JSON.stringify(draft);
        categoryDraftChanged=function(){return JSON.stringify(draft)!==initial;};
        feedback.setAttribute('role','status');
        d.querySelector('.sc-dialog-actions').prepend(feedback);
        d.addEventListener('cancel',function(event){if(!preview.canEdit())event.preventDefault();});
      }
      d.querySelector('header button').onclick=function(){if(!preview||preview.canEdit())d.close();};function moveWithinGroup(items,position,delta){var target=items[position+delta];if(!target)return;var currentIndex=items[position].index,targetIndex=target.index,x=draft[currentIndex];draft[currentIndex]=draft[targetIndex];draft[targetIndex]=x;draw();}function drawGroup(hidden){var items=draft.map(function(c,index){return {category:c,index:index};}).filter(function(item){return item.category.hidden===hidden;}),group=el('section',undefined,'sc-category-group '+(hidden?'is-hidden':'is-visible')),heading=el('h3',(hidden?'非表示':'表示中')+'（'+items.length+'件）');group.append(heading);items.forEach(function(item,position){var c=item.category,row=el('div',undefined,'sc-category-row '+(hidden?'is-hidden':'is-visible')),input=el('input');input.value=c.name;input.setAttribute('aria-label','カテゴリー名');input.oninput=function(){c.name=input.value.trim();};var trips=el('div',undefined,'sc-category-trips');trips.append(el('span','対象便','sc-category-trips-label'));[0,1,2].forEach(function(trip){var label=el('label'),check=el('input');check.type='checkbox';check.checked=c.activeTrips[trip]!==false;check.setAttribute('aria-label',c.name+' '+(trip+1)+'便を対象にする');check.onchange=function(){c.activeTrips[trip]=check.checked;};label.append(check,el('span',(trip+1)+'便'));trips.append(label);});var stateText=el('span',(hidden?'○ ':'● ')+(hidden?'非表示':'表示中'),'sc-category-state '+(hidden?'is-hidden':'is-visible'));var toggle=el('button',hidden?'再表示する':'非表示にする','sc-category-toggle');toggle.type='button';toggle.onclick=function(){c.hidden=!c.hidden;draw();};var up=el('button','↑','sc-category-move'),down=el('button','↓','sc-category-move');up.type=down.type='button';up.setAttribute('aria-label',c.name+'を上へ移動');down.setAttribute('aria-label',c.name+'を下へ移動');up.disabled=position===0;down.disabled=position===items.length-1;up.onclick=function(){moveWithinGroup(items,position,-1);};down.onclick=function(){moveWithinGroup(items,position,1);};row.append(input,trips,stateText,toggle,up,down);group.append(row);});list.append(group);}function draw(){list.replaceChildren();drawGroup(false);drawGroup(true);}d.querySelector('[data-add]').onclick=function(){draft.push({id:'cat_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7),name:'新しいカテゴリー',hidden:false,aliases:[],activeTrips:[true,true,true]});draw();};saveButton.onclick=function(){
        if(preview&&!preview.canEdit())return;
        return observeForecastOperation('sales_category_save',function(markOutcome){
          var updated,nextCategoryId;
          var previousCategoryId=state.categoryId,wasDirty=state.dirty;
          var storeId=allStores.current,year=state.year,prefix=monthPrefix();
          var captured=JSON.stringify(draft),countDraft=draftFingerprint();
          try{
            updated=copy(draft);
            if(!updated.some(function(c){return !c.hidden;}))throw new Error('表示するカテゴリーを1件以上残してください');
            var names=new Set(),labels=new Set();
            updated.forEach(function(c){
              if(!c.name)throw new Error('カテゴリー名を入力してください');
              if(!Array.isArray(c.activeTrips)||!c.activeTrips.some(Boolean))
                throw new Error(c.name+'は対象便を1つ以上選択してください');
              if(names.has(c.name))throw new Error('同じカテゴリー名は使用できません');
              names.add(c.name);
              var old=categories().find(function(x){return x.id===c.id;});
              if(old&&old.name!==c.name)c.aliases=Array.from(new Set(
                (c.aliases||[]).filter(function(name){return name!==c.name;}).concat([old.name])));
            });
            updated.forEach(function(c){
              [c.name].concat(c.aliases||[]).forEach(function(name){
                if(labels.has(name))throw new Error('現在名または過去名と重複するカテゴリー名は使用できません');
                labels.add(name);
              });
            });
            var next=copy(allStores);
            ensure(next);
            next.salesCountManagement.categories=updated;
            validate(next);
            var selected=updated.find(function(c){return c.id===previousCategoryId&&!c.hidden;});
            nextCategoryId=(selected||updated.find(function(c){return !c.hidden;})).id;
            if(wasDirty&&nextCategoryId!==previousCategoryId&&
               !confirm('販売数入力に未保存の変更があります。\n保存せずにカテゴリーを切り替えますか？')){
              if(preview)markOutcome('cancelled_before_mutation');
              return;
            }
            if(!preview){
              persistTransaction(next);
              finish();
              return;
            }
          }catch(e){
            markOutcome(preview?'cancelled_before_mutation':'failed');
            if(preview)feedback.textContent=e.message;else alert(e.message);
            return;
          }
          function finish(){
            state.categoryId=nextCategoryId;
            if(nextCategoryId!==previousCategoryId)readMonth();
            render();
            if(nextCategoryId===previousCategoryId)setDirty(wasDirty);
            d.close();
            showToast('✓ カテゴリーを保存しました','#15803d','#f0fdf4');
            markOutcome('completed');
          }
          var commit=preview.prepareSave({
            storeId:storeId,year:year,
            unchanged:function(){
              return d.open&&monthPrefix()===prefix&&state.categoryId===previousCategoryId&&state.dirty===wasDirty&&
                JSON.stringify(draft)===captured&&draftFingerprint()===countDraft;
            },
            apply:function(candidate){candidate.salesCountManagement.categories=updated;validate(candidate);}
          });
          if(!commit){markOutcome('cancelled_before_mutation');return;}
          saveButton.disabled=true;
          d.inert=true;
          feedback.textContent='保存を確認しています。';
          return commit().then(function(saved){
            if(saved)finish();
            else{
              feedback.textContent='保存結果を確認できないため、追加の保存を停止しました。';
              markOutcome('unknown');
            }
          }).finally(function(){d.inert=false;saveButton.disabled=!preview.canEdit();});
        },!!preview);
      };
      d.addEventListener('close',function(){
        if(categoryDialog===d){categoryDialog=null;categoryDraftChanged=null;}
        d.remove();
      });
      draw();
      d.showModal();
    }
    // iPad home-screen PWAs can retain a stale touch viewport when a numeric keyboard closes.
    // Let the viewport settle before opening category management after a sales-count edit.
    var lastCountInputBlurAt=0,categoryDialogOpening=false;
    function blurSalesCountInput(){
      var active=doc.activeElement;
      if(active&&active.matches&&active.matches('#pageSalesCount .sc-calendar .sc-trip input[inputmode="numeric"]:not([readonly])'))active.blur();
    }
    function waitForCategoryViewport(callback){
      var start=Date.now(),lastChange=start,previous=null;
      function sample(){
        var view=root.visualViewport;
        return view?[view.width,view.height,view.offsetLeft,view.offsetTop,root.innerHeight]:
          [root.innerWidth,root.innerHeight,0,0,root.innerHeight];
      }
      function poll(){
        var now=Date.now(),values=sample();
        if(previous&&values.some(function(v,i){return Math.abs(v-previous[i])>0.5;}))lastChange=now;
        previous=values;
        // Wait beyond the usual keyboard closing animation, with a bounded fallback.
        if((now-start>=400&&now-lastChange>=150)||now-start>=1200){
          root.requestAnimationFrame(function(){root.requestAnimationFrame(callback);});
        }else root.setTimeout(poll,40);
      }
      poll();
    }
    function openCategoryManager(){
      if(categoryDialogOpening||categoryDialog?.open||(preview&&!preview.canEdit()))return;
      blurSalesCountInput();
      if(Date.now()-lastCountInputBlurAt>2000){manageCategories();return;}
      categoryDialogOpening=true;
      waitForCategoryViewport(function(){
        categoryDialogOpening=false;
        var page=doc.getElementById('pageSalesCount');
        if(page&&page.classList.contains('show')&&!doc.querySelector('dialog.sc-dialog[open]'))manageCategories();
      });
    }
    // Print PDF owns the physical page geometry; the native HTML print path
    // remains available and independent of the selected PDF format.
    var cardPdfFormats=[
      ['a4-p','A4 縦',210,297,5,5,12],['a4-l','A4 横',297,210,7,4,11],
      ['jis-p','B5（JIS）縦',182,257,5,5,10],['jis-l','B5（JIS）横',257,182,7,4,10],
      ['iso-p','B5（ISO）縦',176,250,5,5,10],['iso-l','B5（ISO）横',250,176,7,4,10]
    ];
    function cardPdfModel(sheet,columns){
      function value(node,selector){return node.querySelector(selector)?.textContent.trim()||'';}
      var rows=[];
      sheet.querySelectorAll(':scope > .sc-print-category').forEach(function(section){
        var title=value(section,'h2'),cards=Array.from(section.querySelectorAll('.sc-day'),function(node){
          var weather=node.querySelector('.sc-history-weather'),weatherLabel=weather?.getAttribute('aria-label')||'';
          var svg=weather?.querySelector('.iwx-weather-svg');
          var icon=svg?Array.from(svg.children,function(shape){
            if(shape.localName==='path')return {path:shape.getAttribute('d')};
            if(shape.localName==='circle')return {x:Number(shape.getAttribute('cx')),y:Number(shape.getAttribute('cy')),r:Number(shape.getAttribute('r'))};
            return null;
          }).filter(Boolean):[];
          return {
            date:value(node,'.sc-day-num'),weatherName:weatherLabel.replace(/^天気\s*/,'').split('、')[0],
            high:value(node,'.sc-history-high'),low:value(node,'.sc-history-low'),icon:icon,
            color:node.classList.contains('sun-card')?'#b91c1c':node.classList.contains('sat-card')?'#1d4ed8':'#183753',
            trips:Array.from(node.querySelectorAll('.sc-trip'),function(line){
              return Array.from(line.querySelectorAll('.sc-print-value'),function(field){return field.textContent.trim();});
            }),
            totals:Array.from(node.querySelectorAll('.sc-print-total-value'),function(field){return field.textContent.trim()||'—';})
          };
        });
        for(var i=0;i<cards.length;i+=columns)rows.push({title:title,cards:cards.slice(i,i+columns)});
      });
      return {store:value(sheet,'.sc-print-store'),period:value(sheet,'.sc-print-period'),rows:rows};
    }
    function drawCardPdfPage(ctx,model,rows,format){
      var width=format[2],height=format[3],columns=format[4],rowCount=format[5],margin=format[6];
      var inner=width-margin*2,head=9,sideGap=1.5,verticalGap=2.1,titleHeight=4.1;
      var cardW=(inner-(columns-1)*sideGap)/columns;
      var pitch=(height-2*margin-head+verticalGap)/rowCount;
      var cardH=pitch-titleHeight-verticalGap;
      function label(value,x,y,max,size,color,weight,align){
        ctx.font=(weight||500)+' '+size+'px -apple-system, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
        ctx.textAlign=align||'left';
        ctx.textBaseline='middle';
        ctx.fillStyle=color||'#1a2c41';
        ctx.fillText(value,x,y,max);
      }
      function fill(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
      function line(x1,y1,x2,y2,color,weight){
        ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.beginPath();
        ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      }
      function card(c,x,y){
        var p=1.2,l=x+p,r=x+cardW-p,inside=r-l;
        ctx.strokeStyle='#aebdca';ctx.lineWidth=.23;
        if(typeof ctx.roundRect==='function'){
          ctx.beginPath();ctx.roundRect(x+.12,y+.12,cardW-.24,cardH-.24,1.15);ctx.stroke();
        }else ctx.strokeRect(x+.12,y+.12,cardW-.24,cardH-.24);
        var dateHeight=4.5,colHeight=3.5,totalHeight=7.5,captionHeight=3.35;
        var valueTop=y+p+dateHeight+colHeight;
        var tripHeight=(cardH-2*p-dateHeight-colHeight-totalHeight)/3;
        var labelW=5.0, colW=(inside-labelW)/3;
        var dateW=inside*.43;
        label(c.date,l,y+p+2.25,dateW,2.55,c.color,700);
        var temperature=c.high&&c.low?c.high+'/'+c.low:c.high||c.low, weatherW=inside-dateW-.7;
        if(c.icon.length&&typeof root.Path2D==='function'){
          var size=2.8,top=y+p+.85;
          label(temperature,r,y+p+2.25,weatherW-size-.45,2.25,'#526579',500,'right');
          var tw=Math.min(weatherW-size-.45,ctx.measureText(temperature).width);
          ctx.save();ctx.translate(r-tw-size-.45,top);ctx.scale(size/40,size/40);
          ctx.strokeStyle='#526579';ctx.lineWidth=2.25;ctx.lineCap='round';ctx.lineJoin='round';
          c.icon.forEach(function(shape){
            if(shape.path)ctx.stroke(new root.Path2D(shape.path));
            else{ctx.beginPath();ctx.arc(shape.x,shape.y,shape.r,0,Math.PI*2);ctx.stroke();}
          });
          ctx.restore();
        }else{
          var weather=[c.weatherName,temperature].filter(Boolean).join(' ');
          if(weather)label(weather,r,y+p+2.25,weatherW,2.25,'#526579',500,'right');
        }
        for(var j=0;j<3;j++)label((j+1)+'便',l+labelW+colW*(j+.5),valueTop-colHeight/2,colW-.3,2.25,'#4b6176',650,'center');
        line(l,valueTop,r,valueTop,'#dce3e9',.19);
        ['納品','販売','廃棄'].forEach(function(name,k){
          var yy=valueTop+k*tripHeight;
          if(k===1)fill(l,yy,inside,tripHeight,'#ededed');
          label(name,l+labelW/2,yy+tripHeight/2,labelW-.5,2.25,'#23374c',650,'center');
          for(var j=0;j<3;j++)label(c.trips[k]?.[j]||'—',l+labelW+colW*(j+.5),yy+tripHeight/2,colW-.5,2.7,k===1?'#133c63':'#23374c',k===1?750:550,'center');
        });
        var totalTop=y+cardH-p-totalHeight;
        line(l,totalTop,r,totalTop,'#c6d2dd',.23);
        ['納品計','販売計','廃棄計'].forEach(function(name,j){
          var left=l+labelW+colW*j;
          if(j===1)fill(left,totalTop+.3,colW,totalHeight-.3,'#ededed');
          label(name,left+colW/2,totalTop+2.15,colW-.35,2.12,'#254d72',650,'center');
          label(c.totals[j]||'—',left+colW/2,totalTop+captionHeight+(totalHeight-captionHeight)/2,colW-.45,2.75,'#23374c',750,'center');
        });
      }
      fill(0,0,width,height,'#fff');
      label(model.store,margin,margin+2.35,inner*.50,2.8,'#111',750);
      label(model.period,width-margin,margin+2.35,inner*.48,2.5,'#111',550,'right');
      rows.forEach(function(row,index){
        var y=margin+head+index*pitch;
        line(margin+.35,y+.1,margin+.35,y+3.0,'#527493',.65);
        label(row.title,margin+2,y+1.6,inner-2,2.95,'#183753',750);
        row.cards.forEach(function(c,j){card(c,margin+j*(cardW+sideGap),y+titleHeight);});
      });
    }
    async function buildCardPdf(model,format,current){
      var stream=[],length=0,offsets=[0],encoder=new TextEncoder();
      function append(bytes){stream.push(bytes);length+=bytes.length;}
      function ascii(str){append(encoder.encode(str));}
      function obj(id,value){offsets[id]=length;ascii(id+' 0 obj\n'+value+'\nendobj\n');}
      var count=Math.ceil(model.rows.length/format[5]),kids=[];
      if(!count)throw new Error('No printable cards');
      var w=(format[2]*72/25.4).toFixed(3),h=(format[3]*72/25.4).toFixed(3);
      var canvas=doc.createElement('canvas'),dpi=200;
      canvas.width=Math.round(format[2]*dpi/25.4);canvas.height=Math.round(format[3]*dpi/25.4);
      var ctx=canvas.getContext('2d',{alpha:false});
      if(!ctx)throw new Error('PDF canvas unavailable');
      ctx.scale(canvas.width/format[2],canvas.height/format[3]);
      ascii('%PDF-1.4\n');
      obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
      for(var i=0;i<count;i++)kids.push((3+i*3)+' 0 R');
      obj(2,'<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+count+' >>');
      try{
        for(var pageNo=0;pageNo<count;pageNo++){
          if(!current())return null;
          drawCardPdfPage(ctx,model,model.rows.slice(pageNo*format[5],(pageNo+1)*format[5]),format);
          var jpegBlob=await new Promise(function(resolve,reject){
            canvas.toBlob(function(blob){if(blob&&blob.type==='image/jpeg')resolve(blob);else reject(new Error('PDF image unavailable'));},'image/jpeg',.95);
          });
          if(!current())return null;
          var jpeg=new Uint8Array(await jpegBlob.arrayBuffer());
          var id=3+pageNo*3;
          obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
          offsets[id+1]=length;
          ascii((id+1)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+canvas.width+' /Height '+canvas.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n');
          append(jpeg);ascii('\nendstream\nendobj\n');
          var body='q\n'+w+' 0 0 '+h+' 0 0 cm\n/Im0 Do\nQ\n';
          obj(id+2,'<< /Length '+body.length+' >>\nstream\n'+body+'endstream');
        }
      }finally{
        canvas.width=1;canvas.height=1;
      }
      var xref=length;
      ascii('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
      for(var number=1;number<offsets.length;number++)ascii(String(offsets[number]).padStart(10,'0')+' 00000 n \n');
      ascii('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
      return new Blob(stream,{type:'application/pdf'});
    }

    function connectCardPrinting(page){
      var printerIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M6 14h12v7H6zM6 12h.01"/></svg>';
      var launch=el('button',undefined,'sc-print-launch');
      launch.type='button';
      launch.setAttribute('aria-label','カードを印刷');
      launch.title='カードを印刷';
      launch.innerHTML=printerIcon;
      page.querySelector('.sc-toolbar').append(launch);
      var manage=page.querySelector('#scManage');
      if(manage&&typeof root.ResizeObserver==='function'){
        var syncLaunchSize=function(){
          var size=manage.getBoundingClientRect().height;
          if(size>0)launch.style.setProperty('--sc-print-launch-size',size+'px');
        };
        syncLaunchSize();
        new root.ResizeObserver(syncLaunchSize).observe(manage);
      }

      var dialog=el('dialog',undefined,'sc-print-dialog');
      var heading=el('h2','納品・販売・廃棄カード');
      heading.id='scPrintHeading';
      dialog.setAttribute('aria-labelledby',heading.id);
      var form=el('form'),controls=el('fieldset',undefined,'sc-print-controls');
      var fields=el('div',undefined,'sc-print-fields');
      var start=el('input'),end=el('input');
      start.type=end.type='date';
      start.required=end.required=true;
      function field(label,control){
        var wrapper=el('label',label);
        wrapper.append(control);
        fields.append(wrapper);
      }
      field('開始日',start);
      field('終了日',end);
      var categoryGroup=el('fieldset',undefined,'sc-print-categories');
      var categoryTools=el('div',undefined,'sc-print-category-tools');
      var selectAll=el('button','全選択'),selectNone=el('button','全解除'),selectedCount=el('span');
      selectAll.type=selectNone.type='button';
      selectedCount.setAttribute('aria-live','polite');
      categoryTools.append(selectAll,selectNone);
      var categoryLegend=el('legend','カテゴリー');
      categoryLegend.append(selectedCount);
      var categoryOptions=el('div',undefined,'sc-print-category-options');
      categoryGroup.append(categoryLegend,categoryTools,categoryOptions);
      controls.append(fields,categoryGroup);
      var header=el('header',undefined,'sc-print-header');
      var actions=el('div',undefined,'sc-print-actions');
      var print=el('button',undefined,'sc-print-submit'),close=el('button','×','sc-print-close');
      print.innerHTML=printerIcon+'<span>印刷</span>';
      close.setAttribute('aria-label','閉じる');
      close.title='閉じる';
      print.type=close.type='button';
      print.disabled=true;
      actions.append(print,close);
      header.append(heading,actions);
      var status=el('p',undefined,'sc-print-status');
      status.setAttribute('role','status');
      var previewArea=el('div',undefined,'sc-print-preview');
      var pdfRow=el('div',undefined,'sc-print-pdf-row'),pdfLabel=el('label','PDFの用紙');
      var pdfFormat=el('select'),pdfPrepare=el('button','PDFを作成'),pdfOpen=el('a','PDFを開く');
      var pdfStatus=el('span');
      pdfStatus.setAttribute('role','status');
      pdfPrepare.type='button';
      pdfPrepare.disabled=true;
      pdfOpen.target='_blank';pdfOpen.rel='noopener noreferrer';pdfOpen.hidden=true;
      cardPdfFormats.forEach(function(format){
        var option=el('option',format[1]);option.value=format[0];pdfFormat.append(option);
      });
      pdfLabel.append(pdfFormat);
      pdfRow.append(pdfLabel,pdfPrepare,pdfOpen,pdfStatus);
      form.append(controls,pdfRow);
      form.onsubmit=function(event){event.preventDefault();};
      dialog.append(header,form,status,previewArea);

      var storeId,previewRevision=0,previewTimer=null,readyRevision=-1;
      var metrics=['納品','販売','廃棄'];
      var pdfRevision=0,pdfUrl=null;
      function invalidatePdf(){
        pdfRevision++;
        if(pdfUrl){
          var oldUrl=pdfUrl;
          root.setTimeout(function(){root.URL.revokeObjectURL(oldUrl);},60000);
          pdfUrl=null;
        }
        pdfOpen.hidden=true;pdfOpen.removeAttribute('href');
        pdfStatus.textContent='';
      }
      pdfFormat.onchange=function(){
        invalidatePdf();
        pdfPrepare.disabled=readyRevision!==previewRevision;
      };
      pdfPrepare.onclick=async function(){
        if(!dialog.open||readyRevision!==previewRevision||storeId!==allStores.current||pdfPrepare.disabled)return;
        var sheet=previewArea.firstElementChild,format=cardPdfFormats.find(function(v){return v[0]===pdfFormat.value;});
        if(!sheet||!format)return;
        invalidatePdf();
        var revision=pdfRevision;
        var current=function(){return dialog.open&&revision===pdfRevision&&
          readyRevision===previewRevision&&storeId===allStores.current;};
        pdfPrepare.disabled=true;
        pdfStatus.textContent='PDFを作成しています…';
        try{
          var model=cardPdfModel(sheet,format[4]);
          var blob=await buildCardPdf(model,format,current);
          if(!blob||!current())return;
          pdfUrl=root.URL.createObjectURL(blob);
          pdfOpen.href=pdfUrl;pdfOpen.hidden=false;
          pdfStatus.textContent=Math.ceil(model.rows.length/format[5])+'ページ';
        }catch(_){
          if(current())pdfStatus.textContent='PDFを作成できません。期間を短くしてお試しください。';
        }finally{
          if(current())pdfPrepare.disabled=false;
        }
      };
      function clearPreview(){
        // The native print UI can render the same document again after
        // afterprint (for example when the user switches orientation).
        // Keep this copy until the app's own print preview is invalidated.
        clearPrintSheet();
        previewRevision++;
        readyRevision=-1;
        if(previewTimer!==null)root.clearTimeout(previewTimer);
        previewTimer=null;
        previewArea.replaceChildren();
        status.textContent='';
        print.disabled=true;
        invalidatePdf();
        pdfPrepare.disabled=true;
      }
      function selectedCategories(){
        return new Set(Array.from(categoryOptions.querySelectorAll('input:checked'),function(input){return input.value;}));
      }
      function updateSelection(){
        var count=selectedCategories().size;
        var text=count+'件選択';
        if(selectedCount.textContent!==text)selectedCount.textContent=text;
        selectAll.disabled=count===categoryOptions.childElementCount;
        selectNone.disabled=count===0;
      }
      function setAllCategories(checked){
        categoryOptions.querySelectorAll('input').forEach(function(input){input.checked=checked;});
        updateSelection();
        queuePreview();
      }
      selectAll.onclick=function(){setAllCategories(true);};
      selectNone.onclick=function(){setAllCategories(false);};
      launch.onclick=function(){
        if(dialog.open||(preview&&!preview.canEdit()))return;
        storeId=allStores.current;
        start.value=monthPrefix()+'-01';
        end.value=monthPrefix()+'-'+pad(daysInMonth());
        categoryOptions.replaceChildren(...categories().map(function(item){
          var label=el('label'),input=el('input');
          input.type='checkbox';
          input.value=item.id;
          input.checked=item.id===state.categoryId;
          label.append(input,el('span',item.name,'sc-print-chip-name'));
          return label;
        }));
        updateSelection();
        page.append(dialog);
        dialog.showModal();
        queuePreview();
      };
      function closeDialog(){
        dialog.close();
        dialog.remove();
        clearPreview();
      }
      close.onclick=closeDialog;
      dialog.addEventListener('cancel',function(event){
        event.preventDefault();
        closeDialog();
      });
      function appendRows(section,firstRowGroup,cards,columns){
        var row;
        cards.forEach(function(card,index){
          if(index%columns===0){
            row=el('div',undefined,'sc-print-row');
            (index===0?firstRowGroup:section).append(row);
          }
          row.append(card);
        });
      }
      function onPrintControl(){
        updateSelection();
        queuePreview();
      }
      controls.addEventListener('input',onPrintControl);
      controls.addEventListener('change',onPrintControl);

      function printableCard(snapshot,item,date,counts,waste,monthCache){
        var decision=root.InsightTripHistoryResolver.resolveDate(snapshot,storeId,item.id,date,{monthCache:monthCache});
        var card=createReadOnlyDayCard(date,counts,item,waste,decision.mask,{snapshot:snapshot,storeId:storeId,forPrint:true});
        var day=card.querySelector('.sc-day-num');
        day.textContent=date.slice(0,4)+'/'+day.textContent;
        card.querySelectorAll('.sc-trip').forEach(function(row,index){
          row.prepend(el('span',metrics[index],'sc-print-label'));
          row.querySelectorAll('input').forEach(function(input){
            var value=el('span',input.value||'—','sc-print-value '+input.className);
            value.setAttribute('aria-label',input.getAttribute('aria-label'));
            input.replaceWith(value);
          });
        });
        card.querySelectorAll('.sc-totals b').forEach(function(total,index){
          total.prepend(el('span',metrics[index]+'計','sc-print-total-caption'));
        });
        return card;
      }

      var emptyMessage='選択した期間に保存済みのカードはありません。';
      function queuePreview(){
        clearPreview();
        if(!dialog.open)return;
        if(storeId!==allStores.current){
          status.textContent='店舗が変わりました。印刷画面を開き直してください。';
          return;
        }
        var selected=selectedCategories(),from=start.value,to=end.value;
        if(!selected.size){
          status.textContent='カテゴリーを選択してください。';
          return;
        }
        if(!validDateKey(from)||!validDateKey(to)||from>to){
          status.textContent='期間を確認してください。';
          return;
        }
        var revision=previewRevision,requestedStore=storeId;
        status.textContent='プレビューを準備しています…';
        previewTimer=root.setTimeout(function(){
          previewTimer=null;
          void renderPreview(requestedStore,revision,selected,from,to);
        },140);
      }
      doc.getElementById('storeSel')?.addEventListener('change',function(){if(dialog.open)queuePreview();});
      async function renderPreview(requestedStore,revision,selected,from,to){
        var current=function(){return dialog.open&&revision===previewRevision&&
          requestedStore===storeId&&requestedStore===allStores.current;};
        if(!current())return;
        try{
          var adopted=root.InsightIndexedDBCandidateV1?.isAdopted();
          if(!adopted&&root.localStorage.getItem(SK)===null){
            status.textContent=emptyMessage;
            return;
          }
          var snapshot=adopted
            ?(await root.InsightIndexedDBSalesInputPreviewV1.readCommittedView()).snapshot
            :root.InsightStorage.readSnapshot();
          if(!current())return;
          if(snapshot?.current!==requestedStore)throw new Error('Print store has changed');
          ensure(snapshot);
          var source=snapshot.stores[requestedStore];
          if(!source)throw new Error('Print store is unavailable');
          var counts=source.salesCounts,wastes=source.wasteCounts||{};
          var dates=Array.from(new Set([...Object.keys(counts),...Object.keys(wastes)])).sort().filter(function(date){
            return date>=from&&date<=to&&validDateKey(date);
          });
          var sheet=el('div',undefined,'sc-print-sheet');
          var monthCache=new Map();
          snapshot.salesCountManagement.categories.forEach(function(item){
            if(!selected.has(item.id))return;
            var recordedDates=dates.filter(function(date){return counts[date]?.[item.id]||wastes[date]?.[item.id];});
            if(!recordedDates.length)return;
            var section=el('section',undefined,'sc-print-category');
            var firstRowGroup=el('div',undefined,'sc-print-start');
            firstRowGroup.append(el('h2',item.name));
            section.append(firstRowGroup);
            var cards=recordedDates.map(function(date){
              return printableCard(snapshot,item,date,counts[date]?.[item.id],wastes[date]?.[item.id],monthCache);
            });
            appendRows(section,firstRowGroup,cards,5);
            sheet.append(section);
          });
          if(!sheet.childElementCount){
            status.textContent=emptyMessage;
            return;
          }
          if(!current())return;
          status.textContent=sheet.childElementCount<selected.size?'保存済みのカードのみ表示':'';
          var printHeader=el('header',undefined,'sc-print-document-header');
          printHeader.append(el('strong',source.name,'sc-print-store'),
            el('span',from.replace(/-/g,'/')+' ～ '+to.replace(/-/g,'/'),'sc-print-period'));
          sheet.prepend(printHeader);
          alignPrintCards(sheet,from.slice(0,4)===to.slice(0,4));
          previewArea.append(sheet);
          readyRevision=revision;
          print.disabled=false;
          pdfPrepare.disabled=false;
        }catch(_){
          if(current())status.textContent='保存済みデータを読み込めませんでした。';
        }
      }

      function alignPrintCards(sheet,singleYear){
        sheet.classList.add('sc-print-aligned');
        if(!singleYear)sheet.classList.add('sc-print-cross-year');
        sheet.querySelectorAll('.sc-day').forEach(function(card){
          var title=card.querySelector('.sc-day-title'),weather=card.querySelector('.sc-history-weather');
          var line=el('div',undefined,'sc-print-date-weather');
          if(singleYear){
            var date=title.querySelector('.sc-day-num');
            date.textContent=date.textContent.replace(/^\d{4}\//,'').replace('（',' (').replace('）',')');
          }
          card.prepend(line);
          line.append(title,weather);
          card.querySelectorAll('.sc-totals b').forEach(function(total){
            var caption=total.querySelector('.sc-print-total-caption');
            var value=el('span',undefined,'sc-print-total-value');
            while(caption.nextSibling)value.append(caption.nextSibling);
            value.classList.toggle('sc-print-total-long',value.textContent.trim().length>4);
            total.append(value);
          });
        });
      }

      function paginatePrintSheet(sheet,landscape,a4Landscape,a4Portrait){
        if(a4Portrait)sheet.classList.add('sc-print-a4-portrait');
        if(landscape){
          sheet.classList.add('sc-print-landscape');
          if(a4Landscape)sheet.classList.add('sc-print-landscape-a4');
          sheet.querySelectorAll(':scope > .sc-print-category').forEach(function(section){
            var cards=Array.from(section.querySelectorAll('.sc-day'));
            var firstRowGroup=section.firstElementChild;
            section.querySelectorAll('.sc-print-row').forEach(function(row){row.remove();});
            appendRows(section,firstRowGroup,cards,7);
          });
        }
        var header=sheet.querySelector(':scope > .sc-print-document-header');
        var categories=Array.from(sheet.querySelectorAll(':scope > .sc-print-category'));
        if(!header||!categories.length)return false;
        var measure=el('div',undefined,sheet.className+' sc-print-measure');
        var pages=doc.createDocumentFragment(),page,section,pageRows;
        var maxRows=landscape?4:5;
        // Measure A4 independently so B5 cannot force an early break on A4.
        // With 17mm margins A4 has 263×176mm; JIS B5 has 223×148mm.
        // Keep a width/height reserve on B5 for print-driver and font differences.
        // Measure the tall portrait variant at its narrowest supported width
        // and reserve space below the last card in its shortest print area.
        var limit=(landscape?(a4Landscape?173:145):a4Portrait?234:217)*96/25.4;
        measure.setAttribute('aria-hidden','true');
        measure.inert=true;
        doc.body.append(measure);
        function finishPage(){
          if(landscape&&!a4Landscape){
            // Store the unscaled height of this already validated B5 page.
            // Print CSS can then fit it to the actual height after dialog/driver margins.
            var scale=page.classList.contains('sc-print-fit-90')?.90:
              page.classList.contains('sc-print-fit-95')?.95:1;
            var naturalHeight=Math.ceil(page.getBoundingClientRect().height/scale);
            page.style.setProperty('--sc-b5-natural-height',(naturalHeight+8)+'px');
          }
          // Check the expanded portrait layout at A4 width without changing the
          // compact B5 measurements that determine which rows go on each page.
          if(!landscape&&!a4Portrait&&pageRows===maxRows){
            measure.classList.add('sc-print-measure-a4');
            page.classList.add('sc-print-a4-roomy');
            if(page.getBoundingClientRect().height>262*96/25.4)page.classList.remove('sc-print-a4-roomy');
            measure.classList.remove('sc-print-measure-a4');
          }
          pages.append(page);
        }
        function beginPage(){
          if(page)finishPage();
          page=el('div',undefined,'sc-print-page');
          page.append(header.cloneNode(true));
          measure.append(page);
          section=null;
          pageRows=0;
        }
        function pageFits(){
          var fit95='sc-print-fit-95',fit90='sc-print-fit-90';
          if(page.getBoundingClientRect().height<=limit)return true;
          if(!landscape)return false;
          // Fit across the whole page, not card by card. Leave normal-size
          // pages unchanged and never clip a row to meet the capacity.
          page.classList.remove(fit95,fit90);
          page.classList.add(fit95);
          if(page.getBoundingClientRect().height<=limit)return true;
          page.classList.replace(fit95,fit90);
          if(page.getBoundingClientRect().height<=limit)return true;
          page.classList.remove(fit90);
          return false;
        }
        function appendRow(group,category){
          if(!section){
            section=category.cloneNode(false);
            page.append(section);
          }
          section.append(group);
        }
        try{
          beginPage();
          for(var category of categories){
            section=null;
            for(var group of Array.from(category.children)){
              if(pageRows===maxRows)beginPage();
              appendRow(group,category);
              if(a4Portrait&&pageRows===maxRows-1)page.classList.add('sc-print-five-rows');
              if(!pageFits()){
                page.classList.remove('sc-print-five-rows');
                group.remove();
                if(!section.firstElementChild)section.remove();
                if(!pageRows||!pageFits())return false;
                beginPage();
                appendRow(group,category);
                if(!pageFits())return false;
              }
              pageRows++;
            }
          }
          if(!pageRows)return false;
          finishPage();
          sheet.replaceChildren(pages);
          return true;
        }finally{
          measure.remove();
        }
      }

      function clearPrintSheet(){
        doc.getElementById('scPrintSheet')?.remove();
        doc.body.classList.remove('sc-printing-cards');
      }
      print.onclick=function(){
        if(!dialog.open||print.disabled||readyRevision!==previewRevision)return;
        if(storeId!==allStores.current){queuePreview();return;}
        var previewSheet=previewArea.firstElementChild;
        if(!previewSheet)return;
        clearPrintSheet();
        try{
          var sheet=el('div');
          var portrait=previewSheet.cloneNode(true),a4Portrait=previewSheet.cloneNode(true);
          var b5Landscape=previewSheet.cloneNode(true),a4Landscape=previewSheet.cloneNode(true);
          if(!paginatePrintSheet(portrait,false)||
             !paginatePrintSheet(b5Landscape,true,false)||!paginatePrintSheet(a4Landscape,true,true)){
            status.textContent='1ページにカードを収められません。期間やカテゴリーを確認してください。';
            return;
          }
          sheet.id='scPrintSheet';
          sheet.append(portrait,b5Landscape,a4Landscape);
          if(paginatePrintSheet(a4Portrait,false,false,true))sheet.append(a4Portrait);
          doc.body.append(sheet);
          doc.body.classList.add('sc-printing-cards');
          root.print();
        }catch(_){
          clearPrintSheet();
          status.textContent='印刷画面を開けませんでした。';
        }
      };
    }
    function buildPage(){var nav4=doc.getElementById('nav4'),nav=el('button',undefined,'nav-btn');nav.id='navSalesCount';nav.type='button';nav.innerHTML='<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 4h18v16H3z"/><path d="M3 9h18M8 4v16M13 4v16M18 4v16"/></svg>販売数入力';nav.onclick=function(){root.gotoNav('salesCounts');};nav4.insertAdjacentElement('afterend',nav);var page=el('div',undefined,'page sc-page');page.id='pageSalesCount';page.innerHTML='<div class="page-header"><div class="page-title">販売数入力</div><div class="header-right"><span id="scDirty" class="sc-status saved">保存済み</span><button id="scSave" class="save-btn" disabled>保存する</button></div></div><div class="sc-toolbar"><button id="scPrev" type="button">‹ 前月</button><strong id="scPeriod"></strong><button id="scNext" type="button">翌月 ›</button><label>カテゴリー <select id="scCategory"></select></label><button id="scManage" type="button">カテゴリー管理</button></div><div class="sc-legend" aria-label="色分けの案内"><span><i class="sc-legend-delivery"></i>納品＝緑</span><span><i class="sc-legend-sales"></i>販売＝オレンジ</span><span><i class="sc-legend-waste"></i>廃棄＝赤</span><span>※一部未入力</span></div><div id="scCalendar" class="sc-calendar"></div><div id="scAverages" class="sc-averages"></div><div id="scAnalysis"></div>';doc.getElementById('main').append(page);doc.getElementById('scSave').onclick=save;doc.getElementById('scPrev').onclick=function(){changePeriod(-1);};doc.getElementById('scNext').onclick=function(){changePeriod(1);};doc.getElementById('scCategory').onchange=function(e){changeCategory(e.target.value);};var manageButton=doc.getElementById('scManage');
      doc.getElementById('pageSalesCount').addEventListener('focusout',function(e){
        if(e.target.matches&&e.target.matches('.sc-calendar .sc-trip input[inputmode="numeric"]:not([readonly])'))lastCountInputBlurAt=Date.now();
      },true);
      // Blur on pointerdown, before the tap moves focus to the management button.
      manageButton.addEventListener('pointerdown',blurSalesCountInput);
      manageButton.onclick=openCategoryManager;
      connectCardPrinting(page);}
    buildPage();
    if(!activeCategories().length)categories()[0].hidden=false;state.categoryId=activeCategories()[0].id;readMonth();render();
    var originalGoto=root.gotoNav;root.gotoNav=function(i){if(i==='salesCounts'){if(currentNav==='salesCounts')return;doc.querySelectorAll('.nav-btn').forEach(function(n){n.classList.remove('active');});doc.querySelectorAll('.page').forEach(function(n){n.classList.remove('show');});doc.getElementById('navSalesCount').classList.add('active');doc.getElementById('pageSalesCount').classList.add('show');currentNav='salesCounts';if(!preview)ensure(allStores);store=allStores.stores[allStores.current];readMonth();render();return;}if(currentNav==='salesCounts'){if(!preview&&!confirmLeave())return;if(preview)setDirty(false);}doc.getElementById('navSalesCount').classList.remove('active');doc.getElementById('pageSalesCount').classList.remove('show');return originalGoto(i);};
    var originalSwitch=root.switchStore;root.switchStore=function(id){if(currentNav!=='salesCounts')return originalSwitch(id);if(!allStores.stores[id]||!confirmLeave()){doc.getElementById('storeSel').value=allStores.current;return;}allStores.current=id;store=allStores.stores[id];baseYear=store.years[store.years.length-1];cmpYear=store.years.length>1?store.years[store.years.length-2]:null;editYear={sales:baseYear,kyaku:baseYear,haiki:baseYear};var t=todayFY();editMonth={sales:t.month,kyaku:t.month,haiki:t.month};applySharedWeatherToStore(store);persist();renderStoreSel();updateMissingBadge();doc.getElementById('storeMenu').classList.add('hidden');ensure(allStores);readMonth();render();};
    root.addEventListener('beforeunload',function(e){if(!state.dirty)return;e.preventDefault();e.returnValue='';});
  }
  if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',init);else setTimeout(init,0);
})(typeof window!=='undefined'?window:globalThis);

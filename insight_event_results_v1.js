/* イベント・催事実績 v3: 過去開催→開催サマリー→日別ピーク/販売実績を参照する読み取り専用ページ */
(function(root){
  'use strict';

  var LEGACY_LOCATION='場所未設定';
  var WEEKDAYS=['日','月','火','水','木','金','土'];

  function copy(value){return JSON.parse(JSON.stringify(value));}
  function text(value){return String(value==null?'':value).trim();}
  function finite(value){var n=Number(value);return Number.isFinite(n)?n:null;}
  function pad(value){return String(value).padStart(2,'0');}
  function parseIso(value){
    var match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));
    if(!match)return null;
    var y=Number(match[1]),m=Number(match[2]),d=Number(match[3]),date=new Date(0);
    date.setFullYear(y,m-1,d);date.setHours(12,0,0,0);
    if(date.getFullYear()!==y||date.getMonth()!==m-1||date.getDate()!==d)return null;
    return date;
  }
  function iso(date){return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());}
  function addDays(value,days){var date=parseIso(value);if(!date)return value;date.setDate(date.getDate()+days);return iso(date);}
  function eachDate(start,end){
    var out=[],cursor=start,guard=0;
    while(cursor&&end&&cursor<=end&&guard<3700){out.push(cursor);cursor=addDays(cursor,1);guard++;}
    return out;
  }
  function eventLocation(event){
    var value=event&&event.snapshot?text(event.snapshot.location):'';
    return value||LEGACY_LOCATION;
  }
  function eventLocations(event){
    var values=eventLocation(event).split(/\r?\n/).map(text).filter(Boolean);
    return Array.from(new Set(values.length?values:[LEGACY_LOCATION]));
  }
  function eventTitle(event){return event&&event.snapshot?text(event.snapshot.title):'';}
  function storeEventsByType(all,storeId,type){
    var store=all&&all.stores&&all.stores[storeId],items=store&&Array.isArray(store.events)?store.events:[];
    return items.filter(function(event){return event&&event.type===type;}).map(copy).sort(function(a,b){
      return String(b.endDate||'').localeCompare(String(a.endDate||''))||String(b.startDate||'').localeCompare(String(a.startDate||''));
    });
  }
  function nearbyEvents(all,storeId){return storeEventsByType(all,storeId,'nearby');}
  function specialEvents(all,storeId){return storeEventsByType(all,storeId,'special');}
  function locations(all,storeId){
    var latest={};
    nearbyEvents(all,storeId).forEach(function(event){
      var date=String(event.endDate||event.startDate||'');
      eventLocations(event).forEach(function(location){if(!latest[location]||date>latest[location])latest[location]=date;});
    });
    return Object.keys(latest).sort(function(a,b){
      if(a===LEGACY_LOCATION&&b!==LEGACY_LOCATION)return 1;
      if(b===LEGACY_LOCATION&&a!==LEGACY_LOCATION)return -1;
      return latest[b].localeCompare(latest[a])||a.localeCompare(b,'ja');
    });
  }
  function eventNames(all,storeId,location){
    var latest={};
    nearbyEvents(all,storeId).forEach(function(event){
      if(eventLocations(event).indexOf(location)<0)return;
      var title=eventTitle(event),date=String(event.endDate||event.startDate||'');
      if(!title)return;
      if(!latest[title]||date>latest[title])latest[title]=date;
    });
    return Object.keys(latest).sort(function(a,b){return latest[b].localeCompare(latest[a])||a.localeCompare(b,'ja');});
  }
  function specialNames(all,storeId){
    var latest={};
    specialEvents(all,storeId).forEach(function(event){
      var title=eventTitle(event),date=String(event.endDate||event.startDate||'');
      if(!title)return;
      if(!latest[title]||date>latest[title])latest[title]=date;
    });
    return Object.keys(latest).sort(function(a,b){return latest[b].localeCompare(latest[a])||a.localeCompare(b,'ja');});
  }
  function demandApi(){return root.InsightEvents||(typeof module!=='undefined'&&module.exports?require('./insight_events_v1.js'):null);}
  function normalizeDemand(items,start,end){
    return (Array.isArray(items)?items:[]).map(function(item){
      var prepared=item&&item.prepared!==undefined&&item.prepared!==null?finite(item.prepared):null;
      var sold=item&&item.sold!==undefined&&item.sold!==null?finite(item.sold):null;
      var normalized={id:text(item&&item.id),name:text(item&&item.name),prepared:prepared,sold:sold,sellThrough:prepared!==null&&prepared>0&&sold!==null?sold/prepared*100:null};
      if(item&&item.daily&&typeof item.daily==='object'&&!Array.isArray(item.daily)){
        var api=demandApi(),total=api&&api.demandPeriod(item,start,end);
        if(total){
          normalized.legacy={prepared:prepared,sold:sold,sellThrough:normalized.sellThrough};
          normalized.daily=copy(item.daily);
          Object.assign(normalized,total);
        }
      }
      if(item&&typeof item.category==='string'&&item.category.trim())normalized.category=item.category.trim();
      if(item&&typeof item.categoryId==='string'&&item.categoryId)normalized.categoryId=item.categoryId;
      return normalized;
    }).filter(function(item){return item.id&&item.name;});
  }
  function demandComparison(occurrences,occurrence){
    var items=occurrence&&Array.isArray(occurrence.specialDemand)?occurrence.specialDemand:[],index=(occurrences||[]).findIndex(function(item){return item.id===occurrence.id;});
    return items.map(function(item){
      var previous=null;
      for(var i=index+1;i<(occurrences||[]).length&&!previous;i++){
        previous=((occurrences[i]&&occurrences[i].specialDemand)||[]).find(function(old){return old.id===item.id||old.name===item.name;})||null;
      }
      return {current:copy(item),previous:previous?copy(previous):null};
    });
  }
  function emptyMetrics(){return {salesYen:null,customers:null,customerUnitPrice:null,items:null,inputDays:0};}
  function normalizeMetrics(metrics){
    metrics=metrics||{};
    return {
      salesYen:finite(metrics.salesYen),
      customers:finite(metrics.customers),
      customerUnitPrice:finite(metrics.customerUnitPrice),
      items:finite(metrics.items),
      inputDays:Number.isFinite(Number(metrics.inputDays))?Number(metrics.inputDays):0
    };
  }
  function dayResult(date,storeId,analysisApi){
    var metrics=emptyMetrics(),conditions=null;
    try{
      if(analysisApi&&typeof analysisApi.buildDay==='function'){
        var context=analysisApi.buildDay(date,storeId)||{};
        metrics=normalizeMetrics(context.metrics);
        conditions=context.conditions&&Array.isArray(context.conditions.daily)?context.conditions.daily[0]||null:null;
      }
    }catch(_){}
    var hasData=metrics.inputDays>0||['salesYen','customers','customerUnitPrice','items'].some(function(key){return metrics[key]!==null;});
    return {date:date,metrics:metrics,conditions:conditions,hasData:hasData};
  }
  function aggregateDays(days){
    function sum(key){
      var values=days.map(function(day){return day.metrics[key];}).filter(function(value){return value!==null;});
      return values.length?values.reduce(function(total,value){return total+value;},0):null;
    }
    var sales=sum('salesYen'),customers=sum('customers'),items=sum('items');
    return {
      salesYen:sales,
      customers:customers,
      customerUnitPrice:sales!==null&&customers!==null&&customers>0?sales/customers:null,
      items:items,
      inputDays:days.filter(function(day){return day.hasData;}).length
    };
  }
  function occurrenceResult(event,storeId,analysisApi){
    var days=eachDate(event.startDate,event.endDate).map(function(date){return dayResult(date,storeId,analysisApi);});
    var metrics=null;
    try{
      if(analysisApi&&typeof analysisApi.buildRange==='function')metrics=normalizeMetrics((analysisApi.buildRange(event.startDate,event.endDate,storeId)||{}).metrics);
    }catch(_){}
    if(!metrics||!metrics.inputDays)metrics=aggregateDays(days);
    return {
      id:event.id||event.startDate+'|'+event.endDate+'|'+eventTitle(event),
      startDate:event.startDate,
      endDate:event.endDate,
      note:event.snapshot&&event.snapshot.note||'',
      metrics:metrics,
      specialDemand:normalizeDemand(event.snapshot&&event.snapshot.specialDemand,event.startDate,event.endDate),
      hourlyDemandSales:Array.isArray(event.hourlyDemandSales)?copy(event.hourlyDemandSales):[],
      resultCategoryIds:Array.isArray(event.snapshot&&event.snapshot.resultCategoryIds)?
        event.snapshot.resultCategoryIds.slice():null,
      days:days
    };
  }
  function collect(all,storeId,location,title,analysisApi){
    location=text(location);title=text(title);
    if(!location||!title)return {kind:'nearby',location:location,title:title,occurrences:[]};
    var matched=nearbyEvents(all,storeId).filter(function(event){
      return eventLocations(event).indexOf(location)>=0&&eventTitle(event)===title;
    });
    return {
      kind:'nearby',
      location:location,
      title:title,
      occurrences:matched.map(function(event){return occurrenceResult(event,storeId,analysisApi);})
    };
  }
  function collectSpecial(all,storeId,title,analysisApi){
    title=text(title);
    if(!title)return {kind:'special',location:'',title:title,occurrences:[]};
    var matched=specialEvents(all,storeId).filter(function(event){return eventTitle(event)===title;});
    return {
      kind:'special',
      location:'',
      title:title,
      occurrences:matched.map(function(event){return occurrenceResult(event,storeId,analysisApi);})
    };
  }

  var model={VERSION:3,LEGACY_LOCATION:LEGACY_LOCATION,eachDate:eachDate,eventLocation:eventLocation,eventLocations:eventLocations,storeEventsByType:storeEventsByType,nearbyEvents:nearbyEvents,specialEvents:specialEvents,locations:locations,eventNames:eventNames,specialNames:specialNames,normalizeDemand:normalizeDemand,demandComparison:demandComparison,aggregateDays:aggregateDays,occurrenceResult:occurrenceResult,collect:collect,collectSpecial:collectSpecial};
  if(typeof module!=='undefined'&&module.exports)module.exports=model;
  root.InsightEventResults=model;
  if(!root.document)return;

  function init(){
    if(root.__insightEventResultsV3)return;
    if(!root.InsightEvents||!root.InsightAnalysisContext||!root.InsightSalesCount||!root.InsightHourlyCustomers){setTimeout(init,0);return;}
    root.__insightEventResultsV3=true;

    var hourlyDemandObserver=null;
    var doc=root.document,state={kind:'nearby',location:'',eventName:'',occurrenceId:'',selectedDate:''};
    function el(tag,label,cls){var node=doc.createElement(tag);if(label!==undefined)node.textContent=label;if(cls)node.className=cls;return node;}
    function currentStoreId(){return typeof allStores!=='undefined'&&allStores?allStores.current:null;}
    function option(value,label){var node=el('option',label);node.value=value;return node;}
    function numberText(value,digits){
      if(value===null||value===undefined||!Number.isFinite(Number(value)))return '—';
      return Number(value).toLocaleString('ja-JP',{minimumFractionDigits:digits,maximumFractionDigits:digits});
    }
    function yen(value){return value===null?'—':numberText(value,0)+'円';}
    function salesYen(value){
      if(value===null||value===undefined||!Number.isFinite(Number(value)))return '—';
      return numberText(Math.trunc(Number(value)/1000),0)+'千円';
    }
    function people(value){return value===null?'—':numberText(value,0)+'人';}
    function dateLabel(value,year){
      var date=parseIso(value);if(!date)return value;
      return (year===false?'':date.getFullYear()+'/')+(date.getMonth()+1)+'/'+date.getDate()+'（'+WEEKDAYS[date.getDay()]+'）';
    }
    function periodLabel(occurrence){
      if(occurrence.startDate===occurrence.endDate)return dateLabel(occurrence.startDate,true);
      var start=parseIso(occurrence.startDate),end=parseIso(occurrence.endDate);
      return dateLabel(occurrence.startDate,true)+' 〜 '+dateLabel(occurrence.endDate,!(start&&end&&start.getFullYear()===end.getFullYear()));
    }
    function renderEmpty(message){
      var summary=doc.getElementById('erSummary'),results=doc.getElementById('erResults');
      if(summary)summary.replaceChildren();
      if(results){results.replaceChildren();results.append(el('div',message,'er-empty'));}
    }
    function renderSelectors(){
      var storeId=currentStoreId(),locationSelect=doc.getElementById('erLocation'),eventSelect=doc.getElementById('erEvent');
      var locationField=doc.getElementById('erLocationField'),arrow=doc.getElementById('erLocationArrow'),eventLabel=doc.getElementById('erEventFieldLabel');
      doc.querySelectorAll('.er-kind-btn').forEach(function(button){button.classList.toggle('active',button.dataset.kind===state.kind);});
      if(state.kind==='special'){
        state.location='';
        if(locationField)locationField.hidden=true;
        if(arrow)arrow.hidden=true;
        if(eventLabel)eventLabel.textContent='催事名';
        var specialItems=specialNames(allStores,storeId);
        if(state.eventName&&specialItems.indexOf(state.eventName)<0){state.eventName='';state.occurrenceId='';state.selectedDate='';}
        eventSelect.replaceChildren(option('','催事を選択'));
        specialItems.forEach(function(value){eventSelect.append(option(value,value));});
        eventSelect.disabled=!specialItems.length;
        eventSelect.value=state.eventName;
        return {locations:[],names:specialItems};
      }

      if(locationField)locationField.hidden=false;
      if(arrow)arrow.hidden=false;
      if(eventLabel)eventLabel.textContent='イベント名';
      var locationItems=locations(allStores,storeId);
      if(state.location&&locationItems.indexOf(state.location)<0){state.location='';state.eventName='';state.occurrenceId='';state.selectedDate='';}
      locationSelect.replaceChildren(option('','イベント場所を選択'));
      locationItems.forEach(function(value){locationSelect.append(option(value,value));});
      locationSelect.value=state.location;

      var names=state.location?eventNames(allStores,storeId,state.location):[];
      if(state.eventName&&names.indexOf(state.eventName)<0){state.eventName='';state.occurrenceId='';state.selectedDate='';}
      eventSelect.replaceChildren(option('',state.location?'イベント名を選択':'先にイベント場所を選択'));
      names.forEach(function(value){eventSelect.append(option(value,value));});
      eventSelect.disabled=!state.location;
      eventSelect.value=state.eventName;
      return {locations:locationItems,names:names};
    }
    function currentData(){
      return state.kind==='special'
        ?collectSpecial(allStores,currentStoreId(),state.eventName,root.InsightAnalysisContext)
        :collect(allStores,currentStoreId(),state.location,state.eventName,root.InsightAnalysisContext);
    }
    function renderHistory(data){
      var summary=doc.getElementById('erSummary'),results=doc.getElementById('erResults');
      summary.replaceChildren();summary.append(el('span','過去開催 '+data.occurrences.length+'回'));
      results.replaceChildren();
      var section=el('section',undefined,'er-section er-history-section');section.append(el('h2','過去開催一覧'));
      if(!data.occurrences.length){section.append(el('div','過去実績なし','er-empty'));results.append(section);return;}
      var list=el('div',undefined,'er-history-list');
      data.occurrences.forEach(function(occurrence){
        var button=el('button',undefined,'er-occurrence');button.type='button';button.dataset.occurrenceId=occurrence.id;
        var info=el('div',undefined,'er-occurrence-info');
        info.append(el('strong',periodLabel(occurrence),'er-occurrence-date'));
        if(text(occurrence.note))info.append(el('div',text(occurrence.note),'er-occurrence-note'));
        button.append(info);
        var metrics=el('div',undefined,'er-occurrence-metrics');
        metrics.append(el('span','売上 '+salesYen(occurrence.metrics.salesYen)),el('span','客数 '+people(occurrence.metrics.customers)));
        button.append(metrics);
        button.onclick=function(){
          state.occurrenceId=occurrence.id;
          state.selectedDate=occurrence.days.length?occurrence.days[0].date:'';state.demandMode='';
          render();
        };
        list.append(button);
      });
      section.append(list);results.append(section);
    }
    function summaryMetric(label,value){
      var card=el('div',undefined,'er-summary-card');card.append(el('span',label),el('strong',value));return card;
    }
    function dailyAverage(occurrence,key){
      var total=finite(occurrence&&occurrence.metrics&&occurrence.metrics[key]);
      if(total===null)return null;
      var count=(occurrence.days||[]).filter(function(day){
        return finite(day&&day.metrics&&day.metrics[key])!==null;
      }).length;
      return count?total/count:null;
    }
    function overviewMetricGroup(label,totalValue,averageValue,singleDay){
      var card=el('div',undefined,'er-overview-card'),values=el('div',undefined,'er-overview-values');
      card.append(el('strong',label,'er-overview-title'));
      if(singleDay){
        values.classList.add('is-single-day');
        var singleValue=el('div',undefined,'er-overview-value');singleValue.append(el('strong',totalValue));values.append(singleValue);
      }else [['期間合計',totalValue],['1日平均',averageValue]].forEach(function(item){
        var value=el('div',undefined,'er-overview-value');value.append(el('span',item[0]),el('strong',item[1]));values.append(value);
      });
      card.append(values);return card;
    }
    function hourlySection(date){
      var hourly=root.InsightHourlyCustomers.status(allStores,currentStoreId(),date);
      if(!hourly.complete)return null;
      var max=Math.max.apply(null,hourly.hours),peakHour=hourly.hours.indexOf(max);
      var section=el('section',undefined,'er-section er-hourly-section'),head=el('div',undefined,'er-section-head');
      var figures=el('div',undefined,'er-hour-figures');
      figures.append(el('strong','ピーク '+peakHour+'時台 '+people(max),'er-peak'),
        el('strong','合計 '+people(hourly.total),'er-hour-total'));
      head.append(el('h2','時間帯別客数'),figures);
      section.append(head);
      var scroll=el('div',undefined,'er-hour-scroll'),chart=el('div',undefined,'er-hour-chart');
      hourly.hours.forEach(function(value,hour){
        var item=el('div',undefined,'er-hour-item'),plot=el('button',undefined,'er-hour-plot'),bar=el('progress',undefined,'er-hour-bar'),valueLabel=el('span',people(value),'er-hour-value');
        var height=max>0?Math.max(2,Math.round(value/max*150)):2;
        plot.type='button';plot.setAttribute('aria-label',hour+'時台 '+people(value));plot.setAttribute('aria-pressed','false');
        plot.classList.add('er-hour-height-'+height);bar.max=1;bar.value=1;bar.setAttribute('aria-hidden','true');valueLabel.hidden=true;
        plot.append(bar,valueLabel);
        plot.onclick=function(){
          var active=chart.querySelector('.er-hour-plot.active');
          if(active&&active!==plot){
            active.classList.remove('active');active.setAttribute('aria-pressed','false');
            var oldLabel=active.querySelector('.er-hour-value');if(oldLabel)oldLabel.hidden=true;
          }
          var show=valueLabel.hidden;
          valueLabel.hidden=!show;plot.classList.toggle('active',show);plot.setAttribute('aria-pressed',show?'true':'false');
        };
        item.append(plot,el('span',hour+'時'));chart.append(item);
      });
      scroll.append(chart);section.append(scroll);
      return section;
    }
    function historicalSalesCard(date,record,category){
      var resolver=root.InsightTripHistoryResolver;
      if(!resolver||typeof resolver.resolveDate!=='function')
        throw new Error('過去の対象便判定を読み込めませんでした。');
      var mask=resolver.resolveDate(allStores,currentStoreId(),category.id,date).mask;
      return root.InsightSalesCount.createReadOnlyDayCard(date,record,category,
        root.InsightSalesCount.wasteRecordAt(allStores,currentStoreId(),date,category.id),mask);
    }
    function salesCategoriesSection(date,occurrence){
      root.InsightSalesCount.ensure(allStores);
      var store=allStores.stores[currentStoreId()],saved=store&&store.salesCounts&&store.salesCounts[date]||{};
      var categories=(allStores.salesCountManagement&&allStores.salesCountManagement.categories||[]).filter(function(category){
        if(category.hidden||!saved[category.id]||
          occurrence&&Array.isArray(occurrence.resultCategoryIds)&&occurrence.resultCategoryIds.indexOf(category.id)<0)return false;
        var record=root.InsightSalesCount.normalizeRecord(saved[category.id]);
        return record.trips.some(function(trip){return trip.delivery!==null||trip.sales!==null;});
      });
      if(!categories.length)return null;
      var section=el('section',undefined,'er-section er-sales-section');section.append(el('h2','カテゴリー実績'));
      var grid=el('div',undefined,'er-category-grid');
      categories.forEach(function(category){
        var wrap=el('article',undefined,'er-category-card');wrap.append(el('h3',category.name));
        var card=historicalSalesCard(date,saved[category.id],category);card.classList.add('er-readonly-sales-card');
        wrap.append(card);grid.append(wrap);
      });
      section.append(grid);return section;
    }
    function periodCategoriesSection(occurrence){
      if(occurrence.days.length<=1)return null;
      root.InsightSalesCount.ensure(allStores);
      var store=allStores.stores[currentStoreId()],records=store&&store.salesCounts||{};
      var categories=(allStores.salesCountManagement&&allStores.salesCountManagement.categories||[]).filter(function(category){
        if(category.hidden||
          Array.isArray(occurrence.resultCategoryIds)&&occurrence.resultCategoryIds.indexOf(category.id)<0)return false;
        return occurrence.days.some(function(day){
          var saved=records[day.date]&&records[day.date][category.id];
          if(!saved)return false;
          return root.InsightSalesCount.normalizeRecord(saved).trips.some(function(trip){
            return trip.delivery!==null||trip.sales!==null;
          });
        });
      });
      if(!categories.length)return null;
      var section=el('section',undefined,'er-section er-period-section');
      section.append(el('h2','開催期間のカテゴリー実績'));
      var list=el('div',undefined,'er-period-categories');
      categories.forEach(function(category){
        var group=el('div',undefined,'er-period-category');
        group.append(el('h3',category.name));
        var grid=el('div',undefined,'er-period-day-grid');
        occurrence.days.forEach(function(day){
          var saved=records[day.date]&&records[day.date][category.id];
          var card=historicalSalesCard(day.date,saved,category);
          grid.append(card);
        });
        group.append(grid);list.append(group);
      });
      section.append(list);
      return section;
    }
    function specialDemandSection(data,occurrence){
      var sourceComparisons=demandComparison(data.occurrences,occurrence);if(!sourceComparisons.length)return null;
      var section=el('section',undefined,'er-section er-demand-section');section.append(el('h2','特需商品'));
      var multi=occurrence.days.length>1,hasDaily=sourceComparisons.some(function(entry){return !!entry.current.daily;});
      var hasLegacy=sourceComparisons.some(function(entry){
        var item=entry.current.legacy||entry.current;return item.prepared!==null||item.sold!==null;
      });
      var showScope=multi||hasDaily&&hasLegacy;
      var mode=showScope?(state.demandMode||(hasDaily||!hasLegacy?'day':'period')):'period';
      if(showScope){
        var scopeHeader=el('div',undefined,'er-demand-scope-header');scopeHeader.append(section.querySelector('h2'));section.append(scopeHeader);
        if(mode==='legacy'&&!hasLegacy)mode='period';
        var selector=el('select',undefined,'er-demand-scope');selector.setAttribute('aria-label','特需商品の表示範囲');
        selector.append(option('day',dateLabel(state.selectedDate,false)+'の日別実績'),option('period',hasDaily||!hasLegacy?'期間合計':'期間合計（従来記録）'));
        if(hasDaily&&hasLegacy)selector.append(option('legacy','従来の期間合計'));
        selector.value=mode;selector.onchange=function(){
          // Keep the native select mounted: replacing and refocusing it can reopen the iOS picker.
          if(selector.value===mode)return;
          state.demandMode=mode=selector.value;
          var next=buildRows();section.querySelector('.er-demand-scroll').replaceWith(next);
        };
        scopeHeader.append(selector);
      }
      function buildRows(){
        var comparisons=sourceComparisons;
        if(showScope&&(mode==='day'||mode==='legacy'||hasDaily)){
          comparisons=comparisons.map(function(entry){
            var item=entry.current,counts;
            if(mode==='day')counts=demandApi().demandDay(item,state.selectedDate);
            else if(mode==='legacy')counts=item.legacy||(!item.daily?item:{prepared:null,sold:null,sellThrough:null});
            else counts=item.daily?item:{prepared:null,sold:null,sellThrough:null};
            var current=Object.assign({},item,counts);
            if(mode!=='period')delete current.days;
            if(mode==='period'&&!item.daily){delete current.days;}
            var previous=null;
            if(mode==='period'&&item.daily&&item.preparedDays===item.days&&item.soldDays===item.days&&entry.previous&&
              (!entry.previous.daily||entry.previous.preparedDays===entry.previous.days&&entry.previous.soldDays===entry.previous.days))previous=entry.previous;
            if(mode==='legacy'&&entry.previous){
              var prior=entry.previous.legacy||(!entry.previous.daily?entry.previous:null);
              if(prior)previous=prior;
            }
            return {current:current,previous:previous};
          });
        }
        var groups=new Map();
        comparisons.forEach(function(entry){
          var label=entry.current.category||'未分類';
          if(!groups.has(label))groups.set(label,[]);
          groups.get(label).push(entry);
        });
        var scroll=el('div',undefined,'er-demand-scroll');
        scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','特需商品一覧');
        groups.forEach(function(entries,category){
          var group=el('section',undefined,'er-demand-category');group.append(el('h3',category));
          var list=el('div',undefined,'er-demand-category-scroll');
          list.tabIndex=0;list.setAttribute('role','region');list.setAttribute('aria-label',category+'の特需商品');
          var table=el('table',undefined,'er-demand-table'),thead=el('thead'),header=el('tr');
          table.setAttribute('aria-label',category+'の特需商品一覧');
          ['商品名','用意数','販売数','消化率'].forEach(function(label){
            var column=el('th',label);column.scope='col';header.append(column);
          });
          thead.append(header);table.append(thead);
          var body=el('tbody');
          entries.forEach(function(entry){
            var item=entry.current,row=el('tr',undefined,'er-demand-row'),product=el('th',undefined,'er-demand-product');
            product.scope='row';product.append(el('span',item.name,'er-demand-name'));
            // Period totals show only the product name and the three numeric columns.
            var showSupplement=!showScope||mode==='day';
            if(showSupplement&&item.days&& (item.preparedDays<item.days||item.soldDays<item.days)){
              product.append(el('span','用意 '+item.preparedDays+'/'+item.days+'日・販売 '+item.soldDays+'/'+item.days+'日','er-demand-previous'));
            }
            if(showSupplement&&entry.previous){
              var old=entry.previous,previous='前回：用意 '+(old.prepared===null?'—':numberText(old.prepared,0))+'　販売 '+(old.sold===null?'—':numberText(old.sold,0))+'　消化率 '+(old.sellThrough===null?'—':numberText(old.sellThrough,1)+'%');
              product.append(el('span',previous,'er-demand-previous'));
            }
            row.append(product);
            [item.prepared===null?'—':numberText(item.prepared,0),
             item.sold===null?'—':numberText(item.sold,0),
             item.sellThrough===null?'—':numberText(item.sellThrough,1)+'%'].forEach(function(value){
              row.append(el('td',value,'er-demand-value'));
            });
            body.append(row);
          });
          table.append(body);list.append(table);group.append(list);scroll.append(group);
        });
        return scroll;
      }
      section.append(buildRows());
      return section;
    }
    function renderDayTabs(occurrence){
      if(occurrence.days.length<=1)return null;
      var wrap=el('div',undefined,'er-day-tabs');
      occurrence.days.forEach(function(day){
        var button=el('button',undefined,'er-day-tab'+(day.date===state.selectedDate?' active':''));button.type='button';button.dataset.date=day.date;
        button.append(el('strong',dateLabel(day.date,false)),root.InsightSalesCount.createHistoricalWeatherRow(day.date,currentStoreId()),el('span','売上 '+salesYen(day.metrics.salesYen)),el('span','客数 '+people(day.metrics.customers)));
        button.onclick=function(){
          var scrollLeft=wrap.scrollLeft;
          state.selectedDate=day.date;if(occurrence.specialDemand.some(function(item){return !!item.daily;}))state.demandMode='day';render();
          var next=doc.querySelector('#erResults .er-day-tabs');if(!next)return;
          next.scrollLeft=scrollLeft;
          var active=next.querySelector('.er-day-tab.active');if(!active)return;
          var viewport=next.getBoundingClientRect(),card=active.getBoundingClientRect();
          if(card.left<viewport.left)next.scrollLeft-=viewport.left-card.left;
          else if(card.right>viewport.right)next.scrollLeft+=card.right-viewport.right;
        };
        wrap.append(button);
      });
      return wrap;
    }
    function hourlyDemandSalesSection(occurrence,date){
      var products=occurrence.hourlyDemandSales||[];if(!products.length)return null;
      var section=el('section',undefined,'er-section er-hourly-demand-section');section.append(el('h2','特需商品の時間帯別販売数'));
      var scroll=el('div',undefined,'er-hd-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','単品別時間帯販売数');
      var table=el('table',undefined,'er-hd-table'),cols=el('colgroup');
      cols.append(el('col',undefined,'er-hd-name-col'),el('col',undefined,'er-hd-total-col'));
      for(var i=0;i<24;i++)cols.append(el('col',undefined,'er-hd-hour-col'));
      table.append(cols);table.setAttribute('aria-label','特需商品の時間帯別販売数（個）');
      var thead=el('thead'),header=el('tr');
      function th(text,cls){var node=el('th',text,cls);node.scope='col';return node;}
      header.append(th('商品名','er-hd-name'),th('合計','er-hd-total'));
      for(var h=0;h<24;h++){var column=th(h+'時','er-hd-hour');column.dataset.hour=String(h);header.append(column);}
      thead.append(header);table.append(thead);
      var tbody=el('tbody');
      products.forEach(function(item){
        var day=root.InsightEvents.hourlyDemandDay(item,date),row=el('tr'),name=el('th',item.name,'er-hd-name');
        name.scope='row';row.append(name,el('td',numberText(day.total,0),'er-hd-total'));
        day.hours.forEach(function(value,hour){var cell=el('td',numberText(value,0),'er-hd-hour');cell.dataset.hour=String(hour);row.append(cell);});
        tbody.append(row);
      });
      table.append(tbody);scroll.append(table);section.append(scroll);
      var hourWidth=0;
      function size(){
        if(!scroll.isConnected||!scroll.clientWidth)return;
        var oldStart=hourWidth?scroll.scrollLeft/hourWidth:9;
        var next=header.children[2].getBoundingClientRect().width;
        if(!next)return;
        if(Math.abs(next-hourWidth)<.1)return;
        hourWidth=next;
        scroll.scrollLeft=oldStart*hourWidth;
      }
      root.requestAnimationFrame(size);
      if(root.ResizeObserver){hourlyDemandObserver=new root.ResizeObserver(size);hourlyDemandObserver.observe(scroll);}
      return section;
    }
    function renderOccurrence(data,occurrence){
      var summary=doc.getElementById('erSummary'),results=doc.getElementById('erResults');summary.replaceChildren();results.replaceChildren();
      var back=el('button','← 過去開催一覧へ','er-back');back.type='button';back.onclick=function(){state.occurrenceId='';state.selectedDate='';render();};summary.append(back);
      var head=el('section',undefined,'er-section er-detail-head'),heading=el('div',undefined,'er-detail-title');
      heading.append(el('h2',data.title),el('p',periodLabel(occurrence)+(occurrence.days.length>1?'　'+occurrence.days.length+'日間':'　1日開催')));
      if(text(occurrence.note))heading.append(el('p','補足：'+text(occurrence.note),'er-detail-note'));
      if(occurrence.days.length===1)heading.append(root.InsightSalesCount.createHistoricalWeatherRow(occurrence.days[0].date,currentStoreId()));
      head.append(heading);
      var singleDay=occurrence.startDate===occurrence.endDate;
      var cards=el('div',undefined,'er-overview-grid');
      cards.append(
        overviewMetricGroup('売上',salesYen(occurrence.metrics.salesYen),salesYen(dailyAverage(occurrence,'salesYen')),singleDay),
        overviewMetricGroup('客数',people(occurrence.metrics.customers),people(dailyAverage(occurrence,'customers')),singleDay)
      );
      head.append(cards);results.append(head);

      if(!state.selectedDate&&occurrence.days.length)state.selectedDate=occurrence.days[0].date;
      var tabs=renderDayTabs(occurrence);if(tabs)results.append(tabs);
      var selected=occurrence.days.find(function(day){return day.date===state.selectedDate;})||occurrence.days[0];
      if(!selected)return;

      var hourly=hourlySection(selected.date);if(hourly)results.append(hourly);
      var demand=specialDemandSection(data,occurrence);if(demand)results.append(demand);
      var hourlyDemand=hourlyDemandSalesSection(occurrence,selected.date);if(hourlyDemand)results.append(hourlyDemand);
      if(occurrence.days.length===1){
        var sales=salesCategoriesSection(selected.date,occurrence);if(sales)results.append(sales);
      }
      if(occurrence.days.length>1){
        var periodCategories=periodCategoriesSection(occurrence);
        if(periodCategories)results.append(periodCategories);
      }
    }
    function render(){
      if(hourlyDemandObserver){hourlyDemandObserver.disconnect();hourlyDemandObserver=null;}
      var available=renderSelectors();
      if(state.kind==='special'){
        if(!available.names.length){renderEmpty('催事が登録されていません。');return;}
        if(!state.eventName){renderEmpty('催事を選択してください。');return;}
      }else{
        if(!available.locations.length){renderEmpty('近隣イベントが登録されていません。');return;}
        if(!state.location){renderEmpty('イベント場所を選択してください。');return;}
        if(!available.names.length){renderEmpty('この場所にはイベントが登録されていません。');return;}
        if(!state.eventName){renderEmpty('イベント名を選択してください。');return;}
      }
      var data=currentData();
      var occurrence=data.occurrences.find(function(item){return item.id===state.occurrenceId;});
      if(!occurrence){state.occurrenceId='';state.selectedDate='';renderHistory(data);return;}
      renderOccurrence(data,occurrence);
    }
    function buildPage(){
      var saleNav=doc.getElementById('navSaleResults'),main=doc.getElementById('main');
      if(!saleNav||!main)return false;
      var nav=el('button',undefined,'nav-btn');nav.id='navEventResults';nav.type='button';
      nav.innerHTML='<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.5"/></svg><span>イベント・催事</span>';
      nav.onclick=function(){root.gotoNav('eventResults');};
      saleNav.insertAdjacentElement('afterend',nav);
      var page=el('div',undefined,'page er-page');page.id='pageEventResults';
      page.innerHTML='<div class="page-header"><div class="page-title">イベント・催事実績</div></div>'+
        '<div class="er-kind-switch" role="group" aria-label="実績種別"><button type="button" class="er-kind-btn active" data-kind="nearby">近隣イベント</button><button type="button" class="er-kind-btn" data-kind="special">催事</button></div>'+
        '<div class="er-toolbar"><label id="erLocationField">イベント場所<select id="erLocation" aria-label="イベント場所"></select></label><span id="erLocationArrow" class="er-arrow" aria-hidden="true">→</span><label><span id="erEventFieldLabel">イベント名</span><select id="erEvent" aria-label="イベント名／催事名"></select></label></div>'+
        '<div id="erSummary" class="er-summary"></div><div id="erResults"></div>';
      main.append(page);
      doc.querySelectorAll('.er-kind-btn').forEach(function(button){button.onclick=function(){if(state.kind===button.dataset.kind)return;state.kind=button.dataset.kind;state.location='';state.eventName='';state.occurrenceId='';state.selectedDate='';render();};});
      doc.getElementById('erLocation').onchange=function(event){state.location=event.target.value;state.eventName='';state.occurrenceId='';state.selectedDate='';render();};
      doc.getElementById('erEvent').onchange=function(event){state.eventName=event.target.value;state.occurrenceId='';state.selectedDate='';render();};
      return true;
    }


    if(!buildPage())return;
    render();

    var originalGoto=root.gotoNav;
    root.gotoNav=function(target){
      if(target==='eventResults'){
        if(currentNav==='salesCounts'&&root.InsightSalesCount.confirmLeave&&!root.InsightSalesCount.confirmLeave())return;
        doc.querySelectorAll('.nav-btn').forEach(function(node){node.classList.remove('active');});
        doc.querySelectorAll('.page').forEach(function(node){node.classList.remove('show');});
        doc.getElementById('navEventResults').classList.add('active');
        doc.getElementById('pageEventResults').classList.add('show');
        currentNav='eventResults';render();return;
      }
      if(currentNav==='eventResults'){
        doc.getElementById('navEventResults').classList.remove('active');
        doc.getElementById('pageEventResults').classList.remove('show');
      }
      return originalGoto(target);
    };

    var originalSwitch=root.switchStore;
    root.switchStore=function(id){
      if(currentNav!=='eventResults')return originalSwitch.apply(this,arguments);
      var result;
      currentNav=1;
      try{result=originalSwitch.apply(this,arguments);}
      finally{currentNav='eventResults';}
      state.kind='nearby';state.location='';state.eventName='';state.occurrenceId='';state.selectedDate='';
      doc.querySelectorAll('.nav-btn').forEach(function(node){node.classList.remove('active');});
      doc.querySelectorAll('.page').forEach(function(node){node.classList.remove('show');});
      doc.getElementById('navEventResults').classList.add('active');
      doc.getElementById('pageEventResults').classList.add('show');
      render();
      return result;
    };

    model.render=render;
    model.getState=function(){return copy(state);};
  }

  if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',init);
  else setTimeout(init,0);
})(typeof window!=='undefined'?window:globalThis);

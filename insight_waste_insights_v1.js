/* 廃棄分析。ダッシュボードの廃棄カテゴリ・配色を共用する。 */
(function(){
  'use strict';
  if(window.__insightWasteInsightsV1)return;
  window.__insightWasteInsightsV1=true;
  var chart=null,pendingDonut=null,mode='amount',rankTab='share';

  function number(v){var n=Number(v);return Number.isFinite(n)&&n>0?n:0;}
  function yen(v){return '¥'+Math.round(v).toLocaleString('ja-JP');}
  function cats(){return typeof HAIKI_CATS==='undefined'?[]:HAIKI_CATS;}
  function colors(){return typeof HAIKI_COLORS==='undefined'?[]:HAIKI_COLORS;}
  function sums(rows){
    var totals=cats().map(function(){return 0;});
    (rows||[]).forEach(function(row){cats().forEach(function(cat,i){totals[i]+=number(row&&row.haiki&&row.haiki[cat]);});});
    return totals;
  }
  window.InsightWasteInsights={sumCategories:sums, summarize, refreshBreakdown, drawPendingDonut, updateDonutTheme};

  function context(){
    var year=String(editYear.haiki||''),month=editMonth.haiki||'',previousYear=String(Number(year)-1);
    var rows=store.data&&store.data[year]&&store.data[year][month]||[];
    var prevRows=store.data&&store.data[previousYear]&&store.data[previousYear][month]||null;
    var throughDay=null;
    if(typeof todayFY==='function'){
      var t=todayFY();if(String(t.fy)===year&&t.month===month)throughDay=t.day-1;
    }
    function kpi(y){return window.KPIEngine&&window.KPIEngine.getPeriod?window.KPIEngine.getPeriod(y,month,throughDay):null;}
    return {year:year,month:month,values:sums(throughDay==null?rows:rows.slice(0,throughDay)),previousYear:previousYear,
      current:kpi(year),previous:prevRows? kpi(previousYear):null,
      comparePrevious:prevRows?sums(throughDay==null?prevRows:prevRows.slice(0,throughDay)):null,
      throughDay:throughDay};
  }
  function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
  function legend(c){
    var root=document.getElementById('iwcLegend');if(!root)return;
    root.replaceChildren();var total=c.values.reduce(function(a,b){return a+b;},0);
    if(!total){root.appendChild(el('div','iwc-empty','データなし'));return;}
    var header=el('div','iwc-total');header.append(el('span','','合計'),el('strong','',yen(total)));root.appendChild(header);
    cats().forEach(function(cat,i){
      if(c.values[i]===0)return;
      var line=el('div','donut-leg'),dot=el('span','donut-dot iwc-donut-color-'+(i%8));
      var name=el('span','donut-name',cat);name.title=cat;
      var value=el('span','donut-val',mode==='amount'?yen(c.values[i]):(c.values[i]/total*100).toFixed(1)+'%');
      line.append(dot,name,value);root.appendChild(line);
    });
  }
  function donutTheme(canvas){
    if(!canvas.closest('#aiAnalysisPanel')||!document.documentElement.classList.contains('dark')){
      return {slice:'#fff',backgroundColor:'#fff',titleColor:'#111',bodyColor:'#666',borderColor:'#e8e8e8'};
    }
    var css=getComputedStyle(canvas);
    return {slice:css.getPropertyValue('--surface').trim(),backgroundColor:css.getPropertyValue('--surface3').trim(),
      titleColor:css.getPropertyValue('--text').trim(),bodyColor:css.getPropertyValue('--text2').trim(),
      borderColor:css.getPropertyValue('--border').trim()};
  }
  function updateDonutTheme(){
    if(!chart)return;
    var colors=donutTheme(chart.canvas),slice=colors.slice;
    delete colors.slice;
    chart.data.datasets[0].borderColor=slice;
    Object.assign(chart.options.plugins.tooltip,colors);
    chart.update('none');
  }
  function graph(c){
    var canvas=document.getElementById('iwcDonut');if(!canvas||typeof Chart==='undefined')return;
    if(chart){chart.destroy();chart=null;}
    var theme=donutTheme(canvas);
    chart=new Chart(canvas,{type:'doughnut',
      data:{labels:cats(),datasets:[{data:c.values,backgroundColor:colors(),borderColor:theme.slice,borderWidth:2,hoverOffset:4}]},
      options:{responsive:true,maintainAspectRatio:false,cutout:'68%',animation:{duration:300,animateRotate:true,animateScale:false},plugins:{legend:{display:false},tooltip:{backgroundColor:theme.backgroundColor,titleColor:theme.titleColor,bodyColor:theme.bodyColor,borderColor:theme.borderColor,borderWidth:1,padding:7,
        callbacks:{label:function(t){var total=t.chart.data.datasets[0].data.reduce(function(a,b){return a+b;},0);return t.label+': '+yen(t.parsed)+' ('+(total?t.parsed/total*100:0).toFixed(1)+'%)';}}}}}
    });
  }
  function text(id,value,cls){var n=document.getElementById(id);if(!n)return;n.textContent=value;n.classList.remove('up','down');if(cls)n.classList.add(cls);}
  function ranks(id,items,format,empty){
    var root=document.getElementById(id);if(!root)return;root.replaceChildren();
    if(!items.length){root.appendChild(el('div','iwc-empty',empty));return;}
    items.slice(0,3).forEach(function(item,i){
      var line=el('div','iwc-rank-line');var name=el('span','iwc-rank-name',(i+1)+'. '+item.name);name.title=item.name;
      var value=el('span','iwc-rank-value'+(item.increase?' up':''),format(item));
      if(item.increase)value.appendChild(el('span','iwc-increase-percent',' ('+item.displayPercent+')'));
      if(item.title)value.title=item.title;
      line.append(name,value);root.appendChild(line);
    });
  }
  function analysis(c){
    var total=c.values.reduce(function(a,b){return a+b;},0),now=c.current,amount=now?number(now.wasteYen):total;
    text('iwcWasteAmount',yen(amount));
    text('iwcWasteRate',now&&number(now.salesYen)>0?(amount/now.salesYen*100).toFixed(1)+'%':'—');
    var prevOK=!!(c.previous&&c.previous.inputDays>0),curOK=!!(now&&now.inputDays>0);
    var prev=prevOK?number(c.previous.wasteYen):0;
    var yoy=prevOK&&curOK&&prev>0?(amount-prev)/prev*100:null;
    text('iwcWasteYoy',yoy==null?'—':(yoy>0?'+':'')+yoy.toFixed(1)+'%',yoy>0?'up':yoy<0?'down':'');
    var note=c.throughDay!=null?'前年同月'+c.throughDay+'日までと比較':'前年同月比';
    if(c.throughDay===0)note='月初のため比較データ未確定';
    else if(!prevOK)note='前年の比較データなし';else if(prev===0)note='前年廃棄額0円：前年比算出不可';
    var subtitle=document.getElementById('iwcAnalysisSub');if(subtitle)subtitle.textContent=note;
    var leaders=cats().map(function(name,i){return {name:name,index:i,value:c.values[i]};})
      .filter(function(item){return item.value>0;}).sort(function(a,b){return b.value-a.value||a.index-b.index;});
    ranks('iwcShare',leaders,function(item){return (item.value/total*100).toFixed(1)+'%';},'データなし');
    var rising=[];
    if(prevOK&&curOK){rising=cats().map(function(name,i){
      var cur=c.values[i],old=c.comparePrevious[i],diff=cur-old;
      return {name:name,index:i,increase:true,diff:diff,
        title:'前年 '+yen(old)+' → 今年 '+yen(cur)+' / 増加額 '+yen(diff)+(old>0?' / 増加率 +'+(diff/old*100).toFixed(1)+'%':' / 前年0円：増加率算出不可'),
        displayAmount:'+'+yen(diff),displayPercent:old>0?'+'+(diff/old*100).toFixed(1)+'%':'前年0円'};
    }).filter(function(item){return item.diff>0;}).sort(function(a,b){return b.diff-a.diff||a.index-b.index;});}
    ranks('iwcIncrease',rising,function(item){return item.displayAmount;},c.throughDay===0?note:prevOK?(curOK?'増加カテゴリなし':'当年データなし'):'前年の比較データなし');
  }
  function summarize(rows,categories,year,month,dailyBudget,today){
    var days=new Date(year,month+1,0).getDate();
    var monthStart=new Date(year,month,1);
    var currentStart=new Date(today.getFullYear(),today.getMonth(),1);
    var period=monthStart<currentStart?'past':monthStart>currentStart?'future':'current';
    var throughDay=period==='past'?days:period==='current'?today.getDate()-1:0;
    var byDay=new Map((Array.isArray(rows)?rows:[]).filter(Boolean).map(row=>[Number(row.d),row]));
    var totals=categories.map(()=>Array(7).fill(0)),counts=Array(7).fill(0),total=0;
    for(var day=1;day<=throughDay;day++){
      var weekday=(getWeekday(String(year),month,day)+6)%7;
      counts[weekday]++;
      categories.forEach(function(category,index){
        var amount=number(byDay.get(day)?.haiki?.[category]);
        total+=amount;
        totals[index][weekday]+=amount;
      });
    }
    var monthlyBudget=number(dailyBudget)*days;
    var limit=period==='future'?0:number(monthlyBudget);
    var remainingDays=days-throughDay;
    var forecast=period==='current'&&total>0?total/throughDay*days:null;
    var actual=period==='past'&&!Number.isFinite(total)?0:total;
    var comparison=period==='past'?(actual>0?actual:null):forecast;
    var used=limit&&actual>0?actual/limit*100:null;
    return {period,throughDay,days,counts,total,forecast,budget:limit||null,
      gap:limit&&comparison!==null?comparison-limit:null,
      used:period==='past'&&!Number.isFinite(used)?null:used,
      remaining:limit&&total>0&&remainingDays>0?(limit-total)/remainingDays:null,
      averages:totals.map(values=>values.map((value,index)=>total>0&&counts[index]?value/counts[index]:null))};
  }

  function committedAnalysis(){
    var year=Number(editYear.haiki),month=MONTHS.indexOf(editMonth.haiki);
    if(!Number.isInteger(year)||year<1000||year>9999||month<0)return null;
    try{
      var committed;
      if(window.InsightIndexedDBCandidateV1?.isAdopted()){
        committed=window.InsightIndexedDBSalesInputPreviewV1?.readCommittedWaste(String(year),MONTHS[month],allStores.current);
      }else{
        var snapshot=window.InsightStorage.readSnapshot();
        var shop=snapshot.stores[allStores.current];
        if(shop)committed={rows:shop.data?.[year]?.[MONTHS[month]],budget:shop.haikibudget?.total};
      }
      return committed?summarize(committed.rows,cats(),year,month,committed.budget,new Date()):null;
    }catch(_){return null;}
  }

  function budgetUsage(used){
    var item=el('div','iwc-budget-usage');
    var valid=Number.isFinite(used)&&used>=0;
    var label=valid?used.toFixed(1)+'%':'—';
    item.dataset.tone=!valid?'unknown':used>=100?'red':used>=80?'orange':'green';
    var detail=el('dd');
    detail.append(el('span','iwc-budget-usage-value',label));
    if(valid){
      var progress=el('progress','iwc-budget-usage-track');
      progress.max=100;
      progress.value=Math.min(used,100);
      progress.setAttribute('aria-label','予算消化率');
      progress.setAttribute('aria-valuetext',label);
      detail.append(progress);
    }else{
      detail.firstElementChild.setAttribute('role','img');
      detail.firstElementChild.setAttribute('aria-label','未確定');
      var empty=el('span','iwc-budget-usage-track');
      empty.setAttribute('aria-hidden','true');
      detail.append(empty);
    }
    item.append(el('dt','','予算消化率'),detail);
    return item;
  }

  function renderForecast(panel,result){
    var title=el('h3','iwc-title iwc-forecast-title','廃棄予算');
    if(!result){panel.replaceChildren(title,el('p','iwc-panel-note','保存データを確認できません'));return;}
    var isPast=result.period==='past';
    var available=result.total>0&&(!isPast||Number.isFinite(result.total));
    var heading=isPast?'月間実績':result.forecast===null?'月末予測':'月末予測（未入力は0円扱い）';
    var main=isPast?(available?yen(result.total):'—'):(result.forecast===null?'—':yen(result.forecast));
    var stats=[[heading,main]];
    if(result.period!=='future'){
      stats.push(['月間予算',result.budget===null?'—':yen(result.budget)],
        ['予算との差',result.gap===null?'—':yen(result.gap),result.gap>0]);
    }
    if(result.period==='current'){
      stats.push(['残り1日当たり予算',result.remaining===null?'—':yen(Math.max(0,result.remaining)),result.remaining<0]);
    }
    var grid=el('dl','iwc-forecast-metrics');
    stats.forEach(function(stat){
      var item=el('div');
      item.append(el('dt','',stat[0]),el('dd',stat[2]?'iwc-budget-over':'',stat[1]));
      grid.append(item);
    });
    if(result.period!=='future')grid.append(budgetUsage(result.used));
    var note=result.period==='future'?'未来月の予測はありません。':!result.throughDay?'月初のため対象日がありません。':'';
    panel.replaceChildren(title,grid);
    if(note)panel.append(el('p','iwc-panel-note',note));
  }

  function renderWeekdays(panel,result){
    if(!result){panel.replaceChildren(el('p','iwc-panel-note','保存データを確認できません'));return;}
    var table=el('table','iwc-weekday-table'),head=table.createTHead().insertRow(),body=table.createTBody();
    var header=['分類','月','火','水','木','金','土','日'];
    header.forEach(function(label,index){
      var cell=el('th',index===6?'iwc-saturday':index===7?'iwc-sunday':'',label);
      cell.scope='col';
      head.append(cell);
    });
    table.createCaption().textContent=result.total>0?'曜日別平均（円・未入力は0円扱い）':'曜日別平均（円）';
    var maximum=Math.max(0,...result.averages.flat());
    cats().forEach(function(category,index){
      var row=body.insertRow();
      var label=el('th','',category);
      label.scope='row';
      row.append(label);
      result.averages[index].forEach(function(value){
        var cell=row.insertCell();
        cell.textContent=value===null?'—':Math.round(value).toLocaleString('ja-JP');
        if(value>0)cell.dataset.level=String(Math.ceil(4*value/maximum));
        if(value===null)cell.setAttribute('aria-label','未確定');
      });
    });
    panel.replaceChildren(table);
    if(!result.throughDay)panel.prepend(el('p','iwc-panel-note','対象日がありません。'));
  }

  function refreshBreakdown(){
    var card=document.querySelector('#iwcRow .iwc-analysis-pages');
    if(!card||card.dataset.page==='0'||currentNav!==4)return;
    var result=committedAnalysis();
    if(card.dataset.page==='1')renderForecast(card.querySelector('#iwcForecast'),result);
    else renderWeekdays(card.querySelector('#iwcWeekdays'),result);
  }

  function mountPages(card){
    var slide=card.querySelector('.iwc-slide-window');
    var pages=Array.from(slide.querySelectorAll('.iwc-analysis-page'));
    var buttons=Array.from(card.querySelectorAll('[data-iwc-page]'));
    var pageIndex=0,start=null;
    function select(index){
      if(index<0||index>=pages.length||index===pageIndex)return;
      if(pages[pageIndex].contains(document.activeElement))buttons[index].focus({preventScroll:true});
      pageIndex=index;
      card.dataset.page=String(index);
      pages.forEach(function(page,i){
        page.inert=i!==index;
        page.setAttribute('aria-hidden',String(i!==index));
      });
      buttons.forEach((button,i)=>button.setAttribute('aria-current',String(i===index)));
      refreshBreakdown();
    }
    buttons.forEach(function(button,index){
      button.addEventListener('click',()=>select(index));
      button.addEventListener('keydown',function(event){
        if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
        var target=index+(event.key==='ArrowLeft'?-1:1);
        if(!buttons[target])return;
        event.preventDefault();
        buttons[target].focus({preventScroll:true});
        select(target);
      });
    });
    slide.addEventListener('pointerdown',function(event){
      start=event.isPrimary&&event.button===0&&!event.target.closest('button,input,select,textarea,a')
        ?{id:event.pointerId,x:event.clientX,y:event.clientY}:null;
    });
    slide.addEventListener('pointercancel',()=>{start=null;});
    slide.addEventListener('pointerup',function(event){
      var point=start;
      start=null;
      if(!point||point.id!==event.pointerId)return;
      var dx=event.clientX-point.x,dy=event.clientY-point.y;
      if(Math.abs(dx)>=36&&Math.abs(dx)>Math.abs(dy)*1.5)select(pageIndex+(dx<0?1:-1));
    });
  }

  function drawPendingDonut(){
    if(!pendingDonut||!document.body.classList.contains('ai-analysis-open'))return;
    if(typeof pendingAIAnalysisRender!=='undefined'&&pendingAIAnalysisRender)return;
    var wrap=document.querySelector('#iwcRow .iwc-donut-wrap');
    if(!wrap||!wrap.offsetWidth||!wrap.offsetHeight)return;
    graph(pendingDonut);
    pendingDonut=null;
  }

  function mount(){
    var host=document.getElementById('aiInputAnalysisCards');
    if(!host)return false;
    if(document.getElementById('iwcRow'))return true;
    var row=el('div');row.id='iwcRow';
    row.innerHTML=`<section class="iwc-card" aria-label="廃棄内訳"><div class="iwc-head"><div><div class="iwc-title">廃棄内訳</div><div class="iwc-sub" id="iwcMonth">月合計（保存済み）</div></div><div class="iwc-switch"><button type="button" data-iwc-mode="amount" class="active">金額</button><button type="button" data-iwc-mode="percent">割合</button></div></div><div class="iwc-donut-inner"><div class="iwc-donut-wrap"><canvas id="iwcDonut" role="img" aria-label="カテゴリ別廃棄内訳"></canvas></div><div id="iwcLegend" class="iwc-legends"></div></div></section>
    <section class="iwc-card iwc-analysis-pages" aria-label="廃棄分析" data-page="0">
    <div class="iwc-slide-window"><div class="iwc-slide-track">
    <div class="iwc-analysis-page iwc-actual" id="iwcActual"><div class="iwc-head"><div class="iwc-title">廃棄分析</div><div class="iwc-sub" id="iwcAnalysisSub"></div></div><div class="iwc-kpis"><div class="iwc-kpi"><div class="iwc-kpi-label">廃棄額</div><div id="iwcWasteAmount" class="iwc-kpi-value">—</div></div><div class="iwc-kpi"><div class="iwc-kpi-label">廃棄率</div><div id="iwcWasteRate" class="iwc-kpi-value">—</div></div><div class="iwc-kpi"><div class="iwc-kpi-label">前年比</div><div id="iwcWasteYoy" class="iwc-kpi-value">—</div></div></div><div class="iwc-rank-grid"><div class="iwc-rank-tabs" role="tablist" aria-label="廃棄カテゴリのランキング"><button type="button" id="iwcShareTab" data-iwc-rank-tab="share" role="tab" aria-selected="true" aria-controls="iwcSharePanel" class="active">構成比 上位3カテゴリー</button><button type="button" id="iwcIncreaseTab" data-iwc-rank-tab="increase" role="tab" aria-selected="false" aria-controls="iwcIncreasePanel">廃棄額増加 上位3カテゴリー</button></div><div class="iwc-rank" id="iwcSharePanel" data-iwc-rank-panel="share" role="tabpanel" aria-labelledby="iwcShareTab"><div id="iwcShare" class="iwc-rank-lines"></div></div><div class="iwc-rank" id="iwcIncreasePanel" data-iwc-rank-panel="increase" role="tabpanel" aria-labelledby="iwcIncreaseTab" hidden><div id="iwcIncrease" class="iwc-rank-lines"></div></div></div></div>
    <div class="iwc-analysis-page" id="iwcForecast" inert aria-hidden="true"></div>
    <div class="iwc-analysis-page" id="iwcWeekdays" inert aria-hidden="true"></div>
    </div></div>
    <div class="iwc-page-dots" role="group" aria-label="廃棄分析の切り替え">
      <button type="button" data-iwc-page="0" aria-controls="iwcActual" aria-label="実績" aria-current="true"></button>
      <button type="button" data-iwc-page="1" aria-controls="iwcForecast" aria-label="月末予測" aria-current="false"></button>
      <button type="button" data-iwc-page="2" aria-controls="iwcWeekdays" aria-label="カテゴリー・曜日別" aria-current="false"></button>
    </div></section>`;
    row.hidden=true;host.append(row);
    mountPages(row.querySelector('.iwc-analysis-pages'));
    row.querySelectorAll('[data-iwc-mode]').forEach(function(button){button.addEventListener('click',function(){
      mode=button.dataset.iwcMode;
      row.querySelectorAll('[data-iwc-mode]').forEach(function(other){other.classList.toggle('active',other===button);});
      if(typeof editYear!=='undefined'&&editYear.haiki)legend(context());
    });});
    row.querySelectorAll('[data-iwc-rank-tab]').forEach(function(button){button.addEventListener('click',function(){
      rankTab=button.dataset.iwcRankTab;
      row.querySelectorAll('[data-iwc-rank-tab]').forEach(function(other){
        var active=other===button;other.classList.toggle('active',active);other.setAttribute('aria-selected',String(active));
      });
      row.querySelectorAll('[data-iwc-rank-panel]').forEach(function(panel){panel.hidden=panel.dataset.iwcRankPanel!==rankTab;});
    });});
    return true;
  }
  function refresh(){
    if(typeof store==='undefined'||typeof editYear==='undefined'||!editYear.haiki||!editMonth.haiki||!mount())return;
    var data=context(),subtitle=document.getElementById('iwcMonth');if(subtitle)subtitle.textContent=data.throughDay==null?data.month+' 月合計（保存済み）':'昨日まで（保存済み）';
    legend(data);analysis(data);refreshBreakdown();
    pendingDonut=data;
    requestAnimationFrame(drawPendingDonut);
  }
  if(window.InsightHooks){
    window.InsightHooks.on('input:table:after','waste-insights-table',function(ctx){if(ctx.args[0]==='haiki')refresh();},40);
    window.InsightHooks.on('input:save:after','waste-insights-save',function(ctx){if(ctx.args[0]==='haiki')refresh();},40);
  }
  if(typeof currentNav!=='undefined'&&currentNav===4)refresh();
})();
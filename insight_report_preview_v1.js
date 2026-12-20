/* Saved-point deterministic report. No writes, models, remote requests or raw-data logs. */
(function(root){
  'use strict';
  if(root.InsightReportPreview||!root.document)return;
  var doc=root.document,dialog,button,form,message,body,heading,result,resultTitle,resultSummary,details,host=null,sequence=0,tickets=new Map(),lastDay=null;
  var fields={},detailText='';
  // Reviewed public calendar from insight-ai-lab d732aa5; no runtime fetch.
  var CALENDAR_VERSION="cao-table-2026-2027-20261021-0b2cdf75cf19";
  var calendarPackage=/* reviewed-calendar:start */{
  "format": "jp-holiday-package-v1",
  "version": "cao-table-2026-2027-20261021-0b2cdf75cf19",
  "converter_version": "calendar-build-v1",
  "verified": true,
  "checked_at": "2026-10-21",
  "source": {
    "url": "https://www8.cao.go.jp/chosei/shukujitsu/gaiyou.html",
    "representation": "reviewed-page-table-transcription",
    "original_bytes_sha256": null,
    "capture_sha256": "0b2cdf75cf19e3318a4a972c30c79e7c8362dfc7cb13fc0ae49c8d949e6e1761",
    "retrieved_at": "2026-10-21",
    "reviewer": "Codex-page-table-cross-check"
  },
  "coverage": [
    {
      "start": "2026-01-01",
      "end": "2026-12-31"
    },
    {
      "start": "2027-01-01",
      "end": "2027-12-31"
    }
  ],
  "holidays": [
    {
      "day": "2026-01-01",
      "name": "元日"
    },
    {
      "day": "2026-01-12",
      "name": "成人の日"
    },
    {
      "day": "2026-02-11",
      "name": "建国記念の日"
    },
    {
      "day": "2026-02-23",
      "name": "天皇誕生日"
    },
    {
      "day": "2026-03-20",
      "name": "春分の日"
    },
    {
      "day": "2026-04-29",
      "name": "昭和の日"
    },
    {
      "day": "2026-05-03",
      "name": "憲法記念日"
    },
    {
      "day": "2026-05-04",
      "name": "みどりの日"
    },
    {
      "day": "2026-05-05",
      "name": "こどもの日"
    },
    {
      "day": "2026-05-06",
      "name": "休日"
    },
    {
      "day": "2026-07-20",
      "name": "海の日"
    },
    {
      "day": "2026-08-11",
      "name": "山の日"
    },
    {
      "day": "2026-09-21",
      "name": "敬老の日"
    },
    {
      "day": "2026-09-22",
      "name": "休日"
    },
    {
      "day": "2026-09-23",
      "name": "秋分の日"
    },
    {
      "day": "2026-10-12",
      "name": "スポーツの日"
    },
    {
      "day": "2026-11-03",
      "name": "文化の日"
    },
    {
      "day": "2026-11-23",
      "name": "勤労感謝の日"
    },
    {
      "day": "2027-01-01",
      "name": "元日"
    },
    {
      "day": "2027-01-11",
      "name": "成人の日"
    },
    {
      "day": "2027-02-11",
      "name": "建国記念の日"
    },
    {
      "day": "2027-02-23",
      "name": "天皇誕生日"
    },
    {
      "day": "2027-03-21",
      "name": "春分の日"
    },
    {
      "day": "2027-03-22",
      "name": "休日"
    },
    {
      "day": "2027-04-29",
      "name": "昭和の日"
    },
    {
      "day": "2027-05-03",
      "name": "憲法記念日"
    },
    {
      "day": "2027-05-04",
      "name": "みどりの日"
    },
    {
      "day": "2027-05-05",
      "name": "こどもの日"
    },
    {
      "day": "2027-07-19",
      "name": "海の日"
    },
    {
      "day": "2027-08-11",
      "name": "山の日"
    },
    {
      "day": "2027-09-20",
      "name": "敬老の日"
    },
    {
      "day": "2027-09-23",
      "name": "秋分の日"
    },
    {
      "day": "2027-10-11",
      "name": "スポーツの日"
    },
    {
      "day": "2027-11-03",
      "name": "文化の日"
    },
    {
      "day": "2027-11-23",
      "name": "勤労感謝の日"
    }
  ],
  "content_sha256": "6c66c7253f57d8af7e6ff5d66a633044df3629e357f968d7a7cff4153d2517bc"
}/* reviewed-calendar:end */;
  function calendarFor(requestText){
    var requested=JSON.parse(requestText);
    return root.InsightReport.selectCalendar(calendarPackage,{start:requested.quantity_reference.start,
      end:requested.quantity_reference.end,as_of:requested.as_of},CALENDAR_VERSION);
  }
  // recorded-comparison:start
  // Captured configured-host totals already share store, metric units and whole-store scope.
  // This computes recorded differences only; it never marks comparable conditions as confirmed.
  function recordedRows(report){
    var names={sales:'売上',waste:'廃棄金額',customers:'客数'},units={sales:'円',waste:'円',customers:'人'};
    var rows=[];
    function signed(n){return (n>0n?'+':'')+n.toString();}
    function percent(delta,base){
      if(base===0n)return '算出できません（比較期間の値が0）';
      var magnitude=delta<0n?-delta:delta;
      var hundredths=(magnitude*20000n+base)/(base*2n);
      var digits=(hundredths%100n).toString().padStart(2,'0').replace(/0+$/,'');
      return (hundredths===0n?'':delta<0n?'-':'+')+(hundredths/100n).toString()+(digits?'.'+digits:'')+'%';
    }
    report.kpis.forEach(function(k){
      var reasons=[],unit=units[k.metric];
      [['当期',k.current],['比較期間',k.reference]].forEach(function(pair){
        var v=pair[1];
        if(v.unknown_zero)reasons.push(pair[0]+'の保存値0の入力状態が不明');
        if(v.entered!==v.expected||v.value===null)reasons.push(pair[0]+'の全対象日の入力確認が未完了');
      });
      if(k.current.expected!==k.reference.expected)reasons.push('対象日数が異なる');
      if(k.reason==='scope_mismatch')reasons.push('集計範囲が異なる');
      if(reasons.length){rows.push({metric:k.metric,held:true,text:names[k.metric]+'：保留。'+reasons.join('。')+'。'});return;}
      if(!unit||![k.current.value,k.reference.value].every(function(v){return Number.isSafeInteger(v)&&v>=0;}))
        throw Error('invalid_recorded_total');
      var current=BigInt(k.current.value),reference=BigInt(k.reference.value),delta=current-reference;
      rows.push({metric:k.metric,held:false,delta:delta,base:reference,rate:reference===0n?null:percent(delta,reference),text:names[k.metric]+'：当期'+current.toString()+unit+'／比較期間'+reference.toString()+unit+
        '。差 '+signed(delta)+unit+'（'+(delta<0n?'減少':delta>0n?'増加':'差なし')+'）、増減率 '+percent(delta,reference)+'。'});
    });
    return rows;
  }
  function recordedComparison(report){
    return ['保存値の単純比較（条件差の調整なし）',
      '同一店舗・全体集計の保存値の差です。曜日・祝日・イベント等の条件差は調整していません。増減率は比較期間を基準に小数第2位まで四捨五入します。']
      .concat(recordedRows(report).map(function(row){return '・'+row.text;})).join('\n');
  }
  function recordedFocus(report){
    var rows=recordedRows(report),metrics=['sales','waste','customers'];
    var candidates=report.lines.filter(function(line){
      if(line.rank===null)return false;
      return !rows.some(function(row){return !row.held&&(line.key===row.metric+'.gap'||line.key===row.metric+'.change');});
    }).map(function(line){
      return {key:line.key,text:line.text,evidence_ids:line.evidence_ids.slice(),rank:line.rank,
        selection_reason:line.kind==='GAP'?'不足情報を優先':'既存の実験用ルール'};
    });
    var threshold=report.rules.relative_threshold;
    rows.forEach(function(row){
      if(row.held||row.delta===0n)return;
      var magnitude=row.delta<0n?-row.delta:row.delta;
      if(row.base!==0n&&magnitude*BigInt(threshold.denominator)<BigInt(threshold.numerator)*row.base)return;
      var adverse=row.metric==='waste'?row.delta>0n:row.delta<0n;
      var kpi=report.kpis.find(function(k){return k.metric===row.metric;});
      candidates.push({key:row.metric+'.recorded-change',text:row.text,evidence_ids:Array.from(new Set(kpi.current.evidence_ids.concat(kpi.reference.evidence_ids))),
        rank:[adverse?1:2,metrics.indexOf(row.metric),{numerator:(row.base===0n?0n:-magnitude).toString(),denominator:(row.base||1n).toString()}],
        selection_reason:adverse?'保存値の悪化方向の変化を優先':'保存値の改善方向の変化を表示'});
    });
    function compare(a,b){
      var left=BigInt(a.numerator)*BigInt(b.denominator),right=BigInt(b.numerator)*BigInt(a.denominator);
      return left<right?-1:left>right?1:0;
    }
    candidates.sort(function(a,b){return a.rank[0]-b.rank[0]||a.rank[1]-b.rank[1]||compare(a.rank[2],b.rank[2])||
      (a.key<b.key?-1:a.key>b.key?1:0);});
    var selected=candidates.slice(0,report.rules.focus_limit);
    var status=selected.length?'注目候補あり':rows.some(function(row){return row.held;})?'保存値の単純比較を保留':
      rows.every(function(row){return row.delta===0n;})?'保存値の単純比較で3指標は差なし':'保存値の変化は実験用閾値未満';
    return {status:status,selected:selected};
  }
  function renderPreview(report,text){
    var original=text.split('\n'),boundary=original.indexOf('確認情報（非選択も全件保持）');
    if(original[3]!=='注目項目（実験用の優先ルール）'||boundary<4)throw Error('report_display_contract_changed');
    var focus=recordedFocus(report);
    var output=original.slice(0,2).concat(['状態：'+focus.status,'注目項目（実験用の優先ルール）',
      '保存値の単純差を含みます。曜日・祝日・イベント等の条件差は未調整です。']);
    output=output.concat(focus.selected.length?focus.selected.map(function(line){return '・'+line.text+'（選択理由：'+line.selection_reason+'）';}):
      ['注目候補なし。数合わせの項目は作成していません。'],original.slice(boundary));
    text=output.join('\n');
    report.kpis.forEach(function(k){
      if(k.reason==='conditions_unconfirmed'){
        var name={sales:'売上',waste:'廃棄金額',customers:'客数'}[k.metric];
        text=text.split('\n・'+name+'の増減は判定できません。').join('\n・'+name+'の同条件比較は保留します。');
      }
    });
    return text;
  }
  // recorded-comparison:end
  // comparison-details:start
  // Descriptive observations only; never authorizes comparison or changes the report.
  function comparisonDetails(raw,requestText,report){
    var snapshot=JSON.parse(raw),requested=JSON.parse(requestText),labels={sales:'売上',waste:'廃棄金額',customers:'客数'};
    var weekdays=['日','月','火','水','木','金','土'];
    function dates(period){
      var result=[],d=period.start;
      for(var i=0;i<366&&d<=period.end;i++,d=shift(d,1))result.push(d);
      if(!result.length||result[result.length-1]!==period.end)throw Error('report_period_invalid');
      return result;
    }
    var currentDates=dates(requested.period),referenceDates=dates(requested.reference);
    function counts(ds){var n=[0,0,0,0,0,0,0];ds.forEach(function(d){n[new Date(d+'T12:00:00Z').getUTCDay()]++;});return n;}
    function describe(n){return n.map(function(v,i){return v?weekdays[i]+'曜'+v+'日':'';}).filter(Boolean).join('・')||'該当日なし';}
    function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
    function calendar(period){
      return root.InsightReport.selectCalendar(calendarPackage,{start:period.start,end:period.end,as_of:requested.as_of},CALENDAR_VERSION);
    }
    function holidayCounts(selected,ds){
      if(!selected.calendar)return null;
      return counts(ds.filter(function(d){return selected.calendar.holidays.indexOf(d)!==-1;}));
    }
    function calendarReason(selected){
      var reasons={calendar_after_as_of:'基準日時点では資料未確認',calendar_out_of_range:'資料の確認範囲外',
        calendar_unverified:'資料未確認',calendar_range_too_large:'資料の選択範囲上限超過'};
      return reasons[selected.reason]||'資料未確認';
    }
    function eventCounts(){
      var store=snapshot.stores[requested.store_id],management=snapshot.eventManagement;
      if(!management||!Object.prototype.hasOwnProperty.call(store,'events'))return null;
      var ids=new Set(),records=[],types=['sale','campaign','nearby','special','environment','equipment','staff','bulk','other'];
      function validDay(d){return typeof d==='string'&&!d.startsWith('0000')&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&shift(d,0)===d;}
      try{
        for(var pair of [['global',management.events],['store',store.events]]){
          if(!Array.isArray(pair[1])||pair[1].length>2000)return null;
          for(var e of pair[1]){
            if(!e||typeof e!=='object'||Array.isArray(e)||typeof e.id!=='string'||!e.id.length||e.id.length>100||
              /[\p{C}\p{Zl}\p{Zp}\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/u.test(e.id)||ids.has(e.id)||e.scope!==pair[0]||types.indexOf(e.type)===-1||
              (['sale','campaign'].indexOf(e.type)!==-1?e.scope!=='global':e.type!=='other'&&e.scope!=='store')||
              !validDay(e.startDate)||!validDay(e.endDate)||e.startDate>e.endDate)return null;
            ids.add(e.id);records.push(e);
          }
        }
      }catch(_){return null;}
      return [requested.period,requested.reference].map(function(period){
        return records.filter(function(e){return e.startDate<=period.end&&e.endDate>=period.start;}).length;
      });
    }
    var out=[recordedComparison(report),'比較条件の確認（同条件での比較は未確認）',
      '・比較期間：'+requested.reference.start+'〜'+requested.reference.end+'。'];
    report.kpis.forEach(function(k){
      var notes=[];
      [['当期',k.current],['比較期間',k.reference]].forEach(function(pair){
        var value=pair[1];
        notes.push(pair[0]+'の入力済み確認'+value.entered+'日／対象'+value.expected+'日');
        if(value.unknown_zero)notes.push(pair[0]+'の保存値0は'+value.unknown_zero+'日分の入力状態が不明');
        if(value.entered<value.expected)notes.push(pair[0]+'は全対象日の入力確認が未完了');
      });
      if(k.current.expected!==k.reference.expected)notes.push('対象日数に違いあり');
      out.push('・'+labels[k.metric]+'：'+notes.join('。')+'。');
    });
    var c=counts(currentDates),r=counts(referenceDates);
    out.push('・曜日構成：'+(same(c,r)?'一致':'違いあり')+'。当期 '+describe(c)+'／比較期間 '+describe(r)+'。');
    var cc=calendar(requested.period),rc=calendar(requested.reference);
    var ch=holidayCounts(cc,currentDates),rh=holidayCounts(rc,referenceDates);
    if(ch&&rh)out.push('・祝日構成（曜日別）：'+(same(ch,rh)?'一致':'違いあり')+'。当期 '+describe(ch)+'／比較期間 '+describe(rh)+'。');
    else out.push('・祝日構成：未確認。当期 '+(ch?'資料確認済み':calendarReason(cc))+'／比較期間 '+(rh?'資料確認済み':calendarReason(rc))+'。');
    out.push('・祝日資料：'+CALENDAR_VERSION+'。確認日 '+calendarPackage.checked_at+'。');
    var events=eventCounts();
    out.push(events?'・イベント登録：当期 '+(events[0]?events[0]+'件の登録あり':'登録なし')+'／比較期間 '+
      (events[1]?events[1]+'件の登録あり':'登録なし')+'。実際の開催有無や登録条件の同等性は未確認。':
      '・イベント登録：未確認。資料が不足しているか、登録内容を確認できません。');
    out.push('・集計定義：未確認。集計上の範囲名は全体ですが、両期間で定義が変わっていないことを確認する資料は未接続です。',
      '・営業時間・価格などの条件：未確認。曜日や祝日構成の一致だけで、比較条件全体を確認済みにはしません。');
    return out.join('\n');
  }
  // comparison-details:end
  // report-scope:start
  function scopeSavedReportText(raw,requestText){
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
    const need=(ok,code)=>{if(!ok)throw Error(code);};
    const STORE_ERROR='report_storage_unavailable';
    function iso(d){
      need(typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!d.startsWith('0000')&&shift(d,0)===d,'report_period_invalid');
      return d;
    }
    function days(p){
      need(object(p),'report_period_invalid');iso(p.start);iso(p.end);
      const out=[];
      for(let d=p.start;d<=p.end&&out.length<366;d=shift(d,1))out.push(d);
      need(out.at(-1)===p.end,'report_period_invalid');
      return out;
    }
    // JSON.parse alone silently accepts duplicate object keys. Scan keys first,
    // with the same depth/node bounds as the independent-copy boundary.
    function parseSaved(raw,wide){
      need(typeof raw==='string'&&raw.length>0&&raw.length<=(wide?25*1024*1024:2000000),wide?'report_source_limit':'invalid_saved_text');
      let at=0,nodes=0;
      const primitive=/(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)/y;
      const ws=()=>{while(at<raw.length&&/[\x20\t\r\n]/.test(raw[at]))at++;};
      function string(){
        const start=at;need(raw[at++]==='"','invalid_saved_json');
        while(at<raw.length){
          const c=raw[at++];
          if(c==='"')return JSON.parse(raw.slice(start,at));
          if(c==='\\')at++;
        }
        need(false,'invalid_saved_json');
      }
      function value(depth){
        need(depth<=32&&++nodes<=(wide?2000000:100000),'saved_data_limit');ws();
        if(raw[at]==='{'){
          at++;ws();const keys=new Set();
          if(raw[at]==='}'){at++;return;}
          while(at<raw.length){
            ws();const key=string();
            need(!keys.has(key),'duplicate_saved_key');keys.add(key);
            need(!['__proto__','constructor','prototype'].includes(key),'unsafe_object_key');
            ws();need(raw[at++]===':','invalid_saved_json');value(depth+1);ws();
            if(raw[at]==='}'){at++;return;}
            need(raw[at++ ]===',','invalid_saved_json');
          }
          need(false,'invalid_saved_json');
        }else if(raw[at]==='['){
          at++;ws();if(raw[at]===']'){at++;return;}
          while(at<raw.length){
            value(depth+1);ws();if(raw[at]===']'){at++;return;}
            need(raw[at++]===',','invalid_saved_json');
          }
          need(false,'invalid_saved_json');
        }else if(raw[at]==='"')string();
        else{
          primitive.lastIndex=at;const match=primitive.exec(raw);
          need(match,'invalid_saved_json');at=primitive.lastIndex;
          if(/^-?[0-9]/.test(match[0]))need(Number.isFinite(Number(match[0])),'invalid_numeric_value');
        }
      }
      value(0);ws();need(at===raw.length,'invalid_saved_json');
      return JSON.parse(raw);
    }

    // A large saved snapshot may contain unrelated stores, years and daily input.
    // Keep validation-relevant shapes, original daily indexes, and whole-month
    // history for the historical trip resolver. This does not mutate the source.

    if(typeof raw==='string'&&raw.length<=2000000)return raw;
    const src=parseSaved(raw,true),r=parseSaved(requestText);
    const metricDays=days(r.period).concat(days(r.reference));
    const qdays=new Set(days(r.quantity_reference).concat(iso(r.quantity_day)));
    iso(r.as_of);
    const qmonths=new Set([...qdays].map(d=>d.slice(0,7)).filter(m=>m!==r.as_of.slice(0,7)));
    const metricMonths=new Map();
    for(const d of metricDays){
      const m=d.slice(0,7);
      if(!metricMonths.has(m))metricMonths.set(m,new Set());
      metricMonths.get(m).add(String(Number(d.slice(8))));
    }
    function pick(o,keys){return object(o)?Object.fromEntries(keys.filter(k=>own(o,k)).map(k=>[k,o[k]])):o;}
    function replace(o,k,v){if(object(o)&&own(o,k))o[k]=v;}
    function events(list){
      return Array.isArray(list)?list.map(e=>pick(e,['id','scope','type','startDate','endDate'])):list;
    }
    function categories(list){
      return Array.isArray(list)?list.map(c=>pick(c,c?.id===r.category_id?['id','name','activeTrips']:['id'])):list;
    }
    function byDate(saved,sales){
      if(!object(saved))return saved;
      // Retain the keys, including invalid keys, for existing count/date validation.
      return Object.fromEntries(Object.entries(saved).map(([d,v])=>[d,
        qdays.has(d)||(sales&&qmonths.has(d.slice(0,7)))?pick(v,[r.category_id]):{}]));
    }
    need(object(src)&&object(src.stores)&&own(src.stores,r.store_id),STORE_ERROR);
    const snapshot=pick(src,['schemaVersion','eventManagement','salesCountManagement']);
    snapshot.stores=Object.fromEntries(Object.entries(src.stores).map(([id,o])=>{
      if(id!==r.store_id)return [id,pick(o,['name'])];
      const shop=pick(o,['name','years','events','tripHistoryOverrides','salesCounts','wasteCounts','data']);
      if(!object(shop))return [id,shop];
      replace(shop,'events',events(shop.events));
      replace(shop,'salesCounts',byDate(shop.salesCounts,true));
      replace(shop,'wasteCounts',byDate(shop.wasteCounts,false));
      if(object(shop.data)){
        const data=Object.create(null);
        for(const [ym,selected] of metricMonths){
          const y=ym.slice(0,4),key=Number(ym.slice(5))+'月';
          if(!own(shop.data,y))continue;
          const savedYear=shop.data[y];
          if(!object(savedYear)){data[y]=savedYear;continue;}
          if(!own(savedYear,key))continue;
          const rows=savedYear[key];
          if(!own(data,y))data[y]=Object.create(null);
          data[y][key]=Array.isArray(rows)?rows.map(row=>pick(row,selected.has(String(row?.d))?
            ['d','売上','客数','廃棄金額','haiki','weather']:['d'])):rows;
        }
        shop.data=data;
      }
      return [id,shop];
    }));
    snapshot.eventManagement=pick(snapshot.eventManagement,['events']);
    replace(snapshot.eventManagement,'events',events(snapshot.eventManagement?.events));
    snapshot.salesCountManagement=pick(snapshot.salesCountManagement,['categories']);
    replace(snapshot.salesCountManagement,'categories',categories(snapshot.salesCountManagement?.categories));
    const scoped=JSON.stringify(snapshot);
    need(scoped.length<=2000000,'report_size_limit');
    return scoped;
  }
  // report-scope:end
  function node(tag,text,className){
    var n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;
  }
  function day(){
    var d=new Date(Date.now()+9*3600000);return d.toISOString().slice(0,10);
  }
  function shift(iso,n){return new Date(Date.parse(iso+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);}
  function key(){return typeof SK!=='undefined'?SK:root.SK;}
  var adoptedSource=null,sourceRequest=0;
  function usesIndexedDB(){return root.InsightIndexedDBCandidateV1?.isAdopted()===true;}
  async function refreshSource(){
    var token=++sourceRequest;
    adoptedSource=null;
    var source;
    try{source=await root.InsightIndexedDBSalesInputPreviewV1?.readCommittedView?.();}
    catch(error){
      if(token!==sourceRequest)return false;
      throw Error(error.message==='The committed snapshot has changed'?'report_storage_unstable':'report_storage_unavailable');
    }
    if(token!==sourceRequest)return false;
    if(!source)throw Error('report_storage_unavailable');
    adoptedSource={revision:source.revision,raw:root.InsightStorage.serialize(source.snapshot)};
    return true;
  }
  function saved(){return usesIndexedDB()?adoptedSource?.raw:root.localStorage.getItem(key());}
  function storageState(){
    if(usesIndexedDB()){
      if(!adoptedSource)throw Error('report_storage_unavailable');
      return adoptedSource;
    }
    if(root.localStorage.getItem('insight_indexeddb_adoption_v1')!==null||
      root.InsightStorage?.snapshotWritesHeld?.())throw Error('report_storage_unstable');
    if(!root.InsightStorage||typeof root.InsightStorage.reportState!=='function')throw Error('report_storage_unavailable');
    var s=root.InsightStorage.reportState();
    if(s.pending||s.held||s.conflict)throw Error('report_storage_unstable');
    return s;
  }
  function renderSummary(report,r){
    const names={sales:'売上',customers:'客数',waste:'廃棄金額'};
    const units={sales:'円',customers:'人',waste:'円'};
    const metrics=['sales','customers','waste'];
    const rows=recordedRows(report),cards=node('dl',undefined,'irp-metrics');
    const format=(n,unit)=>n.toLocaleString('ja-JP')+unit;
    const range=p=>p.start===p.end?p.start:p.start+'〜'+p.end;
    function pair(parent,label,value){
      const entry=node('div');entry.append(node('dt',label),node('dd',value));parent.append(entry);
    }
    for(const metric of metrics){
      const row=rows.find(item=>item.metric===metric);
      pair(cards,names[metric],row.held?'比較不可':row.rate??'算出不可');
      if(!row.held&&row.rate===null)cards.lastElementChild.append(node('small','比較期間が0'));
    }
    const table=node('table',undefined,'irp-table');
    table.append(node('caption','期間別の実績'));
    const thead=node('thead'),tr=node('tr'),tbody=node('tbody');
    for(const label of ['指標','対象期間','比較期間']){
      const th=node('th',label);th.scope='col';tr.append(th);
    }
    thead.append(tr);table.append(thead,tbody);
    for(const metric of metrics){
      const k=report.kpis.find(item=>item.metric===metric);
      const row=node('tr'),th=node('th',names[metric]);th.scope='row';row.append(th);
      for(const v of [k.current,k.reference])
        row.append(node('td',!v.unknown_zero&&v.value!==null?format(v.value,units[metric]):'未確定'));
      tbody.append(row);
    }
    const quantities=node('section',undefined,'irp-result-quantities');
    const categoryTitle=node('h4','カテゴリー別の販売数');
    const categoryName=fields.category.selectedOptions[0].textContent;
    const counts=node('dl',undefined,'irp-metrics irp-quantity-metrics');
    const average=report.weekday.value;
    let averageText='算出不可';
    if(average){
      const n=BigInt(average.numerator),d=BigInt(average.denominator);
      if(d===1n)averageText=format(n,'個');
      else{
        // Match the detailed report's rounding to the nearest hundredth, ties to even.
        let q=n*100n/d;
        const rem=n*100n%d;
        if(rem*2n>d||(rem*2n===d&&q%2n===1n))q++;
        averageText='約'+(q/100n).toLocaleString('ja-JP')+'.'+String(q%100n).padStart(2,'0')+'個';
      }
    }
    pair(counts,'日合計',report.daily.value===null?'未確定':format(report.daily.value,'個'));
    counts.lastElementChild.append(node('small',r.quantity_day));
    pair(counts,'通常平日の平均販売数',averageText);
    counts.lastElementChild.append(node('small',range(r.quantity_reference)));
    quantities.append(categoryTitle,node('p',categoryName,'irp-result-context'),counts);
    resultSummary.append(node('p',report.store,'irp-result-context'),
      node('p','保存値の増減率（条件差の調整なし）','irp-result-context'),cards,
      node('p','対象：'+range(r.period)+' ／ 比較：'+range(r.reference),'irp-result-context'),table,quantities);
  }
  function resetResult(){
    if(!result)return;
    result.hidden=true;details.open=false;resultSummary.replaceChildren();
  }
  function paint(){
    var state=host?host.getState():null;
    if(!state||state.status!=='ready'){detailText='';resetResult();}
    var text=state&&state.status==='ready'?renderPreview(state.report,state.text):'';
    body.textContent=text+(text&&detailText?'\n'+detailText:'');
  }
  function invalidate(text){
    sourceRequest++;
    detailText='';
    if(host)host.invalidate();
    if(body)paint();
    if(heading)heading.textContent='';
    if(message&&dialog&&dialog.open)message.textContent=text||'内容が変わりました。条件を確認して生成し直してください。';
  }
  function clearHost(){sourceRequest++;adoptedSource=null;detailText='';if(host)host.close();host=null;tickets.clear();if(body)body.textContent='';if(heading)heading.textContent='';resetResult();}
  function addGroup(id,label){
    var group=node('section',undefined,'irp-group'),title=node('h3',label);
    title.id='irp-group-'+id;group.setAttribute('role','group');group.setAttribute('aria-labelledby',title.id);
    group.append(title);form.append(group);return group;
  }
  function addField(group,id,label,type){
    var wrap=node('label',undefined,'irp-field'),title=node('span',label),input=node(type==='select'?'select':'input');
    input.id='irp-'+id;input.name=id;if(type!=='select')input.type=type;
    input.required=true;fields[id]=input;wrap.append(title,input);group.append(wrap);return input;
  }
  function option(select,value,label){var o=node('option',label);o.value=value;select.append(o);}
  function masters(value){
    return {stores:Object.entries(value.stores).map(([id,shop])=>({id,name:shop?.name})),
      categories:value.salesCountManagement.categories.map(c=>({id:c?.id,name:c?.name}))};
  }
  function showOptions(select,items,prompt){
    select.replaceChildren();option(select,'',prompt);
    items.forEach(item=>{
      if(typeof item?.id==='string'&&item.id&&typeof item.name==='string'&&item.name)
        option(select,item.id,item.name);
    });
  }
  function catalog(){
    var list;
    if(usesIndexedDB())list=root.InsightIndexedDBSalesInputPreviewV1?.readReportCatalog?.();
    else{
      var revision=storageState().revision;
      // Legacy storage keeps both masters inside a single confirmed JSON value.
      var raw=saved();
      if(typeof raw!=='string')throw Error('report_storage_unavailable');
      list=masters(JSON.parse(raw));
      if(storageState().revision!==revision||raw!==saved())throw Error('report_storage_unstable');
    }
    if(!list)throw Error('report_storage_unavailable');
    showOptions(fields.store,list.stores,'店舗を選択');
    showOptions(fields.category,list.categories,'カテゴリーを選択');
    var selected=doc.getElementById('storeSel');
    fields.store.value=selected&&list.stores.some(s=>s.id===selected.value)?selected.value:'';
    if(fields.store.options.length<2||fields.category.options.length<2)throw Error('report_empty_catalog');
  }
  function checkSelection(select,items){
    var matches=items.filter(item=>item.id===select.value);
    if(matches.length!==1||matches[0].name!==select.selectedOptions[0]?.textContent)
      throw Error('report_catalog_changed');
  }
  function checkReportInputs(){
    if(!fields.store.value)throw Error('report_store_required');
    if(!fields.category.value)throw Error('report_category_required');
    const bad=message=>{throw {reportInputMessage:message};};
    function date(field,label){
      const value=fields[field].value;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000')||!fields[field].validity.valid||
         !Number.isFinite(Date.parse(value+'T00:00:00Z'))||shift(value,0)!==value)
        bad(label+'に有効な日付を入力してください。');
      return value;
    }
    function range(startField,endField,label){
      const start=date(startField,label+'・開始日'),end=date(endField,label+'・終了日');
      if(end<start)bad(label+'の終了日は開始日以降にしてください。');
      if(Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z')>365*86400000)bad(label+'は366日以内にしてください。');
      return {start,end};
    }
    // Report only our own static messages; never show raw dates, data or exceptions.
    try{
      const target=range('start','end','対象期間');
      if(target.end>day())bad('対象期間の終了日は今日以前にしてください。');
      const comparison=range('referenceStart','referenceEnd','比較期間');
      if(comparison.end>=target.start)bad('比較期間の終了日は、対象期間の開始日より前にしてください。');
      const quantityDay=date('quantityDay','参照する日付');
      if(quantityDay<target.start||quantityDay>target.end)bad('「参照する日付」は対象期間内の日付を選んでください。');
      const average=range('quantityStart','quantityEnd','通常平日の平均販売数');
      if(average.end>=target.start)bad('「通常平日の平均販売数・終了日」は、対象期間の開始日より前にしてください。');
    }catch(error){
      if(!error?.reportInputMessage)throw error;
      return error.reportInputMessage;
    }
    return '';
  }
  function checkReportYears(snapshot,request){
    const years=snapshot.stores[request.store_id]?.years;
    if(!Array.isArray(years))return;
    const labels=[['period','対象期間'],['reference','比較期間'],['quantity_reference','通常平日の平均販売数の期間']];
    for(const [key,label] of labels){
      const {start,end}=request[key];
      for(let y=Number(start.slice(0,4));y<=Number(end.slice(0,4));y++){
        if(!years.includes(String(y).padStart(4,'0')))
          return label+'に、選択した店舗で登録されていない年が含まれています。登録済みの年を選んでください。';
      }
    }
    return '';
  }
  function reason(error){
    switch(error?.message){
      case 'report_empty_catalog':return '保存済みの店舗または販売数のカテゴリーの候補がありません。登録内容を確認してください。';
      case 'report_store_required':return '対象店舗を選んでください。';
      case 'report_category_required':return '販売数のカテゴリーを選んでください。';
      case 'report_conditions_required':return '入力されていない項目か、形式の合わない項目があります。';
      case 'report_conditions_changed':return '生成中に入力条件または保存状態が変わったため、報告を生成できません。もう一度生成してください。';
      case 'report_period_invalid':return '日付の範囲が正しくありません。期間と参照する日付を確認してください。';
      case 'saved_data_limit':return '保存データの件数が読み取り上限を超えています。';
      case 'invalid_saved_text':
      case 'invalid_saved_json':
      case 'duplicate_saved_key':
      case 'unsafe_object_key':
      case 'invalid_numeric_value':return '保存データの形式を確認できないため、集計できません。';
      case 'report_capture_rejected':return '保存データを集計できませんでした。詳しい原因は特定できませんでした。';
      case 'report_catalog_changed':return '店舗またはカテゴリーの登録内容が変わりました。報告を開き直して選択してください。';
      case 'report_size_limit':return '報告を生成できません。選択範囲のデータが集計上限（200万文字相当）を超えています。期間を短くしてください。';
      case 'report_source_limit':return '保存データ全体が読み取り上限を超えているため、定型報告を作成できません。';
      case 'report_storage_unstable':return '保存中、保留中、または別の更新があるため報告を生成できません。保存状態を確認してください。';
      case 'report_storage_unavailable':return '保存済みの確定版を取得できません。保存状態を確認し、報告を開き直してください。';
      default:return '報告を生成できませんでした。原因は特定できませんでした。';
    }
  }
  function request(id){
    var s=storageState();
    return JSON.stringify({store_id:fields.store.value,
      period:{start:fields.start.value,end:fields.end.value},
      reference:{start:fields.referenceStart.value,end:fields.referenceEnd.value},
      quantity_day:fields.quantityDay.value,
      quantity_reference:{start:fields.quantityStart.value,end:fields.quantityEnd.value},
      category_id:fields.category.value,as_of:day(),comparison_confirmed:false,
      request_id:id,data_revision:'saved-revision-'+s.revision});
  }
  async function generate(){
    invalidate('生成しています。');
    try{
      const inputError=checkReportInputs();
      if(inputError){invalidate(inputError);return;}
      if(!form.checkValidity())throw Error('report_conditions_required');
      if(usesIndexedDB()&&!(await refreshSource()))return;
      storageState();
      var raw=saved();
      if(typeof raw!=='string')throw Error('report_storage_unavailable');
      var id='preview-'+(++sequence),captured=request(id),capturedRaw=null;
      var scoped=scopeSavedReportText(raw,captured);
      var snapshot;
      try{snapshot=JSON.parse(scoped);}catch(_){throw Error('invalid_saved_json');}
      var list=masters(snapshot);
      const yearError=checkReportYears(snapshot,JSON.parse(captured));
      if(yearError){invalidate(yearError);return;}
      checkSelection(fields.store,list.stores);checkSelection(fields.category,list.categories);
      if(!host)host=root.InsightReport.createSavedHost({revision:'saved-preview-'+(++sequence),stores:list.stores});
      var resolver=root.InsightTripHistoryResolver;
      var dependencies={source_revision:'insight-saved-calendar-v1',calendar_book:calendarFor(captured).calendar};
      if(resolver&&typeof resolver.resolveDate==='function')
        dependencies.resolver=function(snapshot,store,category,iso,options){return resolver.resolveDate(snapshot,store,category,iso,options);};
      if(!host.capture(function(){capturedRaw=saved();return capturedRaw===raw?scoped:null;},function(){return request(id);},dependencies,{focus_limit:3,min_days:2,
        relative_threshold:{numerator:'1',denominator:'10'}}))
        throw Error(capturedRaw!==null&&capturedRaw!==raw?'report_conditions_changed':'report_capture_rejected');
      // Recheck after capture; notifications and the revision are independent of raw equality.
      var capturedHost=host,capturedState=host.getState();
      var details=comparisonDetails(scoped,captured,capturedState.report);
      if(capturedRaw!==raw||capturedRaw!==saved()||captured!==request(id)||capturedHost!==host||
        host.getState().report!==capturedState.report)throw Error('report_conditions_changed');
      detailText=details;
      paint();
      heading.textContent=fields.category.options[fields.category.selectedIndex].textContent+' ／ 取得日時：'+
        new Date().toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});
      renderSummary(capturedState.report,JSON.parse(captured));
      result.hidden=false;
      message.textContent='';
      dialog.scrollTop=0;
      resultTitle.focus({preventScroll:true});
    }catch(error){
      invalidate(reason(error));
    }finally{paint();}
  }
  function open(){
    clearHost();
    if(!dialog.open)dialog.showModal();
    try{
      var submit=doc.getElementById('insightReportGenerate');
      submit.disabled=true;
      showOptions(fields.store,[],'店舗を選択');showOptions(fields.category,[],'カテゴリーを選択');
      catalog();
      submit.disabled=false;
      var today=day();
      fields.start.value=today;fields.end.value=today;
      fields.referenceStart.value=shift(today,-7);fields.referenceEnd.value=shift(today,-7);
      fields.quantityDay.value=today;fields.quantityStart.value=shift(today,-28);fields.quantityEnd.value=shift(today,-1);
      message.textContent='店舗・期間・カテゴリーを確認して生成してください。未保存の入力は含みません。';
    }catch(error){clearHost();message.textContent=reason(error);}
  }
  function onStorageUpdate(event){
    sourceRequest++;adoptedSource=null;
    if(!host){
      if(dialog?.open)invalidate('保存状態が変わりました。条件を確認して生成し直してください。');
      return;
    }
    try{
      if(event.phase==='begin')tickets.set(event.ticket,host.beginUpdate('storage'));
      else if(event.phase==='finish'){
        var t=tickets.get(event.ticket);tickets.delete(event.ticket);
        if(t)host.finishUpdate(t,event.outcome);
      }else if(event.phase==='external')host.externalChange();
    }finally{
      paint();heading.textContent='';
      if(dialog.open)message.textContent='保存状態が変わったため報告を消しました。処理完了後、条件を確認して生成し直してください。';
    }
  }
  function init(){
    var nav=doc.querySelector('#sidebar .sidebar-btns');if(!nav||!root.InsightReport)return;
    button=node('button','実績報告','sidebar-btn');button.id='insightReportOpen';button.type='button';
    button.addEventListener('click',open);nav.prepend(button);
    dialog=node('dialog',undefined,'irp-dialog');dialog.id='insightReportDialog';dialog.setAttribute('aria-labelledby','irp-title');
    var top=node('header',undefined,'irp-head'),title=node('h2','実績報告'),close=node('button','閉じる');
    title.id='irp-title';close.type='button';close.addEventListener('click',function(){dialog.close();});
    top.append(title,close);
    var note=node('p','保存済みの値を端末内で集計します。未保存の入力は含めず、通信・モデル呼出し・報告の保存は行いません。','irp-note');
    form=node('form',undefined,'irp-grid');form.id='insightReportConditions';form.noValidate=true;
    var totals=addGroup('totals','店舗全体の実績比較');
    addField(totals,'store','対象店舗','select').parentElement.classList.add('irp-full');
    addField(totals,'start','対象期間・開始','date');addField(totals,'end','対象期間・終了','date');
    addField(totals,'referenceStart','比較期間・開始','date');addField(totals,'referenceEnd','比較期間・終了','date');
    var quantities=addGroup('quantities','カテゴリー別の販売数');
    addField(quantities,'category','販売数のカテゴリー','select');addField(quantities,'quantityDay','参照する日付','date');
    addField(quantities,'quantityStart','通常平日の平均販売数・開始日','date');addField(quantities,'quantityEnd','通常平日の平均販売数・終了日','date');
    var actions=node('div',undefined,'irp-actions'),submit=node('button','報告を生成');
    submit.id='insightReportGenerate';submit.type='submit';actions.append(submit);form.append(actions);
    form.addEventListener('submit',function(e){e.preventDefault();generate();});
    form.addEventListener('input',function(){invalidate();});form.addEventListener('change',function(){invalidate();});
    message=node('p','','irp-message');message.id='insightReportStatus';message.setAttribute('role','status');
    heading=node('p','','irp-note');heading.id='insightReportCapturedAt';
    body=node('pre','','irp-output');body.id='insightReportText';
    result=node('section',undefined,'irp-result');result.id='insightReportResult';result.hidden=true;
    resultTitle=node('h3','結果');resultTitle.id='irp-result-title';resultTitle.tabIndex=-1;
    result.setAttribute('aria-labelledby',resultTitle.id);
    resultSummary=node('div');
    details=node('details',undefined,'irp-details');
    details.append(node('summary','詳細'),heading,body);
    result.append(resultTitle,resultSummary,details);
    dialog.append(top,result,note,form,message);doc.body.append(dialog);
    dialog.addEventListener('close',clearHost);dialog.addEventListener('cancel',clearHost);
    function outside(event){if(dialog.open&&!dialog.contains(event.target)&&event.target!==button)invalidate();}
    ['pointerdown','input','change','click'].forEach(function(type){doc.addEventListener(type,outside,true);});
    root.addEventListener('pageshow',function(){invalidate('再表示されたため報告を消しました。生成し直してください。');});
    doc.addEventListener('visibilitychange',function(){invalidate('表示状態が変わったため報告を消しました。生成し直してください。');});
    lastDay=day();
    root.setInterval(function(){var current=day();if(current!==lastDay){lastDay=current;invalidate('日付が変わったため報告を消しました。生成し直してください。');}},1000);
  }
  root.InsightReportPreview=Object.freeze({onStorageUpdate:onStorageUpdate});
  if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init);else init();
})(typeof window!=='undefined'?window:globalThis);

/* Analysis AI STEP3: read-only category and trip comparison. No live storage.
 * Calendar evidence is confirmed, store/date scoped. Registered sales require
 * saleCategoryIds; registered matching requires saleKeysByCategory[categoryId].
 * Explicit numeric zero counts as an observation. Unconfirmed inactive trips
 * are not treated as zero. All comparisons are descriptive, not demand forecasts.
 */
(function(root){
'use strict';
const resolver=typeof module!=='undefined'&&module.exports?
  require('./insight_trip_history_resolver_v1.js'):root.InsightTripHistoryResolver;
function createCategoryComparison(resolver) {
  'use strict';
  const DAY=86400000, JST=9*3600000;
  const MATCH=['weekday','season','holiday','event','sale'];
  const TEMP=['tempMaxC','tempMinC','tempMaxChangeC','tempMinChangeC'];
  const CONDITIONS=[...MATCH,...TEMP,'weather','consecutiveHoliday'];
  const METRICS={sales:['sales'],delivery:['delivery'],waste:['waste'],deliverySales:['delivery','sales']};
  const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const own=(o,k)=>object(o)&&Object.hasOwn(o,k)?o[k]:undefined;
  const iso=t=>new Date(t).toISOString().slice(0,10);
  function date(v) {
    if(typeof v!=='string'||!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(v))return NaN;
    const t=Date.parse(v);
    return Number.isFinite(t)&&iso(t)===v?t:NaN;
  }
  function anniversary(t,n) {
    const d=new Date(t),year=d.getUTCFullYear()-n,month=d.getUTCMonth();
    return Date.UTC(year,month,Math.min(d.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate()));
  }
  function years(shop) {
    return new Set((Array.isArray(shop.years)?shop.years:[]).filter(y=>
      (typeof y==='number'||typeof y==='string')&&/^[1-9]\d{3}$/.test(String(y))).map(String));
  }
  function calendarEntry(calendar,t) {return own(calendar,iso(t));}
  function holiday(calendar,t) {
    const h=calendarEntry(calendar,t)?.holiday;
    return typeof h==='boolean'?h:null;
  }
  function dayOff(calendar,t) {
    const w=new Date(t).getUTCDay();
    return w===0||w===6?true:holiday(calendar,t);
  }
  function keys(v) {
    return Array.isArray(v)&&v.length&&v.every(k=>typeof k==='string'&&k.trim()===k&&k.length)?
      [...new Set(v)].sort():null;
  }
  function reg(v) {return v==='registered'||v==='noRegistration'?v:null;}
  function saleFor(entry,categoryId) {
    const state=reg(entry?.sale);
    if(state!=='registered')return state;
    const ids=keys(entry.saleCategoryIds);
    return ids?ids.includes(categoryId)?'registered':'noRegistration':null;
  }
  function temperature(v) {
    if(typeof v==='string'&&/^[+-]?\d+(?:\.\d+)?$/.test(v.trim()))v=Number(v);
    return typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER?v:null;
  }
  function temps(row) {
    const max=temperature(row?.tempMaxC),min=temperature(row?.tempMinC);
    return max!==null&&min!==null&&max<min?[null,null]:[max,min];
  }
  function dailyRow(shop,registered,t,cache) {
    const d=iso(t),y=d.slice(0,4),m=Number(d.slice(5,7)),month=d.slice(0,7);
    if(!registered.has(y))return null;
    if(!cache.has(month)){
      const found=new Map(),duplicate=new Set();
      const rows=own(own(shop.data,y),m+'月');
      if(Array.isArray(rows))for(const row of rows){
        if(!object(row))continue;
        const day=String(row.d??row.日??'').padStart(2,'0'),key=month+'-'+day;
        if(!Number.isFinite(date(key)))continue;
        if(found.has(key))duplicate.add(key);
        found.set(key,row);
      }
      for(const key of duplicate)found.delete(key);
      cache.set(month,found);
    }
    return cache.get(month).get(d)??null;
  }
  function conditions(shop,registered,calendar,categoryId,t,cutoff,cache) {
    const d=new Date(t),e=calendarEntry(calendar,t),row=dailyRow(shop,registered,t,cache);
    const prev=dailyRow(shop,registered,t-DAY,cache);
    const [max,min]=temps(row),[oldMax,oldMin]=temps(prev);
    const off=dayOff(calendar,t),adj=[dayOff(calendar,t-DAY),t<cutoff?dayOff(calendar,t+DAY):null];
    return {weekday:d.getUTCDay(),season:['winter','spring','summer','autumn'][Math.floor(((d.getUTCMonth()+1)%12)/3)],
      holiday:holiday(calendar,t),event:reg(e?.event),sale:saleFor(e,categoryId),
      consecutiveHoliday:off===false?false:off===null?null:adj.includes(true)?true:adj.includes(null)?null:false,
      weather:typeof row?.weather==='string'?row.weather.trim()||null:null,
      tempMaxC:max,tempMinC:min,tempMaxChangeC:max===null||oldMax===null?null:max-oldMax,
      tempMinChangeC:min===null||oldMin===null?null:min-oldMin};
  }
  function matchingValue(f,c,e,id) {
    if(f==='event'&&c.event==='registered')return keys(e?.eventKeys);
    if(f==='sale'&&c.sale==='registered')return keys(own(e?.saleKeysByCategory,id));
    return c[f];
  }
  function validGroup(c,v) {
    if(TEMP.includes(c))return object(v)&&Number.isFinite(v.min)&&Number.isFinite(v.max)&&v.min<v.max;
    if(c==='weekday')return Number.isInteger(v)&&v>=0&&v<=6;
    if(c==='holiday'||c==='consecutiveHoliday')return typeof v==='boolean';
    if(c==='season')return ['spring','summer','autumn','winter'].includes(v);
    if(c==='event'||c==='sale')return reg(v)!==null;
    return typeof v==='string'&&v.trim()===v&&v.length>0;
  }
  function groupFor(v,q) {
    const inside=g=>q.temperature?v>=g.min&&v<g.max:v===g;
    return inside(q.baseline)?'baseline':inside(q.target)?'target':null;
  }
  function value(v) {
    return v===undefined||v===null?{state:'missing'}:
      Number.isSafeInteger(v)&&v>=0?{state:'valid',value:v}:{state:'invalid'};
  }
  function recordValues(shop,d,id,index) {
    const sales=own(own(shop.salesCounts,d),id),waste=own(own(shop.wasteCounts,d),id);
    const validSales=object(sales)&&Array.isArray(sales.trips)&&sales.trips.length===3;
    const validWaste=object(waste)&&Array.isArray(waste.trips)&&waste.trips.length===3;
    const trip=validSales?sales.trips[index]:undefined;
    return {
      delivery:sales!=null&&(!validSales||!object(trip))?{state:'invalid'}:value(trip?.delivery),
      sales:sales!=null&&(!validSales||!object(trip))?{state:'invalid'}:value(trip?.sales),
      waste:waste!=null&&!validWaste?{state:'invalid'}:value(validWaste?waste.trips[index]:undefined)
    };
  }
  function tripStatus(decision,values,maskValid) {
    if(!decision||decision.conflict||decision.needsDateReview||decision.tentative||
      (decision.source==='current'&&!maskValid))return 'unverifiedTrip';
    if(decision.status==='active')return 'active';
    // A current setting cannot establish a historical non-delivery day.
    if(decision.status==='inactive'&&decision.source==='manual'&&
      Object.values(values).every(v=>v.state==='missing'))return 'inactiveTrip';
    return 'unverifiedTrip';
  }
  function sample(trips,metric,index) {
    const fields=METRICS[metric],selected=index===null?trips:[trips[index]];
    if(selected.some(t=>t.state==='unverifiedTrip'))return {state:'unverifiedTrip'};
    const active=selected.filter(t=>t.state==='active');
    if(!active.length)return {state:'inactiveTrip'};
    const values=active.flatMap(t=>fields.map(f=>t.values[f]));
    if(values.some(v=>v.state==='invalid'))return {state:'invalid'};
    if(values.some(v=>v.state!=='valid'))return {state:'missing'};
    const totals=fields.map(f=>active.reduce((s,t)=>s+t.values[f].value,0));
    if(totals.some(v=>!Number.isSafeInteger(v)))return {state:'invalid'};
    return {state:'valid',values:totals,mask:index===null?trips.map(t=>t.state==='active'):null};
  }
  function tally() {return {valid:0,missing:0,invalid:0,unverifiedTrip:0,inactiveTrip:0,excluded:0,matched:0};}
  function describe(shared,group,pair) {
    let x=0,y=0,days=0,rawX=0,rawY=0;
    for(const s of shared) {
      const rows=s[group],sx=rows.reduce((a,v)=>a+v[0],0),sy=pair?rows.reduce((a,v)=>a+v[1],0):0;
      days+=rows.length;rawX+=sx;rawY+=sy;x+=sx/rows.length;y+=sy/rows.length;
    }
    x/=shared.length;y/=shared.length;
    if(!pair)return {average:x,observedAverage:rawX/days,days};
    let xx=0,yy=0,xy=0;
    for(const s of shared)for(const v of s[group]){
      const w=1/(shared.length*s[group].length),dx=v[0]-x,dy=v[1]-y;
      xx+=w*dx*dx;yy+=w*dy*dy;xy+=w*dx*dy;
    }
    return {deliveryAverage:x,salesAverage:y,observedDeliveryAverage:rawX/days,
      observedSalesAverage:rawY/days,correlation:xx>0&&yy>0?Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))):null,days};
  }
  function compareMetric(days,metric,index,captureStrata) {
    const counts={baseline:tally(),target:tally()},strata=new Map();
    for(const day of days){
      const v=sample(day.trips,metric,index),c=counts[day.group];c[v.state]++;
      if(v.state!=='valid')continue;
      if(day.factors===null){c.excluded++;continue;}
      const key=JSON.stringify([day.factors,v.mask]);
      if(!strata.has(key))strata.set(key,{baseline:[],target:[]});
      const stratum=strata.get(key);
      if(captureStrata&&day.tripConflict){
        stratum.conflicts??={baseline:0,target:0};
        stratum.conflicts[day.group]++;
      }
      stratum[day.group].push(v.values);
    }
    const shared=[],matchedConditions=[];
    for(const [key,s] of strata){
      if(s.baseline.length&&s.target.length){
        shared.push(s);matchedConditions.push(key);
        for(const g of ['baseline','target'])counts[g].matched+=s[g].length;
      }else for(const g of ['baseline','target'])counts[g].excluded+=s[g].length;
    }
    const result={counts,matchedStrata:shared.length,matchedConditions:matchedConditions.sort().map(k=>JSON.parse(k))};
    if(captureStrata){
      result.strata=[];
      for(const [key,s] of strata){
        if(!s.baseline.length||!s.target.length)continue;
        const baseline=describe([s],'baseline',false),target=describe([s],'target',false);
        result.strata.push({key,baselineDays:baseline.days,targetDays:target.days,
          baseline:baseline.average,target:target.average,...(s.conflicts?{conflicts:s.conflicts}:{})});
      }
    }
    if(counts.baseline.matched<3||counts.target.matched<3)return {...result,status:'insufficient'};
    const pair=metric==='deliverySales',baseline=describe(shared,'baseline',pair),target=describe(shared,'target',pair);
    return pair?{...result,status:'descriptive',baseline,target,
      interpretation:'paired association, not causation, stockout or sell-through'}
      :{...result,status:'descriptive',baseline,target,difference:target.average-baseline.average,
        percentChange:baseline.average>0?(target.average-baseline.average)/baseline.average*100:null};
  }
  function categoryReport(snapshot,shop,storeId,category,calendar,registered,q,rowCache,monthCache) {
    const days=[],exclusions={unregisteredDate:0,unavailableCondition:0,outsideGroups:0,unavailableMatching:0};
    const id=category.id;
    const maskValid=Array.isArray(category.activeTrips)&&category.activeTrips.length===3&&category.activeTrips.every(v=>typeof v==='boolean');
    for(let t=q.start;t<=q.end;t+=DAY){
      const d=iso(t);
      if(!registered.has(d.slice(0,4))){exclusions.unregisteredDate++;continue;}
      const c=conditions(shop,registered,calendar,id,t,q.cutoff,rowCache);
      if(q.commonWeekday!==undefined&&c.weekday!==q.commonWeekday){exclusions.outsideGroups++;continue;}
      if(q.condition==='weather'&&q.weatherLabels)c.weather=own(q.weatherLabels,c.weather)??null;
      if(c[q.condition]===null){exclusions.unavailableCondition++;continue;}
      const group=groupFor(c[q.condition],q);
      if(!group){exclusions.outsideGroups++;continue;}
      const factors=q.matching.map(f=>matchingValue(f,c,calendarEntry(calendar,t),id));
      const match=factors.includes(null)?null:factors;
      if(match===null)exclusions.unavailableMatching++;
      // An unfinished month has no historical monthly decision at the window cutoff.
      // Only a recorded sale (including zero) establishes that trip for STEP5.
      const observedOnly=q.historicalWindow&&d.slice(0,7)===q.today.slice(0,7);
      let decision;
      if(!observedOnly){
        try{decision=resolver.resolveDate(snapshot,storeId,id,d,{today:q.today,monthCache});}
        catch(_){decision=null;}
      }
      const trips=[0,1,2].map(i=>{
        const values=recordValues(shop,d,id,i);
        return {values,state:observedOnly
          ? (values.sales.state==='valid'?'active':'unverifiedTrip')
          : tripStatus(decision?.trips?.[i],values,maskValid)};
      });
      // A dated inactive override can contradict an observation. It cannot establish
      // which trips ran historically in an unfinished month.
      let tripConflict=false;
      if(observedOnly&&q.captureStrata&&shop.tripHistoryOverrides?.version===1){
        const months=own(shop.tripHistoryOverrides.categories,id);
        const month=own(months,d.slice(0,7));
        tripConflict=trips.some((trip,i)=>trip.values.sales.state==='valid'&&own(month,String(i+1))==='inactive');
      }
      days.push({group,factors:match,trips,tripConflict});
    }
    const metrics=index=>Object.fromEntries(Object.keys(METRICS).map(m=>[m,compareMetric(days,m,index,q.captureStrata&&m==='sales'&&index===null)]));
    return {id,name:String(category.name??id),hidden:category.hidden===true,exclusions,
      daily:metrics(null),trips:id==='cat_onigiri'?[0,1,2].map(i=>({trip:i+1,metrics:metrics(i)})):[]};
  }
  function compare({snapshot,readiness,storeIds,categoryIds,condition,baseline,target,startDate,endDate,nowMs,calendar={},commonWeekday,weatherLabels,historicalWindow,captureStrata}={}) {
    if(readiness?.confirmed!==true||['pending','held','conflict','dirty'].some(f=>readiness[f]!==false))
      return {status:'unavailableSnapshot'};
    if(!resolver||typeof resolver.resolveDate!=='function')throw new Error('Historical trip resolver unavailable');
    if(!Number.isFinite(nowMs))throw new TypeError('Reference time required');
    const today=Math.floor((nowMs+JST)/DAY)*DAY,cutoff=today-DAY,min=anniversary(today,3);
    const end=endDate===undefined?cutoff:date(endDate);
    const start=startDate===undefined?Math.max(min,anniversary(end+DAY,1)):date(startDate);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<min||start>end||end>cutoff)
      throw new RangeError('Comparison period must be within the last three calendar years through yesterday');
    if(!CONDITIONS.includes(condition)||!validGroup(condition,baseline)||!validGroup(condition,target))
      throw new TypeError('Invalid comparison groups');
    const isTemp=TEMP.includes(condition);
    if(isTemp?baseline.min<target.max&&target.min<baseline.max:baseline===target)throw new TypeError('Overlapping groups');
    const validIds=ids=>Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length&&ids.every(id=>typeof id==='string'&&id.length);
    const master=snapshot?.salesCountManagement?.categories;
    if(!validIds(storeIds)||storeIds.length>2||storeIds.some(id=>!object(own(snapshot?.stores,id)))||
      !validIds(categoryIds)||!Array.isArray(master)||categoryIds.some(id=>master.filter(c=>object(c)&&c.id===id).length!==1))
      throw new TypeError('Invalid store/category scope');
    if(commonWeekday!==undefined&&(condition==='weekday'||!validGroup('weekday',commonWeekday)))
      throw new TypeError('Invalid common weekday');
    const matching=MATCH.filter(f=>f!==condition&&!(condition==='consecutiveHoliday'&&f==='holiday'));
    const q={start,end,cutoff,today:iso(today),condition,baseline,target,temperature:isTemp,matching,commonWeekday,weatherLabels,historicalWindow,captureStrata};
    const stores=storeIds.map(id=>{
      const shop=snapshot.stores[id],registered=years(shop),rowCache=new Map(),monthCache=new Map();
      return {id,categories:categoryIds.map(cat=>categoryReport(snapshot,shop,id,master.find(c=>c.id===cat),
        own(calendar,id),registered,q,rowCache,monthCache))};
    });
    return {status:'descriptive',startDate:iso(start),endDate:iso(end),earliestAllowedDate:iso(min),
      condition,baseline:isTemp?{min:baseline.min,max:baseline.max}:baseline,target:isTemp?{min:target.min,max:target.max}:target,
      ...(commonWeekday===undefined?{}:{commonWeekday}),matching,stores,policy:{minGroupDays:3,calendarYears:3,explicitCategorySelection:true,saleScope:'category',noDemandInference:true}};
  }
  return Object.freeze({compare});
}
const api=createCategoryComparison(resolver);
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.InsightCategoryConditionComparison=api;
})(globalThis);

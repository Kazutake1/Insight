/* 店舗イベント v1: 日次数値とは独立して保存。開催内容はプリセットから複製する。 */
(function(root){
  'use strict';
  var TYPES={sale:'セール',campaign:'キャンペーン',nearby:'近隣イベント',special:'催事',environment:'周辺環境',equipment:'設備',staff:'人員',bulk:'大口注文',other:'その他'};
  var METHODS={amount:'○円引き',percent:'○%引き',fixed:'○円均一',multi:'複数購入値引き',gift:'購入特典',other:'その他／自由条件'};
  var CATEGORIES=['おにぎり','フライヤー','中華まん','麺類','ブリトー','その他'];
  var FIELDS={amount:[['amount','値引き額（円）',1]],percent:[['percent','割引率（%）',0.1,100]],fixed:[['minPrice','対象価格下限（円・任意）',0],['maxPrice','対象価格上限（円・任意）',0],['price','均一価格（円）',0]],multi:[['quantity','購入個数',1],['amount','値引き額（円）',1]],gift:[['quantity','購入個数',1],['giftType','特典種類（例：商品無料）'],['giftProduct','特典商品'],['giftQuantity','特典数量',1],['giftUnit','特典の単位（例：本・杯・個）']],other:[['text','自由条件']]};
  function copy(v){return JSON.parse(JSON.stringify(v));}
  function object(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
  function requireValue(ok,message){if(!ok)throw new Error(message);}
  function str(v,label,empty){requireValue(typeof v==='string'&&(empty||v.trim().length>0)&&v.length<=2000,label+'を確認してください。');}
  function validDate(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'1000-01-01')return false;
    var d=new Date(v+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
  }
  // Daily demand is additive. Top-level counts from old records are never allocated to dates.
  function demandCounts(item){
    function quantity(value){return Number.isSafeInteger(value)&&value>=0?value:null;}
    var prepared=quantity(item&&item.prepared),sold=quantity(item&&item.sold);
    return {prepared:prepared,sold:sold,sellThrough:prepared!==null&&prepared>0&&sold!==null?sold/prepared*100:null};
  }
  function demandDays(start,end){
    if(!validDate(start)||!validDate(end)||start>end)return [];
    var days=[],date=new Date(start+'T12:00:00Z');
    while(date.toISOString().slice(0,10)<=end&&days.length<3700){
      days.push(date.toISOString().slice(0,10));date.setUTCDate(date.getUTCDate()+1);
      if(date.getUTCFullYear()>9999)break;
    }
    return days[days.length-1]===end?days:[];
  }
  function demandDay(item,date){
    return demandCounts(item&&object(item.daily)&&Object.hasOwn(item.daily,date)?item.daily[date]:null);
  }
  function demandPeriod(item,start,end){
    if(!item||!object(item.daily))return demandCounts(item);
    var days=demandDays(start,end),preparedDays=0,soldDays=0,prepared=0,sold=0,sameCoverage=true;
    days.forEach(function(date){
      var day=demandDay(item,date);
      if(day.prepared!==null){prepared+=day.prepared;preparedDays++;}
      if(day.sold!==null){sold+=day.sold;soldDays++;}
      if((day.prepared===null)!==(day.sold===null))sameCoverage=false;
    });
    prepared=preparedDays&&Number.isSafeInteger(prepared)?prepared:null;
    sold=soldDays&&Number.isSafeInteger(sold)?sold:null;
    return {prepared:prepared,sold:sold,sellThrough:sameCoverage&&prepared!==null&&prepared>0&&sold!==null?sold/prepared*100:null,
      preparedDays:preparedDays,soldDays:soldDays,days:days.length};
  }
  function validateDemandCounts(item){
    ['prepared','sold'].forEach(function(key){
      var value=item[key];if(value===undefined||value===null)return;
      requireValue(Number.isSafeInteger(value)&&value>=0,(key==='prepared'?'用意数':'販売数')+'を確認してください。');
    });
    // Sales may include stock carried over from previous days; keep both actual counts.
  }
  // Hourly sales are a separate, optional per-occurrence register. Never derive
  // these values from the existing specialDemand prepared/sold totals.
  function hourlyDemandDay(item,date){
    var source=item&&object(item.daily)&&Object.hasOwn(item.daily,date)?item.daily[date]:null;
    var hours=Array(24).fill(null);
    if(Array.isArray(source)&&source.length===24)hours=source.map(function(v){return Number.isSafeInteger(v)&&v>=0?v:null;});
    var values=hours.filter(function(v){return v!==null;}),sum=values.reduce(function(a,b){return a+b;},0);
    return {hours:hours,count:values.length,total:values.length&&Number.isSafeInteger(sum)?sum:null};
  }
  function validateHourlyDemand(event){
    if(event.hourlyDemandSales===undefined)return;
    var products=event.hourlyDemandSales;
    requireValue(event.scope==='store'&&(event.type==='nearby'||event.type==='special')&&Array.isArray(products),'時間帯別販売数の形式が不正です。');
    requireValue(!products.length||demandDays(event.startDate,event.endDate).length>0,'時間帯別販売数の開催期間を確認してください。');
    var ids=new Set(),names=new Set();
    products.forEach(function(item){
      requireValue(object(item)&&object(item.daily),'時間帯別販売数の商品データが不正です。');
      str(item.id,'商品識別番号');str(item.name,'商品名');
      var name=item.name.trim();requireValue(!ids.has(item.id)&&!names.has(name),'時間帯別販売数の商品が重複しています。');ids.add(item.id);names.add(name);
      Object.keys(item.daily).forEach(function(date){
        requireValue(validDate(date)&&date>=event.startDate&&date<=event.endDate,'時間帯別販売数の入力日が開催期間外です。');
        var hours=item.daily[date];
        requireValue(Array.isArray(hours)&&hours.length===24&&Array.from(hours).every(function(v){return v===null||(Number.isSafeInteger(v)&&v>=0);}), '時間帯別販売数は0以上の整数で24時間分入力してください。');
        requireValue(Number.isSafeInteger(hours.reduce(function(a,b){return a+(b===null?0:b);},0)),'時間帯別販売数の合計が大きすぎます。');
      });
    });
  }
  function preserveHourlyDemand(previous,next){
    if(previous.hourlyDemandSales&&previous.hourlyDemandSales.length){
      requireValue(next.scope==='store'&&(next.type==='nearby'||next.type==='special'),'時間帯別販売数が登録されているためイベント種別を変更できません。');
      next.hourlyDemandSales=copy(previous.hourlyDemandSales);
      validateHourlyDemand(next);
    }
  }
  function setHourlyDemand(all,storeId,eventId,expected,products){
    var store=all.stores[storeId],event=store&&Array.isArray(store.events)&&store.events.find(function(v){return v.id===eventId;});
    requireValue(event&&event.scope==='store'&&(event.type==='nearby'||event.type==='special'),'対象イベントが見つかりません。');
    requireValue(event.startDate===expected.startDate&&event.endDate===expected.endDate&&JSON.stringify(event.hourlyDemandSales||[])===JSON.stringify(expected.hourlyDemandSales||[]),'開催期間または時間帯別販売数が変更されています。入力画面を開き直してください。');
    requireValue(Array.isArray(products),'時間帯別販売数の形式が不正です。');
    var candidate=Object.assign({},event,{hourlyDemandSales:copy(products)});validateHourlyDemand(candidate);
    if(products.length)event.hourlyDemandSales=candidate.hourlyDemandSales;else delete event.hourlyDemandSales;
    validate(all);
  }
  function validateSaleCondition(method,params){
    requireValue(typeof method==='string'&&method.trim().length>0,'セール方式を確認してください。');
    requireValue(object(params),'セール条件が不正です。');
    (FIELDS[method]||[]).forEach(function(f){
      var v=params[f[0]],optionalFixedBound=method==='fixed'&&(f[0]==='minPrice'||f[0]==='maxPrice');
      if(optionalFixedBound&&(v===undefined||v===null||v===''))return;
      if(f.length===2){str(v,f[1]);return;}
      requireValue(typeof v==='number'&&Number.isFinite(v)&&v>=f[2]&&(f[3]===undefined||v<=f[3])&&(f[0]==='percent'||Number.isSafeInteger(v)),f[1]+'を確認してください。');
    });
    if(method==='fixed'&&params.minPrice!==undefined&&params.maxPrice!==undefined)requireValue(params.minPrice<=params.maxPrice,'価格の下限は上限以下にしてください。');
  }
  function validateSnapshot(s){
    requireValue(object(s)&&s.version===1,'イベント内容の形式が不正です。');
    str(s.title,'名称');str(s.note,'補足',true);if(s.location!==undefined)str(s.location,'イベント場所',true);
    if(s.sale!==undefined){
      var sale=s.sale;requireValue(object(sale)&&object(sale.params),'セール条件が不正です。');
      str(sale.category,'対象カテゴリ');str(sale.method,'セール方式');
      if(sale.categoryId!==undefined)str(sale.categoryId,'対象カテゴリ識別番号');
      var targetKeys=new Set();
      if(sale.targets!==undefined){
        requireValue(Array.isArray(sale.targets)&&sale.targets.length>0,'対象カテゴリを1件以上選択してください。');
        sale.targets.forEach(function(target){
          requireValue(object(target),'対象カテゴリが不正です。');str(target.category,'対象カテゴリ');
          if(target.categoryId!==undefined)str(target.categoryId,'対象カテゴリ識別番号');
          if(target.method!==undefined||target.params!==undefined)validateSaleCondition(target.method,target.params);
          var key=target.categoryId||'name:'+target.category;requireValue(!targetKeys.has(key),'対象カテゴリが重複しています。');targetKeys.add(key);
        });
      }
      if(sale.segments!==undefined){
        requireValue(Array.isArray(sale.segments)&&sale.segments.length>0,'セール実績区分を1件以上設定してください。');
        var segmentIds=new Set();sale.segments.forEach(function(segment){
          requireValue(object(segment),'セール実績区分が不正です。');str(segment.id,'セール実績区分識別番号');str(segment.category,'対象カテゴリ');
          if(segment.categoryId!==undefined)str(segment.categoryId,'対象カテゴリ識別番号');
          if(segment.label!==undefined)str(segment.label,'実績区分名',true);
          requireValue(!segmentIds.has(segment.id),'セール実績区分の識別番号が重複しています。');segmentIds.add(segment.id);
          var targetKey=segment.categoryId||'name:'+segment.category;
          if(targetKeys.size)requireValue(targetKeys.has(targetKey),'セール実績区分の対象カテゴリが一致しません。');
          validateSaleCondition(segment.method,segment.params);
        });
      }
      validateSaleCondition(sale.method,sale.params);
    }
    if(s.resultCategoryIds!==undefined){
      requireValue(Array.isArray(s.resultCategoryIds)&&s.resultCategoryIds.length>0,'表示する実績カテゴリーを1件以上選択してください。');
      var resultIds=new Set();
      s.resultCategoryIds.forEach(function(categoryId){
        str(categoryId,'実績カテゴリー識別番号');
        requireValue(!resultIds.has(categoryId),'表示する実績カテゴリーが重複しています。');
        resultIds.add(categoryId);
      });
    }
    if(s.specialDemand!==undefined){
      requireValue(Array.isArray(s.specialDemand),'特需商品の形式が不正です。');
      var demandIds=new Set(),demandNames=new Set();
      s.specialDemand.forEach(function(item){
        requireValue(object(item),'特需商品が不正です。');str(item.id,'特需商品識別番号');str(item.name,'特需商品名');
        if(item.category!==undefined)str(item.category,'特需商品カテゴリー',true);
        if(item.categoryId!==undefined){str(item.categoryId,'特需商品カテゴリー識別番号');requireValue(typeof item.category==='string'&&item.category.trim(),'特需商品カテゴリーを確認してください。');}
        requireValue(!demandIds.has(item.id),'特需商品の識別番号が重複しています。');demandIds.add(item.id);
        var nameKey=item.name.trim();requireValue(!demandNames.has(nameKey),'同じ特需商品名が重複しています。');demandNames.add(nameKey);
        validateDemandCounts(item);
        if(item.daily!==undefined){
          requireValue(object(item.daily),'特需商品の日別実績が不正です。');
          Object.keys(item.daily).forEach(function(date){
            requireValue(validDate(date)&&object(item.daily[date]),'特需商品の入力日が不正です。');
            validateDemandCounts(item.daily[date]);
          });
        }
      });
    }
    return s;
  }
  function validate(all){
    var ids=new Set();
    function unique(v){str(v.id,'識別番号');requireValue(!ids.has(v.id),'イベントの識別番号が重複しています。');ids.add(v.id);}
    function events(items,scope){
      requireValue(Array.isArray(items),'イベント一覧が不正です。');
      items.forEach(function(e){
        requireValue(object(e),'イベントが不正です。');unique(e);str(e.type,'種別');
        requireValue(e.scope===scope,'イベントの保存範囲が不正です。');
        if(e.type==='sale'||e.type==='campaign')requireValue(scope==='global','セール・キャンペーンは全店舗共通です。');
        if(['nearby','special','environment','equipment','staff','bulk'].indexOf(e.type)>=0)requireValue(scope==='store','この種別は店舗ごとに保存します。');
        requireValue(validDate(e.startDate)&&validDate(e.endDate)&&e.startDate<=e.endDate,'開催期間を確認してください。');
        validateSnapshot(e.snapshot);
        validateHourlyDemand(e);
        var dailyItems=(e.snapshot.specialDemand||[]).filter(function(item){return item.daily!==undefined;});
        if(dailyItems.length)requireValue(demandDays(e.startDate,e.endDate).length>0,'日別実績の開催期間を確認してください。');
        dailyItems.forEach(function(item){
          Object.keys(item.daily).forEach(function(date){
            requireValue(date>=e.startDate&&date<=e.endDate,'特需商品の入力日が開催期間外です。開催期間を確認してください。');
          });
        });
        if(e.type==='sale')requireValue(!!e.snapshot.sale,'セール条件がありません。');
        if(e.presetId!==undefined)str(e.presetId,'プリセット番号');
      });
    }
    if(all.eventManagement!==undefined){
      var m=all.eventManagement;
      requireValue(object(m)&&m.version===1&&Array.isArray(m.presets),'店舗イベントの保存形式に対応していません。');
      m.presets.forEach(function(p){requireValue(object(p),'よく使うセールが不正です。');unique(p);validateSnapshot(p.snapshot);requireValue(!!p.snapshot.sale,'よく使うセールの条件がありません。');});
      if(m.specialPresets!==undefined){
        requireValue(Array.isArray(m.specialPresets),'よく使う催事の保存形式が不正です。');
        var specialTitles=new Set();
        m.specialPresets.forEach(function(p){
          requireValue(object(p),'よく使う催事が不正です。');unique(p);validateSnapshot(p.snapshot);
          requireValue(!p.snapshot.sale&&p.snapshot.location===undefined,'よく使う催事の内容が不正です。');
          var key=p.snapshot.title.trim();requireValue(!specialTitles.has(key),'よく使う催事名が重複しています。');specialTitles.add(key);
        });
      }
      if(m.nearbyPresets!==undefined){
        requireValue(Array.isArray(m.nearbyPresets),'よく使うイベントの保存形式が不正です。');
        var nearbyKeys=new Set();
        m.nearbyPresets.forEach(function(p){
          requireValue(object(p),'よく使うイベントが不正です。');unique(p);validateSnapshot(p.snapshot);
          requireValue(!p.snapshot.sale&&typeof p.snapshot.location==='string'&&p.snapshot.location.trim().length>0,'よく使うイベントの内容が不正です。');
          var key=p.snapshot.title.trim()+'|'+p.snapshot.location.trim();requireValue(!nearbyKeys.has(key),'同じイベント名・場所が重複しています。');nearbyKeys.add(key);
        });
      }
      if(m.demandCategories!==undefined){
        requireValue(Array.isArray(m.demandCategories),'よく使う特需商品カテゴリーの形式が不正です。');
        var demandCategoryIds=new Set(),demandCategoryNames=new Set();
        m.demandCategories.forEach(function(category){
          requireValue(object(category),'よく使う特需商品カテゴリーが不正です。');
          str(category.id,'特需商品カテゴリー識別番号');str(category.name,'特需商品カテゴリー名');
          var name=category.name.trim();
          requireValue(!demandCategoryIds.has(category.id)&&!demandCategoryNames.has(name),'よく使う特需商品カテゴリーが重複しています。');
          demandCategoryIds.add(category.id);demandCategoryNames.add(name);
        });
      }
      events(m.events,'global');
    }
    Object.keys(all.stores||{}).forEach(function(id){var st=all.stores[id];if(st.events!==undefined)events(st.events,'store');});
    return all;
  }
  function categorySummary(sale){return Array.isArray(sale.targets)&&sale.targets.length?sale.targets.map(function(target){return target.category;}).join('・'):sale.category;}
  function conditionText(method,p){
    p=p||{};var t='';
    switch(method){
      case 'amount':t=p.amount+'円引き';break;
      case 'percent':t=p.percent+'%引き';break;
      case 'fixed':t=p.minPrice!==undefined&&p.maxPrice!==undefined?p.minPrice+'〜'+p.maxPrice+'円の商品を'+p.price+'円均一':p.minPrice!==undefined?p.minPrice+'円以上の商品を'+p.price+'円均一':p.maxPrice!==undefined?p.maxPrice+'円以下の商品を'+p.price+'円均一':p.price+'円均一';break;
      case 'multi':t=p.quantity+'個購入で'+p.amount+'円引き';break;
      case 'gift':t=p.quantity+'個購入で'+p.giftProduct+p.giftQuantity+p.giftUnit+(p.giftType==='商品無料'?'無料':'（'+p.giftType+'）');break;
      case 'other':t=p.text;break;
      default:t='';
    }
    return t;
  }
  function targetForCategory(sale,categoryId,categoryName){
    var targets=Array.isArray(sale&&sale.targets)?sale.targets:[];
    return targets.find(function(target){return categoryId&&target.categoryId===categoryId||categoryName&&target.category===categoryName;})||null;
  }
  function segmentsForCategory(sale,categoryId,categoryName){
    var segments=Array.isArray(sale&&sale.segments)?sale.segments:[];
    return segments.filter(function(segment){return categoryId&&segment.categoryId===categoryId||categoryName&&segment.category===categoryName;});
  }
  function segmentDetail(segment){
    if(!segment)return '';
    var label=String(segment.label||'').trim(),params=segment.params||{};
    if(segment.method==='fixed'&&params.minPrice!==undefined&&params.maxPrice!==undefined)label=params.minPrice+'〜'+params.maxPrice+'円';
    if(label&&segment.method==='fixed'&&params.price!==undefined)return label+'→'+params.price+'円均一';
    var condition=conditionText(segment.method,params);
    return label?(label+(condition?'：'+condition:'')):condition;
  }
  function segmentSummary(snapshot,segment){
    if(!segment)return snapshot&&snapshot.title||'';
    var detail=segmentDetail(segment);
    return segment.category+(detail?' '+detail:'');
  }
  function summary(s,categoryId,categoryName){
    if(!s.sale)return s.title;
    var a=s.sale,allSegments=Array.isArray(a.segments)?a.segments:[],segments=segmentsForCategory(a,categoryId,categoryName);
    if(!categoryId&&!categoryName&&allSegments.length){
      var groups={};allSegments.forEach(function(segment){var key=segment.categoryId||'name:'+segment.category;(groups[key]||(groups[key]={category:segment.category,items:[]})).items.push(segment);});
      if(Object.keys(groups).some(function(key){return groups[key].items.length>1;})){
        return Object.keys(groups).map(function(key){var group=groups[key];return group.category+'：'+group.items.map(segmentDetail).join(' / ');}).join(' ｜ ');
      }
    }
    if(segments.length>1)return (segments[0].category||categoryName||'')+'：'+segments.map(segmentDetail).join(' / ');
    var target=targetForCategory(a,categoryId,categoryName);
    if(target&&(target.method||target.params))return target.category+' '+conditionText(target.method||a.method,target.params||a.params);
    var individualized=Array.isArray(a.targets)&&a.targets.some(function(item){return item&&item.method&&item.params;});
    if(individualized)return a.targets.map(function(item){return item.category+' '+conditionText(item.method||a.method,item.params||a.params);}).join(' / ');
    return categorySummary(a)+' '+conditionText(a.method,a.params);
  }
  function presets(all){return all.eventManagement?all.eventManagement.presets:[];}
  function specialPresets(all){var m=all&&all.eventManagement;return m&&Array.isArray(m.specialPresets)?m.specialPresets:[];}
  function mutableSpecialPresets(all){var m=management(all);return m.specialPresets||(m.specialPresets=[]);}
  function nearbyPresets(all){var m=all&&all.eventManagement;return m&&Array.isArray(m.nearbyPresets)?m.nearbyPresets:[];}
  function mutableNearbyPresets(all){var m=management(all);return m.nearbyPresets||(m.nearbyPresets=[]);}
  function demandCategories(all){var m=all&&all.eventManagement;return m&&Array.isArray(m.demandCategories)?m.demandCategories:[];}
  function mutableDemandCategories(all){var m=management(all);return m.demandCategories||(m.demandCategories=[]);}
  function demandCategoryId(){return 'dcat_'+(root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():Date.now().toString(36)+'_'+Math.random().toString(36).slice(2));}
  function appendDemandFavorites(all,names){
    var stored=mutableDemandCategories(all),shared=all.salesCountManagement&&Array.isArray(all.salesCountManagement.categories)?all.salesCountManagement.categories:[];
    (Array.isArray(names)?names:[]).forEach(function(raw){
      var name=String(raw||'').trim();if(!name)return;str(name,'特需商品カテゴリー名');
      if(stored.some(function(c){return c.name.trim()===name;})||shared.some(function(c){return c.name===name;}))return;
      stored.push({id:demandCategoryId(),name:name});
    });
    return stored;
  }
  function demandTemplate(items){return (Array.isArray(items)?items:[]).map(function(item){var template={id:item.id,name:item.name};if(item.category!==undefined)template.category=item.category;if(item.categoryId!==undefined)template.categoryId=item.categoryId;return template;});}
  function demandItems(snapshot){return copy(Array.isArray(snapshot&&snapshot.specialDemand)?snapshot.specialDemand:[]);}
  function syncDemandPreset(all,event){
    if(!event||!event.presetId||(event.type!=='nearby'&&event.type!=='special'))return;
    var items=event.type==='nearby'?mutableNearbyPresets(all):mutableSpecialPresets(all);
    var preset=items.find(function(item){return item.id===event.presetId;});
    if(preset)preset.snapshot.specialDemand=demandTemplate(event.snapshot&&event.snapshot.specialDemand);
  }
  function findDuplicateSpecial(all,storeId,event,excludeId){
    if(!event||event.type!=='special'||!event.snapshot)return null;
    var store=all&&all.stores&&all.stores[storeId],items=store&&Array.isArray(store.events)?store.events:[];
    var title=String(event.snapshot.title||'').trim();
    return items.find(function(item){
      return item&&item.type==='special'&&item.id!==excludeId&&String(item.snapshot&&item.snapshot.title||'').trim()===title&&item.startDate===event.startDate&&item.endDate===event.endDate;
    })||null;
  }
  function list(all,storeId,start,end){
    end=end||start;
    var global=all.eventManagement?all.eventManagement.events:[],local=(all.stores[storeId]||{}).events||[];
    return copy(global.concat(local).filter(function(e){return e.startDate<=end&&e.endDate>=start;}));
  }
  function id(){return 'evt_'+(root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():Date.now().toString(36)+'_'+Math.random().toString(36).slice(2));}
  function segmentId(){return 'seg_'+(root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():Date.now().toString(36)+'_'+Math.random().toString(36).slice(2));}
  function demandId(){return 'dmd_'+(root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():Date.now().toString(36)+'_'+Math.random().toString(36).slice(2));}
  function management(all){return all.eventManagement||(all.eventManagement={version:1,presets:[],events:[]});}
  function add(all,storeId,event){
    var e=copy(event);e.id=id();
    if(e.scope==='global')management(all).events.push(e);
    else{requireValue(!!all.stores[storeId],'対象店舗がありません。');(all.stores[storeId].events||(all.stores[storeId].events=[])).push(e);}
    validate(all);return e.id;
  }
  var model={validate:validate,validateSnapshot:validateSnapshot,summary:summary,targetForCategory:targetForCategory,segmentsForCategory:segmentsForCategory,segmentSummary:segmentSummary,list:list,presets:presets,specialPresets:specialPresets,nearbyPresets:nearbyPresets,demandCategories:demandCategories,appendDemandFavorites:appendDemandFavorites,demandItems:demandItems,demandCounts:demandCounts,demandDays:demandDays,demandDay:demandDay,demandPeriod:demandPeriod,demandTemplate:demandTemplate,hourlyDemandDay:hourlyDemandDay,validateHourlyDemand:validateHourlyDemand,preserveHourlyDemand:preserveHourlyDemand,setHourlyDemand:setHourlyDemand,syncDemandPreset:syncDemandPreset,findDuplicateSpecial:findDuplicateSpecial,add:add,copy:copy};
  if(typeof module!=='undefined'&&module.exports)module.exports=model;
  if(!root.document)return;
  root.InsightEvents=model;
  if(root.document.currentScript?.dataset?.insightRecoveryModel==="true")return;

  function init(){
    if(root.__insightEventsV1)return;
    root.__insightEventsV1=true;
    var doc=root.document,activeDialog=null,preview=null;
    function el(tag,text,cls){var n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
    function button(text,fn){var b=el('button',text);b.type='button';b.onclick=fn;return b;}
    function selectedDate(){return root.InsightDateContext&&typeof root.InsightDateContext.getSelectedIso==='function'?root.InsightDateContext.getSelectedIso():'';}
    function transaction(fn,after,approve){
      if(preview){
        void preview.save(function(next){fn(next);validate(next);},function(){render();if(after)after();},approve);
        return;
      }
      try{
        if(approve&&!approve())return;
        if(!root.InsightStorage)throw new Error('保存機能を初期化できませんでした。');
        root.InsightStorage.transaction(allStores,fn,validate,function(next){
          if(next.eventManagement!==undefined)allStores.eventManagement=next.eventManagement;
          Object.keys(next.stores).forEach(function(key){if(next.stores[key].events!==undefined)allStores.stores[key].events=next.stores[key].events;});
        });
        render();if(after)after();
      }catch(e){alert('イベントを保存できませんでした。\n'+e.message+'\n入力済みデータは変更していません。');}
    }

    function dialog(title){
      var d=el('dialog',undefined,'ie-dialog'),head=el('header');
      var h=el('h2',title);h.id=id();d.setAttribute('aria-labelledby',h.id);head.append(h,button('閉じる',function(){d.close();}));d.append(head);
      d.addEventListener('close',function(){d.remove();if(activeDialog===d)activeDialog=null;});doc.body.append(d);d.showModal();return d;
    }
    function field(parent,label,type,value){var l=el('label',label),input=el(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.value=value==null?'':String(value);input.setAttribute('aria-label',label);l.append(input);parent.append(l);return input;}
    function locationEditor(parent,snapshot){
      var box=el('div',undefined,'ie-location-editor'),list=el('div'),rows=[];
      parent.append(box);box.append(list);
      function addLocation(value,focus){
        var row=el('div',undefined,'ie-location-row'),input=field(row,'イベント場所','text',value);
        input.required=true;
        var entry={row:row,input:input,remove:null};
        entry.remove=button('削除',function(){
          rows.splice(rows.indexOf(entry),1);row.remove();refresh();
        });
        entry.remove.setAttribute('aria-label','この場所を削除');
        row.append(entry.remove);rows.push(entry);list.append(row);refresh();
        if(focus)input.focus();
      }
      function refresh(){rows.forEach(function(entry){entry.remove.disabled=rows.length===1;});}
      var values=String(snapshot&&snapshot.location||'').split(/\r?\n/).map(function(value){return value.trim();}).filter(Boolean);
      (values.length?values:['']).forEach(function(value){addLocation(value,false);});
      box.append(button('＋場所を追加',function(){addLocation('',true);}));
      return function(){
        var values=rows.map(function(entry){var value=entry.input.value.trim();requireValue(value!=='','イベント場所を入力してください。');return value;});
        return Array.from(new Set(values)).join('\n');
      };
    }
    function select(parent,label,options,value){var l=el('label',label),s=el('select');Object.keys(options).forEach(function(k){var o=el('option',options[k]);o.value=k;s.append(o);});s.value=value;s.setAttribute('aria-label',label);l.append(s);parent.append(l);return s;}
    function takeDemandFavorites(snapshot){
      var names=[];
      (snapshot.specialDemand||[]).forEach(function(item){
        if(item.__saveFavorite&&item.category)names.push(item.category);
        delete item.__saveFavorite;
      });
      return Array.from(new Set(names));
    }
    function manageDemandCategories(onSaved){
      var d=dialog('よく使うカテゴリーを管理'),body=el('div',undefined,'ie-demand-category-manager'),draft=copy(demandCategories(allStores));
      d.classList.add('ie-preset-editor');d.append(body);
      function draw(){
        body.replaceChildren();
        body.append(el('p','2店舗共通です。変更・削除しても過去のイベント・催事実績は変更されません。','ie-muted'));
        var listBox=el('div',undefined,'ie-demand-favorites-list');
        draft.forEach(function(category,index){
          var row=el('div',undefined,'ie-demand-favorite-row'),name=field(row,'カテゴリー名','text',category.name);
          name.maxLength=2000;name.oninput=function(){category.name=name.value;};
          var controls=el('div',undefined,'ie-demand-favorite-controls');
          var up=button('↑',function(){var item=draft.splice(index,1)[0];draft.splice(index-1,0,item);draw();});
          var down=button('↓',function(){var item=draft.splice(index,1)[0];draft.splice(index+1,0,item);draw();});
          up.disabled=index===0;down.disabled=index===draft.length-1;
          up.setAttribute('aria-label',category.name+'を上へ移動');down.setAttribute('aria-label',category.name+'を下へ移動');
          controls.append(up,down,button('削除',function(){draft.splice(index,1);draw();}));row.append(controls);listBox.append(row);
        });
        body.append(listBox,button('＋ カテゴリーを追加',function(){draft.push({id:demandCategoryId(),name:''});draw();}));
        var actions=el('div',undefined,'ie-actions'),save=button('保存する',function(){
          try{
            var seen=new Set(),shared=allStores.salesCountManagement&&Array.isArray(allStores.salesCountManagement.categories)?allStores.salesCountManagement.categories:[];
            draft.forEach(function(category){
              category.name=category.name.trim();str(category.name,'特需商品カテゴリー名');
              requireValue(!seen.has(category.name),'同じカテゴリー名は登録できません。');seen.add(category.name);
              requireValue(!shared.some(function(c){return c.name===category.name;}),'販売数入力に同じカテゴリー名があります：'+category.name);
            });
            transaction(function(next){mutableDemandCategories(next).splice(0,mutableDemandCategories(next).length,...copy(draft));},function(){
              d.close();if(onSaved)onSaved();
            });
          }catch(err){alert(err.message);}
        });save.className='ie-primary';
        actions.append(button('キャンセル',function(){d.close();}),save);body.append(actions);
      }
      draw();
    }
    function specialDemandEditor(parent,snapshot,templateOnly,period){
      var section=el('section',undefined,'ie-demand-editor'),head=el('div',undefined,'ie-demand-head'),listBox=el('div',undefined,'ie-demand-list'),rows=[];
      var compact=!templateOnly;
      if(compact)section.classList.add('ie-demand-compact');
      function refreshAll(){rows.forEach(function(row){row.refreshCategoryOptions();});if(compact)drawGroups();}
      function categoryKey(row){var choice=row.categorySelect.value;return choice==='custom'?'custom:'+row.customCategory.value.trim():choice;}
      function categoryName(row){return row.categorySelect.value==='custom'?(row.customCategory.value.trim()||'未分類'):row.picker.textContent;}
      function openRowCategory(row){row.categoryField.hidden=false;row.categoryConfirm.hidden=false;row.picker.focus();}
      function chooseRowCategory(members){
        if(members.length===1){openRowCategory(members[0]);return;}
        var pickerDialog=dialog('カテゴリーを変更する商品');
        members.forEach(function(row){pickerDialog.append(button(row.name.value.trim()||'名称未入力',function(){pickerDialog.close();openRowCategory(row);}));});
      }
      function drawGroups(){
        if(!compact)return;
        var groups=new Map();
        rows.forEach(function(row){var key=categoryKey(row);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);});
        listBox.replaceChildren();
        var firstGroup=true;groups.forEach(function(members){
          var first=members[0],group=el('section',undefined,'ie-demand-group'),header=el('div',undefined,'ie-demand-group-head');
          var label=button(categoryName(first),function(){chooseRowCategory(members);});label.className='ie-demand-group-name';label.setAttribute('aria-label',categoryName(first)+'のカテゴリーを変更');
          var add=button('＋商品',function(){var seed={category:first.categorySelect.value?categoryName(first):''};if(first.categorySelect.value.indexOf('master:')===0)seed.categoryId=first.categorySelect.value.slice(7);var row=addRow(seed,false,true);row.categorySelect.value=first.categorySelect.value;row.customCategory.value=first.customCategory.value;row.refreshCategoryOptions();drawGroups();row.name.focus();});
          add.setAttribute('aria-label',categoryName(first)+'に商品を追加');add.className='ie-demand-group-add';
          header.append(label,el('span',firstGroup?'用意数':'','ie-demand-quantity-heading'),el('span',firstGroup?'販売数':'','ie-demand-quantity-heading'),add);firstGroup=false;
          group.append(header);members.forEach(function(row){group.append(row.el);});listBox.append(group);
        });
      }
      function closeAllPickers(except){rows.forEach(function(row){if(row!==except)row.closePicker();});}
      function onOutsidePointer(e){
        if(!section.contains(e.target))closeAllPickers();else rows.forEach(function(row){if(!row.el.contains(e.target))row.closePicker();});
        if(menu&&!controls.contains(e.target))closeMenu();
      }
      doc.addEventListener('pointerdown',onOutsidePointer);
      var ownerDialog=parent.closest('dialog');if(ownerDialog)ownerDialog.addEventListener('close',function(){doc.removeEventListener('pointerdown',onOutsidePointer);},{once:true});
      var controls=el('div',undefined,'ie-demand-head-actions'),menu=null,manageButton;
      function closeMenu(){if(menu){menu.hidden=true;manageButton.setAttribute('aria-expanded','false');}}
      if(compact){
        menu=el('div',undefined,'ie-demand-manage-menu');menu.id=id();menu.hidden=true;
        manageButton=button('カテゴリー管理',function(){var opening=menu.hidden;closeMenu();if(opening){menu.hidden=false;manageButton.setAttribute('aria-expanded','true');}});
        manageButton.setAttribute('aria-expanded','false');manageButton.setAttribute('aria-controls',menu.id);
        menu.append(button('カテゴリーを追加',function(){closeMenu();var row=addRow(null,true);row.picker.focus();}),
          button('よく使うカテゴリーを管理',function(){closeMenu();manageDemandCategories(refreshAll);}));
        controls.append(manageButton,menu);
        controls.addEventListener('keydown',function(event){if(event.key==='Escape'&&!menu.hidden){event.stopPropagation();event.preventDefault();closeMenu();manageButton.focus();}});
      }else controls.append(button('カテゴリー管理',function(){manageDemandCategories(refreshAll);}),button('＋追加',function(){addRow(null);}));
      head.append(el('strong','特需商品'),controls);
      section.append(head);if(templateOnly)section.append(el('p','商品名とカテゴリーを登録します。用意数と販売数は開催ごとに入力します。','ie-muted'));
      var dateSelect=null,dateLabel=null,dateTabs=null,activeDate='',previousStart='',previousMulti=false,periodReady=false;
      if(period){
        dateLabel=el('div',undefined,'ie-demand-date-label');dateLabel.setAttribute('role','group');dateLabel.setAttribute('aria-label','特需商品の入力日');
        dateSelect=el('select');dateSelect.setAttribute('aria-label','特需商品の入力日');
        dateTabs=el('div',undefined,'ie-demand-date-tabs');dateLabel.append(dateTabs,dateSelect);dateLabel.hidden=true;
        var host=period().host;if(host)host.append(dateLabel);else section.insertBefore(dateLabel,head);
      }
      function drawDateTabs(){
        if(!dateTabs)return;
        var entries=Array.from(dateSelect.options);
        dateTabs.replaceChildren();dateSelect.hidden=entries.length<=7;dateTabs.hidden=entries.length>7;
        if(entries.length>7)return;
        entries.forEach(function(entry){
          var label=entry.value?String(Number(entry.value.slice(5,7)))+'/'+String(Number(entry.value.slice(8,10)))+'（'+'日月火水木金土'[new Date(entry.value+'T12:00:00Z').getUTCDay()]+'）':entry.textContent;
          var tab=button(label,function(){capture();activeDate=entry.value;dateSelect.value=activeDate;rows.forEach(showRow);drawDateTabs();var next=Array.from(dateTabs.children).find(function(node){return node.dataset.date===activeDate;});if(next)next.focus();});
          tab.dataset.date=entry.value;tab.setAttribute('aria-pressed',String(entry.value===activeDate));dateTabs.append(tab);
        });
      }
      section.append(listBox);parent.append(section);
      function rawCounts(item){return {prepared:item&&item.prepared!=null?String(item.prepared):'',sold:item&&item.sold!=null?String(item.sold):''};}
      function capture(){
        if(!periodReady)return;
        rows.forEach(function(row){
          var counts={prepared:row.prepared.value,sold:row.sold.value};
          if(activeDate){
            if(counts.prepared.trim()||counts.sold.trim())row.daily[activeDate]=counts;
            else delete row.daily[activeDate];
          }else row.legacy=counts;
        });
      }
      function showRow(row){
        if(!row.prepared)return;
        var counts=activeDate?row.daily[activeDate]||{}:row.legacy;
        row.prepared.value=counts.prepared||'';row.sold.value=counts.sold||'';
      }
      function refreshPeriod(){
        if(!period)return;
        capture();
        var bounds=period(),days=demandDays(bounds.start,bounds.end),multi=days.length>1,
          hasDaily=rows.some(function(row){return row.hadDaily||Object.keys(row.daily).length>0;});
        // A draft entered for a newly registered single day keeps its date if the range expands.
        if(periodReady&&!previousMulti&&multi&&previousStart){
          rows.forEach(function(row){
            if(!row.hadLegacy&&(row.legacy.prepared.trim()||row.legacy.sold.trim())){
              row.daily[previousStart]=row.legacy;row.legacy=rawCounts(null);row.hadDaily=true;
            }
          });
        }
        var hasLegacy=rows.some(function(row){return row.hadLegacy||row.legacy.prepared.trim()||row.legacy.sold.trim();});
        dateSelect.replaceChildren();
        if(multi||hasDaily){
          if(hasLegacy){var legacy=el('option','期間合計（従来記録）');legacy.value='';dateSelect.append(legacy);}
          days.forEach(function(day){var option=el('option',day.replace(/-/g,'/'));option.value=day;dateSelect.append(option);});
          if(!periodReady&&!hasDaily&&hasLegacy)activeDate='';
          else if(activeDate?!days.includes(activeDate):!hasLegacy)activeDate=days.includes(bounds.selected)?bounds.selected:days[0]||'';
          if(!activeDate&&hasLegacy)dateSelect.value='';else dateSelect.value=activeDate;
          dateLabel.hidden=rows.length===0;
        }else{activeDate='';dateLabel.hidden=true;}
        previousStart=bounds.start;previousMulti=multi;periodReady=true;rows.forEach(showRow);drawDateTabs();
      }
      if(dateSelect)dateSelect.onchange=function(){capture();activeDate=dateSelect.value;rows.forEach(showRow);drawDateTabs();};
      function addRow(seed,editingCategory,deferDraw){
        seed=seed||{};
        var rowEl=el('div',undefined,'ie-demand-row'),categoryField=el('div',undefined,'ie-demand-category-field'),categorySelect=el('select'),customCategory=el('input');
        categoryField.append(el('span','カテゴリー'));
        categorySelect.setAttribute('aria-label','カテゴリー');categorySelect.hidden=true;
        var pickerPanel=el('div',undefined,'ie-demand-picker-panel');pickerPanel.hidden=true;pickerPanel.id=id();
        function closePicker(){pickerPanel.hidden=true;picker.setAttribute('aria-expanded','false');}
        var picker=button('未分類',function(){
          var opening=pickerPanel.hidden;closeAllPickers();
          if(opening){pickerPanel.hidden=false;picker.setAttribute('aria-expanded','true');}else closePicker();
        });
        picker.className='ie-demand-picker-trigger';
        picker.setAttribute('aria-label','カテゴリーを選択');
        picker.setAttribute('aria-expanded','false');picker.setAttribute('aria-controls',pickerPanel.id);
        customCategory.type='text';customCategory.placeholder='独自カテゴリー名';
        customCategory.setAttribute('aria-label','独自カテゴリー名');customCategory.maxLength=2000;
        var favoriteLabel=el('label',undefined,'ie-demand-favorite-check'),saveFavorite=el('input');
        saveFavorite.type='checkbox';saveFavorite.setAttribute('aria-label','よく使うカテゴリーに追加する');
        favoriteLabel.append(saveFavorite,el('span','よく使うカテゴリーに追加する'));
        var categoryConfirm=button('決定',function(){if(categorySelect.value==='custom'&&!customCategory.value.trim()){customCategory.focus();return;}categoryField.hidden=true;categoryConfirm.hidden=true;closePicker();drawGroups();name.focus();});
        categoryConfirm.className='ie-demand-category-confirm';categoryConfirm.hidden=!compact;categoryField.append(picker,pickerPanel,categorySelect,customCategory,favoriteLabel);if(compact)categoryField.append(categoryConfirm);rowEl.append(categoryField);
        if(compact)categoryField.hidden=!editingCategory;
        var master=allStores.salesCountManagement&&Array.isArray(allStores.salesCountManagement.categories)?allStores.salesCountManagement.categories:[],knownFavorites=[];
        function updateCategoryInput(){
          var isCustom=categorySelect.value==='custom';
          customCategory.hidden=!isCustom;favoriteLabel.hidden=!isCustom;
        }
        function refreshPicker(){
          var selectedOption=Array.from(categorySelect.options).find(function(option){return option.selected;});
          picker.textContent=selectedOption?selectedOption.textContent:'未分類';picker.title=picker.textContent;
          pickerPanel.replaceChildren();
          function choice(value,name,parent){
            var item=button(name,function(){
              categorySelect.value=value;
              categorySelect.dispatchEvent(new Event('change',{bubbles:true}));
              closePicker();picker.focus();
            });
            item.className='ie-demand-picker-choice';
            if(categorySelect.value===value)item.classList.add('is-selected');
            parent.append(item);
          }
          var favorites=demandCategories(allStores);
          if(favorites.length){
            pickerPanel.append(el('strong','よく使うカテゴリー','ie-demand-picker-heading'));
            var favoriteGrid=el('div',undefined,'ie-demand-picker-options');
            favorites.forEach(function(item){choice('favorite:'+item.id,item.name,favoriteGrid);});
            pickerPanel.append(favoriteGrid);
          }
          var others=el('div',undefined,'ie-demand-picker-others');others.hidden=true;
          var more=button('その他のカテゴリーを表示  ›',function(){
            others.hidden=!others.hidden;
            more.textContent=others.hidden?'その他のカテゴリーを表示  ›':'その他のカテゴリーを閉じる  ⌃';
          });
          more.className='ie-demand-picker-more';pickerPanel.append(more);
          var otherGrid=el('div',undefined,'ie-demand-picker-options');
          Array.from(categorySelect.options).filter(function(option){return option.value.indexOf('master:')===0;}).forEach(function(option){choice(option.value,option.textContent,otherGrid);});
          if(otherGrid.childElementCount)others.append(otherGrid);
          else others.append(el('span','選択できるカテゴリーはありません','ie-muted'));
          pickerPanel.append(others);
          var aux=el('div',undefined,'ie-demand-picker-aux');
          choice('custom','自由入力',aux);choice('','未分類',aux);
          pickerPanel.append(aux);
        }
        function refreshCategoryOptions(){
          var oldChoice=categorySelect.options.length?categorySelect.value:(seed.categoryId?'master:'+seed.categoryId:seed.category&&demandCategories(allStores).find(function(c){return c.name===seed.category;})?'favorite:'+demandCategories(allStores).find(function(c){return c.name===seed.category;}).id:seed.category?'custom':''),oldFavorite=oldChoice.indexOf('favorite:')===0?knownFavorites.find(function(c){return c.id===oldChoice.slice(9);}):null;
          var oldName=oldFavorite&&oldFavorite.name||'';
          var currentCustom=customCategory.value;
          categorySelect.replaceChildren();
          var favoriteItems=demandCategories(allStores);
          knownFavorites=favoriteItems.map(function(c){return {id:c.id,name:c.name};});
          if(favoriteItems.length){
            var favoriteGroup=el('optgroup');favoriteGroup.label='よく使うカテゴリー';
            favoriteItems.forEach(function(c){var opt=el('option',c.name);opt.value='favorite:'+c.id;favoriteGroup.append(opt);});
            categorySelect.append(favoriteGroup);
          }
          var sharedGroup=el('optgroup');sharedGroup.label='販売数入力のカテゴリー';
          master.forEach(function(c){
            if(c.hidden&&c.id!==seed.categoryId&&oldChoice!=='master:'+c.id)return;
            var opt=el('option',c.name+(c.hidden?'（非表示）':''));opt.value='master:'+c.id;sharedGroup.append(opt);
          });
          if(sharedGroup.childElementCount)categorySelect.append(sharedGroup);
          var otherGroup=el('optgroup');otherGroup.label='その他';
          var customOption=el('option','その他（自由入力）');customOption.value='custom';
          var unsetOption=el('option','未分類');unsetOption.value='';
          otherGroup.append(customOption,unsetOption);categorySelect.append(otherGroup);
          if(oldChoice&&Array.from(categorySelect.options).some(function(o){return o.value===oldChoice;})){
            categorySelect.value=oldChoice;
          }else if(oldChoice.indexOf('favorite:')===0&&oldName){
            categorySelect.value='custom';customCategory.value=oldName;
          }else if(!oldChoice){
            categorySelect.value='';
          }else{
            categorySelect.value='custom';customCategory.value=currentCustom||seed.category||'';
          }
          updateCategoryInput();refreshPicker();
        }
        var favorites=demandCategories(allStores),favoriteSeed=!seed.categoryId&&seed.category&&favorites.find(function(c){return c.name===seed.category;});
        var initialChoice=seed.categoryId?'master:'+seed.categoryId:favoriteSeed?'favorite:'+favoriteSeed.id:seed.category?'custom':'';
        categorySelect.value=initialChoice;
        customCategory.value=seed.category||'';
        refreshCategoryOptions();
        categorySelect.onchange=function(){if(categorySelect.value!=='custom')saveFavorite.checked=false;updateCategoryInput();refreshPicker();if(compact)drawGroups();};
        var name=field(rowEl,'名称','text',seed.name||''),prepared=null,sold=null;
        name.required=true;
        if(!templateOnly){
          prepared=field(rowEl,'用意数','text',seed.prepared==null?'':seed.prepared);prepared.inputMode='numeric';prepared.pattern='[0-9]*';
          sold=field(rowEl,'販売数','text',seed.sold==null?'':seed.sold);sold.inputMode='numeric';sold.pattern='[0-9]*';
        }
        if(compact)[name,prepared,sold].forEach(function(input){if(input){var label=input.parentNode;Array.from(label.childNodes).filter(function(node){return node.nodeType===3;}).forEach(function(node){node.remove();});}});
        var remove=button('削除',function(){
          if(period)capture();
          if(Object.keys(row.daily).length&&!confirm('この商品の開催期間中の日別実績も削除します。よろしいですか？'))return;
          var at=rows.findIndex(function(row){return row.el===rowEl;});if(at>=0)rows.splice(at,1);rowEl.remove();if(compact)drawGroups();
        });remove.className='ie-demand-remove';rowEl.append(remove);if(!compact)listBox.append(rowEl);
        var row={id:seed.id||demandId(),el:rowEl,categorySelect:categorySelect,customCategory:customCategory,saveFavorite:saveFavorite,master:master,refreshCategoryOptions:refreshCategoryOptions,closePicker:closePicker,name:name,prepared:prepared,sold:sold,
          legacy:rawCounts(seed),daily:Object.fromEntries(Object.entries(seed.daily||{}).map(function(entry){return [entry[0],rawCounts(entry[1])];})),hadDaily:object(seed.daily),hadLegacy:seed.prepared!=null||seed.sold!=null,
          categoryField:categoryField,categoryConfirm:categoryConfirm,picker:picker};
        rows.push(row);if(periodReady){showRow(row);if(dateLabel&&dateSelect.options.length)dateLabel.hidden=false;}
        if(compact&&!deferDraw)drawGroups();return row;
      }
      (Array.isArray(snapshot&&snapshot.specialDemand)?snapshot.specialDemand:[]).forEach(function(item){addRow(item,false,true);});
      if(compact)drawGroups();refreshPeriod();
      function readDemand(){
        if(period)refreshPeriod();
        var names=new Set();return rows.map(function(row){
          var name=row.name.value.trim();requireValue(name!=='','特需商品名を入力してください。');requireValue(!names.has(name),'同じ特需商品名が重複しています。');names.add(name);
          var item={id:row.id,name:name},categoryChoice=row.categorySelect.value;
          if(categoryChoice==='custom'){
            var category=row.customCategory.value.trim();requireValue(category!=='','独自カテゴリー名を入力してください。');item.category=category;
            if(row.saveFavorite.checked)item.__saveFavorite=true;
          }else if(categoryChoice.indexOf('favorite:')===0){
            var favoriteId=categoryChoice.slice(9),favorite=demandCategories(allStores).find(function(c){return c.id===favoriteId;});
            requireValue(!!favorite,'選択したカテゴリーが見つかりません。');item.category=favorite.name;
          }else if(categoryChoice.indexOf('master:')===0){
            var masterId=categoryChoice.slice(7),selected=row.master.find(function(c){return c.id===masterId;});
            requireValue(!!selected,'選択したカテゴリーが見つかりません。');item.category=selected.name;item.categoryId=selected.id;
          }
          if(!templateOnly){
            function num(raw,label){raw=raw.trim();if(raw==='')return null;var value=Number(raw);requireValue(/^[0-9]+$/.test(raw)&&Number.isSafeInteger(value),label+'を確認してください。');return value;}
            function readCounts(counts){var result={prepared:num(counts.prepared,'用意数'),sold:num(counts.sold,'販売数')};validateDemandCounts(result);return result;}
            var legacy=readCounts(period?row.legacy:{prepared:row.prepared.value,sold:row.sold.value});
            item.prepared=legacy.prepared;item.sold=legacy.sold;
            if(period&&(row.hadDaily||Object.keys(row.daily).length||previousMulti&&!row.hadLegacy&&legacy.prepared===null&&legacy.sold===null)){
              item.daily={};
              Object.keys(row.daily).forEach(function(date){var counts=readCounts(row.daily[date]);if(counts.prepared!==null||counts.sold!==null)item.daily[date]=counts;});
            }
          }
          return item;
        });
      }
      readDemand.refreshPeriod=refreshPeriod;return readDemand;
    }
    function resultCategoryEditor(parent,snapshot){
      var categories=allStores.salesCountManagement&&Array.isArray(allStores.salesCountManagement.categories)?
        allStores.salesCountManagement.categories.filter(function(category){return !category.hidden;}):[];
      var oldIds=Array.isArray(snapshot&&snapshot.resultCategoryIds)?snapshot.resultCategoryIds:null;
      var selected=oldIds?new Set(oldIds):null;
      var box=el('details',undefined,'ie-result-category-options'),heading=el('summary'),state=el('span',undefined,'ie-result-category-state');
      heading.append(el('strong','カテゴリー実績の表示'),state);box.append(heading);
      if(!categories.length){
        state.textContent='表示可能なカテゴリーがありません';
        box.append(el('p','表示可能なカテゴリーがありません。','ie-muted'));
        parent.append(box);
        return function(){return oldIds?copy(oldIds):undefined;};
      }
      var actions=el('div',undefined,'ie-result-category-actions'),grid=el('div',undefined,'ie-result-category-grid'),rows=[];
      function refreshSummary(){
        var count=rows.filter(function(row){return row.check.checked;}).length;
        if(box.open)state.textContent=count===rows.length?'閉じる（すべて選択中）':'閉じる（'+count+' / '+rows.length+'件選択中）';
        else state.textContent=count===rows.length?'すべて表示':count+' / '+rows.length+'件を表示';
      }
      box.addEventListener('toggle',refreshSummary);
      actions.append(button('すべて選択',function(){rows.forEach(function(row){row.check.checked=true;});refreshSummary();}),
        button('すべて解除',function(){rows.forEach(function(row){row.check.checked=false;});refreshSummary();}));
      box.append(actions);
      categories.forEach(function(category){
        var label=el('label'),check=el('input');
        check.type='checkbox';check.value=category.id;
        check.checked=!selected||selected.has(category.id);
        check.setAttribute('aria-label','実績表示 '+category.name);
        check.addEventListener('change',refreshSummary);
        label.append(check,el('span',category.name));grid.append(label);
        rows.push({id:category.id,check:check});
      });
      refreshSummary();box.append(grid);parent.append(box);
      return function(){
        var ids=rows.filter(function(row){return row.check.checked;}).map(function(row){return row.id;});
        requireValue(ids.length>0,'表示する実績カテゴリーを1件以上選択してください。');
        if(ids.length===rows.length)return undefined; // No filter; includes categories added in future.
        // Retain IDs from an existing saved filter if their categories have since been hidden.
        var activeIds=new Set(rows.map(function(row){return row.id;}));
        if(oldIds)oldIds.forEach(function(id){if(!activeIds.has(id)&&ids.indexOf(id)<0)ids.push(id);});
        return ids;
      };
    }
    function specialPresetEditor(parent,snapshot){
      var title=field(parent,'催事名','text',snapshot?snapshot.title:''),note=field(parent,'補足（任意）','textarea',snapshot?snapshot.note:'');title.required=true;
      var readDemand=specialDemandEditor(parent,snapshot,true);
      return function(){
        var result={version:1,title:title.value.trim(),note:note.value.trim(),specialDemand:readDemand()};
        validateSnapshot(result);return result;
      };
    }
    function nearbyPresetEditor(parent,snapshot){
      var readLocation=locationEditor(parent,snapshot),title=field(parent,'イベント名','text',snapshot?snapshot.title:''),note=field(parent,'補足（任意）','textarea',snapshot?snapshot.note:'');title.required=true;
      var readDemand=specialDemandEditor(parent,snapshot,true);
      return function(){
        var result={version:1,title:title.value.trim(),note:note.value.trim(),location:readLocation(),specialDemand:readDemand()};
        requireValue(result.location!=='','イベント場所を入力してください。');validateSnapshot(result);return result;
      };
    }
    function saleEditor(parent,snapshot){
      var initial=snapshot&&snapshot.sale,master=allStores.salesCountManagement&&Array.isArray(allStores.salesCountManagement.categories)?allStores.salesCountManagement.categories:[],options=[],optionKeys=new Set(),selectedKeys=new Set();
      function addOption(key,name,categoryId){if(optionKeys.has(key))return;optionKeys.add(key);options.push({key:key,name:name,categoryId:categoryId});}
      master.filter(function(c){return !c.hidden;}).forEach(function(c){addOption(c.id,c.name,c.id);});
      var initialTargets=initial?(Array.isArray(initial.targets)&&initial.targets.length?initial.targets:[{categoryId:initial.categoryId,category:initial.category,method:initial.method,params:initial.params}]):[];
      var initialSegments=initial&&Array.isArray(initial.segments)?initial.segments:[];
      initialTargets.forEach(function(target){
        var linked=master.find(function(c){return c.id===target.categoryId||c.name===target.category||(c.aliases||[]).indexOf(target.category)>=0;});
        if(linked){addOption(linked.id,linked.name,linked.id);selectedKeys.add(linked.id);}
        else{var legacyKey='legacy:'+target.category;addOption(legacyKey,target.category);selectedKeys.add(legacyKey);}
      });
      initialSegments.forEach(function(segment){
        var linked=master.find(function(c){return c.id===segment.categoryId||c.name===segment.category||(c.aliases||[]).indexOf(segment.category)>=0;});
        if(linked){addOption(linked.id,linked.name,linked.id);selectedKeys.add(linked.id);}
        else{var legacyKey='legacy:'+segment.category;addOption(legacyKey,segment.category);selectedKeys.add(legacyKey);}
      });
      if(!options.length)CATEGORIES.forEach(function(c){addOption('legacy:'+c,c);});
      if(!selectedKeys.size&&options.length)selectedKeys.add(options[0].key);
      
      var categoriesBox=el('fieldset',undefined,'ie-category-options'),legend=el('legend','対象カテゴリー・値引き条件'),categoryList=el('div',undefined,'ie-sale-target-list'),rows=[];categoriesBox.append(legend,categoryList);parent.append(categoriesBox);
      function matchesOption(item,option){return item&&(option.categoryId&&item.categoryId===option.categoryId||item.category===option.name);}
      function initialTarget(option){return initialTargets.find(function(target){return matchesOption(target,option);})||null;}
      function initialPatterns(option){
        var existing=initialSegments.filter(function(segment){return matchesOption(segment,option);});
        if(existing.length)return existing.map(copy);
        var target=initialTarget(option),method=target&&target.method||initial&&initial.method||'amount',params=copy(target&&target.params||initial&&initial.params||{});
        return [{id:segmentId(),categoryId:option.categoryId,category:option.name,label:'',method:method,params:params}];
      }
      function methodSelect(value){
        var method=el('select');Object.keys(METHODS).forEach(function(key){var op=el('option',METHODS[key]);op.value=key;method.append(op);});
        if(value&&!METHODS[value]){var legacy=el('option',value+'（既存方式）');legacy.value=value;method.append(legacy);}method.value=value||'amount';return method;
      }
      function drawCondition(pattern,seed){
        pattern.params.replaceChildren();pattern.inputs={};
        (FIELDS[pattern.method.value]||[]).forEach(function(f){
          var value=seed&&pattern.method.value===seed.method?seed.params&&seed.params[f[0]]:f[0]==='giftType'?'商品無料':f[0]==='giftUnit'?'本':'';
          var input=field(pattern.params,f[1],f.length===2?'text':'number',value),optionalFixedBound=pattern.method.value==='fixed'&&(f[0]==='minPrice'||f[0]==='maxPrice');
          input.required=pattern.row.check.checked&&!optionalFixedBound;
          if(f.length>2){input.min=f[2];input.step=f[0]==='percent'?'0.1':'1';if(f[3]!==undefined)input.max=f[3];}pattern.inputs[f[0]]=input;
        });
      }
      function syncRow(row){
        row.body.classList.toggle('ie-sale-target-body-hidden',!row.check.checked);
        row.patterns.forEach(function(pattern){
          pattern.method.disabled=!row.check.checked;pattern.label.disabled=!row.check.checked;
          Object.keys(pattern.inputs).forEach(function(key){pattern.inputs[key].disabled=!row.check.checked;});
        });
      }
      function updateRemoveButtons(row){row.patterns.forEach(function(pattern){pattern.remove.disabled=row.patterns.length<=1;});}
      function addPattern(row,seed){
        seed=seed||{id:segmentId(),categoryId:row.option.categoryId,category:row.option.name,label:'',method:'amount',params:{}};
        var card=el('div',undefined,'ie-sale-pattern'),top=el('div',undefined,'ie-sale-pattern-top');
        var title=el('strong','値引きパターン '+(row.patterns.length+1)),remove=button('削除',function(){if(row.patterns.length<=1)return;var at=row.patterns.indexOf(pattern);if(at>=0)row.patterns.splice(at,1);card.remove();row.patterns.forEach(function(item,index){item.title.textContent='値引きパターン '+(index+1);});updateRemoveButtons(row);});
        top.append(title,remove);card.append(top);
        var label=field(card,'条件名（任意・例：179円以下）','text',seed.label||'');
        var methodLabel=el('label',undefined,'ie-sale-target-method'),methodText=el('span','セール方式'),method=methodSelect(seed.method||'amount');methodLabel.append(methodText,method);card.append(methodLabel);
        var params=el('div',undefined,'ie-sale-target-params'),pattern={id:seed.id||segmentId(),row:row,card:card,title:title,remove:remove,label:label,method:method,params:params,inputs:{}};card.append(params);row.patterns.push(pattern);row.patternWrap.append(card);
        method.onchange=function(){drawCondition(pattern,null);syncRow(row);};drawCondition(pattern,seed);updateRemoveButtons(row);syncRow(row);return pattern;
      }
      options.forEach(function(option){
        var rowEl=el('div',undefined,'ie-sale-target'),head=el('label',undefined,'ie-sale-target-head'),check=el('input');check.type='checkbox';check.checked=selectedKeys.has(option.key);check.setAttribute('aria-label','対象カテゴリー '+option.name);head.append(check,el('strong',option.name));
        var body=el('div',undefined,'ie-sale-target-body'),patternWrap=el('div',undefined,'ie-sale-pattern-list'),add=button('＋ 値引きパターンを追加',function(){addPattern(row);});
        body.append(patternWrap,add);rowEl.append(head,body);categoryList.append(rowEl);
        var row={option:option,check:check,body:body,patternWrap:patternWrap,patterns:[]};rows.push(row);
        initialPatterns(option).forEach(function(seed){addPattern(row,seed);});
        check.onchange=function(){syncRow(row);};syncRow(row);
      });
      var note=field(parent,'補足（任意）','textarea',snapshot?snapshot.note:'');
      function readPattern(row,pattern){
        var p={};(FIELDS[pattern.method.value]||[]).forEach(function(f){
          var raw=pattern.inputs[f[0]].value.trim(),optionalFixedBound=pattern.method.value==='fixed'&&(f[0]==='minPrice'||f[0]==='maxPrice');
          if(optionalFixedBound&&raw==='')return;
          requireValue(raw!=='',row.option.name+'：'+f[1]+'を入力してください。');p[f[0]]=f.length===2?raw:Number(raw);
        });
        validateSaleCondition(pattern.method.value,p);
        var segment={id:pattern.id||segmentId(),category:row.option.name,label:pattern.label.value.trim(),method:pattern.method.value,params:p};
        if(row.option.categoryId)segment.categoryId=row.option.categoryId;return segment;
      }
      return function(){
        var chosen=rows.filter(function(row){return row.check.checked;});requireValue(chosen.length>0,'対象カテゴリーを1件以上選択してください。');
        var targets=[],segments=[];
        chosen.forEach(function(row){
          requireValue(row.patterns.length>0,row.option.name+'の値引きパターンを1件以上設定してください。');
          var rowSegments=row.patterns.map(function(pattern){return readPattern(row,pattern);}),first=rowSegments[0],target={category:row.option.name,method:first.method,params:copy(first.params)};
          if(row.option.categoryId)target.categoryId=row.option.categoryId;targets.push(target);segments=segments.concat(rowSegments);
        });
        var first=targets[0],categoryNames=targets.map(function(target){return target.category;});
        var sale={category:categoryNames.join('・'),method:first.method,params:copy(first.params),targets:targets,segments:segments};if(first.categoryId)sale.categoryId=first.categoryId;
        var title=categoryNames.join('・')+' セール',result={version:1,title:title,note:note.value.trim(),sale:sale};validateSnapshot(result);return result;
      };
    }
    function openHourlyDemand(existing){
      if(activeDialog)return;
      var source=copy(existing),storeId=allStores.current,days=demandDays(source.startDate,source.endDate);
      if(!days.length){alert('開催期間を確認してください。');return;}
      var date=days.indexOf(selectedDate())>=0?selectedDate():days[0],draft=copy(source.hourlyDemandSales||[]);
      var productId=draft.length?draft[0].id:'',inputs=[],d=dialog('特需商品の時間帯別販売数');activeDialog=d;
      d.classList.add('ie-hourly-demand-dialog','hourly-dialog');var header=d.querySelector('header');header.querySelector('button').remove();
      var content=el('div');d.append(content);
      function product(){return draft.find(function(item){return item.id===productId;});}
      function parseHours(){
        return inputs.map(function(input){
          requireValue(!input.validity.badInput,'時間帯別販売数は0以上の整数で入力してください。');
          var raw=input.value.trim();if(!raw)return null;
          var n=Number(raw);requireValue(/^[0-9]+$/.test(raw)&&Number.isSafeInteger(n),'時間帯別販売数は0以上の整数で入力してください。');return n;
        });
      }
      function capture(){
        var item=product();if(!item||!inputs.length)return;
        var hours=parseHours();requireValue(Number.isSafeInteger(hours.reduce(function(sum,v){return sum+(v===null?0:v);},0)),'販売数の合計が大きすぎます。');
        if(hours.every(function(v){return v===null;}))delete item.daily[date];else item.daily[date]=hours;
      }
      function guarded(fn){try{capture();fn();}catch(err){alert(err.message);}}
      function uniqueName(name,except){str(name,'商品名');requireValue(!draft.some(function(item){return item.id!==except&&item.name.trim()===name.trim();}),'同じ商品名が登録されています。');}
      function showManagement(){
        inputs=[];content.replaceChildren();var previousStats=header.querySelector('.hourly-dialog-summary');if(previousStats)previousStats.remove();
        content.append(el('h3','商品管理'));
        var listBox=el('div',undefined,'ie-hd-management');
        draft.forEach(function(item){
          var row=el('div',undefined,'ie-hd-manage-row'),name=el('input');name.type='text';name.value=item.name;name.setAttribute('aria-label',item.name+'の商品名');name.maxLength=2000;
          var rename=button('変更',function(){try{var value=name.value.trim();uniqueName(value,item.id);item.name=value;showManagement();}catch(e){alert(e.message);}});
          var remove=button('削除',function(){
            if(!confirm(item.name+'の時間帯別販売数を開催期間全体から削除します。よろしいですか？'))return;
            draft=draft.filter(function(row){return row.id!==item.id;});if(productId===item.id)productId=draft.length?draft[0].id:'';showManagement();
          });
          row.append(name,rename,remove);listBox.append(row);
        });
        content.append(listBox);
        var addRow=el('div',undefined,'ie-hd-manage-row'),newName=el('input');newName.type='text';newName.maxLength=2000;newName.placeholder='商品名';newName.setAttribute('aria-label','追加する商品名');
        function addProduct(){try{var name=newName.value.trim();uniqueName(name,'');var item={id:'hourly_'+demandId(),name:name,daily:{}};draft.push(item);productId=item.id;showManagement();}catch(e){alert(e.message);}}
        newName.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();addProduct();}});
        addRow.append(newName,button('＋商品を追加',addProduct));content.append(addRow);
        var actions=el('div',undefined,'hourly-actions');actions.append(button('戻る',draw));content.append(actions);
      }
      function draw(){
        inputs=[];content.replaceChildren();var previousStats=header.querySelector('.hourly-dialog-summary');if(previousStats)previousStats.remove();
        var top=el('div',undefined,'ie-hd-top');top.append(el('strong',source.snapshot.title));
        var dateWrap=el('div',undefined,'ie-hd-dates');dateWrap.setAttribute('role','group');dateWrap.setAttribute('aria-label','時間帯別販売数の入力日');
        if(days.length<=7){days.forEach(function(day){
          var b=button(day.replace(/^\d{4}-/,'').replace('-','/'),function(){guarded(function(){date=day;draw();});});
          b.setAttribute('aria-pressed',String(day===date));b.setAttribute('aria-label',day);if(day===date)b.className='ie-primary';dateWrap.append(b);
        });}else{
          var sel=el('select');sel.setAttribute('aria-label','時間帯別販売数の日付');days.forEach(function(day){var o=el('option',day);o.value=day;sel.append(o);});sel.value=date;
          sel.onchange=function(){var value=sel.value;guarded(function(){date=value;draw();});sel.value=date;};dateWrap.append(sel);
        }
        top.append(dateWrap);content.append(top);
        var picker=el('div',undefined,'ie-hd-picker'),selectEl=el('select');selectEl.setAttribute('aria-label','時間帯別販売数の商品');
        if(!draft.length){var empty=el('option','商品を登録');empty.value='';selectEl.append(empty);selectEl.disabled=true;}
        draft.forEach(function(item){var o=el('option',item.name);o.value=item.id;selectEl.append(o);});selectEl.value=productId;
        selectEl.onchange=function(){var value=selectEl.value;guarded(function(){productId=value;draw();});selectEl.value=productId;};
        picker.append(selectEl,button('商品管理',function(){guarded(showManagement);}));content.append(picker);
        var item=product();
        if(item){
          var saved=hourlyDemandDay(item,date),stats=el('div',undefined,'hourly-dialog-summary'),count=el('strong'),total=el('strong');
          stats.append(count,total);header.append(stats);
          var grid=el('div',undefined,'hourly-input-grid');content.append(grid);
          function updateStats(){try{var values=parseHours().filter(function(v){return v!==null;}),sum=values.reduce(function(a,b){return a+b;},0);count.textContent='入力 '+values.length+'/24';total.textContent='合計 '+(Number.isSafeInteger(sum)?sum.toLocaleString('ja-JP')+'個':'—');}catch(_){count.textContent='入力を確認';total.textContent='合計 —';}}
          for(var g=0;g<4;g++){
            var group=el('section',undefined,'hourly-input-group');group.append(el('h3',(g*6)+'〜'+(g*6+5)+'時'));grid.append(group);
            for(var j=0;j<6;j++){
              var h=g*6+j,label=el('label'),caption=el('span',h+'時'),input=el('input');
              input.type='number';input.min='0';input.step='1';input.inputMode='numeric';input.enterKeyHint=h===23?'done':'next';
              input.dataset.hour=String(h);input.setAttribute('aria-label',h+'時台の販売数');input.value=saved.hours[h]===null?'':String(saved.hours[h]);
              input.oninput=updateStats;label.append(caption,input);group.append(label);inputs.push(input);
            }
          }
          inputs.forEach(function(input,index){input.addEventListener('keydown',function(event){if(event.key==='Enter'){event.preventDefault();var next=inputs[index+1];if(next){next.focus();next.select();}else input.blur();}});});
          updateStats();
        }
        var actions=el('div',undefined,'hourly-actions'),saveButton=button('保存する',function(){
          guarded(function(){
            if(storeId!==allStores.current){alert('店舗が変更されています。画面を開き直してください。');return;}
            if(JSON.stringify(draft)===JSON.stringify(source.hourlyDemandSales||[])){d.close();return;}
            transaction(function(next){setHourlyDemand(next,storeId,source.id,source,draft);},function(){d.close();});
          });
        });saveButton.className='hourly-primary';actions.append(button('キャンセル',function(){d.close();}),saveButton);content.append(actions);
      }
      draw();
    }
    function render(){
      var container=doc.getElementById('opsDailyWrap');if(!container)return;
      var old=doc.getElementById('insightEvents');if(old)old.remove();
      var wrap=el('section');wrap.id='insightEvents';wrap.setAttribute('aria-label','店舗イベント');
      var head=el('div',undefined,'ie-head');head.append(el('strong','店舗イベント'),button('＋イベントを追加',function(){openEvent(null);}));wrap.append(head);
      var rows=el('div',undefined,'ie-list');
      try{validate(allStores);list(allStores,allStores.current,selectedDate()).forEach(function(e){
        var chip=el('div',undefined,'ie-chip');chip.title=e.startDate+' 〜 '+e.endDate+(e.snapshot.note?'\n'+e.snapshot.note:'');
        var desc=summary(e.snapshot);
        var details=button(desc,function(){var d=dialog(TYPES[e.type]||e.type);d.append(el('p',desc),el('p',e.startDate+' 〜 '+e.endDate),el('p',e.scope==='global'?'全店舗共通':'この店舗のみ'));if(e.type==='nearby'&&e.snapshot.location)d.append(el('p','場所：'+e.snapshot.location.split(/\r?\n/).join('・')));if(e.snapshot.note){var note=el('p',e.snapshot.note);note.className='ie-note-prewrap';d.append(note);}});details.className='ie-summary';
        var edit=button('編集',function(){openEvent(e);});edit.className='ie-edit';edit.setAttribute('aria-label',desc+'を編集');
        chip.append(el('small',TYPES[e.type]||e.type),details,el('small',e.scope==='global'?'全店舗':'この店舗'));
        var remove=button('×',function(){
          transaction(function(next){var target=e.scope==='global'?next.eventManagement:next.stores[next.current];target.events=target.events.filter(function(v){return v.id!==e.id;});},null,
            function(){return confirm(desc+'\n'+e.startDate+' 〜 '+e.endDate+'\n'+(e.scope==='global'?'全店舗':'この店舗')+'の開催記録を期間全体から削除します。過去の日付の表示も消えます。\nよろしいですか？');});
        });remove.setAttribute('aria-label',desc+'を削除');
        if(e.snapshot.note){
          var noteRow=el('div',undefined,'ie-note-row');noteRow.append(el('span','補足：'+e.snapshot.note,'ie-note'),edit,remove);chip.append(noteRow);
        }else chip.append(edit,remove);
        if(e.scope==='store'&&(e.type==='nearby'||e.type==='special')){
          var hourlyButton=button('時間帯別販売数',function(){openHourlyDemand(e);});hourlyButton.className='ie-hourly-demand-button';hourlyButton.setAttribute('aria-label',desc+'の時間帯別販売数');chip.append(hourlyButton);
        }
        rows.append(chip);
      });}catch(e){rows.append(el('span','イベントデータを読み込めません。バックアップを確認してください。'));}
      wrap.append(rows);container.append(wrap);
    }
    function openEvent(existing){
      if(activeDialog)return;
      var editing=object(existing)&&typeof existing.id==='string'&&existing.id.length>0&&object(existing.snapshot)&&typeof existing.type==='string';
      var source=editing?copy(existing):null,storeId=allStores.current;
      var d=dialog(editing?'店舗イベントを編集':'店舗イベントを追加');d.classList.add('ie-event-add');activeDialog=d;
      var form=el('form');d.append(form);
      var type=select(form,'イベント種別',TYPES,editing?source.type:'sale');
      var dates=el('div',undefined,'ie-dates');form.append(dates);
      var start=field(dates,'開始日','date',editing?source.startDate:selectedDate()),end=field(dates,'終了日','date',editing?source.endDate:selectedDate());start.required=end.required=true;
      var refreshDemandPeriod=null;
      start.onchange=function(){if(validDate(start.value))end.value=start.value;if(refreshDemandPeriod)refreshDemandPeriod();};
      end.onchange=function(){if(refreshDemandPeriod)refreshDemandPeriod();};
      var content=el('div');form.append(content);var read,scope,showAll=false,eventTemplate=null,templatePresetId=null;
      function replaceRegisteredEvent(next,event){
        var oldTarget=source.scope==='global'?management(next):next.stores[storeId];
        requireValue(oldTarget&&Array.isArray(oldTarget.events),'登録済みイベントが見つかりません。');
        var oldIndex=oldTarget.events.findIndex(function(v){return v.id===source.id;});
        requireValue(oldIndex>=0,'登録済みイベントが見つかりません。');
        preserveHourlyDemand(oldTarget.events[oldIndex],event);
        oldTarget.events.splice(oldIndex,1);
        if(event.scope==='global')management(next).events.push(event);
        else{
          requireValue(!!next.stores[storeId],'対象店舗がありません。');
          (next.stores[storeId].events||(next.stores[storeId].events=[])).push(event);
        }
      }
      function save(snapshot,presetId){
        try{
          requireValue(storeId===allStores.current,'店舗が変更されています。画面を開き直してください。');
          var e={type:type.value,scope:type.value==='sale'||type.value==='campaign'?'global':type.value==='other'?scope.value:'store',startDate:start.value,endDate:end.value,snapshot:snapshot};
          var pendingFavorites=takeDemandFavorites(e.snapshot);
          if(editing)e.id=source.id;
          if(presetId)e.presetId=presetId;
          else if(editing&&source.presetId&&type.value===source.type)e.presetId=source.presetId;
          function approve(){
            if(e.type==='special'){
              var duplicate=findDuplicateSpecial(allStores,storeId,e,editing?source.id:null);
              if(duplicate&&!confirm('同じ店舗に同じ催事名・同じ期間の登録があります。\n\n'+e.snapshot.title+'\n'+e.startDate+' 〜 '+e.endDate+'\n\n重複して登録しますか？'))return false;
            }
            return !editing||confirm('登録済みイベントを変更します。\n期間中の表示や関連する比較にも変更内容が反映されます。よろしいですか？');
          }
          transaction(function(next){
            appendDemandFavorites(next,pendingFavorites);syncDemandPreset(next,e);
            if(editing)replaceRegisteredEvent(next,e);else add(next,storeId,e);
          },function(){d.close();},approve);
        }catch(err){alert(err.message);}
      }
      function draw(){
        if(dates.parentNode!==form)form.insertBefore(dates,content);
        content.replaceChildren();refreshDemandPeriod=null;
        if(type.value==='sale'){
          var h=el('div',undefined,'ie-head');h.append(el('strong','よく使うセール'),button('編集',function(){managePresets(draw);}));content.append(h);
          var ps=el('div',undefined,'ie-presets'),items=presets(allStores);items.slice(0,showAll?items.length:6).forEach(function(p){ps.append(button(summary(p.snapshot),function(){save(copy(p.snapshot),p.id);}));});
          if(!items.length)ps.append(el('span','「編集」からよく使うセールを追加できます。','ie-muted'));
          if(items.length>6)ps.append(button(showAll?'折りたたむ':'すべて表示（'+items.length+'件）',function(){showAll=!showAll;draw();}));content.append(ps);
          read=saleEditor(content,editing&&source.type==='sale'?source.snapshot:null);
        }else{
          if(type.value==='other')scope=select(content,'適用範囲',{store:'この店舗のみ',global:'全店舗共通'},editing&&source.type==='other'?source.scope:'store');
          if(type.value==='nearby'||type.value==='special'){
            var isNearby=type.value==='nearby',presetItems=isNearby?nearbyPresets(allStores):specialPresets(allStores);
            var presetHead=el('div',undefined,'ie-head');presetHead.append(el('strong',isNearby?'よく使うイベント':'よく使う催事'),button('編集',function(){(isNearby?manageNearbyPresets:manageSpecialPresets)(draw);}));content.append(presetHead);
            var presetBox=el('div',undefined,'ie-presets');
            presetItems.slice(0,showAll?presetItems.length:6).forEach(function(p){
              presetBox.append(button(p.snapshot.title,function(){eventTemplate=copy(p.snapshot);templatePresetId=p.id;draw();}));
            });
            if(!presetItems.length)presetBox.append(el('span','「編集」から'+(isNearby?'よく使うイベント':'よく使う催事')+'を追加できます。','ie-muted'));
            if(presetItems.length>6)presetBox.append(button(showAll?'折りたたむ':'すべて表示（'+presetItems.length+'件）',function(){showAll=!showAll;draw();}));
            content.append(presetBox);
          }
          var initialSnapshot=eventTemplate||(editing&&source.snapshot?source.snapshot:null);
          var basic=el('div',undefined,'ie-event-basic');
          var title=field(basic,type.value==='special'?'催事名':'イベント名','text',initialSnapshot?initialSnapshot.title:'');title.required=true;
          var readLocation=null;
          if(type.value==='nearby'){
            var place=el('div',undefined,'ie-event-basic-place');basic.append(place);readLocation=locationEditor(place,initialSnapshot);
          }else title.parentNode.classList.add('ie-event-basic-full');
          basic.append(dates);
          var note=field(basic,'補足（任意）','textarea',initialSnapshot?initialSnapshot.note:'');note.parentNode.classList.add('ie-event-basic-full');
          content.append(basic);
          var dateHost=null;
          if(type.value==='special'){
            var nameLabel=title.parentNode,nameLine=el('div',undefined,'ie-demand-name-line ie-event-basic-full');
            basic.insertBefore(nameLine,nameLabel);nameLine.append(nameLabel);dateHost=nameLine;
          }
          var readDemand=(type.value==='nearby'||type.value==='special')?specialDemandEditor(content,initialSnapshot,false,function(){return {start:start.value,end:end.value,selected:selectedDate(),host:dateHost};}):function(){return [];};
          refreshDemandPeriod=readDemand.refreshPeriod||null;
          var readResultCategories=(type.value==='nearby'||type.value==='special')?resultCategoryEditor(content,initialSnapshot):null;
          read=function(){var snapshot={version:1,title:title.value.trim(),note:note.value.trim()};if(readLocation)snapshot.location=readLocation();if(type.value==='nearby'||type.value==='special'){snapshot.specialDemand=readDemand();var resultIds=readResultCategories();if(resultIds!==undefined)snapshot.resultCategoryIds=resultIds;}validateSnapshot(snapshot);return snapshot;};
        }
      }
      type.onchange=function(){showAll=false;eventTemplate=null;templatePresetId=null;draw();};draw();
      
      var actions=el('div',undefined,'ie-actions'),submit=el('button',editing?'変更を保存':'登録する','ie-primary');submit.type='submit';actions.append(button('キャンセル',function(){d.close();}),submit);form.append(actions);
      form.onsubmit=function(e){e.preventDefault();try{save(read(),templatePresetId);}catch(err){alert(err.message);}};
    }
    function manageNearbyPresets(onChange){
      var d=dialog('よく使うイベントを編集'),body=el('div');d.classList.add('ie-preset-editor');d.append(body);d.addEventListener('close',onChange);
      function editor(p){
        body.replaceChildren();var form=el('form');body.append(form);var read=nearbyPresetEditor(form,p&&p.snapshot);
        var actions=el('div',undefined,'ie-actions'),saveButton=el('button','保存する','ie-primary');saveButton.type='submit';actions.append(button('戻る',draw),saveButton);form.append(actions);
        form.onsubmit=function(e){e.preventDefault();try{
          var snapshot=read(),pendingFavorites=takeDemandFavorites(snapshot);
          transaction(function(next){
            appendDemandFavorites(next,pendingFavorites);
            var items=mutableNearbyPresets(next),duplicate=items.find(function(item){return item.id!==(p&&p.id)&&item.snapshot.title.trim()===snapshot.title.trim()&&item.snapshot.location.trim()===snapshot.location.trim();});
            requireValue(!duplicate,'同じイベント名・場所が「よく使うイベント」に登録されています。');
            if(p){var item=items.find(function(v){return v.id===p.id;});requireValue(!!item,'対象が見つかりません。');item.snapshot=copy(snapshot);}
            else items.push({id:id(),snapshot:copy(snapshot)});
          },draw,function(){return !p||confirm('よく使うイベントを変更します.登録済みの開催記録は変更されません。よろしいですか？');});
        }catch(err){alert(err.message);}};
      }
      function draw(){
        body.replaceChildren();body.append(el('p','全店舗共通です。変更・削除しても登録済みのイベントは変更されません。','ie-muted'),button('＋よく使うイベントを追加',function(){editor(null);}));
        var items=nearbyPresets(allStores);items.forEach(function(p,index){
          var row=el('div',undefined,'ie-preset-row'),actions=el('div');row.append(el('span',p.snapshot.title+'（'+p.snapshot.location.split(/\r?\n/).join('・')+'）'));
          function move(delta){transaction(function(next){var a=mutableNearbyPresets(next);var item=a.splice(index,1)[0];a.splice(index+delta,0,item);},draw);}
          var up=button('↑',function(){move(-1);}),down=button('↓',function(){move(1);});up.disabled=index===0;down.disabled=index===items.length-1;up.setAttribute('aria-label','上へ移動');down.setAttribute('aria-label','下へ移動');
          actions.append(button('編集',function(){editor(p);}),button('削除',function(){transaction(function(next){var a=mutableNearbyPresets(next);var at=a.findIndex(function(v){return v.id===p.id;});if(at>=0)a.splice(at,1);},draw,function(){return confirm(p.snapshot.title+'\nよく使うイベントから削除します。登録済みのイベントは残ります。よろしいですか？');});}),up,down);row.append(actions);body.append(row);
        });
      }
      draw();
    }
    function manageSpecialPresets(onChange){
      var d=dialog('よく使う催事を編集'),body=el('div');d.classList.add('ie-preset-editor');d.append(body);d.addEventListener('close',onChange);
      function editor(p){
        body.replaceChildren();var form=el('form');body.append(form);var read=specialPresetEditor(form,p&&p.snapshot);
        var actions=el('div',undefined,'ie-actions'),saveButton=el('button','保存する','ie-primary');saveButton.type='submit';actions.append(button('戻る',draw),saveButton);form.append(actions);
        form.onsubmit=function(e){e.preventDefault();try{
          var snapshot=read(),pendingFavorites=takeDemandFavorites(snapshot);
          transaction(function(next){
            appendDemandFavorites(next,pendingFavorites);
            var items=mutableSpecialPresets(next),duplicate=items.find(function(item){return item.id!==(p&&p.id)&&item.snapshot.title.trim()===snapshot.title.trim();});
            requireValue(!duplicate,'同じ催事名が「よく使う催事」に登録されています。');
            if(p){var item=items.find(function(v){return v.id===p.id;});requireValue(!!item,'対象が見つかりません。');item.snapshot=copy(snapshot);}
            else items.push({id:id(),snapshot:copy(snapshot)});
          },draw,function(){return !p||confirm('よく使う催事を変更します.登録済みの開催記録は変更されません。よろしいですか？');});
        }catch(err){alert(err.message);}};
      }
      function draw(){
        body.replaceChildren();body.append(el('p','全店舗共通です。変更・削除しても登録済みの催事は変更されません。','ie-muted'),button('＋よく使う催事を追加',function(){editor(null);}));
        var items=specialPresets(allStores);items.forEach(function(p,index){
          var row=el('div',undefined,'ie-preset-row'),actions=el('div');row.append(el('span',p.snapshot.title));
          function move(delta){transaction(function(next){var a=mutableSpecialPresets(next);var item=a.splice(index,1)[0];a.splice(index+delta,0,item);},draw);}
          var up=button('↑',function(){move(-1);}),down=button('↓',function(){move(1);});up.disabled=index===0;down.disabled=index===items.length-1;up.setAttribute('aria-label','上へ移動');down.setAttribute('aria-label','下へ移動');
          actions.append(button('編集',function(){editor(p);}),button('削除',function(){transaction(function(next){var a=mutableSpecialPresets(next);var at=a.findIndex(function(v){return v.id===p.id;});if(at>=0)a.splice(at,1);},draw,function(){return confirm(p.snapshot.title+'\nよく使う催事から削除します。登録済みの催事は残ります。よろしいですか？');});}),up,down);row.append(actions);body.append(row);
        });
      }
      draw();
    }
    function managePresets(onChange){
      var d=dialog('よく使うセールを編集'),body=el('div');d.classList.add('ie-preset-editor');d.append(body);d.addEventListener('close',onChange);
      function editor(p){
        body.replaceChildren();var form=el('form');body.append(form);var read=saleEditor(form,p&&p.snapshot);
        var actions=el('div',undefined,'ie-actions'),save=el('button','保存する','ie-primary');save.type='submit';actions.append(button('戻る',draw),save);form.append(actions);
        form.onsubmit=function(e){e.preventDefault();try{
          var snapshot=read();
          transaction(function(next){var m=management(next);if(p){var item=m.presets.find(function(v){return v.id===p.id;});requireValue(!!item,'対象が見つかりません。');item.snapshot=copy(snapshot);}else m.presets.push({id:id(),snapshot:copy(snapshot)});},draw,function(){return !p||confirm('よく使うセールを変更します。登録済みの開催記録は変更されません。よろしいですか？');});
        }catch(err){alert(err.message);}};
      }
      function draw(){
        body.replaceChildren();body.append(el('p','全店舗共通です。変更・削除しても開催済みの内容は変わりません。','ie-muted'),button('＋よく使うセールを追加',function(){editor(null);}));
        var items=presets(allStores);items.forEach(function(p,index){
          var row=el('div',undefined,'ie-preset-row'),actions=el('div');row.append(el('span',summary(p.snapshot)));
          function move(delta){transaction(function(next){var a=management(next).presets;var item=a.splice(index,1)[0];a.splice(index+delta,0,item);},draw);}
          var up=button('↑',function(){move(-1);}),down=button('↓',function(){move(1);});up.disabled=index===0;down.disabled=index===items.length-1;up.setAttribute('aria-label','上へ移動');down.setAttribute('aria-label','下へ移動');
          actions.append(button('編集',function(){editor(p);}),button('削除',function(){transaction(function(next){next.eventManagement.presets=next.eventManagement.presets.filter(function(v){return v.id!==p.id;});},draw,function(){return confirm(summary(p.snapshot)+'\nよく使うセールから削除します。開催記録は残ります。よろしいですか？');});}),up,down);row.append(actions);body.append(row);
        });
      }
      draw();
    }
    if(root.InsightHooks){
      root.InsightHooks.on('quick:render:after','events-render',function(){render();},30);
    }
    function contextEvents(){
      var month=MONTHS.indexOf(selMonth)+1;if(!month)return [];
      var prefix=String(baseYear)+'-'+String(month).padStart(2,'0')+'-';
      var limit=typeof getAIAnalysisThroughDay==='function'?getAIAnalysisThroughDay(baseYear,selMonth):null;
      var last=limit||new Date(Number(baseYear),month,0).getDate();
      return list(allStores,allStores.current,prefix+'01',prefix+String(last).padStart(2,'0'));
    }
    model.getForDate=function(date,storeId){return list(allStores,storeId||allStores.current,date);};
    model.getForPeriod=function(start,end,storeId){return list(allStores,storeId||allStores.current,start,end);};
    model.connectIndexedDBPreview=function(adapter){
      if(preview)throw new Error('The event preview is already connected');
      preview=adapter;
    };
    if(root.ManagementOpsAnalysis){
      var oldGet=root.ManagementOpsAnalysis.getCurrent;
      root.ManagementOpsAnalysis.getCurrent=function(){var a=oldGet.apply(this,arguments);a.events=contextEvents();return a;};
    }
    if(root.InsightHooks){
      root.InsightHooks.on('ai:render:after','events-ai-check',function(){
        var target=doc.getElementById('aiAnalysisChecks');
        if(target){var events=contextEvents();if(events.length)target.append(el('p','店舗イベント：'+events.length+'件。'+events.slice(0,3).map(function(e){return summary(e.snapshot);}).join(' / ')+'。数値変化との関係は該当日の入力と照合してください。','ai-analysis-comment'));}
      },30);
      root.InsightHooks.on('ai:question:before','events-question',function(ctx){
        var q=String(ctx.args[0]);
        if(!/イベント|セール|キャンペーン|祭り|大口注文/.test(q))return;
        var events=contextEvents();
        ctx.result=events.length?'この期間の店舗イベント：\n'+events.map(function(e){return e.startDate+'〜'+e.endDate+'：'+summary(e.snapshot)+(e.snapshot.note?'（'+e.snapshot.note+'）':'');}).join('\n')+'\n数値変化との因果関係は断定せず、該当日の売上・客数と照合してください。':'この期間の店舗イベントはまだありません。';
        ctx.cancel=true;
        return false;
      },5);
    }
    render();
  }
  // The events bridge is required before adopted IndexedDB controls are connected.
  // DOM readiness is sufficient; do not wait for unrelated images or other window-load resources.
  if(document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})(typeof window!=='undefined'?window:globalThis);

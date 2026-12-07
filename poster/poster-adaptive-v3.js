(function(){
'use strict';
const $=id=>document.getElementById(id);
const poster=$('posterCanvas'), pdf=$('savePdf');
if(!poster||!pdf)return;
const K='einstein_poster_photos_v3',MAX=3;
const photoSizes={method:'auto',result:'auto'};
const validPhotoSizes=['auto','70','85','100'];
const limits={title:120,researchers:240,group:20,abstract:110,background:105,question:90,hypothesis:125,variables:250,materials:250,method:700,results:155,graphTitle:24,graphData:500,graphXLabel:28,graphXUnit:12,graphYLabel:28,graphUnit:12,discussion:215,limitations:95,conclusion:175,followup:100,references:150,contributions:150};

const sharedGroups=[
 {fields:['question','hypothesis'],budget:165},
 {fields:['variables','materials','method'],budget:1000},
 {fields:['abstract','results'],budget:175},
 {fields:['discussion','limitations'],budget:255},
 {fields:['conclusion','followup'],budget:225}
];
function getFieldValue(k){return document.querySelector('[data-key="'+k+'"]')?.value||'';}
function effectiveCap(k){
 let max=limits[k]||0;
 for(const g of sharedGroups){
  if(g.fields.includes(k)){
   const others=g.fields.filter(x=>x!==k).reduce((sum,x)=>sum+getFieldValue(x).length,0);
   max=Math.min(max,Math.max(0,g.budget-others));
  }
 }
 return max;
}
function sharedOverflow(){
 return sharedGroups.filter(g=>g.fields.reduce((n,k)=>n+getFieldValue(k).length,0)>g.budget);
}
function recalculateCaps(){
 for(const el of document.querySelectorAll('[data-key]')){
  const k=el.dataset.key;if(!(k in limits))continue;
  const max=effectiveCap(k);
  el.maxLength=Math.max(max,el.value.length);
  const count=el.nextElementSibling?.classList.contains('poster-character-status')?el.nextElementSibling:null;
  if(count){
   count.textContent=el.value.length+' / '+max+'자';
   count.classList.toggle('near-limit',el.value.length>=max||el.value.length>=limits[k]*.90);
  }
 }
}
window.__einsteinPosterCapsV7={limits,sharedGroups,effectiveCap,sharedOverflow,recalculateCaps};

const photos={method:[],result:[]};
const AUTO_FIT_KEY='einstein_poster_auto_fit_v1';
const autoFitButton=$('posterAutoFit');
let autoFit=true;
try{autoFit=localStorage.getItem(AUTO_FIT_KEY)!=='0';}catch(_){}
poster.classList.toggle('poster-auto-fit',autoFit);
// [2026-12-02] '배치 바꾸기': 기본 배치(내용이 많을 때)와 균형 배치(빈 공간 없이 꽉 채움)를 오갑니다.
// 바꾼 배치에서 글이 잘리면 자동으로 이전 배치로 되돌려 출력 불가 상태가 되지 않게 합니다.
function syncAutoFitButton(){
 if(!autoFitButton)return;
 autoFitButton.textContent='▦ 배치 바꾸기 · 지금: '+(autoFit?'균형 배치':'기본 배치');
 autoFitButton.setAttribute('aria-pressed',String(autoFit));
 autoFitButton.title=autoFit?'기본 배치로 바꿉니다. 내용이 많을 때 알맞습니다. 입력한 내용은 그대로입니다.':'빈 공간 없이 두 열을 고르게 채우는 균형 배치로 바꿉니다. 글이 잘리면 자동으로 되돌립니다.';
}
function balancedShrinksPhotos(){
 if(!autoFit)return false;
 const nowB=smallestPhoto();if(nowB===Infinity)return false;
 autoFit=false;poster.classList.remove('poster-auto-fit');resetAutoFitStyles();reflow();const basic=smallestPhoto();
 autoFit=true;poster.classList.add('poster-auto-fit');resetAutoFitStyles();reflow();
 return nowB<basic*0.8;
}
function applyLayout(on){
 autoFit=!!on;
 poster.classList.toggle('poster-auto-fit',autoFit);
 try{localStorage.setItem(AUTO_FIT_KEY,autoFit?'1':'0');}catch(_){}
 resetAutoFitStyles();
 syncAutoFitButton();
 reflow();
 return !lastWarning;
}
// 지금 내용에서 잘리지 않으면서 빈 공간이 적은 배치를 고릅니다.
function emptyShare(){
 const grid=poster.querySelector('.poster-grid');if(!grid)return 0;
 const gr=grid.getBoundingClientRect();if(!gr.height)return 0;
 const cards=[...grid.querySelectorAll('.poster-section')].filter(c=>c.offsetParent&&getComputedStyle(c).display!=='none');
 let used=0;for(const c of cards){const b=c.getBoundingClientRect();used+=b.width*b.height;}
 return Math.max(0,1-used/(gr.width*gr.height));
}
function smallestPhoto(){
 const hs=[...poster.querySelectorAll('.poster-photo-item img')].filter(i=>i.getClientRects().length).map(i=>i.getBoundingClientRect().height);
 return hs.length?Math.min(...hs):Infinity;
}
function chooseBestLayout(){
 const results={};
 for(const mode of [false,true]){applyLayout(mode);results[mode]={ok:!lastWarning,empty:emptyShare(),photo:smallestPhoto()};}
 const photosKept=results[true].photo>=results[false].photo*0.8;
 const pick=results[true].ok&&photosKept&&(!results[false].ok||results[true].empty<results[false].empty-0.03);
 applyLayout(pick);
 return pick?'balanced':'basic';
}
syncAutoFitButton();
if(autoFitButton)autoFitButton.addEventListener('click',function(){
 const previous=autoFit;
 let ok=applyLayout(!previous);
 if(ok&&previous===false&&balancedShrinksPhotos())ok=false;
 if(!ok&&previous===false){
  // 균형 배치에서 글이 잘리면 기본 배치로 되돌리고 이유를 알려 줍니다.
  applyLayout(false);
  const st=$('posterFitStatus');
  layoutNote='ℹ 지금 내용에서는 균형 배치를 쓰면 글이 잘리거나 사진이 너무 작아집니다. 기본 배치가 더 알맞아 그대로 둡니다. 입력한 내용은 바뀌지 않았습니다.';layoutNoteUntil=Date.now()+8000;
  if(st&&!lastWarning){st.classList.remove('problem');st.textContent=layoutNote;}
 }
});
try{const z=JSON.parse(localStorage.getItem(K)||'{}');for(const k of ['method','result']){if(Array.isArray(z[k]))photos[k]=z[k].slice(0,MAX);if(validPhotoSizes.includes(z._sizes?.[k]))photoSizes[k]=z._sizes[k];}}catch(e){}
// Filled sections start expanded after reload/import; empty sections start collapsed.
const editSections=[...document.querySelectorAll('#editor details.section')];
function hasSectionContent(section){
 return [...section.querySelectorAll('[data-key]')].some(el=>String(el.value||'').trim())||
   (!!section.querySelector('#methodImage')&&photos.method.length>0)||
   (!!section.querySelector('#resultImage')&&photos.result.length>0);
}
function syncSectionsFromContent(){editSections.forEach(section=>{section.open=!!hasSectionContent(section);});}
syncSectionsFromContent();
editSections.forEach(section=>section.addEventListener('input',event=>{
 if(event.target.matches('[data-key]')&&String(event.target.value||'').trim())section.open=true;
}));
let busy=false,lastWarning='',paintQueued=false,sequence=0,layoutNote='',layoutNoteUntil=0;
function pickPhotos(k){return photos[k]||[];}
function collect(){let x={};document.querySelectorAll('[data-key]').forEach(el=>x[el.dataset.key]=el.value||'');return x;}
function persist(){try{localStorage.setItem(K,JSON.stringify({...photos,_sizes:photoSizes}));}catch(e){alert('사진 임시저장 공간이 부족합니다. 작업 백업 파일을 저장해 주세요.');}}
function toast(m){const e=$('posterFitStatus');if(e){e.textContent=m;e.classList.add('problem');}}
const sizeLabel=document.querySelector('.preview-head .print-meta');
if(sizeLabel)sizeLabel.textContent='A1 세로 · 모든 모둠 동일 · 594×841mm';
const appRight=document.querySelector('.appbar .right');if(appRight)appRight.textContent='A1 세로 · 글자 수 자동 조절';
const editor=document.querySelector('.intro');
if(editor){const n=document.createElement('div');n.className='poster-fit-message';n.innerHTML='<strong>글자 수 안내</strong><p style="margin:5px 0 0;line-height:1.65">입력 가능한 글자 수는 작성한 항목에 따라 달라집니다. 선택 항목을 비우면 같은 영역의 다른 항목을 더 길게 작성할 수 있습니다.</p><p style="margin:6px 0 0;color:#527885;line-height:1.6">포스터는 모든 모둠이 A1 세로형 1장으로 통일되며, 글자 크기와 사진 배치는 내용에 맞춰 자동 조절됩니다.</p>';editor.after(n);}
const cards=poster.querySelectorAll('.poster-column');
function setHeight(el,n){if(!el)return;const h=n+'px',f='0 0 '+n+'px';if(el.style.getPropertyValue('height')!==h||el.style.getPropertyPriority('height')!=='important')el.style.setProperty('height',h,'important');if(el.style.getPropertyValue('flex')!==f||el.style.getPropertyPriority('flex')!=='important')el.style.setProperty('flex',f,'important');}
if(cards.length===3){[[112,165,180],[150,226],[]].forEach((a,i)=>a.forEach((v,j)=>setHeight(cards[i].children[j],v)));}
const css=document.createElement('style');css.textContent='.poster-title{white-space:normal!important;max-height:64px;line-height:1.12;overflow:hidden}.poster-researchers{white-space:normal;max-height:38px;overflow:hidden}.poster-section .body{line-height:1.48;overflow:hidden}.poster-photo-grid{padding:3px}.poster-photo-item small{font-size:9px}.photo-box{overflow:hidden}.poster-fit-message strong{font-weight:850}#pMethods .poster-method-part[data-item-key="method"]>span{display:block;white-space:pre-wrap}' +
 '#posterCanvas.poster-auto-fit .poster-grid{display:block!important;position:relative!important}' +
 '#posterCanvas.poster-auto-fit .poster-grid>.poster-column{display:contents!important}' +
 '#posterCanvas.poster-auto-fit .poster-grid .poster-section{position:absolute!important;box-sizing:border-box!important;justify-content:center!important;min-width:0!important;overflow:hidden!important}' +
 '#posterCanvas.poster-auto-fit .poster-section h3{font-size:19px!important;line-height:1.32!important;margin-bottom:11px!important}' +
 '#posterCanvas.poster-auto-fit .poster-section .body{flex:0 1 auto!important;min-height:0!important;max-height:calc(100% - 38px);line-height:1.48!important}' +
 '#posterCanvas.poster-auto-fit .poster-section:has(.photo-box){justify-content:flex-start!important}' +
 '#posterCanvas.poster-auto-fit .poster-section .photo-box{flex:1 1 auto!important}' +
 '#posterCanvas.poster-auto-fit .poster-section .poster-chart{width:100%;max-height:calc(100% - 45px)}';
document.head.appendChild(css);
for(const el of document.querySelectorAll('[data-key]')){
 const cap=limits[el.dataset.key];if(!cap)continue;
 el.maxLength=Math.max(cap,el.value.length);
 const count=document.createElement('div');count.className='poster-character-status';
 el.after(count);
 const upd=()=>{recalculateCaps();schedule();};
 el.addEventListener('input',(ev)=>{
   if(ev.isComposing)return;
   // Preserve intentional line breaks in numbered steps and question lists.
   upd();
 },true);
 el.addEventListener('compositionend',upd);
 upd();
}
// Optional button for students on tablets or phones; keyboard Enter does the same.
const multilineKeys=new Set(['abstract','background','question','hypothesis','variables','materials','method','results','discussion','limitations','conclusion','followup','references','contributions']);
for(const textarea of document.querySelectorAll('textarea[data-key]')){
 if(!multilineKeys.has(textarea.dataset.key))continue;
 const btn=document.createElement('button');
 btn.type='button';btn.className='poster-insert-linebreak';
 btn.textContent='↵ 줄바꿈';
 btn.title='현재 커서 위치에서 다음 줄로 이동합니다. Enter 키로도 줄바꿈할 수 있습니다.';
 btn.addEventListener('click',()=>{
  const start=textarea.selectionStart ?? textarea.value.length;
  const end=textarea.selectionEnd ?? start;
  if(textarea.maxLength>0 && textarea.value.length-(end-start)>=textarea.maxLength)return;
  textarea.setRangeText('\n',start,end,'end');
  textarea.dispatchEvent(new Event('input',{bubbles:true}));
  textarea.focus();
 });
 textarea.closest('.field')?.appendChild(btn);
}
const imageInputs=[['method','methodImage','methodPhoto','methodPhotoList'],['result','resultImage','resultPhoto','resultPhotoList']];
for(const [kind,id,,listId] of imageInputs){
 const input=$(id);if(!input)continue;
 input.multiple=true;input.accept='image/png,image/jpeg,image/webp';
 let list=$(listId);if(!list){list=document.createElement('div');list.className='photo-editor-list';list.id=listId;input.after(list);}
 const title=input.closest('.field')?.querySelector('label');if(title)title.textContent=(kind==='method'?'실험 과정 사진':'실험 결과 사진')+' (선택 · 최대 3장)';
 const hint=document.createElement('p');hint.className='hint';hint.textContent='사진은 원본 비율을 고려해 1px 간격으로 꽉 차게 배치됩니다. 비율은 유지하며 가장자리 일부가 잘릴 수 있습니다. 사진 1장당 최대 3MB.';list.before(hint);
 input.addEventListener('change',async e=>{
  e.preventDefault();e.stopImmediatePropagation();
  const current=pickPhotos(kind),files=[...input.files||[]],available=Math.max(0,MAX-current.length);
  if(files.length>available){alert('이 구역은 사진을 최대 '+MAX+'장까지 넣을 수 있습니다. 현재 추가 가능한 수: '+available+'장');}
  for(const file of files.slice(0,available)){
   if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>3*1024*1024){alert('PNG/JPG/WebP 이미지이며 원본 3MB 이하여야 합니다: '+file.name);continue;}
   try{current.push({data:await compress(file),caption:''});}catch(err){alert('사진을 열 수 없습니다: '+file.name);}
  }
  input.value='';persist();renderPhotoList(kind);if(current.length)input.closest('details.section').open=true;schedule();
 },true);
 list.addEventListener('input',e=>{const cap=e.target.closest('[data-photo-caption]');if(!cap)return;const p=pickPhotos(kind)[Number(cap.dataset.photoCaption)];if(p){p.caption=cap.value.slice(0,30);persist();schedule();}});
 list.addEventListener('click',e=>{
  const b=e.target.closest('[data-photo-action]');if(!b)return;
  const ix=Number(b.dataset.photoIndex),arr=pickPhotos(kind),act=b.dataset.photoAction;
  if(ix<0||ix>=arr.length)return;
  if(act==='remove')arr.splice(ix,1);
  if(act==='up'&&ix>0)[arr[ix-1],arr[ix]]=[arr[ix],arr[ix-1]];
  if(act==='down'&&ix<arr.length-1)[arr[ix],arr[ix+1]]=[arr[ix+1],arr[ix]];
  persist();renderPhotoList(kind);schedule();
 });
}
function compress(file){
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{
   const scale=Math.min(1,1050/img.width,800/img.height),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   let data=canvas.toDataURL('image/jpeg',.78);if(data.length>480000)data=canvas.toDataURL('image/jpeg',.60);
   URL.revokeObjectURL(url);resolve(data);
  };
  img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('잘못된 이미지 형식'));};img.src=url;
 });
}
function escapeText(t){return String(t||'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));}
function renderPhotoList(kind){
 const row= imageInputs.find(x=>x[0]===kind);const list=$(row?.[3]||'');if(!list)return;
 list.innerHTML=pickPhotos(kind).map((p,i)=>'<div class="photo-editor-row"><img src="'+p.data+'" alt="첨부된 '+(i+1)+'번째 사진"><input data-photo-caption="'+i+'" maxlength="30" placeholder="사진 '+(i+1)+' 설명 (선택)" value="'+escapeText(p.caption)+'"><button type="button" data-photo-action="up" data-photo-index="'+i+'" title="앞으로 이동" '+(i===0?'disabled':'')+'>↑</button><button type="button" data-photo-action="down" data-photo-index="'+i+'" title="뒤로 이동" '+(i===pickPhotos(kind).length-1?'disabled':'')+'>↓</button><button type="button" data-photo-action="remove" data-photo-index="'+i+'" title="삭제">×</button></div>').join('');
}
function renderPhotos(){
 for(const [kind,,boxId] of imageInputs){
  const box=$(boxId),arr=pickPhotos(kind);if(!box)continue;
  const signature=arr.map(p=>p.data.length+':'+p.data.slice(-100)+':'+p.caption).join('|');
  // Replace the older single-photo rendering when its contents change.
  if(arr.length){
   if(box.dataset.photosV3!==signature||!box.querySelector('.poster-photo-grid')){
    const grid=document.createElement('div');grid.className='poster-photo-grid';
    grid.style.setProperty('--picture-count',String(arr.length));grid.dataset.count=String(arr.length);
    const updateColumns=()=>{
     const imgs=[...grid.querySelectorAll('img')];
     if(imgs.length!==arr.length||imgs.some(img=>!img.naturalWidth||!img.naturalHeight))return;
     const columns=imgs.map(img=>{
      const ratio=img.naturalWidth/img.naturalHeight;
      return 'minmax(0,'+Math.min(2.6,Math.max(.65,ratio)).toFixed(3)+'fr)';
     }).join(' ');
     if(grid.style.getPropertyValue('--tile-columns')!==columns)grid.style.setProperty('--tile-columns',columns);
    };
    for(const p of arr){
     const item=document.createElement('div');item.className='poster-photo-item';
     const img=document.createElement('img');img.alt=p.caption||'실험 사진';
     img.addEventListener('load',updateColumns,{once:true});img.src=p.data;item.appendChild(img);
     if(p.caption){const caption=document.createElement('small');caption.textContent=p.caption;item.appendChild(caption);}
     grid.appendChild(item);
    }
    box.replaceChildren(grid);box.dataset.photosV3=signature;
    updateColumns();
   }
   // Wide frames use a single row; taller frames show one tall tile plus two stacked tiles.
   const grid=box.querySelector('.poster-photo-grid');
   if(grid){
    const ratio=box.clientWidth/Math.max(1,box.clientHeight);
    const layout=arr.length===3&&ratio<2.35?'mosaic':'row';
    if(grid.dataset.layout!==layout)grid.dataset.layout=layout;
   }
  }else{
   if(box.querySelector('.poster-photo-grid')){const text=document.createElement('span');text.textContent=(kind==='method'?'실험 과정 사진':'실험 결과 사진')+' (선택)';box.replaceChildren(text);}
   box.dataset.photosV3='';
  }
 }
}
function fitOne(el,max,min,tol){
 if(!el)return true;
 tol=tol||1;
 let size=max;el.style.fontSize=size+'px';
 while(size>min&&el.scrollHeight>el.clientHeight+tol){size=Math.max(min,size-.5);el.style.fontSize=size+'px';}
 return el.scrollHeight<=el.clientHeight+tol;
}

function setGridRows(node,visible,cssClass){
 const current=[...node.children];
 if(current.length!==visible.length||current.some((e,i)=>e.dataset.itemKey!==visible[i].key)){
  const frag=document.createDocumentFragment();
  for(const x of visible){
   const part=document.createElement('div');part.className=cssClass;part.dataset.itemKey=x.key;
   const strong=document.createElement('strong');strong.textContent=x.label+(x.key==='method'?'':' · ');
   const value=document.createElement('span');value.textContent=x.value;part.append(strong,value);frag.appendChild(part);
  }
  node.replaceChildren(frag);
 }else{
  for(let i=0;i<visible.length;i++){
   const text=current[i].lastElementChild;
   if(text.textContent!==visible[i].value)text.textContent=visible[i].value;
  }
 }
 // Compact rows: place each populated label and its text immediately below the previous one.
 const tracks=visible.map(()=>'max-content').join(' ');
 if(node.style.getPropertyValue('grid-template-rows')!==tracks||node.style.getPropertyPriority('grid-template-rows')!=='important')
  node.style.setProperty('grid-template-rows',tracks,'important');
 node.style.setProperty('align-content','start','important');
 node.style.setProperty('row-gap','5px','important');
}
function renderCompositeSections(){
 const groups=[
  {id:'pQuestionHypothesis',cls:'poster-composite-part',items:[
   {key:'question',label:'연구질문',value:getFieldValue('question').trim()},
   {key:'hypothesis',label:'가설 및 근거',value:getFieldValue('hypothesis').trim()}
  ]},
  {id:'pSummary',cls:'poster-summary-part',items:[
   {key:'abstract',label:'연구 개요',value:getFieldValue('abstract').trim()},
   {key:'results',label:'주요 결과',value:getFieldValue('results').trim()}
  ]},
  {id:'pMethods',cls:'poster-method-part',items:[
   {key:'variables',label:'변인',value:getFieldValue('variables').trim()},
   {key:'materials',label:'재료',value:getFieldValue('materials').trim()},
   {key:'method',label:'실험 절차',value:getFieldValue('method').trim()}
  ]}
 ];
 for(const g of groups){
  const node=$(g.id);if(!node)continue;
  const visible=g.items.filter(item=>item.value.length);
  if(!visible.length)visible.push({key:'empty',label:'',value:'내용을 입력하세요.'});
  setGridRows(node,visible,g.cls);
  for(const part of node.children)part.style.removeProperty('display');
 }
}
// Measure and size content cards using actual rendered text, not fixed input quotas.
// The poster sheet itself stays A1; unused space is outside cards instead of
// appearing as a large blank gap inside short sections.
function naturalHeight(card){
 if(!card||card.style.display==='none')return 0;
 card.style.setProperty('height','auto','important');
 card.style.setProperty('flex','0 0 auto','important');
 card.style.setProperty('align-self','start','important');
 const body=card.querySelector('.body');
 if(body){
  body.style.setProperty('flex','0 0 auto','important');
  body.style.setProperty('height','auto','important');
  body.style.setProperty('overflow','visible','important');
  // Measure at a readable default font instead of an old autoshrunk size.
  if(['pSummary','pMethods','pQuestionHypothesis'].includes(body.id)){
   body.style.setProperty('align-content','start','important');
   for(const item of body.children)item.style.fontSize='12px';
  }else body.style.fontSize='14px';
 }
 const h=Math.max(45,Math.ceil(card.offsetHeight));
 if(body){
  body.style.removeProperty('flex');
  body.style.removeProperty('height');
  body.style.removeProperty('overflow');
 }
 return h;
}
function fitStack(column, specs, overflowName){
 const visible=specs.filter(s=>s.card&&s.card.style.display!=='none');
 if(!visible.length)return null;
 const available=Math.max(0,column.clientHeight||578);
 for(const spec of visible){
  spec.size=spec.kind==='photo'?(spec.min||94):naturalHeight(spec.card);
  if(spec.kind==='graph')spec.min=spec.size;
  else if(spec.kind==='text')spec.min=Math.min(spec.size,spec.min||62);
 }
 const gap=9;
 const total=()=>visible.reduce((sum,s)=>sum+s.size,0)+gap*Math.max(0,visible.length-1);
 // Give extra space to photographs, not empty text cards.
 if(total()<available){
  for(const spec of visible.filter(x=>x.kind==='photo')){
   const room=available-total();
   spec.size+=Math.max(0,Math.min(room,(spec.max||300)-spec.size));
  }
 }
 // When content is long, reduce pictures first; then let text auto-fit.
 let excess=Math.max(0,total()-available);
 for(const kind of ['photo','text']){
  if(excess<=0)break;
  const flexibles=visible.filter(x=>x.kind===kind&&x.size>x.min);
  let capacity=flexibles.reduce((sum,x)=>sum+x.size-x.min,0);
  if(!capacity)continue;
  const toReduce=Math.min(excess,capacity);
  let remaining=toReduce;
  flexibles.forEach((spec,i)=>{
   const cut=i===flexibles.length-1?remaining:toReduce*(spec.size-spec.min)/capacity;
   spec.size-=cut;remaining-=cut;
  });
  excess-=toReduce;
 }
 visible.forEach(spec=>setHeight(spec.card,Math.max(1,Math.floor(spec.size))));
 return total()>available+4?overflowName:null;
}
function fitDiscussionGrid(column){
 const visible=[...column.children].filter(el=>el.style.display!=='none');
 const tracks=visible.length>2?2:1;
 const rowHeights=[];
 const natural=visible.map(el=>naturalHeight(el));
 for(let row=0;row<tracks;row++){
  const pair=natural.slice(row*2,row*2+2);
  rowHeights.push(Math.max(45,...pair));
 }
 const available=Math.max(0,column.clientHeight||269);
 const gap=tracks>1?11:0;
 const total=rowHeights.reduce((a,b)=>a+b,0)+gap;
 if(total>available){
  const usable=Math.max(90,available-gap);
  const ratio=usable/Math.max(1,total-gap);
  for(let i=0;i<rowHeights.length;i++)rowHeights[i]=Math.max(45,Math.floor(rowHeights[i]*ratio));
 }
 column.style.setProperty('grid-template-rows',rowHeights.map(n=>n+'px').join(' '),'important');
 column.style.setProperty('align-content','start','important');
 visible.forEach((card,i)=>{
  setHeight(card,Math.min(natural[i],rowHeights[Math.floor(i/2)]));
  card.style.setProperty('align-self','start','important');
  card.style.gridColumn=visible.length%2===1&&i===visible.length-1?'span 2':'auto';
 });
 return rowHeights.reduce((a,b)=>a+b,0)+gap>available+4?'논의·결론':null;
}
function resetAutoFitStyles(){
 for(const card of poster.querySelectorAll('.poster-grid .poster-section')){
  for(const prop of ['left','top','width','height','flex','position','justify-content','box-sizing'])card.style.removeProperty(prop);
 }
}
function autoFitCardWeight(card){
 const visibleText=(card.querySelector('.body')?.textContent||'').trim();
 if(card.querySelector('.photo-box'))return 210;
 if(card.querySelector('.poster-chart'))return 210;
 return Math.max(95,Math.min(290,85+Math.ceil(visibleText.length/27)*21));
}
function layoutAutoFit(){
 const grid=poster.querySelector('.poster-grid');
 const columns=[...grid.querySelectorAll(':scope > .poster-column')];
 if(columns.length!==3)return ['자동 맞춤 열 구성'];
 const on=column=>[...column.querySelectorAll(':scope > .poster-section')].filter(card=>card.style.display!=='none');
 const left=on(columns[0]),right=on(columns[1]);
 // Preserve group headings; send lower discussion cards to whichever column has more room.
 for(const card of on(columns[2])){
  const score=items=>items.reduce((sum,item)=>sum+autoFitCardWeight(item),0);
  (score(left)<=score(right)?left:right).push(card);
 }
 while(left.length-right.length>=2)right.unshift(left.pop());
 while(right.length-left.length>=2)left.push(right.shift());
 const padLeft=16,padTop=15,gapX=12,gapY=11;
 const width=(grid.clientWidth-padLeft*2-gapX)/2;
 const height=grid.clientHeight-padTop-8;
 const warnings=[];
 // [2026-12-02] 글자 수 추정 대신 실제로 그려 본 높이(기준 글자 14px)로 칸 높이를 나눕니다.
 const BASE_FONT=14;
 function need(card){
  if(card.querySelector('.poster-chart'))return {kind:'chart',h:Math.round(width*0.62)+58};
  if(card.querySelector('.photo-box'))return {kind:'photo',h:190};
  card.style.setProperty('position','absolute','important');
  card.style.setProperty('width',width+'px','important');
  card.style.setProperty('height','auto','important');
  const parts=[...card.querySelectorAll('.poster-composite-part,.poster-summary-part,.poster-method-part')];
  const body=card.querySelector('.body');
  const saved=body?[body.style.maxHeight,body.style.overflow]:null;
  if(body){body.style.setProperty('max-height','none','important');body.style.setProperty('overflow','visible','important');}
  if(parts.length)parts.forEach(p=>p.style.fontSize='13px');else if(body)body.style.fontSize=BASE_FONT+'px';
  const h=Math.ceil(card.scrollHeight)+4;
  if(body){body.style.removeProperty('max-height');body.style.removeProperty('overflow');if(saved[0])body.style.maxHeight=saved[0];}
  card.style.removeProperty('height');
  return {kind:'text',h:Math.max(65,h)};
 }
 // 아래쪽 논의 카드를 실제 필요 높이 기준으로 덜 찬 열에 보냅니다.
 const needs=new Map();
 for(const card of [...left,...right])needs.set(card,need(card));
 left.splice(0,left.length,...on(columns[0]));right.splice(0,right.length,...on(columns[1]));
 for(const card of on(columns[2]))needs.set(card,need(card));
 const colNeed=items=>items.reduce((s,c)=>s+needs.get(c).h,0)+gapY*Math.max(0,items.length-1);
 on(columns[2]).forEach((card,i)=>{
  const target=autoFit?(colNeed(left)<=colNeed(right)?left:right):(i%2?right:left);
  target.push(card);
 });
 while(left.length-right.length>=2&&colNeed(left)>colNeed(right))right.unshift(left.pop());
 while(right.length-left.length>=2&&colNeed(right)>colNeed(left))left.push(right.shift());
 function place(items,col){
  if(!items.length)return;
  const available=Math.max(0,height-gapY*(items.length-1));
  const req=items.map(c=>needs.get(c));
  let sizes=req.map(r=>r.h);
  const sum=sizes.reduce((a,b)=>a+b,0);
  if(sum<=available){
   // 남는 공간: 사진 > 글 > 그래프 순으로 나눕니다(그래프는 비율이 고정이라 크게 키우지 않음).
   let extra=available-sum;
   const w=req.map(r=>r.kind==='photo'?3:r.kind==='chart'?0.35:1);
   const ws=req.reduce((s,r,i)=>s+w[i]*(r.kind==='text'?r.h:150),0);
   sizes=sizes.map((h,i)=>h+(ws?extra*w[i]*(req[i].kind==='text'?req[i].h:150)/ws:0));
  }else{
   // 모자라면 사진·그래프를 최소로 줄이고 나머지 글 칸을 비율대로 줄입니다(글자는 자동으로 작아짐).
   // Reserve a heading plus readable body space even for a short follow-up card.
   const mins=req.map((r,i)=>r.kind==='photo'?120:r.kind==='chart'?160:Math.min(r.h,items[i].querySelector('.poster-method-part,.poster-summary-part,.poster-composite-part')?120:90));
   const floor=mins.reduce((sum,h)=>sum+h,0);
   const room=Math.max(0,available-floor);
   const demand=req.map((r,i)=>Math.max(0,r.h-mins[i]));
   const totalDemand=demand.reduce((sum,h)=>sum+h,0);
   sizes=mins.map((h,i)=>h+(totalDemand?room*demand[i]/totalDemand:0));
   if(floor>available+1)warnings.push('자동 맞춤 항목이 너무 많음');

  }
  let y=padTop;
  items.forEach((card,i)=>{
   const h=i===items.length-1?Math.max(60,padTop+height-y):Math.floor(sizes[i]);
   for(const [key,value] of Object.entries({left:(padLeft+col*(width+gapX))+'px',top:y+'px',width:width+'px',height:h+'px'}))card.style.setProperty(key,value,'important');
   card.style.setProperty('position','absolute','important');
   card.style.setProperty('flex','none','important');
   y+=h+gapY;
  });
 }
 place(left,0);place(right,1);
 return warnings;
}
function optionalSectionLayout(){
 const column1=poster.querySelector('.poster-column:nth-child(1)');
 const column2=poster.querySelector('.poster-column:nth-child(2)');
 const column3=poster.querySelector('.poster-column:nth-child(3)');
 if(!column1||!column2||!column3)return [];
 function display(el,on){
  if(!el)return;
  const d=on?'':'none';
  if(el.style.display!==d)el.style.display=d;
 }
 const methodPhotos=photos.method.length>0,resultPhotos=photos.result.length>0;
 const graphData=getFieldValue('graphData');
 const hasGraph=graphData.split(/\r?\n/).some(line=>{
  const parts=line.split(/[,，\t]/);
  return parts.length>=2&&parts[0].trim()&&parts[1].trim()&&Number.isFinite(Number(parts[1]));
 });
 const methodPhoto=column1.children[3],resultPhoto=column2.children[2],graph=column2.children[1];
 display(methodPhoto,methodPhotos);
 display(resultPhoto,resultPhotos);
 display(graph,hasGraph);
 const methodHeading=column1.children[2]?.querySelector('h3');
 if(methodHeading){
  const title=(getFieldValue('variables').trim()||getFieldValue('materials').trim())?'03 재료 및 연구 방법':'03 연구 방법';
  if(methodHeading.textContent!==title)methodHeading.textContent=title;
 }
 const summaryHeading=column2.children[0]?.querySelector('h3');
 if(summaryHeading){
  const title=getFieldValue('abstract').trim()?'04 연구 개요·주요 결과':'04 연구 결과';
  if(summaryHeading.textContent!==title)summaryHeading.textContent=title;
 }
 display(column3.children[1],!!getFieldValue('limitations').trim());
 display(column3.children[3],!!getFieldValue('followup').trim());
 // A1 size stays fixed, with optional references/footer space reclaimed.
 const footer=poster.querySelector('.poster-bottom');
 const hasCredits=!!(getFieldValue('references').trim()||getFieldValue('contributions').trim());
 display(footer,hasCredits);
 const grid=poster.querySelector('.poster-grid');
 const height=(1120-headerHeight-(hasCredits?108:0))+'px';
 if(grid)grid.style.setProperty('height',height,'important');
 if(autoFit)return layoutAutoFit();
 const warnings=[];
 const left=fitStack(column1,[
  {card:column1.children[0],kind:'text',min:65},
  {card:column1.children[1],kind:'text',min:82},
  {card:column1.children[2],kind:'text',min:100},
  {card:methodPhoto,kind:'photo',min:methodPhotos?100:0,max:290}
 ],'연구 배경·질문·방법');
 if(left)warnings.push(left);
 const right=fitStack(column2,[
  {card:column2.children[0],kind:'text',min:90},
  {card:graph,kind:'graph'},
  {card:resultPhoto,kind:'photo',min:resultPhotos?96:0,max:280}
 ],'연구 개요·결과·그래프');
 if(right)warnings.push(right);
 const bottom=fitDiscussionGrid(column3);
 if(bottom)warnings.push(bottom);
 return warnings;
}
// 묶음 칸(질문·가설 / 개요·결과 / 재료·방법)은 줄마다 따로가 아니라 함께 줄여야 칸 안에 들어갑니다.
function fitGroup(area,parts,max,min){
 if(!area||!area.getClientRects().length||!parts.length)return true;
 let size=max;
 const groupOverflow=()=>area.scrollHeight>area.clientHeight+1||parts.some(p=>p.getClientRects().length&&(p.scrollHeight>p.clientHeight+1||p.scrollWidth>p.clientWidth+1));
 const apply=()=>parts.forEach(p=>{p.style.fontSize=size+'px';});
 apply();
 while(size>min&&groupOverflow()){size=Math.max(min,size-.5);apply();}
 return !groupOverflow();
}
function fitComposite(){
 const bad=[];
 for(const [id,cls,name] of [['pQuestionHypothesis','.poster-composite-part','연구질문·가설'],['pSummary','.poster-summary-part','연구 개요·주요 결과'],['pMethods','.poster-method-part','실험 방법']]){
  const area=$(id);if(!area||!area.getClientRects().length)continue;
  const parts=[...area.querySelectorAll(cls)].filter(p=>p.getClientRects().length);
  if(!fitGroup(area,parts,13,8.5))bad.push(name);
 }
 return bad;
}

function analyze(){
 let bad=[];
 for(const el of poster.querySelectorAll('.poster-section .body:not(#pQuestionHypothesis):not(#pMethods):not(#pSummary)')){
  if(!el.getClientRects().length)continue;
  if(!fitOne(el,14,8.5)){const title=el.closest('.poster-section')?.querySelector('h3')?.textContent||'본문';bad.push(title);}
 }
 bad.push(...fitComposite());
 if($('pTitle').scrollWidth>$('pTitle').clientWidth+2)bad.push('연구 제목');
 if($('pAuthors').scrollWidth>$('pAuthors').clientWidth+2)bad.push('연구자');
 for(const [id,name] of [['pReferenceText','참고문헌'],['pContributionText','연구자별 기여']]){const el=$(id);if(el&&el.getClientRects().length&&!fitOne(el,11,8.5))bad.push(name);}
 return [...new Set(bad)];
}
let headerHeight=130;
let omittedVariables=false;
function fitHeader(){
 const header=poster.querySelector('.poster-header'),title=$('pTitle'),authors=$('pAuthors');
 title.style.setProperty('max-height','none','important');
 authors.style.setProperty('max-height','none','important');
 // Keep the complete title on one line; never remove characters or add an ellipsis.
 title.style.setProperty('white-space','nowrap','important');
 title.style.setProperty('line-height','1.16','important');
 title.style.setProperty('text-overflow','clip','important');
 title.style.letterSpacing='0px';
 let titleSize=28;
 title.style.fontSize=titleSize+'px';
 if(title.scrollWidth>title.clientWidth){
  title.style.letterSpacing='-0.3px';
  titleSize=Math.max(1,Math.floor(28*title.clientWidth/Math.max(1,title.scrollWidth)*4)/4);
  title.style.fontSize=titleSize+'px';
  while(titleSize>1&&title.scrollWidth>title.clientWidth){
   titleSize=Math.max(1,titleSize-.25);title.style.fontSize=titleSize+'px';
  }
 }
 authors.style.fontSize='12px';
 headerHeight=Math.max(130,Math.ceil(23+poster.querySelector('.poster-school').offsetHeight+9+title.offsetHeight+7+authors.offsetHeight+15));
 header.style.setProperty('height',headerHeight+'px','important');
}
function methodsOverflow(minSize){
 const area=$('pMethods');if(!area)return false;
 const parts=[...area.children].filter(p=>p.getClientRects().length);
 return !fitGroup(area,parts,13,minSize);
}
function reflow(){
 if(busy)return;busy=true;try{
  omittedVariables=false;
  renderPhotos();renderCompositeSections();fitHeader();
  // Both modes use the whole sheet. The button only changes how discussion cards are distributed.
  poster.classList.add('poster-auto-fit');
  const warnings=optionalSectionLayout();
  let layoutWarnings=autoFit?warnings:layoutAutoFit();
  if(getFieldValue('variables').trim()&&methodsOverflow(11)){
   const part=$('pMethods')?.querySelector('[data-item-key="variables"]');
   if(part){
    part.style.display='none';omittedVariables=true;
    const node=$('pMethods');
    node.style.setProperty('grid-template-rows',[...node.children].filter(p=>p.style.display!=='none').map(()=>'max-content').join(' '),'important');
    layoutWarnings=layoutAutoFit();
   }
  }
  renderPhotos();
  const bad=[...new Set([...analyze(),...layoutWarnings])];lastWarning=bad.join(' · ');
  const status=$('posterFitStatus');
  if(status){
   status.classList.toggle('problem',!!bad.length);
   status.textContent=bad.length?'⚠ 다음 항목의 내용이 A1 한 장에 들어가지 않습니다: '+bad.join(' · ')+'. 내용을 줄여 주세요. 잘린 상태로는 출력하지 않습니다.':
    '✓ A1 세로 1장 · 내용량에 맞춰 칸 높이와 글자 크기를 조절했습니다.'+(omittedVariables?' 재료·실험 절차를 우선 표시하기 위해 변인 설명만 포스터에서 생략했습니다. 입력 내용과 백업에는 그대로 남아 있습니다.':'');
  }
 }finally{busy=false;}
}

function schedule(){if(paintQueued)return;paintQueued=true;requestAnimationFrame(()=>{paintQueued=false;reflow();});}
recalculateCaps();
const observer=new MutationObserver(schedule);observer.observe(poster,{subtree:true,childList:true,characterData:true});
window.addEventListener('resize',schedule);
for(const kind of ['method','result'])renderPhotoList(kind);
function exportReady(){reflow();recalculateCaps();
 const required={title:'연구제목',researchers:'연구자',background:'연구 배경',question:'큰 연구질문',hypothesis:'가설 및 근거',method:'실험 절차',results:'연구 결과',discussion:'결과 분석·논의',conclusion:'결론'};
 const missing=Object.entries(required).filter(([k])=>!getFieldValue(k).trim()).map(([,name])=>name);
 if(missing.length){alert('필수 내용을 먼저 작성하세요:\n'+missing.join(' · ')+'\n변인·재료·초록·사진·그래프·한계·후속 탐구·참고문헌 등은 비워 두어도 됩니다.');return false;}
const capsExceeded=Object.entries(limits).filter(([key,cap])=>getFieldValue(key).length>cap).map(([key])=>key);const groupExceeded=sharedOverflow();if(groupExceeded.length){alert('항목 간 공유 분량을 초과했습니다: '+groupExceeded.map(g=>g.fields.join(' + ')).join(', ')+'\n선택 입력 부분을 조금 줄여 주세요.');return false;}if(capsExceeded.length){alert('이전에 저장한 글 중 현재 입력 제한을 초과한 항목이 있습니다: '+capsExceeded.join(', ')+'\n먼저 내용을 간추려 주세요. 기존 문장은 자동 삭제하지 않았습니다.');return false;}if(lastWarning){alert('A1 포스터에 모든 내용을 넣으려면 다음 항목을 줄이세요:\n'+lastWarning+'\n입력한 글은 삭제되지 않습니다.');return false;}return true;}
pdf.onclick=()=>{if(exportReady())setTimeout(()=>window.print(),80);};
function download(name,body,type){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([body],{type}));a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),18000);}
const save=$('saveJson');if(save)save.onclick=()=>{
 const pack={format:'einstein-poster-v1',savedAt:new Date().toISOString(),model:collect(),images:{},photosV3:photos,photoSizes};
 const file=(collect().title||'아인슈타인_연구포스터').replace(/[\\/:*?"<>|]/g,'_').slice(0,42);
 download(file+'_작업백업.json',JSON.stringify(pack,null,2),'application/json');
};
const importEl=$('loadJsonFile');if(importEl)importEl.addEventListener('change',async e=>{
 e.preventDefault();e.stopImmediatePropagation();
 try{
  const file=e.target.files?.[0];if(!file)return;
  const obj=JSON.parse(await file.text());if(obj.format!=='einstein-poster-v1')throw Error('이 앱의 작업 백업 파일이 아닙니다.');
  document.querySelectorAll('[data-key]').forEach(el=>{el.value=(obj.model||{})[el.dataset.key]||'';el.dispatchEvent(new Event('input',{bubbles:true}));});
  for(const kind of ['method','result']){
   const list=obj.photosV3?.[kind];
   photos[kind]=Array.isArray(list)?list.slice(0,MAX).map(x=>({data:x.data,caption:x.caption||''})):[];
    photoSizes[kind]=validPhotoSizes.includes(obj.photoSizes?.[kind])?obj.photoSizes[kind]:'auto';
    const sizeSelect=$(kind+'ImageSize');if(sizeSelect)sizeSelect.value=photoSizes[kind];
   const old=(obj.images||{})[kind+'Image'];if(!photos[kind].length&&typeof old==='string'&&old.startsWith('data:image/'))photos[kind]=[{data:old,caption:''}];
   renderPhotoList(kind);
  }
  syncSectionsFromContent();persist();schedule();
 }catch(err){alert('작업 불러오기 실패: '+err.message);}finally{importEl.value='';}
},true);
window.__einsteinPosterV3={collect,photos,photoSizes,reflow,exportReady,download,layoutMode:()=>autoFit?'balanced':'basic',setLayout:m=>m==='auto'?chooseBestLayout():applyLayout(m==='balanced')};
schedule();
})();


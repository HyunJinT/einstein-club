
(function(){'use strict';
const STEPS=['학생 정보','연구주제와 실험 기록','역할과 공동체 기여','성장과 후속 탐구','검토 및 앱에서 제출'];
const PROJECT_ROLES=['실험 주제 제안 및 선정','실험 계획 및 방법 설계','가설·변인 설정','이론 조사 및 자료 탐색','실험 준비 및 기구 관리','실험 수행 및 관찰','실험 데이터 기록 및 분석','결과 해석 및 오차 분석','실험보고서·발표자료 작성','발표 및 탐구 결과 공유','모둠원과 의견 조율','기타 역할'];
const EVIDENCES=[['problem','문제해결·개선','어떤 문제가 있었고, 원인을 어떻게 판단했으며, 직접 어떤 개선을 시도했나요?'],['self','자기주도적 시도','누가 지시하기 전에 스스로 조사하거나 제안하거나 실행한 일을 구체적으로 적어주세요.'],['data','자료 분석·근거 중심 사고','어떤 수치·표·그래프·관찰 기록을 어떻게 분석하고 결론을 내렸나요?'],['cooperate','협력·소통','다른 구성원과 어떤 상황에서 어떻게 협력하고 어떤 기여를 했나요?'],['responsibility','책임감·꾸준함','담당 업무를 끝까지 수행한 사례와 그로 인해 달라진 결과를 적어주세요.'],['curiosity','과학적 호기심·후속 탐구','새로운 의문이 생긴 계기와 실제로 알아본 내용을 적어주세요.']];
const STORAGE_KEY='einstein_2026_draft_v1', FORM_KEY='einstein_2026_formurl_v1';
const safeGet=k=>{try{return localStorage.getItem(k)}catch{return null}};
const safeSet=(k,v)=>{try{localStorage.setItem(k,v);return true}catch{return false}};
const safeRemove=k=>{try{localStorage.removeItem(k)}catch{}};
let seq=1, step=0, state=fresh(), activeProjectId=1, isSaved=false, toastTimer=null, checklist={pdf:false,original:false};
const IN_GAS=typeof google !== 'undefined' && !!(google.script && google.script.run);
let accessCode='', uploadFiles={report:[],poster:[]}, submitBusy=false, submitReceipt=null;
let verifiedStudent=null;
let serverRevision=0,saveTimer=null,saveInFlight=false,saveAgain=false,changeCounter=0,saveError=false;
let lastReceipt='',lastFiles=[],serverEditAllowed=true,lastServerSavedAt='',editingAfterSubmit=false;
let confirmedSharedPosterIds=[];
let confirmedSharedPosterCardsData=[];
function statusText(message,isError){
 const el=$('serverSaveStatus');if(!el)return;
 el.textContent=message;el.style.color=isError?'#a53435':'#24646c';
 el.style.background=isError?'#fff3f2':'#f3fcfb';
 document.querySelectorAll('[data-save-mirror]').forEach(m=>{m.textContent=message;m.style.color=isError?'#a53435':'';});
}
let retryTimer=null,savedChange=0;
function hasUnsavedWork(){return !!verifiedStudent&&serverEditAllowed&&(saveInFlight||changeCounter!==savedChange);}
// 서버 저장 전 창을 닫거나 새로고침하면 브라우저가 한 번 더 확인합니다.
window.addEventListener('beforeunload',e=>{if(hasUnsavedWork()){e.preventDefault();e.returnValue='';}});
function scheduleServerSave(){
 if(!verifiedStudent||!serverEditAllowed||submitBusy)return;
 clearTimeout(saveTimer);saveTimer=setTimeout(()=>saveToServer(false),2600);
 statusText('변경 내용이 있습니다 · 잠시 후 서버에 자동저장합니다…');
}
async function saveToServer(manual){
 if(!verifiedStudent||!accessCode||!serverEditAllowed)return false;
 if(saveInFlight){saveAgain=true;return false;}
 clearTimeout(saveTimer);
 saveInFlight=true;saveAgain=false;
 const snapshot=JSON.parse(JSON.stringify(state)),seq=changeCounter;
 statusText('Google 서버에 저장 중…');
 try{
  const result=await gasCall('saveEinsteinDraftV10',accessCode,snapshot,serverRevision);
  serverRevision=result.revision;lastServerSavedAt=result.savedAt;saveError=false;savedChange=seq;clearTimeout(retryTimer);
  if(seq===changeCounter){isSaved=true;clearLocalCopy();statusText('✓ 서버 저장 완료 · '+result.savedAt+' · 다른 컴퓨터에서 이어쓰기 가능');}
  else{saveAgain=true;statusText('추가 변경 내용을 저장할 예정입니다…');}
  if(manual)notify('서버에 저장 완료되었습니다. 다른 컴퓨터에서 동일 코드로 이어 작성할 수 있습니다.');
  return true;
 }catch(e){
  saveError=true;
  // If a different device has saved a newer revision, never overwrite it automatically.
  if(/다른 창이나 컴퓨터/.test(e.message)){
   serverEditAllowed=false;
   statusText('다른 창이나 기기에서 더 최근에 저장된 기록이 있어 자동저장을 멈췄습니다. 지금 화면을 지키려면 [백업 파일]을 먼저 저장한 뒤 [서버에서 불러오기]를 누르세요.',true);
  }else{
   statusText('서버 저장 실패: '+e.message+' · 15초 후 자동으로 다시 저장합니다. 창을 닫지 마세요.',true);
   clearTimeout(retryTimer);retryTimer=setTimeout(()=>{if(saveError&&serverEditAllowed)saveToServer(false);},15000);
  }
  if(manual)notify('서버 저장 실패: '+e.message);
  return false;
 }finally{
  saveInFlight=false;if(saveAgain&&serverEditAllowed){saveAgain=false;scheduleServerSave();}
  renderNav();
 }
}
async function refreshServerDraft(){
 if(!verifiedStudent||!accessCode)return;
 if(!window.confirm('현재 화면의 작성 내용을 서버에 저장된 마지막 기록으로 교체할까요? 저장하지 않은 변경사항은 사라집니다.'))return;
 try{
  const v=await gasCall('lookupEinsteinStudentByCode',accessCode);
  if(v.draft){state=cloneFromStorage(v.draft);state.studentId=verifiedStudent.studentId;state.name=verifiedStudent.name;state.position=state.position||'직책 없음';}
  serverRevision=Number(v.revision)||0;serverEditAllowed=!!v.canEdit;
  lastReceipt=v.receipt||'';lastFiles=Array.isArray(v.submittedFiles)?v.submittedFiles:[];
  lastServerSavedAt=v.savedAt||'';changeCounter++;savedChange=changeCounter;saveError=false;editingAfterSubmit=!!(v.submitted&&state.editingSubmissionDraft);step=(v.submitted&&!editingAfterSubmit)?4:Math.min(4,Math.max(0,Number(state.resumeStep)||0));activeProjectId=state.projects.some(p=>p.id===Number(state.resumeProjectId))?Number(state.resumeProjectId):state.projects[0].id;editingAfterSubmit=false;submitReceipt=null;render();restoreLastEditedField();
  statusText(v.savedAt?'✓ 서버 기록 불러옴 · '+v.savedAt:'서버에 저장된 작성 기록이 없습니다.');
 }catch(e){statusText('서버 기록 조회 실패: '+e.message,true);}
}
window.addEventListener('einstein:verified',function(e){
 const v=e.detail;
 verifiedStudent={studentId:v.studentId,name:v.name,leader:v.leader};
 accessCode=v.code; serverRevision=Number(v.revision)||0;
 lastReceipt=v.receipt||'';lastFiles=Array.isArray(v.submittedFiles)?v.submittedFiles:[];
 serverEditAllowed=!!v.canEdit;lastServerSavedAt=v.savedAt||'';savedChange=changeCounter;
 state=v.draft?cloneFromStorage(v.draft):fresh();
 state.studentId=v.studentId;state.name=v.name;
 if(v.leader && !v.draft)state.position='모둠 조장';
 editingAfterSubmit=!!(v.submitted&&state.editingSubmissionDraft);step=(v.submitted&&!editingAfterSubmit)?4:Math.min(4,Math.max(0,Number(state.resumeStep)||0));activeProjectId=state.projects.some(p=>p.id===Number(state.resumeProjectId))?Number(state.resumeProjectId):state.projects[0].id;isSaved=!!v.draft;submitReceipt=null;
 render();restoreLastEditedField();
 statusText(serverEditAllowed?(v.draft?'✓ 서버에 저장된 이전 작성 내용을 불러왔습니다'+(v.savedAt?' · '+v.savedAt:''):'처음 작성하는 학생입니다. 입력 후 약 3초면 서버에 자동저장됩니다.'):'제출 기한이 지나 읽기만 가능합니다.',!serverEditAllowed);
});


function restoreLastEditedField(){
 const f=state.resumeField;
 if(!f||!verifiedStudent||(lastReceipt&&!editingAfterSubmit))return;
 setTimeout(()=>{
  const matches=[...document.querySelectorAll('input[data-field],textarea[data-field],textarea[data-role-note],textarea[data-evidence-note],select[data-field]')];
  const el=matches.find(x=>String(x.dataset.field||'')===String(f.field||'')&&
    String(x.dataset.project||'')===String(f.project||'')&&
    String(x.dataset.roleNote||'')===String(f.roleNote||'')&&
    String(x.dataset.evidenceNote||'')===String(f.evidenceNote||'')&&
    String(x.dataset.role||'')===String(f.role||''));
  if(el)el.scrollIntoView({block:'center',behavior:'auto'});
 },120);
}

function makeProject(){return {id:seq++,title:'',mode:'모둠 탐구',recordPreference:'include',team:'',question:'',motivation:'',process:'',hypothesis:'',design:'',results:'',analysis:'',challenge:'',nextTry:'',summary:'',themeLink:'',roles:[],roleNotes:{}};}
function fresh(){return {resumeStep:0,resumeProjectId:1,resumeField:null,editingSubmissionDraft:false,excludedFileUrls:[],year:'2026',studentId:'',name:'',careerGoal:'',position:'직책 없음',positionWork:'',researchTheme:'',researchQuestion:'',themeConnection:'',recordRequest:'',projects:[makeProject()],evidence:[],evidenceNotes:{},growthConcept:'',growthChange:'',followup:'',futurePlan:'',otherContribution:'',teacherNote:'',confirmed:false};}
const $=id=>document.getElementById(id);const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attr=esc;const txt=(field,placeholder='',rows=3,extra='')=>`<textarea class="text-area ${rows===2?'short':''}" rows="${rows}" placeholder="${esc(placeholder)}" ${extra}>${esc(field)}</textarea>`;
const field=(label,body,{required=false,hint='',full=false}={})=>`<div class="field ${full?'full':''}"><label class="question-label">${label}</label>${hint?`<p class="hint">${hint}</p>`:''}${body}</div>`;
function notify(msg){const el=$('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3100);}
function includedProjects(){return state.projects.filter(p=>p.recordPreference!=='exclude');}
function isIndividual(p){return p.mode==='개별 탐구';}
function hasProcess(p){return !!String(p.process||'').trim();}
// 개별 탐구: '탐구 과정'을 쓰면 역할 체크는 선택. 모둠 탐구: 기존처럼 역할 1개 이상 필수.
function processOk(p){return isIndividual(p)?(hasProcess(p)||p.roles.length>0):p.roles.length>0;}
function projectComplete(p){return !!(p.title.trim()&&p.summary.trim()&&(p.mode==='모둠 탐구'||p.motivation.trim())&&processOk(p)&&p.roles.every(r=>(p.roleNotes[r]||'').trim()));}
function groupRecordPreference(){
 const inc=includedProjects(),exc=state.projects.filter(p=>p.recordPreference==='exclude');
 const g=inc.filter(p=>p.mode!=='개별 탐구').length,i=inc.filter(p=>p.mode==='개별 탐구').length;
 const eg=exc.filter(p=>p.mode!=='개별 탐구').length,ei=exc.filter(p=>p.mode==='개별 탐구').length;
 const kind=g&&i?'모둠 탐구 + 개별 탐구 모두 기재 희망':g?'모둠 탐구만 기재 희망':i?'개별 탐구만 기재 희망 (모둠 탐구 기재 미희망)':'기재 희망 탐구 없음';
 const parts=[];if(g)parts.push('모둠 '+g+'건');if(i)parts.push('개별 '+i+'건');
 const ex=[];if(eg)ex.push('모둠 '+eg+'건');if(ei)ex.push('개별 '+ei+'건');
 return kind+(parts.length?' · 포함: '+parts.join(', '):'')+(ex.length?' · 제외: '+ex.join(', '):'');
}
// 기존 서버 검증(각 탐구의 역할·역할 설명 필수)과 호환: 역할을 고르지 않은 개별 탐구는
// 학생이 직접 쓴 '탐구 과정' 원문을 '기타 역할' 설명으로 그대로 전달합니다. 자동 생성 문장 없음.
function serverProject(p){
 if(!isIndividual(p)||p.roles.length||!hasProcess(p))return p;
 return {...p,roles:['기타 역할'],roleNotes:{...p.roleNotes,'기타 역할':String(p.process).trim()},rolesFromProcess:true};
}
function submissionRecord(){return {...state,groupRecordPreference:groupRecordPreference(),projects:includedProjects().map(serverProject)};}
function completion(){let ticks=[!!(/^\d{5}$/.test(state.studentId)&&state.name.trim()&&state.careerGoal.trim()),!!(state.researchTheme.trim()&&state.researchQuestion.trim()&&includedProjects().length&&includedProjects().every(projectComplete)),!!(state.evidence.length&&state.evidence.every(k=>(state.evidenceNotes[k]||'').trim())),!!(state.growthConcept.trim()&&state.growthChange.trim()),!!state.confirmed];return Math.round(ticks.filter(Boolean).length/5*100);}
function renderNav(){const err=errors();$('navSteps').innerHTML=STEPS.map((s,i)=>`<button type="button" class="nav-step ${step===i?'active':''} ${i<step&&!err.some(e=>e.step===i)?'done':''}" data-go="${i}"><span class="n">${i<step&&!err.some(e=>e.step===i)?'✓':i+1}</span><span>${esc(s)}</span></button>`).join('');$('stepTitle').textContent=STEPS[step];$('progressText').textContent=`${step+1} / 5단계`;$('progressFill').style.width=`${(step+1)*20}%`;$('completionText').innerHTML=`${isSaved?'임시저장됨':'이 기기에서 작성 중'} · <strong>${completion()}%</strong> 작성`;}
const footer=(prev,nextLabel='다음 단계 →')=>`<div class="section-actions"><button class="btn" data-go="${prev}">${prev<0?'처음으로':'← 이전 단계'}</button>${step<4?`<button class="btn primary" data-go="${step+1}">${nextLabel}</button>`:''}</div>`;
function title(n,h,desc){return `<div class="section-title"><div class="step-number">${n}</div><div><h2>${h}</h2><p>${desc}</p></div></div>`;}
function step0(){return `<section class="content-card">${title('01','나의 기록 시작하기','먼저 전체 제출 흐름을 확인하세요. 학교생활기록부 참고자료이므로 실제 활동에 근거해 기록합니다.')}
<div class="info-box" style="line-height:1.85">
 <strong>📌 학생 제출은 3단계면 끝!</strong>
 <div style="margin-top:7px">① <strong>첫 로그인:</strong> 개별 제출코드로 본인 확인 → 비밀번호 설정 (이후 학번+비밀번호로 로그인)</div>
 <div>② <strong>결과물 준비:</strong> 개인 최종보고서는 있으면 첨부(선택) / 모둠 대표 1명만 <a href="https://hyunjint.github.io/einstein-club/poster/" target="_blank" rel="noopener noreferrer">연구포스터 제작실</a>에서 포스터 1개 제작·서버 업로드</div>
 <div>③ <strong>이 앱에서 한 번에 제출:</strong> 활동 기록 작성 → 개인 보고서 첨부 → 내 모둠포스터 확인·연결 → ‘모든 자료 최종 제출하기’ 클릭 → <strong>접수번호 확인</strong></div>
 <p class="hint" style="margin:8px 0 0"><strong>포스터는 모둠별 1개만!</strong> 대표가 업로드하면 나머지 연구자는 이 앱에서 자신의 포스터를 확인만 하면 됩니다. 개인 보고서와 모둠포스터 준비 순서는 바뀌어도 괜찮습니다.</p>
</div>
<div class="info-box">동아리활동 특기사항을 작성하기 위한 참고자료입니다. 과장된 표현보다 실제로 한 행동과 확인 가능한 탐구 결과를 작성하세요.</div>
<div class="fields">${field('학번',`<input class="text-input" data-field="studentId" maxlength="5" readonly aria-readonly="true" inputmode="numeric" placeholder="예: 20000" value="${attr(state.studentId)}"/>`,{required:true,hint:'로그인한 학번이 자동으로 표시됩니다.'})}${field('이름',`<input class="text-input" data-field="name" maxlength="20" readonly aria-readonly="true" placeholder="이름" value="${attr(state.name)}"/>`,{required:true})}</div>
<div class="career-field">${field('희망 진로 분야',`<input class="text-input" data-field="careerGoal" maxlength="150" value="${attr(state.careerGoal)}" placeholder="예: 의생명·바이오 / 화학·소재 / 기계·전자공학 / 미정"/>`,{required:true,hint:'현재 관심 있는 분야를 자유롭게 작성하세요. 정하지 않았다면 ‘미정’ 또는 ‘탐색 중’이라고 입력하세요.'})}</div>
<div class="mini-rule"></div><h3 style="font-size:16px;margin:0 0 9px">작성 안내</h3><div class="highlight-box"><strong>좋은 답변의 기준</strong><br>① 무엇을 했는지 ② 왜 그렇게 했는지 ③ 어떤 관찰·자료를 얻었는지 ④ 그로부터 어떻게 생각이 달라졌는지를 구체적으로 작성하면 좋습니다.</div>
<div class="privacy"><strong>개인정보·임시저장 주의</strong><br>입력 내용은 잠시 후 Google 서버에 자동저장됩니다. 상태에 '서버 저장 완료'가 나타났는지 확인하세요. 다른 컴퓨터에서도 학번과 본인 비밀번호로 로그인해 이어서 작성할 수 있습니다. 최종 제출은 '모든 자료 최종 제출하기'를 눌러 접수번호를 받아야 합니다. 로그인 비밀번호는 본인만 보관하고 공용 컴퓨터에서는 로그아웃하거나 창을 닫으세요.</div>${footer(-1)}</section>`;}
function roleListHTML(p){return `<div class="role-list">${PROJECT_ROLES.map(r=>`<div class="role-choice ${p.roles.includes(r)?'selected':''}"><label class="role-item"><input type="checkbox" data-project-role="${p.id}" value="${attr(r)}" ${p.roles.includes(r)?'checked':''}/><span>${esc(r)}</span></label><div class="role-inline-editor" data-role-editor="${p.id}" data-role="${attr(r)}" ${p.roles.includes(r)?'':'hidden'}><div class="role-detail-title">↳ 내가 실제로 수행한 일</div>${txt(p.roleNotes[r]||'', '내가 무엇을, 어떻게 수행했는지 구체적으로 적으세요.',2,`data-role-note="${p.id}" data-role="${attr(r)}"`)}</div></div>`).join('')}</div>`;}
function preferenceField(p){return field('학교생활기록부 기재 참고자료 포함 여부',`<select class="select" data-project="${p.id}" data-field="recordPreference"><option value="include" ${p.recordPreference!=='exclude'?'selected':''}>기재 희망 · 최종 제출에 포함</option><option value="exclude" ${p.recordPreference==='exclude'?'selected':''}>기재 미희망 · 최종 제출에서 제외</option></select>`,{hint:'기재를 희망하지 않으면 제외를 선택하세요. 작성한 내용은 임시저장에 보존됩니다. 실제 생기부 기재는 교사가 확인하여 결정합니다.'});}
// 개별 추가탐구: 핵심 4문항만 바로 보이고 나머지는 '상세 내용 추가'에 접어 둡니다.
function individualTemplate(p,index){
 const excluded=p.recordPreference==='exclude';
 const optionalFilled=[p.team,p.themeLink,p.question,p.hypothesis,p.design,p.results,p.analysis,p.challenge,p.nextTry].some(x=>String(x||'').trim())||p.roles.length>0;
 return `<section class="subcard individual-card" data-project-card="${p.id}"><div class="subcard-head"><h3><span class="num">실험 ${index+1}</span>개별 추가탐구보고서</h3><div class="card-tools">${state.projects.length>1?`<button type="button" class="btn danger" data-remove-project="${p.id}">삭제</button>`:''}</div></div>
${excluded?preferenceField(p)+'<div class="info-box">이 탐구는 기재 미희망 상태입니다. 최종 활동 기록과 PDF에서 제외되며, 작성한 내용은 보존됩니다. 기재 희망으로 바꾸면 다시 표시됩니다.</div>':''}
<div ${excluded?'hidden':''}>
${field('탐구 주제',`<input class="text-input" data-project="${p.id}" data-field="title" value="${attr(p.title)}" placeholder="어떤 주제를 탐구했나요?"/>`,{required:true})}
${field('탐구 계기 및 동기',txt(p.motivation,'무엇이 궁금해서 이 탐구를 시작했나요? 모둠실험에서 이어졌다면 어떤 결과나 의문이 계기가 되었는지 적어 주세요.',3,`data-project="${p.id}" data-field="motivation"`),{required:true})}
${field('탐구 과정 및 실제 수행한 활동',txt(p.process||'','궁금한 점을 해결하기 위해 무엇을 했나요? 문헌·자료 조사, 실험, 측정, 분석 등 실제로 한 일을 순서대로 적어 주세요.',4,`data-project="${p.id}" data-field="process"`),{required:true,hint:p.roles.length?'아래 상세 내용에서 선택한 역할 설명으로도 대신할 수 있습니다.':'실험 없이 문헌·자료로 탐구했다면 그대로 적으면 됩니다.'})}
${field('탐구 결과 및 배운 점',txt(p.summary,'탐구를 통해 무엇을 확인했고, 무엇을 새로 알게 되었나요?',3,`data-project="${p.id}" data-field="summary"`),{required:true})}
<details class="more-research" ${optionalFilled?'open':''}><summary>＋ 가설·오차 분석·과학적 해석 등 상세 내용 추가 (선택)</summary><p class="hint">실제로 해당하는 내용이 있는 항목만 채우세요. 비워 두어도 제출할 수 있습니다.</p>
<div class="fields">${field('탐구 형태',`<select class="select" data-project="${p.id}" data-field="mode">${['개별 탐구','모둠 탐구','모둠+개별 탐구'].map(x=>`<option ${p.mode===x?'selected':''}>${x}</option>`).join('')}</select>`)}${field('협력 학생 (있는 경우)',`<input class="text-input" data-project="${p.id}" data-field="team" value="${attr(p.team)}" placeholder="혼자 했다면 비워 두세요"/>`)}</div>
${field('이 탐구에서 확인하고 싶었던 구체적인 질문',txt(p.question,'예: 과산화수소의 농도에 따라 효소 반응 속도가 달라질까?',2,`data-project="${p.id}" data-field="question"`))}
${field('가설',txt(p.hypothesis,'가설을 세운 경우에만 근거와 함께 작성하세요.',2,`data-project="${p.id}" data-field="hypothesis"`))}
${field('실험 설계와 조건',txt(p.design,'조작·종속·통제변인, 측정 방법 등',2,`data-project="${p.id}" data-field="design"`))}
${field('관찰·측정 결과',txt(p.results,'측정값, 횟수, 단위, 그래프 경향 등',2,`data-project="${p.id}" data-field="results"`))}
${field('결과에 대한 과학적 해석',txt(p.analysis,'과학 개념과 자료를 연결하여 작성하세요.',2,`data-project="${p.id}" data-field="analysis"`))}
${field('한계·오차 원인',txt(p.challenge,'실제로 겪은 어려움이나 오차 원인',2,`data-project="${p.id}" data-field="challenge"`))}
${field('개선 과정 또는 개선 제안',txt(p.nextTry,'실제로 한 개선과 앞으로의 제안을 구분해 주세요.',2,`data-project="${p.id}" data-field="nextTry"`))}
${field('큰 연구주제와의 연결',txt(p.themeLink,'실제로 관련이 있는 경우에만 작성하세요.',2,`data-project="${p.id}" data-field="themeLink"`))}
${field('세부 역할 선택',roleListHTML(p),{hint:'개별 탐구는 선택하지 않아도 됩니다. 선택한 역할에는 설명을 적어야 합니다.'})}
${excluded?'':preferenceField(p)}
</details></div>
<div class="experiment-bottom"><button type="button" class="btn" data-add-project="individual" ${state.projects.length>=20?'disabled':''}>＋ 다른 개별 추가탐구보고서 추가</button><span class="hint" data-save-mirror>${esc($('serverSaveStatus')?.textContent||'')}</span></div></section>`;}
function projectTemplate(p,index){if(isIndividual(p))return individualTemplate(p,index);return `<section class="subcard" data-project-card="${p.id}"><div class="subcard-head"><h3><span class="num">실험 ${index+1}</span>${p.mode==='개별 탐구'?'개별 추가탐구보고서':'모둠·연계 탐구 기록'}</h3><div class="card-tools">${state.projects.length>1?`<button type="button" class="btn danger" data-remove-project="${p.id}">삭제</button>`:''}</div></div>
${field('학교생활기록부 기재 참고자료 포함 여부',`<select class="select" data-project="${p.id}" data-field="recordPreference"><option value="include" ${p.recordPreference!=='exclude'?'selected':''}>기재 희망 · 최종 제출에 포함</option><option value="exclude" ${p.recordPreference==='exclude'?'selected':''}>기재 미희망 · 최종 제출에서 제외</option></select>`,{hint:'진로가 바뀌었거나 이 활동의 기재를 희망하지 않으면 제외를 선택하세요. 작성한 내용은 임시저장에 보존됩니다. 실제 생기부 기재는 교사가 확인하여 결정합니다.'})}
 ${p.recordPreference==='exclude'?'<div class="info-box">이 탐구는 기재 미희망 상태입니다. 내용을 작성하지 않아도 되며, 최종 활동 기록과 PDF에서 제외됩니다. 다른 탐구를 1개 이상 포함해 주세요. 기재 희망으로 바꾸면 기존 입력을 다시 확인할 수 있습니다.</div>':''}
 <div ${p.recordPreference==='exclude'?'hidden':''}><div class="fields">${field('실험·탐구 제목',`<input class="text-input" data-project="${p.id}" data-field="title" value="${attr(p.title)}" placeholder="예: 온도에 따른 효소 활성 비교"/>`,{required:true})}${field('탐구 형태',`<select class="select" data-project="${p.id}" data-field="mode">${['모둠 탐구','개별 탐구','모둠+개별 탐구'].map(x=>`<option ${p.mode===x?'selected':''}>${x}</option>`).join('')}</select>`,{required:true})}${field('모둠명 또는 협력 학생 (선택)',`<input class="text-input" data-project="${p.id}" data-field="team" value="${attr(p.team)}" placeholder="예: 3모둠 / 개별탐구면 생략"/>`)}</div>
${field('탐구를 시작한 계기·동기'+(p.mode==='모둠 탐구'?' (선택)':''),txt(p.motivation,'어떤 경험이나 의문에서 탐구를 시작했나요? 모둠실험에서 이어진 경우 어떤 결과·한계·의문이 개별 탐구로 연결되었는지, 진로가 바뀌어 별도로 탐구한 경우 무엇에 관심을 갖게 되었는지 구체적으로 적으세요.',4,`data-project="${p.id}" data-field="motivation"`),{required:p.mode!=='모둠 탐구',hint:'모둠실험 자체의 기재를 희망하지 않더라도, 개별 탐구를 시작하게 된 실제 계기는 설명할 수 있습니다.'})}
 ${field('이 실험에서 실제로 수행한 역할을 모두 선택하세요.',`<div class="role-list">${PROJECT_ROLES.map(r=>`<div class="role-choice ${p.roles.includes(r)?'selected':''}"><label class="role-item"><input type="checkbox" data-project-role="${p.id}" value="${attr(r)}" ${p.roles.includes(r)?'checked':''}/><span>${esc(r)}</span></label><div class="role-inline-editor" data-role-editor="${p.id}" data-role="${attr(r)}" ${p.roles.includes(r)?'':'hidden'}><div class="role-detail-title">↳ 내가 실제로 수행한 일</div>${txt(p.roleNotes[r]||'', '내가 무엇을, 어떻게 수행했는지 구체적으로 적으세요.',2,`data-role-note="${p.id}" data-role="${attr(r)}"`)}</div></div>`).join('')}</div>`,{required:true,hint:'선택한 항목 바로 아래에 설명칸이 열립니다. 실제 맡은 역할만 선택해 주세요.'})}
${field('이 실험에서 얻은 핵심 결과나 배움을 적어주세요.',txt(p.summary,'실제 관찰·측정 결과와 그 의미를 중심으로 작성해 주세요. 여러 실험을 했다면 각각 구분하여 작성합니다.',3,`data-project="${p.id}" data-field="summary"`),{required:true})}
${field('이 실험은 위의 큰 연구주제·질문과 어떻게 연결되나요? (선택)',txt(p.themeLink,'예: 큰 질문의 어떤 측면을 이 실험에서 확인했나요? 실제로 관련이 있는 경우에만 작성하세요.',2,`data-project="${p.id}" data-field="themeLink"`),{hint:'서로 다른 분야의 실험을 무리하게 연결할 필요는 없습니다.'})}
<details class="more-research" ${[p.question,p.motivation,p.hypothesis,p.design,p.results,p.analysis,p.challenge,p.nextTry].some(x=>String(x||'').trim())?'open':''}><summary>＋ 이 실험의 탐구 과정을 더 자세히 기록하기 (선택)</summary><p class="hint">가설, 실험 설계, 측정 결과, 오차 분석 등 실제 작성할 내용이 있는 항목만 채워 주세요.</p>
${field('이 실험에서 확인하고 싶었던 구체적인 질문',txt(p.question,'예: 과산화수소의 농도에 따라 효소 반응 속도가 달라질까?',3,`data-project="${p.id}" data-field="question"`))}

${field('검증하고자 했던 가설',txt(p.hypothesis,'가설을 세운 경우에만 과학적 근거와 함께 작성하세요.',2,`data-project="${p.id}" data-field="hypothesis"`))}
${field('실험 설계와 조건',txt(p.design,'조작·종속·통제변인, 비교 조건과 측정 방법 등',3,`data-project="${p.id}" data-field="design"`))}
${field('관찰·측정 결과',txt(p.results,'측정값, 횟수, 단위, 그래프 경향 등 구체적인 근거',3,`data-project="${p.id}" data-field="results"`))}
${field('결과에 대한 과학적 해석',txt(p.analysis,'과학 개념과 자료를 연결하여 작성하세요.',3,`data-project="${p.id}" data-field="analysis"`))}
${field('실험의 한계·어려움·예상 밖 결과',txt(p.challenge,'실제로 경험한 어려움과 발생 상황을 적어 주세요.',3,`data-project="${p.id}" data-field="challenge"`))}
${field('문제 분석·개선 과정 또는 개선 제안',txt(p.nextTry,'실제로 수행한 개선과 앞으로 해 보고 싶은 제안을 구분해 주세요.',3,`data-project="${p.id}" data-field="nextTry"`))}
</details></div></section>`;}
function experimentHub(){return `<div class="experiment-hub" aria-label="실험별 기록 관리"><div class="experiment-hub-head"><h3>나의 실험 목록 <span class="experiment-count">${state.projects.length}개</span></h3><button type="button" class="btn" data-add-project="true" ${state.projects.length>=20?'disabled':''}>＋ 모둠 탐구 추가</button><button type="button" class="btn primary" data-add-project="individual" ${state.projects.length>=20?'disabled':''}>＋ 개별 추가탐구보고서 추가</button></div><p class="experiment-hub-note">실험을 추가하려면 위 버튼을 누르세요. 아래 실험 이름을 선택하면 해당 실험의 작성 화면으로 바뀝니다. 작성 내용은 서로 섞이지 않습니다.</p><div class="experiment-tabs" role="group" aria-label="작성할 실험 선택">${state.projects.map((p,i)=>{const ok=projectComplete(p);return `<button type="button" class="experiment-tab" data-select-project="${p.id}" aria-pressed="${(state.projects.some(x=>x.id===activeProjectId)?activeProjectId:state.projects[0].id)===p.id}" title="${attr(p.title||`실험 ${i+1}`)}"><strong>${esc('실험 '+(i+1))}${p.title?' · '+esc(p.title):''}</strong><span class="tab-sub">${p.recordPreference==='exclude'?'기재 미희망 · 제외':ok?'✓ 작성 완료':'● 작성 중 / 미작성'}</span></button>`;}).join('')}</div><div class="experiment-current">현재 편집: <strong>실험 ${Math.max(1,state.projects.findIndex(p=>p.id===activeProjectId)+1)} / ${state.projects.length}</strong> · 다른 실험으로 이동해도 입력 내용은 유지됩니다.</div></div>`;}
function recordChoicePanel(){
 const rows=state.projects.map((p,i)=>`<div class="record-choice-row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:7px 0;border-top:1px solid #e1edf1"><span style="flex:1 1 180px"><b>실험 ${i+1}</b> · ${esc(p.title||'(제목 미입력)')} <span class="hint" style="margin:0">${esc(p.mode)}</span></span><select class="select" style="flex:0 1 230px" data-project="${p.id}" data-field="recordPreference" aria-label="실험 ${i+1} 기재 희망 여부"><option value="include" ${p.recordPreference!=='exclude'?'selected':''}>✓ 생기부 기재 희망</option><option value="exclude" ${p.recordPreference==='exclude'?'selected':''}>✕ 기재 미희망</option></select></div>`).join('');
 return `<div class="info-box record-choice-panel" style="line-height:1.7"><strong>📝 생기부에 적히길 원하는 탐구 고르기</strong><p class="hint" style="margin:4px 0 6px">모둠 탐구만, 개별 탐구만, 모둠+개별 모두 등 원하는 대로 고를 수 있습니다. 개별 탐구는 아래 <b>＋ 개별 추가탐구보고서 추가</b>로 여러 개 넣을 수 있고, 미희망으로 바꾼 탐구도 지워지지 않고 보관됩니다.</p>${rows}<p style="margin:8px 0 0"><b>현재 선택:</b> ${esc(groupRecordPreference())}</p>${field('생기부 기재에 대한 나의 요청 (선택)',txt(state.recordRequest||'','예: 진로가 생명과학으로 바뀌어 개별 탐구 위주로 기재되길 원합니다. / 모둠 탐구는 제가 맡은 데이터 분석 역할 중심으로 적어 주세요.',2,'data-field="recordRequest"'),{hint:'위 선택만으로 설명하기 어려운 희망 사항이 있으면 적어 주세요. 선생님이 최종 기재 시 참고합니다.'})}</div>`;
}
function step1(){return `<section class="content-card">${title('02','통합 연구주제와 실험 기록','기재를 희망하는 탐구만 선택하세요. 모둠실험 없이 개별 추가탐구보고서만 작성해도 됩니다.')}
${recordChoicePanel()}<div class="theme-panel"><div class="theme-heading">◎ 1년간의 큰 연구 방향</div><p class="theme-caption">기재를 희망하는 탐구를 기준으로 연구 방향을 작성합니다. 주제가 서로 다르면 공통 주제로 억지로 묶지 말고 주요 관심 분야를 정리하세요.</p>
${field('기재를 희망하는 탐구의 연구주제',`<input class="text-input" data-field="researchTheme" value="${attr(state.researchTheme)}" placeholder="예: 생명체의 물질대사를 변화시키는 환경 조건"/>${!state.researchTheme.trim()&&includedProjects().some(p=>p.title.trim())?'<button type="button" class="btn" data-copy-theme="1" style="margin-top:7px">↳ 아래 탐구 제목을 연구주제로 가져오기</button>':''}`,{required:true,hint:'개별 탐구만 제출하는 경우 해당 주제를 적으세요. 서로 관련 없는 탐구는 주요 관심 분야를 나란히 적어도 됩니다.'})}
${field('위 연구주제를 관통하는 중심 연구질문',txt(state.researchQuestion,'예: 외부 환경의 변화는 생명체의 물질대사와 효소 작용에 어떤 영향을 미칠까?',3,'data-field="researchQuestion"'),{required:true,hint:'기재를 희망하는 탐구의 질문을 적으세요. 여러 분야라면 질문을 나누어 적어도 됩니다.'})}
${field('여러 실험이 이 주제로 이어지는 이유나 탐구의 흐름 (선택)',txt(state.themeConnection,'예: 첫 번째 실험에서는 효소의 반응 조건을, 두 번째 실험에서는 미생물의 대사 반응을 비교했다.',3,'data-field="themeConnection"'),{hint:'실제로 관련 있는 실험들을 중심으로 연결하세요. 성격이 다른 활동을 억지로 엮을 필요는 없습니다.'})}</div>
<div class="info-box"><b>모둠실험 기록은 선택입니다.</b> 기재 미희망을 선택하면 그 실험은 작성하지 않아도 됩니다. 개별 추가탐구보고서는 각각 추가하고 동기·과정·결과를 따로 작성하세요. 최종 기록과 PDF에는 기재 희망 탐구만 들어갑니다. 기존에 작성한 통합 주제·성찰·역량 사례도 기재 희망 활동 중심으로 수정해 주세요. 모둠포스터 제출 규칙은 별도입니다.</div>
${experimentHub()}
<div id="projectList" class="experiment-edit">${projectTemplate(state.projects.find(p=>p.id===activeProjectId)||state.projects[0], state.projects.findIndex(p=>p.id===activeProjectId) < 0 ? 0 : state.projects.findIndex(p=>p.id===activeProjectId))}</div>
<div class="experiment-bottom">${isIndividual(state.projects.find(p=>p.id===activeProjectId)||state.projects[0])?'':`<button type="button" class="btn" data-add-project="individual" ${state.projects.length>=20?'disabled':''}>＋ 개별 추가탐구보고서 추가</button>`}<span class="hint">현재 ${state.projects.length}개 기록 중 · 최대 20개</span></div>${footer(0)}</section>`;}
function step2(){const ev=EVIDENCES.map(([k,t,desc])=>`<div class="evidence-choice ${state.evidence.includes(k)?'selected':''}"><label class="evidence-item"><input type="checkbox" data-evidence="${k}" ${state.evidence.includes(k)?'checked':''}/><span>${esc(t)}</span></label><div class="evidence-inline-editor" data-evidence-editor="${k}" ${state.evidence.includes(k)?'':'hidden'}><div class="role-detail-title">↳ ${esc(t)} · 확인 가능한 실제 사례</div><p class="hint">${esc(desc)}</p>${txt(state.evidenceNotes[k]||'','자신의 행동과 그 결과가 드러나도록 적어주세요.',3,`data-evidence-note="${k}"`)}</div></div>`).join('');return `<section class="content-card">${title('03','역할과 공동체 기여','기재 희망 탐구에서 실제로 드러난 행동을 기록합니다. 기재 미희망 모둠실험 대신 개별 탐구의 사례를 작성할 수 있습니다.')}
<div class="fields">${field('동아리에서 맡은 직책',`<select class="select" data-field="position">${['직책 없음','회장','부회장','모둠 조장','기타'].map(s=>`<option ${state.position===s?'selected':''}>${s}</option>`).join('')}</select>`,{hint:'기존 등록 명단과 관계없이 본인이 맡은 직책을 자유롭게 선택할 수 있습니다.'})}</div>
${state.position!=='직책 없음'?field('그 직책에서 실제로 한 일을 작성하세요.',txt(state.positionWork,'직책을 수행하며 실제 담당했던 일만 구체적으로 적어주세요. 특별한 사례가 없다면 그 사실을 솔직히 적어도 됩니다.',3,`data-field="positionWork"`)):''}
<div class="mini-rule"></div>${field('올해 실제 경험한 활동의 특성을 선택하세요. (최대 3개)',`<div class="evidence-grid">${ev}</div>`,{required:true,hint:'자신에게 나타났다고 생각하는 역량을 고르는 것이 아니라, 구체적인 사례가 있는 항목만 선택하세요.'})}
<div class="mini-rule"></div>${field('모둠 외의 동아리 활동에서 기여한 일이나 협력 경험 (선택)',txt(state.otherContribution,'활동 준비·정리, 친구의 탐구 지원, 자료 공유, 발표회 참여 등 확인 가능한 사례를 작성하세요.',3,`data-field="otherContribution"`),{hint:'개별 탐구만 진행했다면 비워도 됩니다. 갈등이나 리더십 사례를 만들어 쓸 필요는 없습니다.'})}${footer(1)}</section>`;}
function step3(){return `<section class="content-card">${title('04','성장과 후속 탐구','기재 희망 탐구에서 달라진 과학적 이해와 탐구 방법을 돌아봅니다. 기재 미희망 활동의 상세 내용은 적지 않아도 됩니다.')}
${field('새롭게 이해하거나 생각이 바뀐 과학적 개념은 무엇인가요?',txt(state.growthConcept,'실험 결과와 연결하여 개념을 구체적으로 설명하세요. 예: 단순 암기가 아니라 결과를 통해 무엇을 다시 이해했는가?',4,`data-field="growthConcept"`),{required:true})}
${field('1년 동안 자신의 탐구 방식이나 태도가 어떻게 달라졌나요?',txt(state.growthChange,'처음에는 어떻게 탐구했으며, 어떤 경험을 거쳐 어떤 방식으로 달라졌는지 사례를 들어 적어주세요.',4,`data-field="growthChange"`),{required:true})}
${field('새롭게 생긴 질문이나 더 알아보고 싶은 주제 (선택)',txt(state.followup,'실험에서 새롭게 생긴 의문 또는 확인하지 못한 점을 질문 형태로 적어보세요.',3,`data-field="followup"`))}
${field('그 질문을 확인하려면 어떤 후속 탐구를 계획할 수 있나요? (선택)',txt(state.futurePlan,'실제로 수행한 후속 탐구와 앞으로 해 보고 싶은 계획은 구분하여 적어주세요.',3,`data-field="futurePlan"`))}
${field('교사가 놓치지 않았으면 하는 실제 활동이나 기록 (선택)',txt(state.teacherNote,'앞서 작성하지 못한 활동만 구체적인 근거와 함께 적어주세요.',3,`data-field="teacherNote"`))}
<div class="highlight-box"><strong>작성 팁</strong><br>“탐구역량이 향상되었다”보다 “예상과 다른 측정값을 얻은 뒤 반복 측정을 실시하고 통제변인을 다시 검토했다”처럼 확인 가능한 행동을 쓰는 편이 좋습니다.</div>${footer(2,'검토 화면으로 →')}</section>`;}
function paragraph(label,value){if(!String(value||'').trim())return '';return `<div class="paper-line"><strong>${esc(label)}</strong><p>${esc(value)}</p></div>`;}
function paperHTML(){let output=`<div class="paper"><div class="paper-head"><small>2026학년도 과학동아리 아인슈타인</small><h2>동아리 활동 기록 및 자기 성찰</h2><small>학번 ${esc(state.studentId||'미입력')} · 이름 ${esc(state.name||'미입력')} · 작성일 ${new Date().toLocaleDateString('ko-KR')}</small><div class="paper-profile"><b>희망 진로 분야</b> · ${esc(state.careerGoal.trim()||'미정')}</div></div>`;
output+=`<section class="paper-section"><h3>00. 학생 기본 정보</h3>`+paragraph('학번',state.studentId)+paragraph('이름',state.name)+paragraph('희망 진로 분야',state.careerGoal)+'</section>';
output+=`<section class="paper-section"><h3>01. 동아리 통합 연구주제와 중심 질문</h3>`+paragraph('1년간의 큰 연구주제',state.researchTheme)+paragraph('중심 연구질문',state.researchQuestion)+paragraph('여러 실험의 연결과 탐구 흐름',state.themeConnection)+'</section>';
output+=`<section class="paper-section"><h3>02. 기재 희망 실험·개별 추가탐구</h3>`+paragraph('생기부 기재 희망 탐구',groupRecordPreference())+paragraph('생기부 기재에 대한 요청',state.recordRequest);
includedProjects().forEach((p,i)=>{output+=`<div class="paper-subhead">${i+1}. ${esc(p.title||'제목 미입력')}</div>`;output+=paragraph('탐구 형태',p.mode+(p.team?' / 모둠: '+p.team:''));output+=paragraph('주요 결과 및 배움',p.summary)+paragraph('큰 연구주제와의 연결',p.themeLink)+paragraph('이 실험의 구체적 연구질문',p.question)+paragraph('탐구 동기',p.motivation)+paragraph('탐구 과정 및 실제 수행한 활동',p.process)+paragraph('가설',p.hypothesis)+paragraph('실험 설계 및 조건',p.design)+paragraph('관찰·측정 결과',p.results)+paragraph('결과 해석 및 과학적 근거',p.analysis)+paragraph('실험의 한계·어려움',p.challenge)+paragraph('분석·개선 과정',p.nextTry);if(!(isIndividual(p)&&!p.roles.length))output+=`<div class="paper-line"><strong>실제 수행한 역할 및 기여</strong>${p.roles.length?p.roles.map(r=>`<p>• <b>${esc(r)}</b> — ${esc(p.roleNotes[r]||'설명 미작성')}</p>`).join(''):'<p>선택한 역할 없음</p>'}</div>`;});output+='</section>';
output+=`<section class="paper-section"><h3>03. 동아리 내 역할과 공동체 기여</h3>`+paragraph('맡은 직책',state.position)+paragraph('직책에서 수행한 일',state.positionWork);for(const k of state.evidence){const item=EVIDENCES.find(x=>x[0]===k);output+=paragraph(item?item[1]:k,state.evidenceNotes[k]);}output+=paragraph('추가적인 협력과 기여',state.otherContribution)+'</section>';
output+=`<section class="paper-section"><h3>04. 과학적 성장과 탐구의 확장</h3>`+paragraph('새롭게 이해한 과학 개념',state.growthConcept)+paragraph('탐구 방식과 태도의 변화',state.growthChange)+paragraph('새롭게 생긴 탐구 질문',state.followup)+paragraph('후속 탐구 계획',state.futurePlan)+paragraph('추가 활동·기록',state.teacherNote)+'</section>';
return output+`<div style="font-size:10px;color:#789; margin-top:24px;padding-top:10px;border-top:1px solid #d7e2e8">본 기록은 학생이 직접 작성한 자기 성찰 자료입니다. 학교생활기록부 기재 여부와 내용은 제출 자료 및 교사의 관찰·확인을 거쳐 결정됩니다.</div></div>`;}
function errors(){return suggestions().filter(e=>e.hard);}
// [2026-12-02] 모든 글 항목은 선택. 아래 목록은 '비어 있는 항목 안내'로만 쓰이며 제출·이동을 막지 않습니다.
function suggestions(){
 const arr=[];
 const add=(st,msg,field='',projectId=null,role='',kind='')=>arr.push({step:st,msg,field,projectId,role,kind});
 if(!/^\d{5}$/.test(state.studentId))add(0,'학번을 숫자 5자리로 입력하세요.','studentId');
 if(!state.name.trim())add(0,'이름을 입력하세요.','name');
 arr.forEach(e=>e.hard=true);
 if(!state.careerGoal.trim())add(0,'희망 진로 분야를 입력하세요. 정하지 않았다면 ‘미정’이라고 적어주세요.','careerGoal');
 if(!state.researchTheme.trim())add(1,'여러 실험을 아우르는 큰 연구주제를 입력하세요.','researchTheme');
 if(!state.researchQuestion.trim())add(1,'통합 연구주제를 관통하는 중심 연구질문을 입력하세요.','researchQuestion');
 if(!includedProjects().length)add(1,'기재 희망 탐구를 1개 이상 추가하세요. 모둠실험 대신 개별 추가탐구만 제출할 수 있습니다.');
 state.projects.forEach((p,i)=>{
  if(p.recordPreference==='exclude')return;
  const pre=`실험 ${i+1}`;
  if(!p.title.trim())add(1,`${pre}: 탐구 제목을 입력하세요.`,'title',p.id);
  if(p.mode!=='모둠 탐구'&&!p.motivation.trim())add(1,`${pre}: 개별 추가탐구를 시작한 계기·동기를 작성하세요.`,'motivation',p.id);
  if(isIndividual(p)&&!processOk(p))add(1,`${pre}: 탐구 과정 및 실제 수행한 활동을 작성하세요.`,'process',p.id);
   if(!p.summary.trim())add(1,`${pre}: ${isIndividual(p)?'탐구 결과 및 배운 점':'핵심 결과나 배움'}을 작성하세요.`,'summary',p.id);
  if(!isIndividual(p)&&!p.roles.length)add(1,`${pre}: 실제 수행한 역할을 1개 이상 선택하세요.`,'',p.id,'','roles');
  p.roles.forEach(r=>{if(!(p.roleNotes[r]||'').trim())add(1,`${pre}: ‘${r}’에 대한 구체적인 설명을 입력하세요.`,'',p.id,r,'roleNote');});
 });
 if(!state.evidence.length)add(2,'실제 사례가 있는 역량·활동 특성을 1개 이상 선택하세요.','','','','evidence');
 state.evidence.forEach(k=>{if(!(state.evidenceNotes[k]||'').trim()){
  const t=EVIDENCES.find(e=>e[0]===k)?.[1]||k;
  add(2,`‘${t}’의 구체적인 사례를 입력하세요.`,'','','','evidenceNote:'+k);
 }});
 if(!state.growthConcept.trim())add(3,'새롭게 이해한 과학 개념을 작성하세요.','growthConcept');
 if(!state.growthChange.trim())add(3,'탐구 태도 또는 방법의 변화를 작성하세요.','growthChange');
 return arr;
}
function missingInput(err){
 if(err.kind==='roles')return document.querySelector(`input[data-project-role="${err.projectId}"]`);
 if(err.kind==='roleNote')return Array.from(document.querySelectorAll(`textarea[data-role-note="${err.projectId}"]`)).find(el=>el.dataset.role===err.role)||null;
 if(err.kind==='evidence')return document.querySelector('input[data-evidence]');
 if(err.kind.startsWith('evidenceNote:'))return document.querySelector(`textarea[data-evidence-note="${err.kind.slice(13)}"]`);
 if(err.projectId!==null)return document.querySelector(`[data-project="${err.projectId}"][data-field="${err.field}"]`);
 if(err.field)return document.querySelector(`[data-field="${err.field}"]`);
 return null;
}
function showMissingOnStep(s,items){
 const here=items.filter(e=>e.step===s),host=$('stepContent');
 if(!here.length)return;
 const old=$('stepValidation');if(old)old.remove();
 const panel=document.createElement('div');panel.id='stepValidation';panel.className='error-list step-validation';
 panel.setAttribute('role','alert');
 panel.innerHTML=`<h3>필수 입력 ${here.length}곳이 남아 있어 다음 단계로 이동할 수 없습니다.</h3><p class="hint">아래 항목을 작성한 뒤 다시 [다음 단계]를 눌러주세요.</p><ul>${here.map(e=>`<li>${esc(e.msg)}</li>`).join('')}</ul>`;
 host.prepend(panel);
 const input=missingInput(here[0]);
 if(input){input.closest('.field, .evidence-inline-editor, .evidence-choice, .role-inline-editor, .role-choice, .theme-panel')?.classList.add('missing-required');}
 if(input){try{input.focus({preventScroll:true});input.scrollIntoView({behavior:'smooth',block:'center'});}catch{panel.scrollIntoView({behavior:'smooth',block:'start'});}}
 else panel.scrollIntoView({behavior:'smooth',block:'start'});
 notify(`필수 입력 ${here.length}곳을 모두 작성해야 다음 단계로 이동합니다.`);
}
function renderErrors(){const hard=errors(),soft=suggestions().filter(x=>!x.hard);if(hard.length)return `<div class="error-list"><h3>확인이 필요한 항목 ${hard.length}곳</h3>${hard.map(x=>`<button data-go="${x.step}">• ${esc(x.msg)} → 해당 단계로 이동</button>`).join('')}</div>`;return soft.length?`<details class="info-box" style="line-height:1.7"><summary style="cursor:pointer;font-weight:750">ℹ 비어 있는 항목 ${soft.length}곳 (모두 선택 · 작성하지 않아도 제출할 수 있습니다)</summary><p class="hint">작성하면 생활기록부 기재에 참고가 됩니다. 원하는 항목만 눌러 이동하세요.</p>${soft.map(x=>`<button type="button" class="btn" style="display:block;margin:4px 0;text-align:left" data-go="${x.step}">• ${esc(x.msg.replace(/하세요\.?$|작성하세요\.?$/,'').trim())}</button>`).join('')}</details>`:`<div class="highlight-box">✓ 모든 항목을 작성했습니다. 아래 기록을 확인하고 제출하세요.</div>`;}
function step4(){const formUrl=DEFAULT_FORM_URL||safeGet(FORM_KEY)||'';return `<section class="content-card">${title('05','최종 기록 검토 및 자료 제출','개인 보고서 파일과 모둠포스터를 확인한 뒤 이 앱에서 한 번에 제출하세요.')}
${renderErrors()}
<div class="field"><label class="question-label">보고서 미리보기</label><p class="hint">PDF에는 학번·이름·희망 진로와 각 실험, 역할별 설명, 선택 문항까지 작성한 모든 답변이 함께 담깁니다. 내용이 길면 페이지가 자동으로 추가됩니다. 인쇄용 PDF는 텍스트 선택·복사가 가능합니다.</p><div class="review-preview" id="reviewPreview">${paperHTML()}</div></div>
<div class="mini-rule"></div><label class="switch"><input type="checkbox" id="confirmCheck" ${state.confirmed?'checked':''}/><span>위 기록이 실제 동아리활동에 근거한 내용이며, 제출 전 누락·오탈자·과장된 표현을 확인했습니다. <span class="req">*</span></span></label>
<div class="section-actions"><button class="btn" data-go="3">← 기록 수정하러 가기</button></div>
<details style="margin-top:12px;border:1px solid #d8e7ec;border-radius:10px;padding:11px 13px">
 <summary style="cursor:pointer;font-weight:750;color:#236979">＋ 활동 기록 PDF 따로 저장하기 (선택)</summary>
 <p class="hint">선생님에게 앱으로 활동 기록을 제출할 때 PDF를 내려받아 다시 첨부할 필요는 없습니다. 아래 PDF는 본인 보관용입니다. <strong>별도로 작성한 개인 최종보고서는 아래 필수 첨부란에 꼭 올려주세요.</strong></p>
 <div class="section-actions"><div class="footer-actions"><button class="btn" id="printPdfBtn">▤ 텍스트 복사 가능한 PDF (인쇄)</button><button class="btn" id="downloadPdfBtn">↓ 활동 기록 PDF 저장</button></div></div>
</details>
</section>
${submitPanel()}`;}
// [2026-12-02] '작성내용 모두 삭제' 버튼 제거: 누르면 서버 초안까지 빈 내용으로 덮어써 복구할 수 없었음.

function excludedSubmittedUrls(){return Array.isArray(state.excludedFileUrls)?state.excludedFileUrls:[];}
function submittedFileCards(kind){
 if(!lastFiles.length)return '<p class="hint">아직 제출된 첨부파일이 없습니다.</p>';
 const excluded=excludedSubmittedUrls();
 return lastFiles.filter(f=>!kind||f.kind===kind).map((f,i)=>{
  const gone=excluded.includes(f.url);
  return '<div class="existing-upload '+(gone?'excluded':'')+'"><button type="button" class="existing-file-open" data-view-upload="'+attr(f.url)+'" '+(gone?'disabled':'')+' title="파일 열어보기">📎 '+esc(f.kind==='poster'?'[포스터] ':'[보고서] ')+esc(f.name)+'</button><span class="hint">'+(Number(f.size||0)/1048576).toFixed(1)+' MB</span><button class="existing-file-remove" type="button" data-toggle-upload="'+attr(f.url)+'" title="'+(gone?'제외 취소':'수정 제출에서 제외')+'">'+(gone?'↶ 되돌리기':'×')+'</button>'+(gone?'<span class="hint">다음 수정 제출에서 제외 예정 · 이전 제출 이력에는 보관</span>':'')+'</div>';
 }).join('');
}


async function openSubmittedUpload(url){
 const item=lastFiles.find(f=>f.url===url);
 if(!item||excludedSubmittedUrls().includes(url)){notify('현재 제출 파일 목록에서 찾을 수 없습니다.');return;}
 const previewable=/\.(pdf|png|jpe?g)$/i.test(item.name);
 const win=previewable?window.open('about:blank','_blank'):null;
 if(win){try{win.document.title='첨부파일 불러오는 중';win.document.body.textContent='보안 서버에서 파일을 불러오고 있습니다…';}catch(e){}}
 const previous=$('serverSaveStatus')?.textContent||'';
 try{
  let offset=0,total=0,mime='application/octet-stream',chunks=[],filename=item.name;
  for(let i=0;i<90;i++){
   const result=await gasCall('readEinsteinFileChunkV12',accessCode,url,offset);
   if(!result||!result.bytesBase64)throw Error('파일 데이터가 비어 있습니다.');
   mime=result.mime||mime;filename=result.name||filename;total=Number(result.size)||0;
   const data=atob(result.bytesBase64),part=new Uint8Array(data.length);
   for(let k=0;k<data.length;k++)part[k]=data.charCodeAt(k);
   chunks.push(part);
   offset=Number(result.nextOffset);
   statusText('파일 확인 중… '+Math.round(100*offset/Math.max(1,total))+'%');
   if(offset>=total)break;
   if(i===89)throw Error('파일 다운로드가 완료되지 않았습니다.');
  }
  const blob=new Blob(chunks,{type:mime}),blobUrl=URL.createObjectURL(blob);
  if(previewable&&win){win.location.replace(blobUrl);}
  else{
   if(win)win.close();
   downloadBlob(blob,filename);
  }
  setTimeout(()=>URL.revokeObjectURL(blobUrl),120000);
  statusText(previous||'✓ 첨부파일 확인 완료');
 }catch(err){
  if(win){try{win.document.body.textContent='파일을 열지 못했습니다: '+err.message;}catch(e){}}
  statusText('첨부파일 확인 실패: '+err.message,true);
  notify('파일 확인 실패: '+err.message);
 }
}

window.addEventListener('einstein:shared-posters-updated',function(e){
 const data=(Array.isArray(e.detail)?e.detail:[])
   .filter(x=>x&&x.confirmed)
   .map(x=>({id:String(x.posterId||''),title:String(x.title||'모둠 연구포스터')}));
 const newKey=JSON.stringify(data);
 const oldKey=JSON.stringify(confirmedSharedPosterCardsData);
 if(newKey===oldKey)return;
 confirmedSharedPosterCardsData=data;
 confirmedSharedPosterIds=data.map(x=>x.id).sort();
 if(verifiedStudent&&step===4&&!submitBusy)render();
});
function confirmedSharedPosterPreviewCards(){
 // 이 목록은 접수된 제출파일이 아니라 서버에 등록되고 본인확인된 포스터입니다.
 // 실제 접수된 파일은 lastFiles에 존재할 때만 '제출됨'으로 표시합니다.
 return confirmedSharedPosterCardsData.map(x=>
  '<div class="existing-upload"><span class="existing-file-open" style="cursor:default;pointer-events:none;text-align:left">📎 [모둠포스터] '+esc(x.title)+'</span><span class="hint" style="font-weight:700;color:#995c18">본인 확인됨 · 첨부 확인 전</span></div>'
 ).join('');
}
window.addEventListener('einstein:shared-poster-synced',function(e){
 const result=e.detail;
 if(result&&Array.isArray(result.submittedFiles)){
  lastFiles=result.submittedFiles;
  if(verifiedStudent&&step===4&&!submitBusy)render();
 }
});
function newFileListHTML(kind){
 const list=uploadFiles[kind];
 if(!list.length)return '<div class="hint">추가로 직접 선택한 파일이 없습니다.</div>';
 return list.map((f,i)=>`<div class="submission-file"><span>📎 ${esc(f.name)}</span><span>${(f.size/1048576).toFixed(1)} MB</span><button type="button" class="existing-file-remove" data-remove-new="${kind}:${i}" title="추가 파일 빼기">×</button></div>`).join('')+'<div class="hint">✓ 선택만 해 두면 [모든 자료 최종 제출하기]를 누를 때 함께 업로드됩니다. 아직 서버에 올라간 것은 아닙니다.</div>';
}
function submitPanel(){
 const leader=!!verifiedStudent?.leader;
 const fileList=newFileListHTML;
 if(submitReceipt || (lastReceipt&&!editingAfterSubmit)){
  const receipt=submitReceipt||{};
  const reports=lastFiles.filter(f=>f.kind==='report').length;
  const posters=lastFiles.filter(f=>f.kind==='poster').length;
  return '<section class="content-card" id="appSubmitPanel"><div class="highlight-box"><strong>✓ 서버 접수 완료</strong><br>접수번호: <code>'+esc(receipt.receipt||lastReceipt)+'</code><br>보고서 '+reports+'개 / 포스터 '+posters+'개'+(receipt.at?'<br>접수 시각: '+esc(receipt.at):'')+'</div><div id="einsteinSharedPosterMount" style="margin:14px 0"></div><h3>제출된 첨부파일 확인</h3><p class="hint">파일명을 누르면 본인 인증 후 열거나 내려받습니다. 파일을 변경하거나 제외하려면 먼저 수정 버튼을 눌러 주세요.</p>'+submittedFileCards()+'<p class="hint">마감 전까지 수정하여 다시 제출할 수 있으며, 이전 제출본은 교사 이력에 보관됩니다.</p><button type="button" id="editAfterSubmitBtn" class="btn">수정 후 다시 제출하기</button></section>';
 }
 return `<section class="content-card" id="appSubmitPanel">
 ${title('05-B',lastReceipt?'수정본 다시 제출하기':'앱에서 바로 최종 제출하기','개인 보고서와 모둠 포스터를 별도 구글폼 없이 제출합니다.')}
 ${IN_GAS?'<div class="highlight-box">✓ 제출 서버가 연결되어 있습니다. 저장 완료 응답이 나와야 실제 접수된 것입니다.</div>':'<div class="error-list"><h3>시범판: 아직 제출 서버가 연결되지 않았습니다.</h3>이 화면에서는 내용을 작성하고 파일을 선택해 볼 수 있지만 실제 접수는 되지 않습니다. 교사가 Google Apps Script 배포를 완료하면 활성화됩니다.</div>'}
 <div class="privacy"><strong>제출 인증</strong><br>교사가 학생별로 발급한 전용 제출코드를 입력하세요. 코드가 없으면 개인정보가 포함된 자료를 전송하지 않습니다.</div>
 <div class="highlight-box">✓ 인증된 학생: <strong>${esc(state.studentId)} ${esc(state.name)}</strong><br>첫 화면에서 인증한 코드로 제출합니다.${lastReceipt?`<br>기존 접수번호: <code>${esc(lastReceipt)}</code> · 이번에는 수정본을 제출합니다.`:""}</div>

 ${field('개인 최종보고서',`<input type="file" id="reportFiles" class="text-input" multiple accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg"/><div id="selectedReports">${fileList('report')}</div>${lastFiles.some(f=>f.kind==='report')?`<div class="existing-upload-group"><strong>이미 제출한 보고서</strong><p class="hint">파일을 열어 확인하거나 ×로 다음 수정 제출에서 제외할 수 있습니다.</p>${submittedFileCards('report')}</div>`:'' }`,{hint:'선택 · 최대 10개 / 파일당 15MB 이하. 보고서가 없으면 비워 두고 제출해도 됩니다.'})}
 ${field('모둠별 탐구포스터',`
 ${lastFiles.some(f=>f.kind==='poster')?`<div class="existing-upload-group"><strong>✅ 이미 제출된 포스터 첨부파일</strong><p class="hint">개인 최종보고서와 동일하게 실제 서버 제출 목록에 등록된 파일입니다. 파일명을 눌러 열어볼 수 있습니다.</p>${submittedFileCards('poster')}</div>`:''}
 ${confirmedSharedPosterIds.length&&!lastFiles.some(f=>f.kind==='poster')?`<div class="existing-upload-group"><strong>📎 확인한 모둠 연구포스터 · 최종 제출 전</strong><p class="hint">아래 파일은 본인 확인을 마친 포스터이며 <strong>아직 서버의 최종 제출 첨부파일 목록에 등록된 것은 아닙니다.</strong> 포스터 영역에서 '내 제출 서류에 포함하기'를 누르거나 모든 자료 최종 제출 시 연결됩니다. 접수번호와 제출된 첨부파일 목록이 표시되어야 제출 완료입니다.</p>${confirmedSharedPosterPreviewCards()}</div>`:''}
 <div id="einsteinSharedPosterMount" style="margin:14px 0"></div>
 <div class="info-box" style="margin:0 0 12px;padding:12px;background:#f3faf9;border:1px solid #cde7e5;border-radius:10px"><strong>소논문형 연구포스터 제작 도우미</strong><p class="hint" style="margin:6px 0">모둠 <strong>대표 학생 1명만</strong> 포스터를 제작·업로드하면 됩니다. 다른 학생은 PDF를 재업로드할 필요 없이 아래 자신의 모둠포스터를 열어 확인하고 <strong>내 제출 서류에 포함하기</strong>를 누르세요. 첨부 완료 여부는 위 목록에서 확인하세요.</p><a href="https://hyunjint.github.io/einstein-club/poster/" target="_blank" rel="noopener noreferrer" style="display:inline-block;font-weight:750;color:#137a87;text-decoration:underline;padding:7px 0">↗ 아인슈타인 포스터 제작 앱 열기</a></div>
 <details class="manual-poster-upload" style="margin-top:11px;border:1px solid #d8e7ec;border-radius:10px;padding:10px 12px" ${uploadFiles.poster.length?'open':''}><summary style="cursor:pointer;font-weight:700;color:#236979">＋ 다른 포스터를 직접 첨부하기 (선택)</summary><p class="hint">이미 제작 앱에서 등록하고 확인한 포스터는 중복으로 선택할 필요가 없습니다.</p><input type="file" id="posterFiles" class="text-input" multiple accept=".pdf,.ppt,.pptx,.png,.jpg,.jpeg"/><div id="selectedPosters">${fileList('poster')}</div></details>`,{required:leader,hint:leader?'조장 필수: 포스터 1개 이상, 최대 5개까지 보관할 수 있습니다.':'조장이 아니면 선택 제출할 수 있습니다.'})}
 <div class="hint">한 번에 최대 40MB까지 제출하도록 제한했습니다. 큰 파일은 PDF로 압축하여 제출하세요. 학교 계정·교사 관리 환경에서만 사용하세요.</div>
 <div class="section-actions"><button class="btn primary" id="submitAppBtn" ${!IN_GAS||submitBusy?'disabled':''}>${submitBusy?'서버에 제출 중…':'✓ 모든 자료 최종 제출하기'}</button></div>
 <div id="submitProgress" class="hint" role="status" aria-live="polite"></div>
 </section>`;
}
function setSubmitProgress(msg){const el=$('submitProgress');if(el)el.textContent=msg;notify(msg);}
function gasCall(name,...args){return new Promise((resolve,reject)=>{
 if(!IN_GAS){reject(Error('제출 서버가 연결되지 않았습니다.'));return;}
 google.script.run.withSuccessHandler(resolve).withFailureHandler(e=>reject(Error(e&&e.message?e.message:String(e))))[name](...args);
 });}
function gasFormCall(form){return new Promise((resolve,reject)=>{
 if(!IN_GAS){reject(Error('제출 서버가 연결되지 않았습니다.'));return;}
 google.script.run.withSuccessHandler(resolve).withFailureHandler(e=>reject(Error(e&&e.message?e.message:String(e)))).uploadEinsteinFileV12(form);
 });}
async function uploadOneFile(sid,kind,file){
 const form=document.createElement('form');form.style.display='none';form.method='post';form.enctype='multipart/form-data';
 for(const [key,val] of [['submissionId',sid],['studentId',state.studentId],['accessCode',accessCode],['kind',kind]]){
  const input=document.createElement('input');input.type='hidden';input.name=key;input.value=String(val);form.appendChild(input);
 }
 const input=document.createElement('input');input.type='file';input.name='file';
 const dt=new DataTransfer();dt.items.add(file);input.files=dt.files;form.appendChild(input);
 document.body.appendChild(form);
 try{return await gasFormCall(form);}finally{form.remove();}
}
const BLANK_WARN_MIN=3; // 빈칸이 이 개수 이상이면 제출 전 경고
async function submitApp(){
 if(submitBusy)return;
 if(!IN_GAS){notify('서버 연결 전입니다. 실제 접수는 불가능합니다.');return;}
 if(!validForPdf())return;
 if(!accessCode.trim()){notify('교사가 발급한 제출코드를 입력하세요.');$('submitAccessCode')?.focus();return;}
 
 if(verifiedStudent?.leader&&uploadFiles.poster.length<1&&confirmedSharedPosterIds.length<1&&!lastFiles.some(f=>f.kind==='poster'&&!excludedSubmittedUrls().includes(f.url))){notify('조장은 탐구포스터 1개를 첨부해야 합니다.');return;}
 const all=[...uploadFiles.report,...uploadFiles.poster];
 const kept=lastFiles.filter(f=>!excludedSubmittedUrls().includes(f.url));
 if(kept.filter(f=>f.kind==='report').length+uploadFiles.report.length>10 || kept.filter(f=>f.kind==='poster').length+uploadFiles.poster.length>5 || kept.reduce((sum,f)=>sum+Number(f.size||0),0)+all.reduce((sum,f)=>sum+f.size,0)>40*1048576){notify('기존 파일과 새 파일의 합계 제한을 초과했습니다. 보고서 10개, 포스터 5개, 총 40MB까지 가능합니다.');return;}
 if(uploadFiles.report.length>10 || uploadFiles.poster.length>5 || all.some(f=>f.size>15*1048576||f.size===0) || all.reduce((a,f)=>a+f.size,0)>40*1048576){notify('파일 개수/크기 제한(각 15MB, 전체 40MB)을 확인하세요.');return;}
 // [2026-12-02] 빈칸이 있어도 제출 가능. 빈칸이 많거나 보고서가 없으면 최종 확인 창에 경고를 함께 표시합니다.
 const blankCount=suggestions().filter(x=>!x.hard).length;
 const hasReport=uploadFiles.report.length>0||kept.some(f=>f.kind==='report');
 const warn=(blankCount>=BLANK_WARN_MIN?`⚠ 비어 있는 항목이 ${blankCount}곳 있습니다.\n빈칸이 많으면 생활기록부 특기사항에 활동 내용이 충분히 기재되지 않을 수 있습니다.\n`:'')+(!hasReport?'⚠ 개인 최종보고서 파일이 첨부되지 않았습니다.\n':'');
 if(warn&&!window.confirm(warn+'\n[취소]를 누르면 돌아가서 더 작성할 수 있고, [확인]을 누르면 지금 상태로 계속 제출합니다.')){notify('제출을 멈췄습니다. 5단계의 "비어 있는 항목"을 눌러 원하는 곳을 보완하세요.');return;}
 if(!window.confirm(lastReceipt?'수정한 내용으로 다시 제출하시겠습니까? 기존 제출본은 이력으로 보관됩니다.':'작성한 내용과 첨부파일을 교사에게 최종 제출하시겠습니까?'))return;
 submitBusy=true;render();
 try{
  setSubmitProgress('작성 내용을 먼저 서버에 저장하는 중…');
  clearTimeout(saveTimer);
  while(saveInFlight)await new Promise(r=>setTimeout(r,110));
  if(!(await saveToServer(false)))throw Error('서버 자동저장에 실패했습니다. 접수 전에 저장을 확인하세요.');
  setSubmitProgress('제출 코드를 확인하고 기록을 전송하고 있습니다…');
  const request={student:submissionRecord(),accessCode,newReportCount:uploadFiles.report.length,newPosterCount:uploadFiles.poster.length,excludeUrls:excludedSubmittedUrls()};
   let start;
   try{start=await gasCall('beginEinsteinSubmissionV18',request);}
   catch(e){
     if(/Script function not found|not found|찾을 수 없|is not a function/i.test(String(e.message))&&!confirmedSharedPosterIds.length){
       start=await gasCall('beginEinsteinSubmissionV12',request);
     }else throw e;
   }
  if(!start||!start.submissionId)throw Error('접수 세션을 발급받지 못했습니다.');
  let done=0;
  for(const kind of ['report','poster'])for(const file of uploadFiles[kind]){
   setSubmitProgress(`파일 업로드 ${++done}/${all.length}: ${file.name}`);
   await uploadOneFile(start.submissionId,kind,file);
  }
  setSubmitProgress('업로드 목록을 확인하고 최종 접수 중…');
  const result=await gasCall('finalizeEinsteinSubmissionV12',start.submissionId,state.studentId,accessCode);
  if(!result||!result.ok)throw Error('제출 확인 응답이 없습니다.');
  submitReceipt=result;editingAfterSubmit=false;state.editingSubmissionDraft=false;state.excludedFileUrls=[];changeCounter++;
  lastReceipt=result.receipt;
  lastFiles=Array.isArray(result.files)?result.files:lastFiles;
  uploadFiles={report:[],poster:[]};
  // Server maintains earlier file links; relogin will refresh metadata.
  safeRemove(STORAGE_KEY);
  render();notify('접수되었습니다. 마감 전까지 수정해 다시 제출할 수 있습니다.');
 }catch(e){
  console.error(e);
  const message=String(e?.message||e);
  setSubmitProgress('제출 실패: '+message+' · 실패했을 때는 바로 다시 제출하지 말고 담당 교사에게 접수 상태를 확인하세요.');
  // 상단 팝업은 '최종 제출하기' 과정에서 V18 자동 첨부가 불가능할 때만 표시
  if(confirmedSharedPosterIds.length &&
    /Script function not found|not found|찾을 수 없|is not a function|beginEinsteinSubmissionV18/i.test(message)){
    window.alert('모둠별 탐구포스터 자동 첨부 서버가 아직 준비되지 않았습니다.\n\n담당 교사에게 V18 서버의 새 버전 배포를 요청해 주세요.\n기존 포스터 PDF와 개인 보고서는 삭제되지 않았습니다.');
  }
 }
 finally{submitBusy=false;if(submitReceipt)scheduleServerSave();const b=$('submitAppBtn');if(b)b.disabled=false;}
}
function render(){clearTimeout(navRefreshTimer);if(!state.projects.some(p=>p.id===activeProjectId))activeProjectId=state.projects[0].id;renderNav();$('stepContent').innerHTML=[step0,step1,step2,step3,step4][step]();window.dispatchEvent(new Event('einstein:step-rendered'));}
function go(n){
 n=Math.max(0,Math.min(4,Number(n)||0));
 if(n>step){
  const missing=errors();
  const first=missing.find(e=>e.step<n);
  if(first){
   step=first.step;
   if(first.projectId!==null)activeProjectId=first.projectId;
   render();
   showMissingOnStep(step,missing);
   return;
  }
 }
 step=n;
 state.resumeStep=n;state.resumeProjectId=activeProjectId;state.resumeField=null;
 dirty(false);
 render();
 window.scrollTo({top:0,behavior:'smooth'});
}
let navRefreshTimer=null;
function dirty(resetConfirm=true){
 changeCounter++;scheduleServerSave();isSaved=false;queueLocalCopy();
 if(resetConfirm){state.confirmed=false;checklist.pdf=false;}
 clearTimeout(navRefreshTimer);
 navRefreshTimer=setTimeout(function(){navRefreshTimer=null;renderNav();},180);
}
function getProject(id){return state.projects.find(x=>x.id===Number(id));}
function handleInput(e){const t=e.target;if(t.dataset?.field==='studentId'||t.dataset?.field==='name')return;if(!t.dataset)return;state.resumeStep=step;state.resumeField={field:t.dataset.field||'',project:t.dataset.project||'',roleNote:t.dataset.roleNote||'',evidenceNote:t.dataset.evidenceNote||'',role:t.dataset.role||''};if(t.dataset.project&&t.dataset.field){const p=getProject(t.dataset.project);if(p){p[t.dataset.field]=t.value;dirty();}return;}if(t.dataset.roleNote){const p=getProject(t.dataset.roleNote);if(p){p.roleNotes[t.dataset.role]=t.value;dirty();}return;}if(t.dataset.evidenceNote){state.evidenceNotes[t.dataset.evidenceNote]=t.value;dirty();return;}if(t.dataset.field&&Object.prototype.hasOwnProperty.call(state,t.dataset.field)){state[t.dataset.field]=t.value;dirty();}}
function handleChange(e){const t=e.target;if(t.dataset?.project&&['recordPreference','mode'].includes(t.dataset.field)){const p=getProject(t.dataset.project);if(p){p[t.dataset.field]=t.value;dirty();render();}return;}if(t.id==='reportFiles'||t.id==='posterFiles'){const kind=t.id==='reportFiles'?'report':'poster';
 // 파일을 한 개씩 여러 번 선택해도 앞서 고른 파일이 사라지지 않도록 누적합니다.
 const picked=Array.from(t.files||[]),rejected=[];
 for(const f of picked){
  if(f.size===0||f.size>15*1048576){rejected.push(f.name+(f.size===0?' (빈 파일)':' ('+(f.size/1048576).toFixed(1)+'MB, 15MB 초과)'));continue;}
  if(!uploadFiles[kind].some(x=>x.name===f.name&&x.size===f.size&&x.lastModified===f.lastModified))uploadFiles[kind].push(f);
 }
 t.value='';
 const holder=$(kind==='report'?'selectedReports':'selectedPosters');if(holder)holder.innerHTML=newFileListHTML(kind);
 if(rejected.length)notify('추가하지 못한 파일: '+rejected.join(', ')+' · 파일당 15MB 이하로 줄여 주세요.');
 return;}if(t.dataset?.projectRole){const p=getProject(t.dataset.projectRole),r=t.value;if(p){p.roles=t.checked?[...new Set([...p.roles,r])]:p.roles.filter(x=>x!==r);const choice=t.closest('.role-choice'),editor=choice?.querySelector('.role-inline-editor');if(choice)choice.classList.toggle('selected',t.checked);if(editor)editor.hidden=!t.checked;}dirty();return;}if(t.dataset?.evidence){const k=t.dataset.evidence;if(t.checked&&state.evidence.length>=3){t.checked=false;notify('실제 경험이 있는 항목을 최대 3개까지만 선택해 주세요.');return;}state.evidence=t.checked?[...state.evidence,k]:state.evidence.filter(x=>x!==k);const choice=t.closest('.evidence-choice'),editor=choice?.querySelector('.evidence-inline-editor');if(choice)choice.classList.toggle('selected',t.checked);if(editor)editor.hidden=!t.checked;dirty();return;}if(t.id==='confirmCheck'){state.confirmed=t.checked;dirty(false);}if(t.id==='pdfReady'){checklist.pdf=t.checked;}if(t.id==='originalReady'){checklist.original=t.checked;}if(t.dataset?.field==='position'){state.position=t.value;render();dirty();}}
function cloneFromStorage(o){if(!o||typeof o!=='object'||!Array.isArray(o.projects)||!o.projects.length||o.projects.length>30)throw Error('유효한 아인슈타인 백업 파일이 아닙니다.');let base=fresh();const out={...base,...o};out.careerGoal=typeof out.careerGoal==='string'?out.careerGoal:'';out.researchTheme=typeof out.researchTheme==='string'?out.researchTheme:'';out.researchQuestion=typeof out.researchQuestion==='string'?out.researchQuestion:'';out.themeConnection=typeof out.themeConnection==='string'?out.themeConnection:'';out.projects=o.projects.map((p,i)=>{const merged={...makeProject(),...p,roles:Array.isArray(p.roles)?p.roles.filter(r=>PROJECT_ROLES.includes(r)):[],roleNotes:p.roleNotes&&typeof p.roleNotes==='object'?p.roleNotes:{}};if(!merged.summary&&p.primary)merged.summary=[p.results,p.analysis].filter(Boolean).join(' / ');merged.id=i+1;delete merged.primary;return merged;});seq=out.projects.length+1;{const ri=o.projects.findIndex(p=>p&&Number(p.id)===Number(o.resumeProjectId));out.resumeProjectId=ri>=0?ri+1:1;if(out.resumeField&&typeof out.resumeField==='object'){const mapId=v=>{if(!v)return '';const fi=o.projects.findIndex(p=>p&&String(p.id)===String(v));return fi>=0?String(fi+1):'';};out.resumeField={...out.resumeField,project:mapId(out.resumeField.project),roleNote:mapId(out.resumeField.roleNote)};}}out.evidence=Array.isArray(o.evidence)?o.evidence.filter(k=>EVIDENCES.some(e=>e[0]===k)).slice(0,3):[];out.evidenceNotes=o.evidenceNotes&&typeof o.evidenceNotes==='object'?o.evidenceNotes:{};out.confirmed=!!o.confirmed;return out;}
function saveDraft(){saveToServer(true);}
function loadDraft(){refreshServerDraft();}
// [2026-12-07 모바일 수정] iPhone·iPad(모든 iOS 브라우저)와 일부 안드로이드·인앱 브라우저는 Apps Script 보안 iframe 안에서
// <a download> 저장을 지원하지 않습니다. 이 페이지는 <base target="_top">이므로 링크가 전체 창을 blob 주소로 이동시켜
// 작성 화면이 통째로 사라지는(리셋) 문제가 있었습니다. 모바일에서는 페이지 이동 없이 '저장 도우미' 창을 띄웁니다.
var EIN_UA=navigator.userAgent||'';
var EIN_IOS=/iP(hone|ad|od)/i.test(EIN_UA)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
var EIN_MOBILE=EIN_IOS||/Android|Mobile|KAKAOTALK|NAVER\(|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp|; wv\)/i.test(EIN_UA);
function downloadBlob(blob,name,opts){
 opts=opts||{};
 if(!EIN_MOBILE){
  try{const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.target='_self';a.rel='noopener';a.style.display='none';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);return;}catch(e){}
 }
 showSaveSheet(blob,name,opts);
}
window.__einsteinSaveFile=downloadBlob;
function closeSaveSheet(){const o=document.getElementById('einSaveSheet');if(o)o.remove();document.body.style.overflow='';}
function einSheet(titleText,descHtml){
 closeSaveSheet();
 const o=document.createElement('div');o.id='einSaveSheet';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');
 o.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(20,32,44,.55);display:flex;align-items:flex-end;justify-content:center;padding:12px;padding-bottom:max(12px,env(safe-area-inset-bottom))';
 const box=document.createElement('div');
 box.style.cssText='background:#fff;border-radius:16px;max-width:560px;width:100%;max-height:88vh;overflow:auto;-webkit-overflow-scrolling:touch;padding:18px 16px;box-shadow:0 10px 40px rgba(0,0,0,.25);font-size:15px;line-height:1.6;color:#26384a';
 const h=document.createElement('strong');h.textContent=titleText;h.style.cssText='display:block;font-size:17px;margin-bottom:6px';
 const p=document.createElement('div');p.innerHTML=descHtml;p.style.cssText='font-size:14px;color:#4b6273;margin-bottom:12px';
 box.append(h,p);o.append(box);
 o.addEventListener('click',e=>{if(e.target===o)closeSaveSheet();});
 document.body.append(o);document.body.style.overflow='hidden';
 return box;
}
function sheetBtn(label,primary){const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='display:block;width:100%;min-height:46px;margin:8px 0 0;border-radius:10px;font-size:16px;font-weight:700;cursor:pointer;touch-action:manipulation;'+(primary?'background:#236979;color:#fff;border:0':'background:#f3f7f9;color:#26384a;border:1px solid #cfdce4');return b;}
async function copyText(text,area){
 try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(text);return true;}}catch(e){}
 try{if(area){area.removeAttribute('readonly');area.focus();area.select();area.setSelectionRange(0,text.length);const ok=document.execCommand('copy');area.setAttribute('readonly','');area.blur();return ok;}}catch(e){}
 return false;
}
function showSaveSheet(blob,name,opts){
 const isText=typeof opts.text==='string';
 const box=einSheet('파일 저장하기 · '+name,
  '이 기기(아이폰·아이패드·일부 모바일 브라우저)는 이 화면 안에서 바로 내려받기가 되지 않아 아래 방법으로 저장합니다.'+
  '<br><strong>작성 내용은 서버에 자동저장되므로 화면을 닫거나 새로고침하지 않아도 됩니다.</strong>');
 let file=null;try{file=new File([blob],name,{type:blob.type||'application/octet-stream'});}catch(e){}
 const canShareFile=!!(file&&navigator.share&&navigator.canShare&&(()=>{try{return navigator.canShare({files:[file]});}catch(e){return false;}})());
 if(canShareFile){
  const b=sheetBtn(EIN_IOS?'공유 → "파일에 저장"으로 보관':'공유·저장하기',true);
  b.addEventListener('click',async()=>{try{await navigator.share({files:[file],title:name});closeSaveSheet();notify('저장(공유)을 완료했습니다.');}catch(e){if(e&&e.name==='AbortError')return;notify('이 화면에서는 공유 기능이 막혀 있습니다. 아래 다른 방법을 이용하세요.');b.disabled=true;}});
  box.append(b);
 }
 if(isText){
  const area=document.createElement('textarea');area.value=opts.text;area.readOnly=true;area.rows=6;
  area.style.cssText='width:100%;box-sizing:border-box;margin-top:10px;font-size:16px;font-family:monospace;border:1px solid #cfdce4;border-radius:10px;padding:8px';
  const c=sheetBtn('백업 내용 전체 복사',!canShareFile);
  c.addEventListener('click',async()=>{const ok=await copyText(opts.text,area);notify(ok?'복사했습니다. 메모 앱·카카오톡 나에게 보내기 등에 붙여넣어 보관하세요.':'자동 복사가 막혀 있습니다. 상자 안 글자를 길게 눌러 전체 선택 후 복사하세요.');});
  const tip=document.createElement('p');tip.style.cssText='font-size:13px;color:#667e91;margin:8px 0 0';
  tip.textContent='복원할 때는 [백업 불러오기] → 복사해 둔 내용을 붙여넣으면 됩니다.';
  box.append(c,area,tip);
 }
 if(opts.pdf){
  const w=sheetBtn('새 창에서 PDF 열기 (열린 뒤 공유 → 파일에 저장)',!canShareFile);
  w.addEventListener('click',()=>{const win=window.open('','_blank');if(!win){notify('팝업이 차단되었습니다. 브라우저 설정에서 팝업을 허용하세요.');return;}try{win.location.href=URL.createObjectURL(blob);}catch(e){try{win.close();}catch(_){}notify('이 브라우저에서는 새 창으로 열 수 없습니다. 아래 인쇄용 PDF를 이용하세요.');}});
  const pr=sheetBtn('▤ 인쇄 화면에서 PDF로 저장',false);
  pr.addEventListener('click',()=>{closeSaveSheet();printPdf();});
  box.append(w,pr);
 }
 const x=sheetBtn('닫기',false);x.addEventListener('click',closeSaveSheet);box.append(x);
}
function fileStem(){return `${state.studentId||'학번'}_${(state.name||'이름').replace(/[\\/:*?"<>|\s]/g,'')}_아인슈타인_활동기록_2026`;}
function backup(){const json=JSON.stringify({...state,backupVersion:1},null,2);const b=new Blob([json],{type:'application/json;charset=utf-8'});downloadBlob(b,fileStem()+'.json',{text:json});if(!EIN_MOBILE)notify('백업 파일을 저장했습니다. 이 파일에는 작성한 개인정보가 포함되어 있습니다.');}
function readFileText(file){if(file.text)return file.text();return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result||''));r.onerror=()=>rej(r.error||Error('파일을 읽지 못했습니다.'));r.readAsText(file,'utf-8');});}
async function importJSON(file){if(!file)return;if(file.size>2e6){notify('백업 파일이 너무 큽니다.');return;}let text='';try{text=await readFileText(file);}catch(e){notify('백업 파일을 읽지 못했습니다.');return;}importBackupText(text);}
function importBackupText(text){let obj;try{obj=JSON.parse(String(text||'').trim());}catch{notify('백업 파일 형식이 올바르지 않습니다.');return false;}try{if(!confirm('불러온 백업으로 현재 작성 내용을 덮어쓸까요?'))return false;const loaded=cloneFromStorage(obj);if(!verifiedStudent||loaded.studentId!==verifiedStudent.studentId||loaded.name!==verifiedStudent.name)throw Error('백업 파일의 학번·이름이 로그인 정보와 다릅니다.');state=loaded;activeProjectId=state.projects[0].id;dirty();go(0);notify('백업을 불러왔습니다. 서버에도 자동저장합니다.');return true;}catch(e){notify(e&&e.message?e.message:'백업 파일 형식이 올바르지 않습니다.');return false;}}
function showRestoreSheet(){
 const box=einSheet('백업 불러오기','저장해 둔 백업 파일을 고르거나, 복사해 둔 백업 내용을 붙여넣으세요.');
 const f=sheetBtn('백업 파일(.json) 선택',true);f.addEventListener('click',()=>{closeSaveSheet();$('jsonImport').click();});
 const area=document.createElement('textarea');area.rows=6;area.placeholder='복사해 둔 백업 내용을 여기에 붙여넣기';
 area.style.cssText='width:100%;box-sizing:border-box;margin-top:12px;font-size:16px;font-family:monospace;border:1px solid #cfdce4;border-radius:10px;padding:8px';
 const go2=sheetBtn('붙여넣은 내용으로 복원',false);go2.addEventListener('click',()=>{if(!area.value.trim()){notify('붙여넣은 내용이 없습니다.');return;}if(importBackupText(area.value))closeSaveSheet();});
 const x=sheetBtn('닫기',false);x.addEventListener('click',closeSaveSheet);
 box.append(f,area,go2,x);
}
function validForPdf(){
 const e=errors();
 if(e.length){
  const first=e[0];step=first.step;
  if(first.projectId!==null)activeProjectId=first.projectId;
  render();showMissingOnStep(step,e);return false;
 }
 if(!state.confirmed){notify('실제 활동에 근거한 작성 내용인지 확인 항목에 체크해 주세요.');$('confirmCheck')?.focus();return false;}
 return true;
}
function printPdf(){if(!validForPdf())return;$('printRoot').innerHTML=paperHTML();window.print();notify('인쇄 창에서 대상을 “PDF로 저장”으로 선택하세요.');}
function saveFormUrl(){const v=$('formURL')?.value.trim()||'';if(v&&!/^https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)/i.test(v)){notify('구글폼 주소(https://docs.google.com/forms/ 또는 forms.gle)를 입력하세요.');return;}try{if(v){if(!safeSet(FORM_KEY,v))throw Error('localStorage unavailable');}else safeRemove(FORM_KEY);render();notify(v?'제출 링크가 이 브라우저에 저장되었습니다.':'저장된 제출 링크를 지웠습니다.');}catch{notify('브라우저에 주소를 저장할 수 없습니다.');}}
const DEFAULT_FORM_URL='https://forms.gle/NQSxPb4DzJkCVMiy8';
function formOpen(){const url=DEFAULT_FORM_URL||safeGet(FORM_KEY);if(!url){notify('제출 구글폼 주소를 먼저 설정해 주세요.');return;}if(!checklist.pdf){notify('먼저 활동 기록 PDF를 저장하고 ① PDF 저장 확인에 체크해 주세요.');return;}try{const u=new URL(url);if(u.protocol!=='https:'||!['docs.google.com','forms.gle'].includes(u.hostname))throw Error();window.open(u.href,'_blank','noopener,noreferrer');notify('새 창이 열리지 않으면 아래의 제출 주소 링크를 눌러 주세요.');}catch{notify('구글폼 주소가 올바르지 않습니다.');}}
// PDF output: fully offline, direct download, page images to avoid Korean font dependencies.
// Alternate native printing offers selectable/searchable text.
async function directPdf(){if(!validForPdf())return;const btn=$('downloadPdfBtn');btn.disabled=true;btn.textContent='PDF 생성 중…';try{await new Promise(r=>setTimeout(r,40));const pages=drawPDFPages();const bytes=await buildPDF(pages);downloadBlob(new Blob([bytes],{type:'application/pdf'}),fileStem()+'.pdf',{pdf:true});checklist.pdf=true;notify(`PDF ${pages.length}쪽을 저장했습니다. 파일을 준비한 뒤 앱 안에서 최종 제출해 주세요.`);render();}catch(e){console.error(e);notify('PDF 생성에 실패했습니다. 인쇄용 PDF 버튼을 이용하세요.');if(btn.isConnected){btn.disabled=false;btn.textContent='↓ 활동 기록 PDF 저장';}}}
function drawPDFPages(){const W=595,H=842,scale=2.25,margin=47,contentW=W-2*margin;const canvases=[];let canvas,ctx,y=0,pg=0;const col={ink:'#26384a',muted:'#667e91',blue:'#2b7794',line:'#d8e5eb',light:'#eaf4f7',teal:'#168a85'};
function newPage(){canvas=document.createElement('canvas');canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);ctx=canvas.getContext('2d',{alpha:false});ctx.scale(scale,scale);ctx.fillStyle='#ffffff';ctx.fillRect(0,0,W,H);pg++;canvases.push(canvas);ctx.fillStyle=col.teal;ctx.fillRect(margin,34,32,3);ctx.font='bold 9px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';ctx.fillStyle=col.muted;ctx.fillText('EINSTEIN SCIENCE CLUB · 2026',margin,27);ctx.strokeStyle=col.line;ctx.beginPath();ctx.moveTo(margin,804);ctx.lineTo(W-margin,804);ctx.stroke();y=61;}
function ensure(h){if(y+h>783)newPage();}
function font(size,bold){ctx.font=`${bold?'bold ':''}${size}px "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;}
function lines(value,maxWidth,size,bold=false){font(size,bold);const result=[];for(const para of String(value||'').replace(/\r/g,'').split('\n')){if(!para){result.push('');continue;}let line='';for(const ch of para){if(ctx.measureText(line+ch).width>maxWidth&&line){result.push(line);line=ch;}else line+=ch;}result.push(line);}return result;}
function line(s,size=10.3,bold=false,color=col.ink,dy=17){font(size,bold);ctx.fillStyle=color;const rows=lines(s,contentW,size,bold);for(const row of rows){ensure(dy);ctx.fillText(row,margin,y);y+=dy;}}
function major(s){ensure(55);y+=13;ctx.fillStyle=col.light;ctx.fillRect(margin,y-12,contentW,29);font(12,true);ctx.fillStyle=col.blue;ctx.fillText(s,margin+11,y+7);y+=31;}
function sub(s){ensure(34);y+=9;ctx.fillStyle=col.teal;ctx.fillRect(margin,y-9,3,19);font(11.1,true);ctx.fillStyle=col.ink;const l=lines(s,contentW-13,11.1,true);for(const r of l){ensure(18);ctx.fillText(r,margin+11,y+4);y+=18;}y+=5;}
function q(label,value){if(!String(value||'').trim())return;ensure(40);font(10.2,true);const ls=lines(label,contentW,10.2,true);for(const l of ls){ensure(16);ctx.fillStyle=col.blue;ctx.fillText(l,margin,y);y+=16;}ctx.fillStyle=col.ink;const rows=lines(value,contentW,10.7,false);for(const r of rows){ensure(17);font(10.7,false);ctx.fillStyle=col.ink;ctx.fillText(r,margin,y);y+=17;}y+=10;}
newPage();ensure(90);font(9,true);ctx.fillStyle=col.teal;ctx.fillText('ANNUAL SCIENCE RESEARCH RECORD',margin,y);y+=33;font(19,true);ctx.fillStyle=col.ink;ctx.fillText('아인슈타인 동아리 활동 기록',margin,y);y+=26;font(10.2,false);ctx.fillStyle=col.muted;ctx.fillText('2026학년도 학생 활동 기록 · 전체 응답',margin,y);y+=18;major('00   학생 기본 정보');q('학번',state.studentId);q('이름',state.name);q('희망 진로 분야',state.careerGoal);
major('01   동아리 통합 연구주제와 중심 질문');q('1년간의 큰 연구주제',state.researchTheme);q('중심 연구질문',state.researchQuestion);q('여러 실험의 연결과 탐구 흐름',state.themeConnection);
major('02   기재 희망 실험·개별 추가탐구');q('생기부 기재 희망 탐구',groupRecordPreference());q('생기부 기재에 대한 요청',state.recordRequest);includedProjects().forEach((p,i)=>{sub(`${i+1}. ${p.title||'(제목 없음)'}`);q('탐구 형태',p.mode+(p.team?' · '+p.team:''));q('주요 결과 및 배움',p.summary);q('큰 연구주제와의 연결',p.themeLink);q('이 실험의 구체적인 질문',p.question);q('탐구 동기',p.motivation);q('탐구 과정 및 실제 수행한 활동',p.process);q('가설',p.hypothesis);q('실험 설계 및 조건',p.design);q('관찰·측정 결과',p.results);q('과학적 결과 해석',p.analysis);q('실험의 한계와 어려움',p.challenge);q('문제 분석 및 개선',p.nextTry);p.roles.forEach((r,i)=>q(i===0?'담당 역할과 구체적 기여':'추가 수행 역할',`${r}: ${p.roleNotes[r]||''}`));});major('03   동아리 내 역할과 공동체 기여');q('동아리 직책',state.position);q('직책 관련 실제 활동',state.positionWork);state.evidence.forEach(k=>q(EVIDENCES.find(x=>x[0]===k)?.[1]||k,state.evidenceNotes[k]));q('기타 공동체 기여',state.otherContribution);major('04   과학적 성장과 탐구의 확장');q('새롭게 이해한 과학 개념',state.growthConcept);q('탐구 태도·방법의 변화',state.growthChange);q('새롭게 생긴 의문',state.followup);q('후속 탐구 계획',state.futurePlan);q('추가 활동 및 기록',state.teacherNote);
for(let i=0;i<canvases.length;i++){const c=canvases[i].getContext('2d');c.setTransform(scale,0,0,scale,0,0);font(8);c.fillStyle=col.muted;c.font='8px "Malgun Gothic", sans-serif';c.fillText('학생 자기 성찰 자료 · 교사 확인 후 생활기록부 작성 참고',margin,816);c.textAlign='right';c.fillText(`${i+1} / ${canvases.length}`,W-margin,816);c.textAlign='left';}return canvases;}
async function buildPDF(canvases){const encoder=new TextEncoder();const pieces=[];let len=0;const offsets=[0];function put(b){let u=typeof b==='string'?encoder.encode(b):b;pieces.push(u);len+=u.length;}
function obj(n,body){offsets[n]=len;put(`${n} 0 obj\n${body}\nendobj\n`);}
put('%PDF-1.4\n%\xC2\xA5\xC2\xB1\n');const pageNums=canvases.map((_,i)=>3+i*3);
obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,`<< /Type /Pages /Kids [${pageNums.map(n=>n+' 0 R').join(' ')}] /Count ${canvases.length} >>`);
for(let i=0;i<canvases.length;i++){const pn=3+i*3,cn=pn+1,im=pn+2;const c=canvases[i];const d=c.toDataURL('image/jpeg',.87).split(',')[1];const binary=atob(d),raw=new Uint8Array(binary.length);for(let j=0;j<binary.length;j++)raw[j]=binary.charCodeAt(j);
obj(pn,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${cn} 0 R >>`);
const command='q\n595 0 0 842 0 0 cm\n/Im0 Do\nQ\n';obj(cn,`<< /Length ${encoder.encode(command).length} >>\nstream\n${command}endstream`);
offsets[im]=len;put(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${raw.length} >>\nstream\n`);put(raw);put('\nendstream\nendobj\n');}
const xref=len;put(`xref\n0 ${3+canvases.length*3}\n0000000000 65535 f \n`);for(let i=1;i<3+canvases.length*3;i++)put(String(offsets[i]).padStart(10,'0')+' 00000 n \n');put(`trailer\n<< /Size ${3+canvases.length*3} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);const out=new Uint8Array(len);let at=0;for(const p of pieces){out.set(p,at);at+=p.length;}return out;}
try { render(); } catch (e) { if(window.__einsteinShowInitError) window.__einsteinShowInitError(e.message||String(e)); throw e; }
$('stepContent').addEventListener('input',handleInput);$('stepContent').addEventListener('change',handleChange);
$('app').addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;if(t.dataset.go!==undefined){go(+t.dataset.go);return;}if(t.dataset.copyTheme){state.researchTheme=includedProjects().map(p=>p.title.trim()).filter(Boolean).join(' / ').slice(0,300);dirty();render();notify('탐구 제목을 연구주제로 가져왔습니다. 필요하면 다듬어 주세요.');return;}if(t.dataset.addProject!==undefined){if(state.projects.length>=20){notify('실험은 최대 20개까지 추가할 수 있습니다.');return;}const p=makeProject();if(t.dataset.addProject==='individual')p.mode='개별 탐구';state.projects.push(p);activeProjectId=p.id;dirty();render();notify(`실험 ${state.projects.length}번을 추가했습니다. 이 실험의 내용을 작성하세요.`);setTimeout(()=>{const h=$('projectList');h?.scrollIntoView({behavior:'smooth',block:'start'});h?.querySelector('[data-field="title"]')?.focus({preventScroll:true});},40);return;}if(t.dataset.selectProject!==undefined){const id=Number(t.dataset.selectProject);if(!getProject(id))return;activeProjectId=id;state.resumeProjectId=id;dirty(false);render();$('projectList')?.scrollIntoView({behavior:'smooth',block:'start'});return;}if(t.dataset.removeProject){if(state.projects.length===1){notify('최소 한 개의 실험은 필요합니다.');return;}if(!confirm('해당 실험의 모든 기록을 삭제하시겠습니까?'))return;const old=getProject(t.dataset.removeProject);const oldIndex=state.projects.indexOf(old);state.projects=state.projects.filter(x=>x!==old);if(activeProjectId===old.id)activeProjectId=state.projects[Math.min(oldIndex,state.projects.length-1)].id;dirty();render();notify('실험 기록을 삭제했습니다.');return;}if(t.dataset.removeNew!==undefined){const [kind,ix]=t.dataset.removeNew.split(':');if(uploadFiles[kind]){uploadFiles[kind].splice(Number(ix),1);render();}return;}
if(t.dataset.toggleUpload!==undefined){
 const url=t.dataset.toggleUpload;
 const ex=new Set(excludedSubmittedUrls());
 if(ex.has(url))ex.delete(url);else ex.add(url);
 state.excludedFileUrls=[...ex];dirty(false);render();return;
}
if(t.dataset.viewUpload!==undefined){openSubmittedUpload(t.dataset.viewUpload);return;}
if(t.id==='editAfterSubmitBtn'){submitReceipt=null;editingAfterSubmit=true;state.editingSubmissionDraft=true;state.resumeStep=4;dirty(false);render();return;}if(t.id==='draftSaveBtn'){saveDraft();return;}if(t.id==='draftLoadBtn'){loadDraft();return;}if(t.id==='backupBtn'){backup();return;}if(t.id==='downloadPdfBtn'){directPdf();return;}if(t.id==='submitAppBtn'){submitApp();return;}if(t.id==='printPdfBtn'){printPdf();return;}if(t.id==='saveFormURL'){saveFormUrl();return;}if(t.id==='openFormBtn'){formOpen();return;}if(t.id==='resetBtn'){if(!confirm('이 기기의 현재 작성 내용과 임시저장을 모두 삭제할까요? 이 작업은 되돌릴 수 없습니다.'))return;safeRemove(STORAGE_KEY);state=fresh();if(verifiedStudent){state.studentId=verifiedStudent.studentId;state.name=verifiedStudent.name;state.position=verifiedStudent.leader?'모둠 조장':'직책 없음';}activeProjectId=state.projects[0].id;checklist={pdf:false,original:false};isSaved=false;dirty();go(0);notify('현재 기록을 비웠습니다. 서버에도 빈 초안으로 자동저장합니다.');return;}});
$('jsonImport').addEventListener('change',e=>{importJSON(e.target.files?.[0]);e.target.value='';});
// Backup-file restore entry is available from the keyboard/accessibility button, and both draft toolbar actions.
const restore=document.createElement('button');restore.type='button';restore.className='btn';restore.textContent='백업 불러오기';restore.title='JSON 백업 파일에서 복원';restore.addEventListener('click',()=>{if(EIN_MOBILE)showRestoreSheet();else $('jsonImport').click();});$('backupBtn').after(restore);
// Ctrl/Cmd+S uses manual browser-local draft save.
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveDraft();}});
// ===== [2026-12-07 모바일 안정화] =====
// (1) iOS는 앱 전환·메모리 부족 시 페이지를 자동 새로고침합니다. 로그인 세션을 이 탭(sessionStorage)에만 보관했다가
//     새로고침되면 자동으로 다시 열어 '처음 화면으로 리셋'되지 않게 합니다. 탭을 닫으면 지워집니다.
// (2) 화면을 벗어날 때(홈 버튼·앱 전환·탭 전환) 2.6초 자동저장을 기다리지 않고 즉시 서버 저장합니다.
// (3) 서버 저장 전에 페이지가 사라지면, 이 기기에 남은 임시 사본으로 복구할지 묻습니다.
var localCopyTimer=null;
function einSessionGet(k){try{return sessionStorage.getItem(k)}catch(e){return null}}
function einSessionSet(k,v){try{sessionStorage.setItem(k,v)}catch(e){}}
function einSessionDel(k){try{sessionStorage.removeItem(k)}catch(e){}}
function localKey(){return verifiedStudent?STORAGE_KEY+'_'+verifiedStudent.studentId:'';}
function writeLocalCopy(){const k=localKey();if(!k||!serverEditAllowed)return;if(changeCounter===savedChange&&!saveInFlight)return;safeSet(k,JSON.stringify({savedAt:Date.now(),studentId:verifiedStudent.studentId,name:verifiedStudent.name,state:state}));}
function queueLocalCopy(){clearTimeout(localCopyTimer);localCopyTimer=setTimeout(writeLocalCopy,400);}
function clearLocalCopy(){clearTimeout(localCopyTimer);const k=localKey();if(k)safeRemove(k);}
const EIN_SESSION_KEY='einstein_student_session_v1';
window.addEventListener('einstein:verified',function(e){
 const v=e.detail||{};
 if(/^U[0-9A-F]{64}$/.test(String(v.code||'')))einSessionSet(EIN_SESSION_KEY,JSON.stringify({studentId:String(v.studentId),name:String(v.name),leader:!!v.leader,code:v.code,at:Date.now()}));
 if(!serverEditAllowed||!verifiedStudent)return;
 let local=null;try{local=JSON.parse(safeGet(localKey())||'null');}catch(err){local=null;}
 if(!local||!local.state||String(local.studentId)!==String(verifiedStudent.studentId))return;
 if(JSON.stringify(local.state)===JSON.stringify(state)){safeRemove(localKey());return;}
 setTimeout(function(){
  const when=new Date(Number(local.savedAt)||Date.now()).toLocaleString('ko-KR');
  if(!confirm('이 기기에 서버에 저장되지 못한 작성 내용이 남아 있습니다 ('+when+').\n이 내용으로 복구할까요?\n\n[취소]를 누르면 서버에 저장된 내용을 그대로 사용합니다.')){safeRemove(localKey());return;}
  try{
   const loaded=cloneFromStorage(local.state);loaded.studentId=verifiedStudent.studentId;loaded.name=verifiedStudent.name;
   state=loaded;
   editingAfterSubmit=!!(lastReceipt&&state.editingSubmissionDraft);
   step=(lastReceipt&&!editingAfterSubmit)?4:Math.min(4,Math.max(0,Number(state.resumeStep)||0));
   activeProjectId=state.projects.some(p=>p.id===Number(state.resumeProjectId))?Number(state.resumeProjectId):state.projects[0].id;
   dirty(false);render();notify('저장되지 못했던 작성 내용을 복구했습니다. 곧 서버에 자동저장합니다.');
  }catch(err){notify('복구 실패: '+(err&&err.message||err));}
 },350);
});
function flushBeforeHide(){
 if(!verifiedStudent||!serverEditAllowed)return;
 if(changeCounter!==savedChange||saveInFlight){clearTimeout(localCopyTimer);writeLocalCopy();}
 if(changeCounter!==savedChange&&!saveInFlight&&!submitBusy){clearTimeout(saveTimer);saveToServer(false);}
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden')flushBeforeHide();});
window.addEventListener('pagehide',flushBeforeHide);
window.addEventListener('blur',function(){if(EIN_MOBILE)flushBeforeHide();});
(function autoResume(){
 const gate=$('studentLoginGate'),ws=$('studentWorkspace'),fb=$('studentLoginFeedback');
 if(!gate||!ws||gate.hidden||document.body.classList.contains('einstein-deadline-closed'))return;
 let s=null;try{s=JSON.parse(einSessionGet(EIN_SESSION_KEY)||'null');}catch(e){s=null;}
 if(!s)return;
 if(!/^U[0-9A-F]{64}$/.test(String(s.code||''))||!/^\d{5}$/.test(String(s.studentId||''))||!String(s.name||'').trim()||Date.now()-Number(s.at||0)>12*3600*1000){einSessionDel(EIN_SESSION_KEY);return;}
 if(!IN_GAS)return;
 if(fb)fb.textContent='이전 로그인으로 작성 화면을 다시 여는 중입니다…';
 gasCall('lookupEinsteinStudentByCode',s.code).then(function(v){
  if(verifiedStudent||gate.hidden||document.body.classList.contains('einstein-deadline-closed'))return;
  if(!v||typeof v!=='object')throw Error('세션 확인 실패');
  if(v.studentId&&String(v.studentId)!==String(s.studentId))throw Error('세션 불일치');
  const detail=Object.assign({},v,{studentId:String(s.studentId),name:String(s.name),leader:!!s.leader,code:s.code});
  window.__einsteinStudentIdentity=detail;
  gate.hidden=true;ws.hidden=false;document.body.classList.add('einstein-auth');
  const idEl=$('studentIdentity');if(idEl)idEl.textContent='인증 완료 · '+detail.studentId+' '+detail.name+(detail.leader?' · 모둠 조장':'');
  if(fb)fb.textContent='';
  window.dispatchEvent(new CustomEvent('einstein:verified',{detail:detail}));
 }).catch(function(){
  einSessionDel(EIN_SESSION_KEY);
  if(fb&&!verifiedStudent)fb.textContent='로그인이 만료되었습니다. 다시 로그인해 주세요. 작성 내용은 서버에 보관되어 있습니다.';
 });
})();
// (5) 마감일 안내 문구 통일: 12월 16일 23:59 (한국시간)
(function(){try{document.querySelectorAll('.student-login-note strong, .footer-note').forEach(function(el){if(/12월\s*6일/.test(el.textContent))el.textContent=el.textContent.replace(/12월\s*6일/g,'12월 16일');});}catch(e){}})();
// (4) 아이폰에서 입력칸을 누를 때 화면이 확대되는 현상 방지(글자 16px 미만이면 자동 확대), 더블탭 확대 방지
(function(){try{const st=document.createElement('style');st.textContent='html{-webkit-text-size-adjust:100%;text-size-adjust:100%}@media (hover:none) and (pointer:coarse){input,select,textarea{font-size:16px!important}}button,.btn,select,label{touch-action:manipulation}';document.head.appendChild(st);}catch(e){}})();
render();
})();

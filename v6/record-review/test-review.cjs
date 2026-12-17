const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), crypto=require('node:crypto');
const headers=['학번','이름','특기사항','본문 바이트','최종 바이트','학생 확인 결과','수정 요청','응답 시간','확인본 버전'];
const rows={'1학년':[headers.slice(),['10000','테스트','Example body','12','43','','','',''],['10001','가상학생1','Other body','12','43','','','','']], '2학년':[headers.slice(),['20000','가상학생2','','','','','','','']]};
const t1='U'+'A'.repeat(64),t2='U'+'B'.repeat(64),t3='U'+'C'.repeat(64);
const users={[t1]:{studentId:'10000',name:'테스트'},[t2]:{studentId:'10001',name:'가상학생1'},[t3]:{studentId:'20000',name:'가상학생2'}};
const context={
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='EINSTEIN_RECORD_REVIEW_SHEET_ID'?'fake':k==='EINSTEIN_ACTIVITY_EDIT_STUDENT_ID'?'20000':null})},
 SpreadsheetApp:{openById:()=>({getSheetByName:n=>({getLastRow:()=>rows[n].length,getRange:(r,c,h,w)=>({getDisplayValues:()=>rows[n].slice(r-1,r-1+h).map(x=>x.slice(c-1,c-1+w).map(y=>String(y??''))),setValues:vv=>vv.forEach((line,i)=>line.forEach((x,j)=>rows[n][r-1+i][c-1+j]=x))})})}),flush(){}},
 Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(alg,s)=>[...crypto.createHash(alg).update(s).digest()]},
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
 ScriptApp:{getService:()=>({getUrl:()=> 'https://script.google.com/macros/s/fake/exec'})},
 einsReviewResolveStudentSessionV24_:t=>users[t],
 einsReviewVerifyExistingPasswordV24_:(id,pw)=>{const t=Object.keys(users).find(t=>users[t].studentId===id);if(!t||pw!=='demo')throw Error('bad auth');return {session:t,profile:users[t]};}
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(__dirname+'/EinsteinRecordReviewV21.gs','utf8'),context);
const call=(name,...args)=>context[name](...args);
assert.throws(()=>call('getEinsteinRecordReviewV21','10000'));
assert.throws(()=>call('getEinsteinRecordReviewV21','U'+'D'.repeat(64)));
assert.throws(()=>call('loginEinsteinRecordReviewV21','10000','wrong'));
let a=call('loginEinsteinRecordReviewV21','10000','demo');
assert.equal(a.review.body,'Example body');
assert.equal(a.review.activityUrl,undefined);
let b=call('getEinsteinRecordReviewV21',t2);
assert.equal(b.body,'Other body');
assert.equal(call('getEinsteinRecordReviewV21',t3).available,false);
assert.match(call('getEinsteinRecordReviewV21',t3).activityUrl,/view=student/);
assert.throws(()=>call('einsReviewAssertActivityEditV21_',t1));
assert.equal(call('einsReviewAssertActivityEditV21_',t3).studentId,'20000');
assert.throws(()=>call('saveEinsteinRecordReviewV21',t2,a.review.version,'수정 요청','wrong row'));
assert.throws(()=>call('saveEinsteinRecordReviewV21',t1,a.review.version,'수정 요청','   '));
assert.throws(()=>call('saveEinsteinRecordReviewV21',t1,a.review.version,'수정 요청','x'.repeat(1201)));
let updated=call('saveEinsteinRecordReviewV21',t1,a.review.version,'수정 요청','=1+1');
assert.equal(rows['1학년'][1][6],"'=1+1");
assert.equal(rows['1학년'][1][2],'Example body');
assert.equal(rows['1학년'][2][5],'');
assert.equal(updated.previous.decision,'수정 요청');
updated=call('saveEinsteinRecordReviewV21',t1,a.review.version,'이대로 기재 희망','anything');
assert.equal(rows['1학년'][1][6],'');
rows['1학년'][1][2]='Teacher revised';
assert.throws(()=>call('saveEinsteinRecordReviewV21',t1,a.review.version,'이대로 기재 희망',''));
assert.equal(call('getEinsteinRecordReviewV21',t1).previousVersion,true);
rows['2학년'][1][2]='Teacher wrote now';
assert.equal(call('getEinsteinRecordReviewV21',t3).body,'Teacher wrote now');
assert.equal(call('getEinsteinRecordReviewV21',t3).activityUrl,undefined);
assert.throws(()=>call('einsReviewAssertActivityEditV21_',t3));
console.log('PASS: authentication, own record only, pending records, single allowed editor, feedback save, formula injection, stale revision, teacher update, body unchanged.');

/** Student record review. Add to the EXISTING Einstein Apps Script project. */
const EIN_REVIEW_V21_HEADERS_ = ['학번','이름','특기사항','본문 바이트','최종 바이트','학생 확인 결과','수정 요청','응답 시간','확인본 버전'];
const EIN_REVIEW_V21_PROP_ = 'EINSTEIN_RECORD_REVIEW_SHEET_ID';
const EIN_REVIEW_V21_ACTIVITY_PROP_ = 'EINSTEIN_ACTIVITY_EDIT_STUDENT_ID';

function renderEinsteinRecordReviewV21_() {
  return HtmlService.createHtmlOutputFromFile('EinsteinRecordReviewV21')
    .setTitle('아인슈타인 동아리 특기사항 확인')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function einsReviewIdentityV21_(session) {
  // Never accept the initial access code, a browser-supplied identity, or a plain student ID.
  if (typeof session !== 'string' || !/^U[0-9A-F]{64}$/.test(session)) throw new Error('다시 로그인해 주세요.');
  // Integration must use a review-only session resolver that validates the
  // same existing session, expiration and epoch policy without loading activity data.
  const user = einsReviewResolveStudentSessionV24_(session);
  if (!user || !/^[12]\d{4}$/.test(String(user.studentId || '')) || !String(user.name || '').trim()) {
    throw new Error('본인 인증 정보가 올바르지 않습니다. 다시 로그인해 주세요.');
  }
  return { studentId: String(user.studentId), name: String(user.name).trim() };
}

function einsReviewCanEditActivityV21_(identity) {
  const allowed = String(PropertiesService.getScriptProperties().getProperty(EIN_REVIEW_V21_ACTIVITY_PROP_) || '').trim();
  if (!/^[12]\d{4}$/.test(allowed) || !identity || String(identity.studentId) !== allowed) return false;
  const match = einsReviewRowV21_(identity);
  return !!match && !String(match.vals[2] || '').trim();
}

// Wire this guard into each student activity read/write entry point after
// existing authentication. Where the existing entry point has already resolved
// identity, call einsReviewAssertActivityIdentityV21_ directly to avoid recursion.
function einsReviewAssertActivityIdentityV21_(identity) {
  if (!einsReviewCanEditActivityV21_(identity)) throw new Error('활동기록 제출이 마감되었습니다. 생기부 기재내용만 확인할 수 있습니다.');
}

function einsReviewAssertActivityEditV21_(session) {
  const identity = einsReviewIdentityV21_(session);
  einsReviewAssertActivityIdentityV21_(identity);
  return identity;
}

function einsReviewRowV21_(identity) {
  const fileId = PropertiesService.getScriptProperties().getProperty(EIN_REVIEW_V21_PROP_);
  if (!fileId) throw new Error('아직 특기사항 확인 준비 중입니다. 담당 교사에게 문의하세요.');
  const sheet = SpreadsheetApp.openById(fileId).getSheetByName(identity.studentId.charAt(0) + '학년');
  if (!sheet || sheet.getLastRow() < 2) throw new Error('특기사항 확인 준비 중입니다.');
  const headers = sheet.getRange(1,1,1,EIN_REVIEW_V21_HEADERS_.length).getDisplayValues()[0];
  if (EIN_REVIEW_V21_HEADERS_.some((h,i) => headers[i] !== h)) throw new Error('확인 시트의 구성이 변경되었습니다. 담당 교사에게 문의하세요.');
  const ids = sheet.getRange(2,1,sheet.getLastRow()-1,1).getDisplayValues();
  const matches = [];
  ids.forEach((r,i) => { if (String(r[0]).trim() === identity.studentId) matches.push(i+2); });
  if (!matches.length) return null;
  if (matches.length !== 1) throw new Error('학번이 중복되어 확인할 수 없습니다. 담당 교사에게 문의하세요.');
  const row = matches[0];
  const vals = sheet.getRange(row,1,1,9).getDisplayValues()[0];
  if (String(vals[0]).trim() !== identity.studentId || String(vals[1]).trim() !== identity.name) {
    throw new Error('등록 정보가 일치하지 않습니다. 담당 교사에게 문의하세요.');
  }
  return { sheet, row, vals };
}

function einsReviewVersionV21_(studentId, text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, studentId+'\n'+text, Utilities.Charset.UTF_8)
    .map(b => ((b+256)%256).toString(16).padStart(2,'0')).join('');
}

function einsReviewResponseV21_(identity, match) {
  const result = { identity, available:false };
  if (einsReviewCanEditActivityV21_(identity)) result.activityUrl = ScriptApp.getService().getUrl() + '?view=student';
  if (!match || !String(match.vals[2] || '').trim()) return result;
  const body = String(match.vals[2]);
  const version = einsReviewVersionV21_(identity.studentId,body);
  const current = match.vals[8] === version;
  return Object.assign(result,{available:true, body, version,
    previous: current ? { decision:match.vals[5], request:match.vals[6], submittedAt:match.vals[7] } : null,
    previousVersion: !current && Boolean(match.vals[5]) });
}

function loginEinsteinRecordReviewV21(id,password) {
  if (typeof id !== 'string' || !/^[12]\d{4}$/.test(id) || typeof password !== 'string' || password.length < 1 || password.length > 1024) throw new Error('학번과 비밀번호를 확인해 주세요.');
  // Reuse existing credential verification and its throttling/session machinery.
  // Do not create, reset, or alter any student's password here.
  const auth = einsReviewVerifyExistingPasswordV24_(id,password);
  const identity = einsReviewIdentityV21_(auth && auth.session);
  if (identity.studentId !== id) throw new Error('다시 로그인해 주세요.');
  return { session:auth.session, review:einsReviewResponseV21_(identity,einsReviewRowV21_(identity)) };
}

function getEinsteinRecordReviewV21(session) {
  const identity = einsReviewIdentityV21_(session);
  return einsReviewResponseV21_(identity,einsReviewRowV21_(identity));
}

function saveEinsteinRecordReviewV21(session,version,decision,request) {
  const identity = einsReviewIdentityV21_(session);
  if (!/^[a-f0-9]{64}$/.test(String(version || ''))) throw new Error('기재 내용을 다시 확인해 주세요.');
  if (decision !== '이대로 기재 희망' && decision !== '수정 요청') throw new Error('확인 결과를 선택해 주세요.');
  if (typeof request !== 'string') throw new Error('수정 요청 내용을 확인해 주세요.');
  request = request.trim();
  if (decision === '수정 요청' && (!request || Array.from(request).length > 1200)) throw new Error('수정하고 싶은 부분을 1자 이상 1200자 이내로 입력해 주세요.');
  if (decision === '이대로 기재 희망') request = '';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) throw new Error('저장 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
  try {
    const match = einsReviewRowV21_(identity);
    if (!match || !String(match.vals[2] || '').trim()) throw new Error('아직 확인할 내용이 없습니다.');
    const currentVersion = einsReviewVersionV21_(identity.studentId,String(match.vals[2]));
    if (version !== currentVersion) throw new Error('선생님이 기재 내용을 수정했습니다. 새 내용을 다시 확인한 뒤 제출해 주세요.');
    // Always use the verified identity's row. Never modify C or grade formulas.
    // Leading apostrophe prevents formula injection from student text.
    const safeRequest = /^\s*[=+\-@]/.test(request) || request.startsWith("'") ? "'"+request : request;
    match.sheet.getRange(match.row,6,1,4).setValues([[decision,safeRequest,new Date(),currentVersion]]);
    SpreadsheetApp.flush();
    return einsReviewResponseV21_(identity,einsReviewRowV21_(identity));
  } finally { lock.releaseLock(); }
}

(() => {
'use strict';
const config = window.WorkConnectionConfig;
const c = new WorkConnection.WorkClient(config);
const content = document.querySelector('#content');
const notice = document.querySelector('#notice');
let mode = 'login', busy = false;

// 메일 링크는 휴대폰 브라우저에서 열린다. 앱 내부 주소(appassets)는 브라우저가 열 수 없으므로
// 앱에서는 공개 웹페이지(config.emailPage)로 돌아오게 한다.
const inApp = location.hostname === 'appassets.androidplatform.net';
const hostedPage = config.emailPage || '';
const standalone = !!hostedPage && location.href.split(/[?#]/)[0] === hostedPage;
const redirect = inApp && hostedPage ? hostedPage : location.origin + location.pathname;
const appReturn = '<p class="intro">공수첩 앱으로 돌아가 로그인해주세요.</p>';
const esc = x => String(x).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

function draw(next) {
 mode = next; notice.textContent = '';
 const reset = mode === 'reset', recover = mode === 'recover', find = mode === 'find-id', signup = mode === 'signup';
 content.innerHTML = `<h1>${reset ? '새 비밀번호 설정' : find ? '아이디 찾기' : recover ? '비밀번호 찾기' : signup ? '회원가입' : '아이디 로그인'}</h1>`
  + `<p class="intro">${reset ? '새로 사용할 비밀번호를 입력해주세요.' : find ? '가입한 이메일을 인증하면 내 아이디를 확인할 수 있어요.' : recover ? '비밀번호 재설정 링크를 이메일로 보내드려요.' : signup ? '이메일 인증 후 공수첩을 시작할 수 있어요.' : '내 근무와 정산 기록을 확인하세요.'}</p>`
  + `<form>${mode === 'login' || signup ? '<label class="field"><span>아이디</span><input name="identifier" autocomplete="username" pattern="[a-z0-9_]{4,20}" minlength="4" maxlength="20" required placeholder="영문 소문자·숫자·밑줄 4~20자"></label>' : ''}`
  + `${reset || mode === 'login' ? '' : '<label class="field"><span>이메일</span><input name="email" type="email" autocomplete="email" required placeholder="이메일 주소"></label>'}`
  + `${recover || find ? '' : `<label class="field"><span>비밀번호</span><input name="password" type="password" autocomplete="${signup || reset ? 'new-password' : 'current-password'}" minlength="8" required placeholder="${signup || reset ? '8자 이상 입력해주세요' : '비밀번호'}"></label>`}`
  + `${signup || reset ? '<label class="field"><span>비밀번호 확인</span><input name="confirm" type="password" autocomplete="new-password" minlength="8" required placeholder="비밀번호 다시 입력"></label>' : ''}`
  + `${signup ? '<label class="age-check" style="display:flex;align-items:center;gap:8px;margin:4px 0 14px;font-size:16px"><input name="age14" type="checkbox" required style="width:20px;height:20px;margin:0;flex:none"><span>만 14세 이상입니다</span></label>' : ''}`
  + `<button class="primary">${reset ? '비밀번호 저장' : find ? '인증 메일 보내기' : recover ? '재설정 메일 보내기' : signup ? '가입하기' : '로그인'}</button></form>`
  + (standalone || mode !== 'login' ? '' : '<div class="links"><button data-mode="signup">회원가입</button><button data-mode="recover">비밀번호 찾기</button></div>');
 document.title = '공수첩 · ' + content.querySelector('h1').textContent;
}

// 공개 웹페이지에서 끝난 뒤에는 앱 전용 화면으로 보내지 않고 안내만 보여준다.
function finish(title, html) {
 content.innerHTML = `<h1>${title}</h1>${html}`;
 notice.textContent = '';
}

content.addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b && !busy) draw(b.dataset.mode); });
content.addEventListener('submit', async e => {
 e.preventDefault(); if (busy) return; busy = true;
 const form = e.target, b = form.querySelector('button'), d = new FormData(form), password = d.get('password');
 b.disabled = true; notice.textContent = '처리 중이에요…';
 try {
  if ((mode === 'signup' || mode === 'reset') && password !== d.get('confirm')) throw Error('비밀번호가 서로 달라요.');
  if (mode === 'signup' && !d.has('age14')) throw Error('만 14세 이상만 가입할 수 있어요.');
  if (mode === 'login') {
   await c.usernameLogin(d.get('identifier').trim(), password); location.replace('./index.html');
  } else if (mode === 'signup') {
   localStorage.removeItem('work-find-id-request');
   await c.signUp(d.get('email').trim(), password, redirect, d.get('identifier').trim());
   form.reset();
   notice.textContent = '가입 요청을 처리했어요. 받은편지함과 스팸함에서 인증 메일을 확인해주세요. 이미 가입했다면 로그인하거나 비밀번호 찾기를 이용해주세요.';
  } else if (mode === 'find-id') {
   localStorage.setItem('work-find-id-request', String(Date.now()));
   try { await c.sendFindIdLink(d.get('email').trim(), redirect + '?purpose=find-id'); }
   catch (error) { localStorage.removeItem('work-find-id-request'); throw error; }
   notice.textContent = '가입한 이메일이면 인증 링크가 발송됩니다. 받은 메일의 링크를 눌러 아이디를 확인해주세요.';
  } else if (mode === 'recover') {
   localStorage.removeItem('work-find-id-request');
   await c.recover(d.get('email').trim(), redirect);
   notice.textContent = '해당 이메일로 재설정이 가능하면 링크가 발송됩니다. 받은편지함과 스팸함을 확인해주세요.';
  } else {
   await c.changePassword(password); form.reset();
   await c.logout();
   if (standalone) finish('비밀번호를 바꿨어요', '<p class="intro">공수첩 앱으로 돌아가 새 비밀번호로 로그인해주세요.</p>');
   else { draw('login'); notice.textContent = '비밀번호를 변경했어요. 새 비밀번호로 로그인해주세요.'; }
  }
 } catch (x) { notice.textContent = WorkConnection.friendlyError(x); }
 finally { busy = false; b.disabled = false; }
});

const params = new URLSearchParams(location.search);
const initial = params.get('mode');
draw(['signup', 'recover', 'find-id'].includes(initial) ? initial : 'login');
if (standalone && !location.hash) finish('공수첩 메일 인증', '<p class="intro">이 페이지는 공수첩 메일 링크를 여는 곳이에요. 받은 메일의 링크를 다시 눌러주세요.</p>' + appReturn);

if (location.hash) {
 const hash = location.hash;
 history.replaceState(null, '', location.pathname);
 if (standalone) finish('메일 링크 확인 중', '<p class="intro">잠시만 기다려주세요.</p>');
 c.acceptEmailLink(hash).then(async type => {
  const requested = Number(localStorage.getItem('work-find-id-request'));
  const findId = params.get('purpose') === 'find-id' || (requested && Date.now() - requested < 600000);
  if (findId) {
   localStorage.removeItem('work-find-id-request');
   try {
    const loginId = await c.rpc('get_my_work_login_id', {});
    const text = loginId ? '아이디: ' + esc(loginId) : '이 계정에 등록된 기본 로그인 아이디가 없어요. 소셜 로그인을 이용해주세요.';
    finish('내 아이디', `<p class="intro">${text}</p>` + (standalone ? appReturn : '<a href="./index.html?preview=login" class="primary" style="display:block;text-align:center;text-decoration:none;padding:15px">로그인으로 돌아가기</a>'));
   } finally { await c.logout(); }
  } else if (type === 'recovery') {
   draw('reset');
  } else if (standalone) {
   await c.logout();
   finish('이메일 인증을 완료했어요', appReturn);
  } else {
   notice.textContent = '이메일 인증을 완료했어요.'; location.replace('./index.html');
  }
 }).catch(x => {
  if (standalone) finish('링크를 열지 못했어요', '<p class="intro">링크가 만료됐거나 이미 사용됐어요. 공수첩 앱에서 다시 요청해주세요.</p>');
  else notice.textContent = WorkConnection.friendlyError(x);
 });
}
})();

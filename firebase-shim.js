/* Cầu nối Firebase: thay cho phần đăng nhập và lưu dữ liệu của Claude. Trang chính vẫn gọi window.claude như cũ. */
(function(){
  var cfg=window.FIREBASE_CONFIG;
  function banner(t){
    document.addEventListener('DOMContentLoaded',function(){
      var d=document.createElement('div');
      d.setAttribute('role','alert');
      d.style.cssText='background:#FBECEA;color:#8C2620;border-bottom:1px solid #E7B8B4;padding:10px 16px;font:14px system-ui,sans-serif';
      d.textContent=t;document.body.insertBefore(d,document.body.firstChild);
    });
  }
  if(typeof firebase==='undefined'){banner('Không tải được Firebase. Kiểm tra kết nối mạng rồi tải lại trang. Hiện chưa đăng nhập được nên chưa làm bài được.');return}
  if(!cfg||!cfg.apiKey||/DAN_|DIEN_|XXXX/.test(cfg.apiKey)){banner('Chưa cấu hình Firebase. Mở file firebase-config.js và dán thông tin dự án Firebase vào. Hiện chưa đăng nhập được nên chưa làm bài được.');return}
  firebase.initializeApp(cfg);
  var auth=firebase.auth(),fs=firebase.firestore();
  auth.languageCode='vi';
  var busy=false,first=true;
  var ready=new Promise(function(res){
    auth.onAuthStateChanged(function(u){
      if(first){first=false;res(u);return}
      if(!busy)location.reload();
    });
  });
  function avatar(name){
    var ch=(String(name||'?').trim().charAt(0)||'?').toUpperCase();
    var svg='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32" fill="#2B4FBF"/><text x="32" y="43" font-family="sans-serif" font-size="30" font-weight="600" text-anchor="middle" fill="#fff">'+ch.replace(/[<>&"]/g,'')+'</text></svg>';
    return 'data:image/svg+xml;utf8,'+encodeURIComponent(svg);
  }
  async function pubName(uid){
    try{var d=await fs.doc('publicProfiles/'+uid).get();return d.exists?(d.data().name||''):''}catch(e){return ''}
  }
  window.appAuth={
    uid:function(){return auth.currentUser?auth.currentUser.uid:null},
    signUp:async function(name,email,phone,pw){
      busy=true;
      try{
        var cred=await auth.createUserWithEmailAndPassword(email,pw);
        var uid=cred.user.uid;
        try{await cred.user.updateProfile({displayName:name})}catch(e){}
        var data={name:name,email:email,phone:phone,ts:Date.now()};
        try{
          await fs.doc('data/users/'+uid+'/profile').set(data);
          await fs.doc('students/'+uid).set(data);
          await fs.doc('publicProfiles/'+uid).set({name:name});
        }catch(e){}
      }finally{busy=false}
      location.reload();
    },
    signIn:async function(email,pw){
      busy=true;
      try{await auth.signInWithEmailAndPassword(email,pw)}finally{busy=false}
      location.reload();
    },
    google:function(){return auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())},
    reset:function(email){return auth.sendPasswordResetEmail(email)},
    signOut:async function(){
      /* máy dùng chung: đăng xuất rồi thì không báo bài của tài khoản này nữa */
      try{await Promise.race([pushForget(),new Promise(function(r){setTimeout(r,3000)})])}catch(e){}
      return auth.signOut();
    }
  };

  /* ---------- Thông báo về máy (Firebase Cloud Messaging) ----------
     Mỗi máy đã bật có một dòng ở pushTokens/{uid}_{mã}. Khi giao bài, trình duyệt của giáo viên gửi thẳng tới Firebase
     bằng quyền Google của giáo viên. Quyền này chỉ giữ trong bộ nhớ trang, không lưu lại. */
  var PKEY='mt-push',msgLoad=null,acc=null;
  function pushRec(){try{return JSON.parse(localStorage.getItem(PKEY))||null}catch(e){return null}}
  function pushOk(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window}
  function messaging(){
    if(!msgLoad)msgLoad=new Promise(function(res,rej){
      var s=document.createElement('script');s.src='https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js';
      s.onload=function(){try{res(firebase.messaging())}catch(e){rej(e)}};
      s.onerror=function(){msgLoad=null;s.remove();rej(new Error('messaging'))};
      document.head.append(s);
    });
    return msgLoad;
  }
  async function pushSave(){
    var uid=auth.currentUser.uid,m=await messaging();
    await navigator.serviceWorker.register('sw.js');
    var token=await m.getToken({serviceWorkerRegistration:await navigator.serviceWorker.ready});
    var h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
    var id=uid+'_'+Array.from(new Uint8Array(h)).slice(0,12).map(function(b){return ('0'+b.toString(16)).slice(-2)}).join('');
    var old=pushRec();
    await fs.doc('pushTokens/'+id).set({uid:uid,token:token,ts:Date.now()});
    localStorage.setItem(PKEY,JSON.stringify({uid:uid,id:id,ts:Date.now()}));
    if(old&&old.uid===uid&&old.id!==id)fs.doc('pushTokens/'+old.id).delete().catch(function(){});
  }
  async function pushForget(){
    var r=pushRec();if(!r||!auth.currentUser||r.uid!==auth.currentUser.uid)return;
    await fs.doc('pushTokens/'+r.id).delete();
    localStorage.removeItem(PKEY);
  }
  function coded(c){var e=new Error(c);e.code=c;return e}
  window.appPush={
    state:function(){
      if(!pushOk()){
        var ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
        return ios&&!navigator.standalone?'ios':'no';
      }
      if(Notification.permission==='denied')return 'denied';
      var r=pushRec();
      return Notification.permission==='granted'&&r&&auth.currentUser&&r.uid===auth.currentUser.uid?'on':'off';
    },
    enable:async function(){
      if(await Notification.requestPermission()!=='granted')return;
      await pushSave();
    },
    disable:pushForget,
    /* mã của máy có thể đổi theo thời gian nên mỗi ngày kiểm tra lại một lần */
    refresh:async function(){
      if(window.appPush.state()==='on'&&Date.now()-pushRec().ts>864e5)await pushSave();
    },
    /* Xin quyền gửi của Google. Phải gọi ngay khi giáo viên bấm nút. Tài khoản đăng nhập bằng email được liên kết thêm Google, mật khẩu giữ nguyên. */
    access:async function(){
      if(acc&&acc.end>Date.now())return acc.token;
      var p=new firebase.auth.GoogleAuthProvider(),u=auth.currentUser,g=u.providerData.filter(function(x){return x.providerId==='google.com'})[0],c;
      p.addScope('https://www.googleapis.com/auth/firebase.messaging');
      if(g&&g.email)p.setCustomParameters({login_hint:g.email});
      try{c=(await (g?u.reauthenticateWithPopup(p):u.linkWithPopup(p))).credential}
      catch(e){if(e&&e.code==='auth/credential-already-in-use'&&e.credential&&e.credential.accessToken)c=e.credential;else throw e}
      if(!c||!c.accessToken)throw coded('push/forbidden');
      acc={token:c.accessToken,end:Date.now()+50*6e4};
      return acc.token;
    },
    /* to: danh sách mã học sinh được nhận, để trống là gửi tất cả */
    send:async function(token,msg,to){
      var list=(await fs.collection('pushTokens').get()).docs.filter(function(d){return !to||to.indexOf(d.data().uid)>=0}),ok=0,next=0,stop=null;
      async function one(d){
        var r=await fetch('https://fcm.googleapis.com/v1/projects/'+cfg.projectId+'/messages:send',{method:'POST',
          headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({message:{token:d.data().token,data:{id:String(msg.id),title:msg.title,body:msg.body},webpush:{headers:{Urgency:'high',TTL:'172800'}}}})});
        if(r.ok){ok++;return}
        if(r.status===401||r.status===403){acc=null;stop=coded('push/forbidden');return}
        /* máy đã gỡ web hoặc tắt thông báo */
        if(r.status===404)d.ref.delete().catch(function(){});
      }
      async function run(){while(next<list.length&&!stop){var d=list[next++];try{await one(d)}catch(e){}}}
      await Promise.all([1,2,3,4,5,6,7,8].map(run));
      if(stop&&!ok)throw stop;
      return {ok:ok,total:list.length,off:(to||[]).filter(function(id){return !list.some(function(d){return d.data().uid===id})})};
    }
  };
  window.claude={use:async function(name){
    var u=await ready;
    if(name==='db')return fs;
    if(name==='assets')return null;
    if(name==='user'){
      if(!u)return null;
      return {
        me:async function(){
          var n=(await pubName(u.uid))||u.displayName||(u.email||'').split('@')[0]||'Bạn';
          return {id:u.uid,name:n,avatarUrl:u.photoURL||avatar(n)};
        },
        canEdit:async function(){try{var d=await fs.doc('admins/'+u.uid).get();return d.exists}catch(e){return false}},
        can:async function(){return true},
        isOwner:async function(){return false},
        profiles:async function(ids){
          var out={};
          await Promise.all(ids.map(async function(id){
            var n=await pubName(id);
            if(n)out[id]={name:n,avatarUrl:avatar(n)};
          }));
          return out;
        }
      };
    }
    return null;
  }};
})();

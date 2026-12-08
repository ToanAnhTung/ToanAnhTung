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
  if(typeof firebase==='undefined'){banner('Không tải được Firebase. Kiểm tra kết nối mạng rồi tải lại trang. Tạm thời bạn chỉ làm bài được, chưa đăng nhập hay lưu được.');return}
  if(!cfg||!cfg.apiKey||/DAN_|DIEN_|XXXX/.test(cfg.apiKey)){banner('Chưa cấu hình Firebase. Mở file firebase-config.js và dán thông tin dự án Firebase vào. Tạm thời bạn chỉ làm bài được, chưa đăng nhập hay lưu được.');return}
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
    signOut:function(){return auth.signOut()}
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

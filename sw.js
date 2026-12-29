/* Nhận thông báo bài tập và hiện lên máy. Không lưu tạm trang nên web luôn tải bản mới nhất. */
self.addEventListener('install',function(){self.skipWaiting()});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim())});
self.addEventListener('push',function(e){
  var d={};
  try{d=(e.data&&e.data.json().data)||{}}catch(x){}
  e.waitUntil(self.registration.showNotification(d.title||'Toán Anh Tùng',{
    body:d.body||'Bạn có bài tập mới. Bấm để xem.',icon:'icon-192.png',badge:'badge-96.png',lang:'vi',tag:'bai-tap-'+(d.id||'moi'),renotify:true
  }));
});
self.addEventListener('notificationclick',function(e){
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(l){
    var c=l.filter(function(x){return x.url.indexOf(self.registration.scope)===0})[0];
    if(c)return c.focus().then(function(f){(f||c).postMessage({go:'bai-tap'})});
    return self.clients.openWindow(self.registration.scope+'#bai-tap');
  }));
});

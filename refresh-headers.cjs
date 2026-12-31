const fs=require('fs'),crypto=require('crypto'),file='vercel.json',v=JSON.parse(fs.readFileSync(file))
const script=fs.readFileSync('public/index.html','utf8').replaceAll('\r\n','\n').split('<script>')[1].split('</script>')[0]
new Function(script)
const digest=crypto.createHash('sha256').update(script).digest('base64')
v.headers[0].headers=Object.entries({
'X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','Cross-Origin-Opener-Policy':'same-origin','Strict-Transport-Security':'max-age=31536000','Permissions-Policy':'camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), display-capture=()',
'Content-Security-Policy':"default-src 'self'; script-src 'self' 'sha256-"+digest+"'; script-src-attr 'unsafe-inline'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; form-action 'self'"
}).map(([key,value])=>({key,value}))
fs.writeFileSync(file,JSON.stringify(v,null,2)+'\n')
